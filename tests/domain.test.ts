import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankSubmission,
  validateSubmission,
  clipLink,
  safeUrl,
  assertTransition,
  MAX_BYTES,
} from '../lib/domain.ts';
const good = () => ({
  ...blankSubmission(),
  title: 'Sleep da Ana',
  context: 'O sleep salvou o time no final.',
  source_url: 'https://www.youtube.com/watch?v=DREU8HVI_II&utm_source=discord',
  creator_name: 'Criador Teste',
  submitter_name: 'Pessoa Teste',
  socials: [{ network: 'YouTube', url: 'https://www.youtube.com/@VegaClipes' }],
  acknowledged: true,
});
test('normaliza links e remove rastreamento sem alterar o vídeo', () => {
  assert.equal(
    validateSubmission(good()).source_url,
    'https://www.youtube.com/watch?v=DREU8HVI_II',
  );
  assert.equal(
    clipLink('https://youtu.be/DREU8HVI_II?t=5').url,
    clipLink(good().source_url).url,
  );
});
test('rejeita URLs maliciosas e domínios parecidos', () => {
  for (const url of [
    'javascript:alert(1)',
    'https://youtube.com.evil.test/watch?v=DREU8HVI_II',
    'https://youtube.com@evil.test/watch?v=DREU8HVI_II',
    'http://youtube.com/watch?v=DREU8HVI_II',
    'https://youtube.com:8443/watch?v=DREU8HVI_II',
  ])
    assert.throws(() => clipLink(url));
  assert.throws(() => safeUrl('data:text/html,test'));
});
test('aceita Twitch, Kick, Instagram e TikTok, mas não perfis em vez de clipes', () => {
  assert.equal(
    clipLink('https://www.twitch.tv/test/clip/Abc-123').platform,
    'Twitch',
  );
  assert.equal(
    clipLink('https://clips.twitch.tv/Abc-123?tt_content=test').platform,
    'Twitch',
  );
  assert.equal(
    clipLink('https://www.instagram.com/reel/abc123/').platform,
    'Instagram',
  );
  assert.equal(
    clipLink('https://www.tiktok.com/@test/video/123456789').platform,
    'TikTok',
  );
  assert.deepEqual(
    clipLink(
      'https://kick.com/reune/clips/clip_01M9V35JTIF5PWM1HZMQD000PJ?share=true',
    ),
    {
      url: 'https://kick.com/reune/clips/clip_01M9V35JTIF5PWM1HZMQD000PJ',
      platform: 'Kick',
    },
  );
  assert.throws(() => clipLink('https://twitch.tv/test'));
  assert.throws(() => clipLink('https://kick.com/reune'));
  assert.throws(() => clipLink('https://kick.com/reune/videos/123'));
  assert.throws(() =>
    clipLink('https://kick.com.evil.test/reune/clips/clip_01M9V35J'),
  );
});
test('valida duração e melhor segundo, inclusive NaN e limites', () => {
  assert.doesNotThrow(() =>
    validateSubmission({
      ...good(),
      duration_seconds: 120,
      highlight_seconds: 119,
    }),
  );
  for (const duration of [0, 121, NaN, Infinity])
    assert.throws(() =>
      validateSubmission({ ...good(), duration_seconds: duration }),
    );
  assert.throws(() => validateSubmission({ ...good(), highlight_seconds: 30 }));
});
test('arquivo exige autorização e tem limite de tamanho independente da duração', () => {
  const file = {
    ...good(),
    source_kind: 'file' as const,
    file_name: 'clip.mp4',
    byte_size: MAX_BYTES,
  };
  assert.throws(() => validateSubmission(file), /autorização/);
  assert.doesNotThrow(() =>
    validateSubmission({ ...file, rights_status: 'authorized' }),
  );
  assert.throws(() =>
    validateSubmission({
      ...file,
      rights_status: 'authorized',
      byte_size: MAX_BYTES + 1,
    }),
  );
  assert.throws(() =>
    validateSubmission({
      ...file,
      rights_status: 'authorized',
      file_name: 'clip.exe',
    }),
  );
});
test('não confunde o remetente com o criador e exige concordância', () => {
  const valid = validateSubmission(good());
  assert.notEqual(valid.creator_name, valid.submitter_name);
  assert.equal(valid.rights_status, 'pending');
  assert.throws(() => validateSubmission({ ...good(), acknowledged: false }));
  assert.throws(() => validateSubmission({ ...good(), socials: [] }));
});
test('só permite selecionar e usar com autorização', () => {
  assert.throws(() =>
    assertTransition({ rights_status: 'pending' }, 'selected'),
  );
  assert.throws(() => assertTransition({ rights_status: 'pending' }, 'used'));
  assert.doesNotThrow(() =>
    assertTransition({ rights_status: 'pending' }, 'maybe'),
  );
  assert.doesNotThrow(() =>
    assertTransition({ rights_status: 'authorized' }, 'selected'),
  );
});
