import { useState, useEffect, useRef, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  Link2,
  Upload,
  ShieldCheck,
  Plus,
  X,
  Check,
  CheckCircle2,
  FileVideo,
  LoaderCircle,
} from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { VegaSelect } from './vega-select';
import { Turnstile } from './turnstile';
import {
  blankSubmission,
  validateSubmission,
  MAX_BYTES,
  MAX_SECONDS,
  CATEGORIES,
  formatTime,
  type Clip,
  type Submission,
} from '@/lib/domain';
import {
  demo,
  configured,
  turnstileSiteKey,
  sendSubmission,
} from '@/lib/backend';
import { registerDraftTool } from '@/lib/webmcp';

async function inspectVideo(file: File): Promise<number> {
  if (!/\.mp4$/i.test(file.name) || file.size > MAX_BYTES || file.size === 0)
    throw new Error('Escolha um vídeo MP4 de até 50 MB.');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (String.fromCharCode(...head.slice(4, 8)) !== 'ftyp')
    throw new Error('Esse arquivo não parece ser um MP4 válido.');
  return new Promise((resolve, reject) => {
    const element = document.createElement('video');
    const url = URL.createObjectURL(file);
    const finish = (duration?: number) => {
      clearTimeout(timeout);
      element.removeAttribute('src');
      element.load();
      URL.revokeObjectURL(url);
      if (duration) resolve(duration);
      else
        reject(
          new Error(
            'Não consegui ler esse vídeo. Tente um MP4 compatível com seu navegador.',
          ),
        );
    };
    const timeout = setTimeout(() => finish(), 15000);
    element.preload = 'metadata';
    element.onloadedmetadata = () =>
      finish(Number.isFinite(element.duration) ? element.duration : undefined);
    element.onerror = () => finish();
    element.src = url;
  });
}

