import { createClient } from '@supabase/supabase-js';
import type { Submission, Clip, Status } from './domain';
const url = import.meta.env.VITE_SUPABASE_URL || '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
export const configured = Boolean(url && key && turnstileSiteKey);
export const demo =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (import.meta.env.DEV && !configured);
export const supabase = url && key && !demo ? createClient(url, key) : null;
export async function api(action: string, payload: unknown, auth = false) {
  if (!supabase)
    throw new Error('O recebimento de clipes ainda não foi ativado.');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: key,
  };
  if (auth) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('Entre novamente no painel.');
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  const response = await fetch(`${url}/functions/v1/vega-api`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, payload }),
  });
  const data = await response.json().catch(() => ({
    error: 'Não foi possível ler a resposta. Tente novamente.',
  }));
  if (!response.ok)
    throw new Error(
      data.error || 'Não foi possível concluir. Tente novamente.',
    );
  return data;
}
export async function sendSubmission(
  data: Submission,
  file: File | null,
  token: string,
  setProgress: (text: string) => void,
) {
  setProgress('Preparando o envio…');
  const result = await api('submit', { ...data, turnstile_token: token });
  if (data.source_kind === 'file' && file) {
    setProgress('Enviando o arquivo original…');
    const { error } = await supabase!.storage
      .from('clips')
      .uploadToSignedUrl(result.path, result.token, file, {
        contentType: 'video/mp4',
      });
    if (error)
      throw new Error(
        'O upload não terminou. Verifique sua conexão e tente novamente.',
      );
    setProgress('Conferindo o arquivo…');
    await api('finalize', { id: result.id, receipt: result.receipt });
  }
  return result.id as string;
}
export async function getClips(): Promise<Clip[]> {
  const { data, error } = await supabase!
    .from('clips')
    .select('*')
    .eq('upload_state', 'ready')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error('Não foi possível carregar os clipes.');
  return data as Clip[];
}
export async function updateClip(
  id: string,
  patch: {
    status?: Status;
    notes?: string;
    episode?: string;
    rights_status?: string;
  },
): Promise<Clip> {
  return (await api('update', { id, ...patch }, true)).clip;
}
export async function mediaUrl(id: string, download = false): Promise<string> {
  return (await api('media', { id, download }, true)).url;
}
export async function deleteClip(id: string): Promise<void> {
  await api('delete', { id }, true);
}
