-- Apply to the NEW Supabase project dedicated to VegaClips.
begin;
create table public.vega_admins (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.vega_admins enable row level security;
revoke all on public.vega_admins from anon, authenticated;

create function public.is_vega_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.vega_admins where user_id=auth.uid()); $$;
revoke all on function public.is_vega_admin() from public, anon;
grant execute on function public.is_vega_admin() to authenticated, service_role;

create table public.vega_limits (
 id boolean primary key default true check(id),
 max_reserved_bytes bigint not null default 800000000 check(max_reserved_bytes>0),
 max_submissions_daily integer not null default 200,
 max_per_sender_daily integer not null default 5,
 accepting_submissions boolean not null default true
);
insert into public.vega_limits(id) values(true);
alter table public.vega_limits enable row level security;
revoke all on public.vega_limits from anon, authenticated;

create table public.clips (
 id uuid primary key,
 title text not null check(char_length(title) between 3 and 100),
 context text not null check(char_length(context) between 5 and 1000),
 category text not null check(category in ('Jogada','Reação','Engraçado','Inesperado')),
 source_kind text not null check(source_kind in ('link','file')),
 source_url text not null default '',
 creator_name text not null check(char_length(creator_name) between 2 and 60),
 submitter_name text not null check(char_length(submitter_name) between 2 and 60),
 submitter_contact text not null default '' check(char_length(submitter_contact)<=120),
 socials jsonb not null check(jsonb_typeof(socials)='array' and jsonb_array_length(socials) between 1 and 6),
 duration_seconds double precision not null check(duration_seconds between 1 and 120),
 highlight_seconds double precision not null check(highlight_seconds>=0 and highlight_seconds<duration_seconds),
 rights_status text not null default 'pending' check(rights_status in ('pending','authorized')),
 acknowledged boolean not null check(acknowledged),
 consent_version text not null default '2026-09-09',
 status text not null default 'new' check(status in ('new','maybe','selected','used','rejected')),
 notes text not null default '' check(char_length(notes)<=2000),
 episode text not null default '' check(char_length(episode)<=100),
 object_path text unique,
 file_name text not null default '',
 byte_size bigint not null default 0 check(byte_size between 0 and 50000000),
 reserved_bytes bigint not null default 0 check(reserved_bytes between 0 and 50000000),
 upload_state text not null check(upload_state in ('pending','ready')),
 receipt_hash text not null,
 sender_hash text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 delete_after timestamptz,
 file_deleted_at timestamptz,
 cleanup_pending boolean not null default false,
 check(status not in ('selected','used') or rights_status='authorized')
);
create index clips_created_at on public.clips(created_at desc);
create index clips_sender_created on public.clips(sender_hash,created_at);
create index clips_status on public.clips(status,created_at desc);
create unique index clips_source_unique on public.clips(source_url) where source_url<>'';
alter table public.clips enable row level security;
revoke all on public.clips from anon, authenticated;
grant select on public.clips to authenticated;
create policy admin_read_clips on public.clips for select to authenticated using(public.is_vega_admin());

-- Limits are checked under one transaction lock, including simultaneous uploads.
-- Reserve the FULL per-file maximum until verified, not the client-supplied size.
create function public.reserve_vega_clip(p_clip jsonb,p_id uuid,p_receipt_hash text,p_sender_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare lim public.vega_limits%rowtype; total_bytes bigint; amount bigint;
begin
 select * into lim from public.vega_limits where id=true for update;
 if p_clip->>'source_kind'='file' and p_clip->>'rights_status'<>'authorized' then raise exception 'O upload exige autorização do criador.'; end if;
 if not lim.accepting_submissions then raise exception 'Os envios estão pausados. Tente novamente mais tarde.'; end if;
 if (select count(*) from public.clips where created_at>=date_trunc('day',now()))>=lim.max_submissions_daily then raise exception 'A caixa de hoje está cheia. Volte amanhã.'; end if;
 if (select count(*) from public.clips where sender_hash=p_sender_hash and created_at>=date_trunc('day',now()))>=lim.max_per_sender_daily then raise exception 'Limite de envios do dia atingido. Volte amanhã.'; end if;
 amount:=case when p_clip->>'source_kind'='file' then 50000000 else 0 end;
 select coalesce(sum(reserved_bytes),0) into total_bytes from public.clips;
 if amount>0 and total_bytes+amount>lim.max_reserved_bytes then raise exception 'O espaço para arquivos está cheio. Você ainda pode enviar um link.'; end if;
 insert into public.clips(id,title,context,category,source_kind,source_url,creator_name,submitter_name,submitter_contact,socials,duration_seconds,highlight_seconds,rights_status,acknowledged,file_name,byte_size,reserved_bytes,object_path,upload_state,receipt_hash,sender_hash)
 values(p_id,p_clip->>'title',p_clip->>'context',p_clip->>'category',p_clip->>'source_kind',p_clip->>'source_url',p_clip->>'creator_name',p_clip->>'submitter_name',p_clip->>'submitter_contact',p_clip->'socials',(p_clip->>'duration_seconds')::double precision,(p_clip->>'highlight_seconds')::double precision,p_clip->>'rights_status',true,p_clip->>'file_name',(p_clip->>'byte_size')::bigint,amount,case when amount>0 then 'originals/'||p_id||'.mp4' else null end,case when amount>0 then 'pending' else 'ready' end,p_receipt_hash,p_sender_hash);
end; $$;
revoke all on function public.reserve_vega_clip(jsonb,uuid,text,text) from public, anon, authenticated;
grant execute on function public.reserve_vega_clip(jsonb,uuid,text,text) to service_role;
grant all on public.clips,public.vega_limits,public.vega_admins to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('clips','clips',false,50000000,array['video/mp4']);
-- No public upload/read policies. The function issues scoped signed URLs only.
commit;