export function SubmissionForm({
  onDemoClip,
}: {
  onDemoClip: (clip: Clip) => void;
}) {
  const [data, setData] = useState<Submission>(blankSubmission);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [receipt, setReceipt] = useState('');
  const [token, setToken] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileGeneration = useRef(0);
  const patch = (value: Partial<Submission>) =>
    setData((d) => ({ ...d, ...value }));
  useEffect(
    () =>
      registerDraftTool((d) => {
        setData(d);
        setStep(1);
        setReceipt('');
        setError('');
      }),
    [],
  );
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function chooseFile(next: File | undefined) {
    if (!next) return;
    const generation = ++fileGeneration.current;
    setError('');
    setBusy(true);
    setProgress('Conferindo o vídeo…');
    try {
      const duration = await inspectVideo(next);
      if (generation !== fileGeneration.current) return;
      if (duration > MAX_SECONDS + 0.05)
        throw new Error(
          'Esse clipe passou de 2 minutos. Recorte o momento antes de enviar.',
        );
      setFile(next);
      patch({
        file_name: next.name,
        byte_size: next.size,
        duration_seconds: Math.min(duration, MAX_SECONDS),
        highlight_seconds: 0,
      });
    } catch (e) {
      if (generation === fileGeneration.current) {
        setFile(null);
        patch({ file_name: '', byte_size: 0 });
        setError((e as Error).message);
      }
    } finally {
      if (generation === fileGeneration.current) {
        setBusy(false);
        setProgress('');
      }
    }
  }
  function clearFile() {
    fileGeneration.current++;
    setFile(null);
    patch({ file_name: '', byte_size: 0 });
    if (fileRef.current) fileRef.current.value = '';
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    try {
      const valid = validateSubmission(data, step === 2);
      if (step === 1) {
        setStep(2);
        requestAnimationFrame(() => titleRef.current?.focus());
        return;
      }
      if (!demo && !configured)
        throw new Error('O recebimento de clipes ainda não foi ativado.');
      setBusy(true);
      if (demo) {
        const id = crypto.randomUUID();
        const demoUrl = file ? URL.createObjectURL(file) : undefined;
        onDemoClip({
          ...valid,
          id,
          status: 'new',
          notes: '',
          episode: '',
          created_at: new Date().toISOString(),
          object_path: null,
          upload_state: 'ready',
          demo_media_url: demoUrl,
        });
        setReceipt(id);
      } else {
        if (!token) throw new Error('Conclua a verificação antes de enviar.');
        setReceipt(await sendSubmission(valid, file, token, setProgress));
      }
    } catch (e) {
      setError((e as Error).message);
      setToken('');
      setCaptchaKey((k) => k + 1);
    } finally {
      setBusy(false);
      setProgress('');
    }
  }
  if (receipt)
    return (
      <section className="submission-card success-card">
        <span className="success-icon">
          <CheckCircle2 size={42} />
        </span>
        <div className="eyebrow">
          {demo ? 'TESTE CONCLUÍDO' : 'CHEGOU POR AQUI'}
        </div>
        <h2>{demo ? 'Tá na caixa de entrada de teste!' : 'Clipe recebido!'}</h2>
        <p>
          {demo
            ? 'Você pode abrir o painel e testar a seleção desse clipe. Os dados somem ao atualizar a página.'
            : 'A Vega vai conferir o momento. Se entrar no compilado, os créditos do criador vão junto.'}
        </p>
        <div className="receipt">
          <span>Seu envio</span>
          <strong>{data.title}</strong>
          <small>Protocolo: {receipt.slice(0, 8).toUpperCase()}</small>
        </div>
        {demo && (
          <a href="#/painel" className="primary-button">
            Ver no painel de demonstração <ArrowRight size={18} />
          </a>
        )}
        <button
          className="text-button"
          onClick={() => {
            setReceipt('');
            setData(blankSubmission());
            setFile(null);
            setStep(1);
            setToken('');
          }}
        >
          Enviar outro clipe
        </button>
        <p className="form-footnote">
          {demo
            ? 'Nenhum arquivo ou dado foi enviado para a Vega.'
            : 'Enviar não garante participação no vídeo.'}
        </p>
      </section>
    );
  return (
    <section className="submission-card" aria-labelledby="form-title">
      <div className="card-heading">
        <div>
          <div className="eyebrow">BORA COLOCAR ESSE CLIPE NO RADAR</div>
          <h2 id="form-title" ref={titleRef} tabIndex={-1}>
            {step === 1 ? 'Manda seu clipe' : 'Quem fez acontecer?'}
          </h2>
        </div>
        <span className="step-count">
          0{step}
          <span> / 02</span>
        </span>
      </div>
      <div className="steps">
        <span className={step === 1 ? 'current' : 'done'}>
          <b>{step === 2 ? '✓' : '01'}</b> O clipe
        </span>
        <span className={step === 2 ? 'current' : ''}>
          <b>02</b> Os créditos
        </span>
      </div>
      <form onSubmit={submit}>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        {step === 1 ? (
          <>
            <label className="field-label">Como você quer enviar?</label>
            <Tabs
              value={data.source_kind}
              onValueChange={(v) => {
                if (!busy) {
                  patch({ source_kind: v as 'link' | 'file' });
                  setError('');
                }
              }}
            >
              <TabsList className="source-tabs">
                <TabsTrigger value="link" disabled={busy}>
                  <Link2 /> Link do clipe
                </TabsTrigger>
                <TabsTrigger value="file" disabled={busy}>
                  <Upload /> Arquivo original
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {data.source_kind === 'link' ? (
              <div className="field">
                <label htmlFor="clip-url">
                  Link do clipe <span>*</span>
                </label>
                <input
                  id="clip-url"
                  type="url"
                  required
                  value={data.source_url}
                  onChange={(e) => patch({ source_url: e.target.value })}
                  placeholder="Cole aqui o link daquele momento"
                  maxLength={500}
                />
                <small>
                  Twitch, Kick, YouTube, TikTok ou Instagram. O link mantém a
                  qualidade da plataforma de origem.
                </small>
              </div>
            ) : (
              <div className="file-field">
                <input
                  ref={fileRef}
                  className="sr-only"
                  id="clip-file"
                  type="file"
                  accept="video/mp4,.mp4"
                  disabled={busy}
                  onChange={(e) => void chooseFile(e.target.files?.[0])}
                />
                {file ? (
                  <>
                    <div className="file-selected">
                      <FileVideo size={23} />
                      <div>
                        <strong>{file.name}</strong>
                        <small>
                          {(file.size / 1_000_000).toFixed(1)} MB ·{' '}
                          {formatTime(data.duration_seconds)}
                        </small>
                      </div>
                      <button
                        aria-label="Remover arquivo"
                        type="button"
                        onClick={clearFile}
                      >
                        <X size={17} />
                      </button>
                    </div>
                    <video
                      className="local-preview"
                      src={preview}
                      controls
                      preload="metadata"
                    />
                  </>
                ) : (
                  <label
                    htmlFor="clip-file"
                    className={`dropzone ${dragging ? 'is-dragging' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      if (!busy) void chooseFile(e.dataTransfer.files[0]);
                    }}
                  >
                    <Upload size={27} />
                    <strong>
                      {busy ? 'Conferindo o vídeo…' : 'Arrasta o clipe pra cá'}
                    </strong>
                    <span>
                      ou <b>escolhe um arquivo</b>
                    </span>
                    <small>MP4 · até 50 MB · até 2 minutos</small>
                  </label>
                )}
                <p className="field-help">
                  O original vai sem recompressão. Se passar de 50 MB, envie um
                  link.
                </p>
              </div>
            )}
            <div className="field">
              <label htmlFor="clip-title">
                Dá um nome pra esse momento <span>*</span>
              </label>
              <input
                id="clip-title"
                required
                minLength={3}
                maxLength={100}
                value={data.title}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Ex.: o sleep da Ana que salvou a partida"
              />
            </div>
            <div className="field">
              <label htmlFor="clip-context">
                O que acontece no clipe? <span>*</span>
              </label>
              <textarea
                id="clip-context"
                required
                minLength={5}
                maxLength={1000}
                value={data.context}
                onChange={(e) => patch({ context: e.target.value })}
                placeholder="Conta rapidinho por que a Vega precisa ver isso…"
                rows={3}
              />
            </div>
            <div className="compact-fields">
              <div className="field">
                <label htmlFor="category">Tipo de momento</label>
                <VegaSelect
                  id="category"
                  label="Tipo de momento"
                  value={data.category}
                  onChange={(category) => patch({ category })}
                  options={[...CATEGORIES]}
                />
              </div>
              <div className="field">
                <label htmlFor="duration">Duração (s)</label>
                <input
                  id="duration"
                  type="number"
                  min={1}
                  max={120}
                  step="any"
                  required
                  readOnly={data.source_kind === 'file'}
                  value={data.duration_seconds}
                  onChange={(e) =>
                    patch({ duration_seconds: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="highlight">Melhor segundo</label>
                <input
                  id="highlight"
                  type="number"
                  min={0}
                  max={119}
                  required
                  value={data.highlight_seconds}
                  onChange={(e) =>
                    patch({ highlight_seconds: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="form-hint">
              <ShieldCheck size={18} />
              <span>
                Vale ação, reação ou os dois juntos. Manda o contexto que faz o
                momento funcionar.
              </span>
            </div>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? progress : 'Continuar para os créditos'}{' '}
              <ArrowRight size={19} />
            </button>
            <p className="form-footnote">
              Não precisa criar conta para mandar um clipe.
            </p>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="creator-name">
                Nome do criador que aparece <span>*</span>
              </label>
              <input
                id="creator-name"
                value={data.creator_name}
                onChange={(e) => patch({ creator_name: e.target.value })}
                required
                minLength={2}
                maxLength={60}
                placeholder="O nome que vai nos créditos"
              />
            </div>
            <div className="field">
              <label>
                Redes do criador <span>*</span>
              </label>
              <small className="before-help">
                Cole os links completos. A primeira é a rede principal.
              </small>
              {data.socials.map((social, index) => (
                <div className="social-row" key={index}>
                  <VegaSelect
                    label={`Rede ${index + 1}`}
                    value={social.network}
                    onChange={(network) =>
                      patch({
                        socials: data.socials.map((s, i) =>
                          i === index ? { ...s, network } : s,
                        ),
                      })
                    }
                    options={[
                      'Twitch',
                      'YouTube',
                      'TikTok',
                      'Instagram',
                      'X',
                      'Kick',
                      'Outra',
                    ]}
                  />
                  <input
                    aria-label={`Link da rede ${index + 1}`}
                    type="url"
                    required
                    maxLength={500}
                    value={social.url}
                    onChange={(e) =>
                      patch({
                        socials: data.socials.map((s, i) =>
                          i === index ? { ...s, url: e.target.value } : s,
                        ),
                      })
                    }
                    placeholder="https://…"
                  />
                  {index > 0 && (
                    <button
                      className="icon-button"
                      aria-label={`Remover rede ${index + 1}`}
                      type="button"
                      onClick={() =>
                        patch({
                          socials: data.socials.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
              {data.socials.length < 6 && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() =>
                    patch({
                      socials: [
                        ...data.socials,
                        { network: 'YouTube', url: '' },
                      ],
                    })
                  }
                >
                  <Plus size={16} /> Adicionar outra rede
                </button>
              )}
            </div>
            <div className="field">
              <label htmlFor="sender-name">
                E quem está mandando? <span>*</span>
              </label>
              <input
                id="sender-name"
                value={data.submitter_name}
                onChange={(e) => patch({ submitter_name: e.target.value })}
                minLength={2}
                maxLength={60}
                required
                placeholder="Seu nick ou nome"
              />
              <small>Pode ser você mesmo ou alguém da comunidade.</small>
            </div>
            <div className="field">
              <label htmlFor="sender-contact">
                Discord ou e-mail <span className="optional">opcional</span>
              </label>
              <input
                id="sender-contact"
                maxLength={120}
                value={data.submitter_contact}
                onChange={(e) => patch({ submitter_contact: e.target.value })}
                placeholder="Caso a Vega precise falar contigo"
              />
              <small>Esse contato fica só no painel privado.</small>
            </div>
            <label className="check-row">
              <Checkbox
                checked={data.rights_status === 'authorized'}
                onCheckedChange={(checked) =>
                  patch({ rights_status: checked ? 'authorized' : 'pending' })
                }
              />
              <span>
                Sou o criador ou tenho autorização dele para permitir a edição e
                publicação no VegaClips, com os créditos.
              </span>
            </label>
            {data.rights_status === 'pending' && (
              <p className="field-help">
                {data.source_kind === 'file'
                  ? 'Para enviar o arquivo, é necessário ter autorização. Você também pode indicar o link.'
                  : 'Você pode indicar o link. A autorização ficará pendente de conferência pela Vega.'}
              </p>
            )}
            <label className="check-row">
              <Checkbox
                checked={data.acknowledged}
                onCheckedChange={(acknowledged) => patch({ acknowledged })}
              />
              <span>
                Entendo que o envio passa por seleção, não garante participação
                e que o arquivo pode ser removido após a curadoria. Os dados
                serão usados para avaliar o clipe e dar os créditos.
              </span>
            </label>
            {!demo && configured && (
              <Turnstile
                key={captchaKey}
                siteKey={turnstileSiteKey}
                onToken={setToken}
              />
            )}
            {!demo && !configured && (
              <p className="error-message">
                O recebimento ainda não foi ativado. Volte em breve.
              </p>
            )}
            <button
              className="primary-button"
              type="submit"
              disabled={busy || (!demo && (!configured || !token))}
            >
              {busy ? (
                <>
                  <LoaderCircle size={18} className="spin" />
                  {progress || 'Enviando…'}
                </>
              ) : (
                <>
                  {demo ? 'Simular envio' : 'Enviar pra Vega'}{' '}
                  <Check size={19} />
                </>
              )}
            </button>
            <button
              className="text-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setStep(1);
                setError('');
              }}
            >
              <ArrowLeft size={16} /> Voltar para o clipe
            </button>
          </>
        )}
      </form>
    </section>
  );
}
