import { useEffect, useState, useMemo } from 'react';
import {
  Search,
  Inbox,
  CheckCircle2,
  Users,
  ArrowUpRight,
  Play,
  Link2,
  Download,
  Copy,
  LogOut,
  RefreshCw,
  ArrowLeft,
  ShieldCheck,
  Clock,
  Film,
  X,
  LoaderCircle,
  Trash2,
} from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from '@/components/ui/sheet';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { VegaSelect } from './vega-select';
import {
  demo,
  supabase,
  getClips,
  updateClip,
  mediaUrl,
  deleteClip,
} from '@/lib/backend';
import {
  STATUSES,
  CATEGORIES,
  formatTime,
  creditText,
  assertTransition,
  clipLink,
  type Clip,
  type Status,
} from '@/lib/domain';

export default function AdminPanel({
  demoItems,
  onDemoUpdate,
  onDemoDelete,
}: {
  demoItems: Clip[];
  onDemoUpdate: (item: Clip) => void;
  onDemoDelete: (id: string) => void;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [allowed, setAllowed] = useState(demo);
  const [checking, setChecking] = useState(!demo);
  const [items, setItems] = useState<Clip[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('Todos os tipos');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Clip | null>(null);
  useEffect(() => {
    if (demo) return;
    if (!supabase) {
      setChecking(false);
      return;
    }
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setUserId(data.session?.user.id ?? null);
        setChecking(false);
      })
      .catch(() => {
        setError(
          'Não foi possível conferir seu acesso. Atualize a página para tentar novamente.',
        );
        setChecking(false);
      });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (demo || !supabase) return;
    let active = true;
    setAllowed(false);
    setItems([]);
    if (!userId) {
      setChecking(false);
      return;
    }
    setChecking(true);
    supabase.rpc('is_vega_admin').then(({ data, error }) => {
      if (!active) return;
      setAllowed(data === true && !error);
      if (error || !data)
        setError('Esta conta não tem acesso ao painel da Vega.');
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [userId]);
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setItems(await getClips());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (allowed && !demo) void refresh();
  }, [allowed]);
  const clips = demo ? demoItems : items;
  const filtered = useMemo(
    () =>
      clips.filter(
        (c) =>
          (status === 'all' || c.status === status) &&
          (category === 'Todos os tipos' || c.category === category) &&
          `${c.title} ${c.creator_name} ${c.episode}`
            .toLocaleLowerCase('pt-BR')
            .includes(query.toLocaleLowerCase('pt-BR')),
      ),
    [clips, status, category, query],
  );
  const chosen = clips.filter((c) => c.status === 'selected');
  const showNotice = (text: string) => {
    setNotice(text);
  };
  async function save(clip: Clip, patch: Partial<Clip>) {
    const next = { ...clip, ...patch };
    assertTransition(next, next.status);
    const saved = demo
      ? next
      : await updateClip(clip.id, {
          status: next.status,
          notes: next.notes,
          episode: next.episode,
          rights_status: next.rights_status,
        });
    if (demo) onDemoUpdate(saved);
    else setItems((list) => list.map((c) => (c.id === saved.id ? saved : c)));
    setSelected(saved);
    showNotice('Clipe atualizado.');
    return saved;
  }
  async function remove(clip: Clip) {
    if (demo) onDemoDelete(clip.id);
    else {
      await deleteClip(clip.id);
      setItems((list) => list.filter((item) => item.id !== clip.id));
    }
    setSelected(null);
    showNotice('Clipe apagado e espaço liberado.');
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showNotice('Créditos copiados.');
    } catch {
      setError(
        'Não consegui copiar automaticamente. Os créditos estão visíveis nos detalhes do clipe.',
      );
    }
  }
  if (checking)
    return (
      <div className="center-state">
        <LoaderCircle className="spin" />
        <p>Conferindo seu acesso…</p>
      </div>
    );
  if (!allowed)
    return (
      <main className="login-wrap">
        <section className="submission-card login-card">
          <div className="eyebrow">
            <ShieldCheck size={17} /> ACESSO PRIVADO
          </div>
          <h2>Área da Vega</h2>
          <p>Os próximos momentos da comunidade te esperam por aqui.</p>
          {error && (
            <p role="alert" className="error-message">
              {error}
            </p>
          )}
          {!supabase ? (
            <p className="form-hint">
              O painel ainda não foi conectado. A demonstração fica disponível
              na versão de teste.
            </p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!supabase) return;
                setLoading(true);
                setError('');
                const { error } = await supabase.auth.signInWithPassword({
                  email,
                  password,
                });
                setPassword('');
                if (error)
                  setError(
                    'Não foi possível entrar. Confira o e-mail e a senha.',
                  );
                setLoading(false);
              }}
            >
              <div className="field">
                <label htmlFor="login-email">E-mail</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="login-password">Senha</label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="primary-button"
              >
                {loading ? 'Entrando…' : 'Entrar no painel'}{' '}
                <ArrowUpRight size={18} />
              </button>
            </form>
          )}
          <a className="text-button" href="#/">
            <ArrowLeft size={15} /> Voltar para os envios
          </a>
        </section>
      </main>
    );
  return (
    <main className="admin-page">
      <div className="admin-heading">
        <div>
          <div className="eyebrow">BASTIDORES DO VEGACLIPS</div>
          <h1>
            Caixa de clipes<span>.</span>
          </h1>
          <p>O próximo compilado começa por aqui.</p>
        </div>
        <div className="admin-toolbar">
          <button
            className="secondary-button"
            onClick={() =>
              void copy(
                chosen.map((c) => `${c.title}\n${creditText(c)}`).join('\n\n'),
              )
            }
            disabled={!chosen.length}
          >
            <Copy size={16} /> Créditos dos selecionados
          </button>
          {!demo && (
            <>
              <button
                className="icon-button"
                disabled={loading}
                onClick={() => void refresh()}
                aria-label="Atualizar clipes"
              >
                <RefreshCw size={18} />
              </button>
              <button
                className="icon-button"
                onClick={() => {
                  setSelected(null);
                  void supabase?.auth.signOut();
                }}
                aria-label="Sair do painel"
              >
                <LogOut size={18} />
              </button>
            </>
          )}
        </div>
      </div>
      {demo && (
        <p className="demo-panel-note">
          Demonstração: nomes e situações de exemplo. Alterações e envios de
          teste ficam só nesta sessão.
        </p>
      )}
      <div className="admin-stats">
        <article>
          <Inbox />
          <div>
            <span>Esperando seu play</span>
            <strong>{clips.filter((c) => c.status === 'new').length}</strong>
          </div>
        </article>
        <article>
          <CheckCircle2 />
          <div>
            <span>Selecionados</span>
            <strong>
              {chosen.length}
              <small>
                {formatTime(
                  chosen.reduce((sum, c) => sum + c.duration_seconds, 0),
                )}{' '}
                de material
              </small>
            </strong>
          </div>
        </article>
        <article>
          <Users />
          <div>
            <span>Criadores nesta lista</span>
            <strong>
              {new Set(clips.map((c) => c.creator_name.toLowerCase())).size}
            </strong>
          </div>
        </article>
      </div>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button aria-label="Fechar aviso" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
      <section className="inbox">
        <div className="inbox-controls">
          <Tabs value={status} onValueChange={(v) => setStatus(String(v))}>
            <TabsList variant="line" className="status-tabs">
              <TabsTrigger value="all">
                Todos <small>{clips.length}</small>
              </TabsTrigger>
              {Object.entries(STATUSES).map(([key, label]) => (
                <TabsTrigger key={key} value={key}>
                  {label}{' '}
                  <small>{clips.filter((c) => c.status === key).length}</small>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="search-row">
            <label className="search-wrap">
              <Search size={18} />
              <input
                className="admin-search"
                type="search"
                placeholder="Buscar por clipe, criador ou edição"
                aria-label="Buscar clipes"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <VegaSelect
              label="Filtrar por tipo"
              value={category}
              onChange={setCategory}
              options={['Todos os tipos', ...CATEGORIES]}
            />
          </div>
        </div>
        {loading ? (
          <div className="center-state">
            <LoaderCircle className="spin" />
            <p>Buscando os clipes…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="center-state">
            <Inbox size={38} />
            <h3>
              {clips.length
                ? 'Nenhum clipe por aqui com esses filtros.'
                : 'Tudo pronto para o primeiro clipe.'}
            </h3>
            <p>
              {clips.length
                ? 'Tenta outro nome ou outra categoria.'
                : 'Divulgue o link de envio para a comunidade.'}
            </p>
            {clips.length > 0 && (
              <button
                className="text-button"
                onClick={() => {
                  setQuery('');
                  setCategory('Todos os tipos');
                  setStatus('all');
                }}
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="clip-list">
            {filtered.map((c) => (
              <button
                className="clip-row"
                key={c.id}
                onClick={() => {
                  setSelected(c);
                  setError('');
                }}
              >
                <div className={`clip-tile tile-${c.category}`}>
                  <Film size={27} />
                  <span>{formatTime(c.duration_seconds)}</span>
                </div>
                <div className="clip-main">
                  <div className="clip-meta">
                    <span>{c.category}</span>
                    <span>·</span>
                    <span>
                      {c.source_kind === 'file'
                        ? 'Arquivo original'
                        : c.source_url
                          ? clipLink(c.source_url).platform
                          : 'Exemplo'}
                    </span>
                  </div>
                  <h3>{c.title}</h3>
                  <p>
                    {c.creator_name}{' '}
                    <span>
                      ·{' '}
                      {new Date(c.created_at).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </p>
                </div>
                <div className="clip-status">
                  <span className={`status-badge badge-${c.status}`}>
                    {STATUSES[c.status]}
                  </span>
                  {c.rights_status === 'pending' && (
                    <small>Autorização pendente</small>
                  )}
                </div>
                <span className="row-arrow">
                  <ArrowUpRight size={20} />
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="inbox-footer">
          <span>
            {filtered.length} clipe{filtered.length !== 1 ? 's' : ''} nesta
            visualização
          </span>
          <span>Até 500 envios mais recentes · só a Vega tem acesso</span>
        </div>
      </section>
      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent showCloseButton={false} className="clip-sheet">
          <SheetClose className="sheet-close" aria-label="Fechar detalhes">
            <X size={20} />
          </SheetClose>
          {selected && (
            <ClipDetails
              key={selected.id}
              clip={selected}
              onSave={save}
              onCopy={copy}
              onDelete={remove}
            />
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

function ClipDetails({
  clip,
  onSave,
  onCopy,
  onDelete,
}: {
  clip: Clip;
  onSave: (clip: Clip, patch: Partial<Clip>) => Promise<Clip>;
  onCopy: (text: string) => Promise<void>;
  onDelete: (clip: Clip) => Promise<void>;
}) {
  const [notes, setNotes] = useState(clip.notes);
  const [episode, setEpisode] = useState(clip.episode);
  const [rights, setRights] = useState(clip.rights_status === 'authorized');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [player, setPlayer] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const source = clip.source_url ? clipLink(clip.source_url) : null;
  async function change(status: Status = clip.status) {
    setBusy(true);
    setError('');
    try {
      await onSave(clip, {
        notes,
        episode,
        rights_status: rights ? 'authorized' : 'pending',
        status,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function openMedia(download = false) {
    setBusy(true);
    setError('');
    try {
      const url = clip.demo_media_url || (await mediaUrl(clip.id, download));
      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = clip.file_name || 'clipe.mp4';
        a.click();
      } else setPlayer(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await onDelete(clip);
    } catch (e) {
      setError((e as Error).message);
      setDeleteOpen(false);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="eyebrow">
        {clip.category} · {formatTime(clip.duration_seconds)}
      </div>
      <SheetTitle className="detail-title">{clip.title}</SheetTitle>
      <SheetDescription>
        Enviado por {clip.submitter_name}. Créditos de {clip.creator_name}.
      </SheetDescription>
      <div className="detail-media">
        {player ? (
          source?.embed && player === source.embed ? (
            <iframe
              src={player}
              title={clip.title}
              allow="fullscreen; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <video src={player} controls autoPlay preload="none" />
          )
        ) : (
          <>
            <Play size={38} />
            {clip.object_path || clip.demo_media_url ? (
              <button
                className="secondary-button"
                onClick={() => void openMedia()}
                disabled={busy}
              >
                Assistir ao original
              </button>
            ) : source?.embed ? (
              <button
                className="secondary-button"
                onClick={() => setPlayer(source.embed!)}
              >
                Carregar vídeo do YouTube
              </button>
            ) : source ? (
              <a
                className="secondary-button"
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                Assistir na {source.platform} <ArrowUpRight size={16} />
              </a>
            ) : (
              <p>
                {clip.source_kind === 'file'
                  ? 'O original não está mais disponível.'
                  : 'Clipe de exemplo · sem vídeo real'}
              </p>
            )}
            <small>O vídeo só carrega quando você dá o play.</small>
          </>
        )}
      </div>
      <div className="detail-actions">
        {(clip.object_path || clip.demo_media_url) && (
          <button
            className="secondary-button"
            onClick={() => void openMedia(true)}
            disabled={busy}
          >
            <Download size={16} /> Baixar original
          </button>
        )}
        {source && (
          <a
            className="secondary-button"
            href={source.url}
            target="_blank"
            rel="noreferrer"
          >
            <Link2 size={16} /> Ver na origem
          </a>
        )}
        <button
          className="secondary-button"
          onClick={() => void onCopy(creditText(clip))}
        >
          <Copy size={16} /> Copiar créditos
        </button>
      </div>
      <div className="detail-context">
        <h3>O momento</h3>
        <p>{clip.context}</p>
        <small>
          <Clock size={14} /> Melhor momento:{' '}
          {formatTime(clip.highlight_seconds)}
        </small>
      </div>
      <div className="credit-block">
        <h3>{clip.creator_name}</h3>
        {clip.socials.map((s, i) => (
          <a key={i} href={s.url} target="_blank" rel="noreferrer">
            {s.network} · {s.url} <ArrowUpRight size={14} />
          </a>
        ))}
      </div>
      {clip.submitter_contact && (
        <p className="field-help">
          Contato de quem enviou: {clip.submitter_contact}
        </p>
      )}
      <div className="field">
        <label htmlFor="episode">Edição / compilado</label>
        <input
          id="episode"
          maxLength={100}
          value={episode}
          onChange={(e) => setEpisode(e.target.value)}
          placeholder="Ex.: compilado de 15/09"
        />
      </div>
      <div className="field">
        <label htmlFor="notes">Suas anotações</label>
        <textarea
          id="notes"
          value={notes}
          maxLength={2000}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Trecho pra cortar, reação pra destacar…"
          rows={3}
        />
      </div>
      <label className="check-row">
        <Checkbox checked={rights} onCheckedChange={setRights} />
        <span>
          Autorização do criador confirmada para edição e publicação com os
          créditos.
        </span>
      </label>
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      <button
        className="primary-button"
        disabled={busy}
        onClick={() => void change()}
      >
        {busy ? 'Salvando…' : 'Salvar anotações e autorização'}
      </button>
      <div className="review-buttons">
        {Object.entries(STATUSES).map(([key, label]) => (
          <button
            key={key}
            disabled={
              busy || ((key === 'selected' || key === 'used') && !rights)
            }
            className={`secondary-button ${clip.status === key ? 'is-selected' : ''}`}
            onClick={() => void change(key as Status)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="field-help">
        Selecionados e já usados precisam de autorização confirmada. Marcar como
        usado não apaga o original automaticamente. Arquivos recusados são
        removidos após 14 dias; os créditos permanecem.
      </p>
      <div className="delete-clip-row">
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogTrigger
            render={
              <Button variant="destructive" disabled={busy}>
                <Trash2 /> Apagar clipe
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apagar este clipe?</AlertDialogTitle>
              <AlertDialogDescription>
                Isso remove o clipe do painel e apaga o arquivo original, se
                existir. Não dá para desfazer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={busy}
                onClick={() => void remove()}
              >
                <Trash2 /> {busy ? 'Apagando…' : 'Apagar definitivamente'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <span>Remove também o arquivo e libera o espaço usado.</span>
      </div>
    </>
  );
}
