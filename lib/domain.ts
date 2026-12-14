export const MAX_BYTES = 50_000_000;
export const MAX_SECONDS = 120;
export const CATEGORIES = [
  'Jogada',
  'Reação',
  'Engraçado',
  'Inesperado',
] as const;
export const STATUSES = {
  new: 'Novos',
  maybe: 'Talvez',
  selected: 'Selecionados',
  used: 'Já usados',
  rejected: 'Recusados',
} as const;
export type Status = keyof typeof STATUSES;
export type Social = { network: string; url: string };
export type Submission = {
  title: string;
  context: string;
  category: string;
  source_kind: 'link' | 'file';
  source_url: string;
  creator_name: string;
  submitter_name: string;
  submitter_contact: string;
  socials: Social[];
  duration_seconds: number;
  highlight_seconds: number;
  rights_status: 'authorized' | 'pending';
  acknowledged: boolean;
  file_name: string;
  byte_size: number;
};
export type Clip = Submission & {
  id: string;
  created_at: string;
  status: Status;
  notes: string;
  episode: string;
  object_path: string | null;
  upload_state: 'pending' | 'ready';
  demo_media_url?: string;
};
export const blankSubmission = (): Submission => ({
  title: '',
  context: '',
  category: 'Jogada',
  source_kind: 'link',
  source_url: '',
  creator_name: '',
  submitter_name: '',
  submitter_contact: '',
  socials: [{ network: 'Twitch', url: '' }],
  duration_seconds: 30,
  highlight_seconds: 0,
  rights_status: 'pending',
  acknowledged: false,
  file_name: '',
  byte_size: 0,
});

