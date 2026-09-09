import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { blankSubmission } from '../lib/domain.ts';
test('migration PostgreSQL, RLS, autorização e cotas', async (t) => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`,
    );
    await db.exec(
      await readFile(
        new URL(
          '../supabase/migrations/202609090001_initial.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    const adminId = randomUUID();
    await db.query('insert into auth.users(id) values($1)', [adminId]);
    await db.query('insert into public.vega_admins values($1)', [adminId]);
    const valid = () => ({
      ...blankSubmission(),
      title: 'Teste de clipe',
      context: 'Momento de teste para o banco.',
      creator_name: 'Criador',
      submitter_name: 'Remetente',
      socials: [{ network: 'Twitch', url: 'https://www.twitch.tv/' }],
      acknowledged: true,
    });
    const reserve = async (value = valid(), sender: string = randomUUID()) =>
      db.query('select public.reserve_vega_clip($1::jsonb,$2::uuid,$3,$4)', [
        JSON.stringify(value),
        randomUUID(),
        'test-receipt',
        sender,
      ]);
    await t.test(
      'anônimo não lê clips, não grava e não reserva armazenamento diretamente',
      async () => {
        await db.exec('set role anon');
        await assert.rejects(
          db.query('select * from public.clips'),
          /permission denied/,
        );
        await assert.rejects(reserve(), /permission denied/);
        await assert.rejects(
          db.query('delete from public.clips'),
          /permission denied/,
        );
        await db.exec('reset role');
      },
    );
    await reserve();
    await t.test(
      'login comum não autoriza acesso ou promoção a administrador',
      async () => {
        await db.exec('set role authenticated');
        assert.equal(
          (await db.query('select * from public.clips')).rows.length,
          0,
        );
        await assert.rejects(
          db.query('insert into public.vega_admins values($1)', [randomUUID()]),
          /permission denied/,
        );
        await assert.rejects(
          db.query("update public.clips set status='used'"),
          /permission denied/,
        );
        await db.exec('reset role');
      },
    );
    await t.test(
      'administradora autorizada consegue ler, mas mudanças passam pelo backend',
      async () => {
        await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
          adminId,
        ]);
        await db.exec('set role authenticated');
        assert.equal(
          (await db.query('select * from public.clips')).rows.length,
          1,
        );
        await assert.rejects(reserve(), /permission denied/);
        await db.exec('reset role');
      },
    );
    await t.test('o próprio banco impede seleção sem autorização', async () => {
      await assert.rejects(
        db.query("update public.clips set status='selected'"),
        /check constraint/,
      );
    });
    await t.test('bucket privado com limite de 50 MB e MP4', async () => {
      const { rows } = await db.query<{
        public: boolean;
        file_size_limit: number;
        allowed_mime_types: string[];
      }>('select * from storage.buckets');
      assert.equal(rows[0].public, false);
      assert.equal(Number(rows[0].file_size_limit), 50000000);
      assert.deepEqual(rows[0].allowed_mime_types, ['video/mp4']);
    });
    await t.test(
      'reserva o máximo mesmo se o cliente declarar um arquivo pequeno',
      async () => {
        await db.exec(
          'delete from public.clips;update public.vega_limits set max_reserved_bytes=50000000',
        );
        const file = {
          ...valid(),
          source_kind: 'file' as const,
          file_name: 'a.mp4',
          byte_size: 1000,
          rights_status: 'authorized' as const,
        };
        await reserve(file);
        await assert.rejects(reserve(file), /espaço/);
        assert.equal(
          Number(
            (
              await db.query<{ total: number }>(
                'select sum(reserved_bytes) as total from public.clips',
              )
            ).rows[0].total,
          ),
          50000000,
        );
        await reserve(valid());
      },
    );
    await t.test(
      'limite diário funciona para links e não depende do navegador',
      async () => {
        await db.exec(
          'delete from public.clips;update public.vega_limits set max_submissions_daily=2',
        );
        await reserve();
        await reserve();
        await assert.rejects(reserve(), /caixa de hoje/);
      },
    );
    await t.test(
      'limite por rede e duplicação são aplicados no banco',
      async () => {
        await db.exec(
          'delete from public.clips;update public.vega_limits set max_submissions_daily=200,max_per_sender_daily=1',
        );
        await reserve(valid(), 'same-sender');
        await assert.rejects(
          reserve(valid(), 'same-sender'),
          /Limite de envios/,
        );
        const link = {
          ...valid(),
          source_url: 'https://www.youtube.com/watch?v=DREU8HVI_II',
        };
        await reserve(link);
        await assert.rejects(reserve(link), /duplicate key/);
      },
    );
  } finally {
    await db.close();
  }
});
