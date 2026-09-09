import { blankSubmission, type Clip } from './domain';
export function demoClips(): Clip[] {
  const items = [
    [
      'O sleep que salvou a partida',
      'lunaOW',
      'Jogada',
      'new',
      'A Ana acertou o sleep no último segundo. A reação da call vem logo depois.',
    ],
    [
      'Era só atravessar a ponte…',
      'noxplays',
      'Engraçado',
      'new',
      'O time inteiro foi junto. Não sobrou ninguém pra contar a história.',
    ],
    [
      'A call depois desse clutch',
      'mikaGG',
      'Reação',
      'maybe',
      'O silêncio virou gritaria. O momento começa aos 12 segundos.',
    ],
    [
      'Reinhardt resolveu voar',
      'caioOW',
      'Inesperado',
      'selected',
      'Um encontro completamente inesperado no meio da partida.',
    ],
    [
      'Ninguém acreditou nessa ult',
      'solzinha',
      'Jogada',
      'used',
      'O combo encaixou e todo mundo comemorou na call.',
    ],
  ] as const;
  return items.map(([title, creator_name, category, status, context], i) => ({
    ...blankSubmission(),
    id: `exemplo-${i + 1}`,
    title,
    creator_name: `${creator_name} · exemplo`,
    category,
    status,
    context,
    submitter_name: 'Comunidade · exemplo',
    socials: [{ network: 'Twitch', url: 'https://www.twitch.tv/' }],
    duration_seconds: 25 + i * 7,
    highlight_seconds: 12,
    rights_status: i === 1 ? 'pending' : 'authorized',
    created_at: new Date(Date.now() - i * 86400000).toISOString(),
    episode: i > 2 ? 'Próximo compilado' : '',
    notes: '',
    object_path: null,
    upload_state: 'ready',
    acknowledged: true,
  }));
}