export function safeUrl(value: string): string {
  if (typeof value !== 'string' || value.length > 500)
    throw new Error('Informe um link válido, com até 500 caracteres.');
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Cole o link completo, começando com https://.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new Error('Use um link https:// válido, sem senha ou porta.');
  return url.href;
}
export function clipLink(value: string): {
  url: string;
  platform: string;
  embed?: string;
} {
  const u = new URL(safeUrl(value));
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const id =
    host === 'youtu.be'
      ? u.pathname.split('/')[1]
      : host === 'youtube.com' || host === 'm.youtube.com'
        ? u.pathname === '/watch'
          ? u.searchParams.get('v')
          : /^\/(shorts|live)\/([\w-]+)/.exec(u.pathname)?.[2]
        : null;
  if (id && /^[\w-]{11}$/.test(id))
    return {
      url: `https://www.youtube.com/watch?v=${id}`,
      platform: 'YouTube',
      embed: `https://www.youtube-nocookie.com/embed/${id}`,
    };
  if (host === 'clips.twitch.tv' && /^\/[\w-]+\/?$/.test(u.pathname))
    return {
      url: `https://clips.twitch.tv/${u.pathname.split('/')[1]}`,
      platform: 'Twitch',
    };
  if (host === 'twitch.tv' && /^\/[\w]+\/clip\/[\w-]+\/?$/.test(u.pathname))
    return {
      url: `https://www.twitch.tv${u.pathname.replace(/\/$/, '')}`,
      platform: 'Twitch',
    };
  const kick = /^\/([\w-]+)\/clips\/(clip_[\w-]+)\/?$/i.exec(u.pathname);
  if (host === 'kick.com' && kick)
    return {
      url: `https://kick.com/${kick[1]}/clips/${kick[2]}`,
      platform: 'Kick',
    };
  if (host === 'instagram.com' && /^\/(reel|p|tv)\/[\w-]+\/?$/.test(u.pathname))
    return {
      url: `https://www.instagram.com${u.pathname.replace(/\/$/, '')}/`,
      platform: 'Instagram',
    };
  if (
    (host === 'tiktok.com' && /^\/@[^/]+\/video\/\d+\/?$/.test(u.pathname)) ||
    (['vm.tiktok.com', 'vt.tiktok.com'].includes(host) &&
      /^\/[\w-]+\/?$/.test(u.pathname))
  )
    return { url: `https://${host}${u.pathname}`, platform: 'TikTok' };
  throw new Error(
    'Use um link de clipe da Twitch ou Kick, ou de vídeo do YouTube, TikTok ou Instagram.',
  );
}
export function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
export function validateSubmission(value: unknown, full = true): Submission {
  if (!value || typeof value !== 'object') throw new Error('Envio inválido.');
  const d = value as Submission;
  const text = (
    key: keyof Submission,
    min: number,
    max: number,
    label: string,
  ) => {
    if (
      typeof d[key] !== 'string' ||
      (d[key] as string).trim().length < min ||
      (d[key] as string).length > max
    )
      throw new Error(`${label}: use de ${min} a ${max} caracteres.`);
    return (d[key] as string).trim();
  };
  const title = text('title', 3, 100, 'Título');
  const context = text('context', 5, 1000, 'Contexto');
  if (!CATEGORIES.includes(d.category as (typeof CATEGORIES)[number]))
    throw new Error('Escolha o tipo do momento.');
  if (
    !Number.isFinite(d.duration_seconds) ||
    d.duration_seconds < 1 ||
    d.duration_seconds > MAX_SECONDS
  )
    throw new Error('O clipe precisa ter entre 1 segundo e 2 minutos.');
  if (
    !Number.isFinite(d.highlight_seconds) ||
    d.highlight_seconds < 0 ||
    d.highlight_seconds >= d.duration_seconds
  )
    throw new Error('O melhor momento deve estar dentro da duração do clipe.');
  if (d.source_kind !== 'link' && d.source_kind !== 'file')
    throw new Error('Escolha link ou arquivo.');
  let source_url = '';
  if (d.source_kind === 'link') source_url = clipLink(d.source_url).url;
  else if (
    !Number.isInteger(d.byte_size) ||
    d.byte_size <= 0 ||
    d.byte_size > MAX_BYTES ||
    typeof d.file_name !== 'string' ||
    d.file_name.length > 200 ||
    !/\.mp4$/i.test(d.file_name)
  )
    throw new Error('Escolha um vídeo MP4 de até 50 MB.');
  if (!full) return { ...d, title, context, source_url };
  const creator_name = text('creator_name', 2, 60, 'Nome do criador');
  const submitter_name = text('submitter_name', 2, 60, 'Seu nome');
  const submitter_contact = text('submitter_contact', 0, 120, 'Contato');
  if (!['authorized', 'pending'].includes(d.rights_status))
    throw new Error('Informe a situação da autorização.');
  if (d.source_kind === 'file' && d.rights_status !== 'authorized')
    throw new Error(
      'Envie um arquivo apenas se ele for seu ou se tiver autorização do criador.',
    );
  if (d.acknowledged !== true)
    throw new Error('Confirme as condições de envio.');
  if (!Array.isArray(d.socials) || d.socials.length < 1 || d.socials.length > 6)
    throw new Error('Adicione de 1 a 6 redes do criador.');
  const socials = d.socials.map((s) => {
    if (
      !s ||
      typeof s.network !== 'string' ||
      ![
        'Twitch',
        'YouTube',
        'TikTok',
        'Instagram',
        'X',
        'Kick',
        'Outra',
      ].includes(s.network)
    )
      throw new Error('Escolha uma rede válida.');
    return { network: s.network, url: safeUrl(s.url) };
  });
  return {
    title,
    context,
    category: d.category,
    source_kind: d.source_kind,
    source_url,
    creator_name,
    submitter_name,
    submitter_contact,
    socials,
    duration_seconds: d.duration_seconds,
    highlight_seconds: d.highlight_seconds,
    rights_status: d.rights_status,
    acknowledged: true,
    file_name: d.source_kind === 'file' ? d.file_name : '',
    byte_size: d.source_kind === 'file' ? d.byte_size : 0,
  };
}
export function assertTransition(
  clip: Pick<Clip, 'rights_status'>,
  status: Status,
) {
  if (!Object.hasOwn(STATUSES, status)) throw new Error('Status inválido.');
  if (
    ['selected', 'used'].includes(status) &&
    clip.rights_status !== 'authorized'
  )
    throw new Error(
      'Confirme a autorização do criador antes de selecionar ou usar o clipe.',
    );
}
export function creditText(clip: Pick<Clip, 'creator_name' | 'socials'>) {
  return [
    clip.creator_name,
    ...clip.socials.map((s) => `${s.network}: ${s.url}`),
  ].join('\n');
}
