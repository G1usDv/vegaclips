import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import {
  validateSubmission,
  assertTransition,
  MAX_BYTES,
  type Status,
} from '../../../lib/domain.ts';

const required = (key: string) => {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`Missing server setting: ${key}`);
  return value;
};
const client = createClient(
  required('SUPABASE_URL'),
  required('SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const sha256 = async (value: string) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const uuid = (value: unknown) => {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    throw new RequestError('Identificador inválido.');
  return value;
};
async function parseBody(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    throw new RequestError('Use JSON.', 415);
  const reader = req.body?.getReader();
  if (!reader) throw new RequestError('Envio vazio.');
  let size = 0;
  const parts: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 24000) {
        await reader.cancel();
        throw new RequestError('Envio muito grande.', 413);
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const p of parts) {
    bytes.set(p, offset);
    offset += p.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new RequestError('JSON inválido.');
  }
}
async function requireAdmin(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer '))
    throw new RequestError('Entre no painel para continuar.', 401);
  const { data, error } = await client.auth.getUser(auth.slice(7));
  if (error || !data.user)
    throw new RequestError('Sua sessão expirou. Entre novamente.', 401);
  const admin = await client
    .from('vega_admins')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (admin.error || !admin.data)
    throw new RequestError('Acesso restrito à Vega.', 403);
}
async function cleanup() {
  // Signed upload tokens expire after two hours; wait three before releasing space.
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client
    .from('clips')
    .select('id,object_path,upload_state')
    .or(
      `and(upload_state.eq.pending,created_at.lt.${cutoff}),and(status.eq.rejected,delete_after.lt.${new Date().toISOString()},object_path.not.is.null)`,
    )
    .limit(100);
  if (error) throw error;
  let removed = 0;
  for (const clip of data || []) {
    // Claim before touching bytes. Admin updates cannot restore a clip once cleanup
    // has claimed it. A retry can resume an interrupted cleanup safely.
    let claim = client
      .from('clips')
      .update({ cleanup_pending: true })
      .eq('id', clip.id);
    claim =
      clip.upload_state === 'pending'
        ? claim.eq('upload_state', 'pending').lt('created_at', cutoff)
        : claim
            .eq('status', 'rejected')
            .lt('delete_after', new Date().toISOString());
    const claimed = await claim.select('id').maybeSingle();
    if (claimed.error || !claimed.data) continue;
    if (clip.object_path) {
      const { error } = await client.storage
        .from('clips')
        .remove([clip.object_path]);
      if (error) continue;
    }
    const result =
      clip.upload_state === 'pending'
        ? await client.from('clips').delete().eq('id', clip.id)
        : await client
            .from('clips')
            .update({
              object_path: null,
              byte_size: 0,
              reserved_bytes: 0,
              delete_after: null,
              cleanup_pending: false,
              file_deleted_at: new Date().toISOString(),
            })
            .eq('id', clip.id);
    if (!result.error) removed++;
  }
  return { removed };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || '';
  const cors: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Headers':
      'authorization,apikey,content-type,x-client-info,x-retry-count',
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
    'Cache-Control': 'no-store',
  };
  if (allowedOrigins.includes(origin))
    cors['Access-Control-Allow-Origin'] = origin;
  const respond = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  if (req.method === 'OPTIONS')
    return new Response(null, {
      status: allowedOrigins.includes(origin) ? 204 : 403,
      headers: cors,
    });
  if (req.method !== 'POST')
    return respond({ error: 'Método não permitido.' }, 405);
  try {
    const { action, payload = {} } = await parseBody(req);
    if (action === 'cleanup') {
      const secret = Deno.env.get('CLEANUP_SECRET');
      if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`)
        throw new RequestError('Não autorizado.', 401);
      return respond(await cleanup());
    }
    if (!allowedOrigins.includes(origin))
      throw new RequestError('Origem não autorizada.', 403);
    if (action === 'submit') {
      const data = validateSubmission(payload);
      if (
        typeof payload.turnstile_token !== 'string' ||
        payload.turnstile_token.length > 2048
      )
        throw new RequestError('Faça a verificação de envio.');
      const verify = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          body: new URLSearchParams({
            secret: required('TURNSTILE_SECRET_KEY'),
            response: payload.turnstile_token,
          }),
        },
      );
      const challenge = await verify.json();
      if (
        !challenge.success ||
        challenge.action !== 'submit-clip' ||
        challenge.hostname !== new URL(origin).hostname
      )
        throw new RequestError('A verificação expirou. Tente novamente.', 403);
      const id = crypto.randomUUID();
      const receipt = crypto.randomUUID() + crypto.randomUUID();
      // Network identity is only an abuse heuristic. The global/database limits are
      // authoritative even if a sender changes their network or submits outside a browser.
      const network =
        req.headers.get('cf-connecting-ip') ||
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        'unknown';
      const senderHash = await sha256(
        `${required('RATE_LIMIT_SALT')}:${network}`,
      );
      const { error } = await client.rpc('reserve_vega_clip', {
        p_clip: data,
        p_id: id,
        p_receipt_hash: await sha256(receipt),
        p_sender_hash: senderHash,
      });
      if (error) {
        if (error.code === '23505')
          throw new RequestError(
            'Esse link já foi enviado. Obrigada pela indicação!',
          );
        if (error.code === 'P0001') throw new RequestError(error.message, 429);
        throw error;
      }
      if (data.source_kind === 'link') return respond({ id });
      const path = `originals/${id}.mp4`;
      const signed = await client.storage
        .from('clips')
        .createSignedUploadUrl(path, { upsert: false });
      if (signed.error) throw signed.error;
      return respond({ id, receipt, path, token: signed.data.token });
    }
    if (action === 'finalize') {
      const id = uuid(payload.id);
      if (typeof payload.receipt !== 'string' || payload.receipt.length > 100)
        throw new RequestError('Comprovante inválido.', 403);
      const result = await client
        .from('clips')
        .select('*')
        .eq('id', id)
        .eq('receipt_hash', await sha256(payload.receipt))
        .maybeSingle();
      if (result.error) throw result.error;
      const clip = result.data;
      if (!clip || !clip.object_path)
        throw new RequestError('Envio não encontrado.', 404);
      if (clip.upload_state === 'ready') return respond({ id, ready: true });
      if (Date.now() - new Date(clip.created_at).getTime() > 3 * 60 * 60 * 1000)
        throw new RequestError(
          'O prazo do upload expirou. Envie novamente.',
          410,
        );
      const info = await client.storage.from('clips').info(clip.object_path);
      if (info.error || !info.data)
        throw new RequestError('O arquivo ainda não chegou. Tente novamente.');
      const actualSize = Number(info.data.size);
      if (
        !Number.isInteger(actualSize) ||
        actualSize < 12 ||
        actualSize > MAX_BYTES ||
        actualSize !== clip.byte_size
      )
        throw new RequestError('O arquivo recebido não corresponde ao envio.');
      const signed = await client.storage
        .from('clips')
        .createSignedUrl(clip.object_path, 30);
      if (signed.error) throw signed.error;
      const content = await fetch(signed.data.signedUrl, {
        headers: { Range: 'bytes=0-11' },
      });
      if (!content.ok || !content.body)
        throw new RequestError('Não foi possível conferir o vídeo.');
      const reader = content.body.getReader();
      let head = new Uint8Array();
      try {
        while (head.length < 12) {
          const { done, value } = await reader.read();
          if (done) break;
          const next = new Uint8Array(Math.min(12, head.length + value.length));
          next.set(head);
          next.set(value.slice(0, 12 - head.length), head.length);
          head = next;
        }
      } finally {
        await reader.cancel();
      }
      if (String.fromCharCode(...head.slice(4, 8)) !== 'ftyp')
        throw new RequestError('O arquivo não é um MP4 válido.');
      const saved = await client
        .from('clips')
        .update({
          upload_state: 'ready',
          byte_size: actualSize,
          reserved_bytes: actualSize,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('upload_state', 'pending');
      if (saved.error) throw saved.error;
      return respond({ id, ready: true });
    }
    await requireAdmin(req);
    if (action === 'update') {
      const id = uuid(payload.id);
      const result = await client
        .from('clips')
        .select('*')
        .eq('id', id)
        .eq('upload_state', 'ready')
        .single();
      if (result.error) throw new RequestError('Clipe não encontrado.', 404);
      if (
        typeof payload.notes !== 'string' ||
        payload.notes.length > 2000 ||
        typeof payload.episode !== 'string' ||
        payload.episode.length > 100
      )
        throw new RequestError('Anotação ou edição inválida.');
      if (!['pending', 'authorized'].includes(payload.rights_status))
        throw new RequestError('Autorização inválida.');
      assertTransition(
        { rights_status: payload.rights_status },
        payload.status as Status,
      );
      const update = {
        notes: payload.notes,
        episode: payload.episode,
        rights_status: payload.rights_status,
        status: payload.status,
        updated_at: new Date().toISOString(),
        delete_after:
          payload.status === 'rejected'
            ? result.data.delete_after ||
              new Date(Date.now() + 14 * 86400000).toISOString()
            : null,
      };
      const saved = await client
        .from('clips')
        .update(update)
        .eq('id', id)
        .eq('cleanup_pending', false)
        .select('*')
        .single();
      if (saved.error)
        throw new RequestError(
          'O clipe não pôde ser alterado. Atualize o painel; o arquivo pode estar em limpeza.',
          409,
        );
      return respond({ clip: saved.data });
    }
    if (action === 'media') {
      const { data, error } = await client
        .from('clips')
        .select('object_path,file_name')
        .eq('id', uuid(payload.id))
        .eq('upload_state', 'ready')
        .single();
      if (error || !data.object_path)
        throw new RequestError('O original não está disponível.', 404);
      const signed = await client.storage
        .from('clips')
        .createSignedUrl(
          data.object_path,
          300,
          payload.download
            ? { download: data.file_name.replace(/[^\p{L}\p{N}._ -]/gu, '_') }
            : {},
        );
      if (signed.error) throw signed.error;
      return respond({ url: signed.data.signedUrl });
    }
    if (action === 'delete') {
      const id = uuid(payload.id);
      const claimed = await client
        .from('clips')
        .update({ cleanup_pending: true })
        .eq('id', id)
        .eq('upload_state', 'ready')
        .eq('cleanup_pending', false)
        .select('id,object_path')
        .maybeSingle();
      if (claimed.error || !claimed.data)
        throw new RequestError(
          'Clipe não encontrado ou já está sendo removido.',
          409,
        );
      if (claimed.data.object_path) {
        const storage = await client.storage
          .from('clips')
          .remove([claimed.data.object_path]);
        if (storage.error) {
          await client
            .from('clips')
            .update({ cleanup_pending: false })
            .eq('id', id);
          throw new RequestError(
            'Não foi possível apagar o arquivo. Tente novamente.',
            502,
          );
        }
      }
      const removed = await client
        .from('clips')
        .delete()
        .eq('id', id)
        .eq('cleanup_pending', true);
      if (removed.error) {
        await client
          .from('clips')
          .update({
            object_path: null,
            reserved_bytes: 0,
            byte_size: 0,
            cleanup_pending: false,
            file_deleted_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id);
        throw new RequestError(
          'O arquivo foi removido, mas o painel não atualizou. Tente apagar o clipe novamente.',
          409,
        );
      }
      return respond({ id, deleted: true });
    }
    throw new RequestError('Ação desconhecida.', 404);
  } catch (error) {
    if (error instanceof RequestError)
      return respond({ error: error.message }, error.status);
    // Domain validation errors are safe user-facing messages, not backend details.
    if (
      error instanceof Error &&
      !('code' in error) &&
      !error.message.startsWith('Missing server setting:')
    )
      return respond({ error: error.message }, 400);
    console.error(
      'Vega API failure',
      error instanceof Error ? error.name : 'backend_error',
    );
    return respond(
      { error: 'Não foi possível concluir agora. Tente novamente mais tarde.' },
      500,
    );
  }
});
