import {
  ArrowUpRight,
  Play,
  Sparkles,
  Crosshair,
  Smile,
  Zap,
  Snowflake,
  Music2,
  Pause,
} from 'lucide-react';
import { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { SubmissionForm } from '@/components/submission-form';
import { demo, configured } from '@/lib/backend';
import { demoClips } from '@/lib/demo';
import type { Clip } from '@/lib/domain';
const AdminPanel = lazy(() => import('@/components/admin-panel'));
const CHRISTMAS_EDITION = true;
export const asset = (name: string) =>
  `${import.meta.env.BASE_URL}assets/${name}`;

function SantaHat({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`santa-hat ${className}`}
      viewBox="0 0 76 62"
      aria-hidden="true"
    >
      <path
        className="santa-hat-red"
        d="M14 42C21 23 34 9 50 5c8 8 13 19 14 32L53 43c-7-7-17-11-29-9l-10 8Z"
      />
      <path
        className="santa-hat-fold"
        d="M50 5c8 8 13 19 14 32l-8 3c-2-11-7-21-15-29l9-6Z"
      />
      <rect
        className="santa-hat-trim"
        x="8"
        y="36"
        width="55"
        height="15"
        rx="7.5"
        transform="rotate(-5 8 36)"
      />
      <circle className="santa-hat-pom" cx="64" cy="42" r="9" />
    </svg>
  );
}

function ChristmasDecor() {
  return (
    <div className="christmas-decor" aria-hidden="true">
      <div className="christmas-lights">
        {Array.from({ length: 18 }, (_, index) => (
          <i key={index} />
        ))}
      </div>
      <div className="snow-layer snow-layer-back" />
      <div className="snow-layer snow-layer-front" />
    </div>
  );
}

function ChristmasMusic() {
  const playerRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoId = 'aAkMkVFwAoo';
  const send = (func: string, args: unknown[] = []) =>
    playerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube.com',
    );
  const toggle = () => {
    if (playing) {
      send('pauseVideo');
    } else {
      send('setVolume', [12]);
      send('unMute');
      send('playVideo');
    }
    setPlaying((current) => !current);
  };
  return (
    <section className="christmas-music-card" aria-label="Música de Natal">
      <div className="christmas-music-copy">
        <div className="music-kicker">
          <Music2 size={14} /> TRILHA DE NATAL
        </div>
        <h3>Um som pra entrar no clima</h3>
        <p>Você dá o play, ele fica baixinho e continua enquanto navega.</p>
        <button
          className="music-toggle"
          type="button"
          disabled={!loaded}
          aria-pressed={playing}
          onClick={toggle}
        >
          {playing ? (
            <Pause size={16} />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
          {!loaded
            ? 'Carregando…'
            : playing
              ? 'Pausar música'
              : 'Tocar baixinho'}
        </button>
        <a
          href={`https://youtu.be/${videoId}`}
          target="_blank"
          rel="noreferrer"
        >
          Abrir no YouTube <ArrowUpRight size={13} />
        </a>
      </div>
      <iframe
        ref={playerRef}
        className="christmas-music-player"
        src={`https://www.youtube.com/embed/${videoId}?enablejsapi=1&loop=1&playlist=${videoId}&controls=0&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`}
        title="Música da edição de Natal"
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => {
          setLoaded(true);
          send('setVolume', [12]);
        }}
      />
    </section>
  );
}

export function Brand({ christmas = false }: { christmas?: boolean }) {
  return (
    <a className="brand" href="#/">
      <span className="brand-logo-wrap">
        <img src={asset('vega-logo.png')} alt="" />
        {christmas && <SantaHat className="brand-santa-hat" />}
      </span>
      <span>
        VEGA<span className="brand-accent">CLIPS</span>
        <small>OVERWATCH BRASIL</small>
      </span>
    </a>
  );
}
export default function App() {
  const [admin, setAdmin] = useState(
    window.location.hash.startsWith('#/painel'),
  );
  const [demoItems, setDemoItems] = useState<Clip[]>(() =>
    demo ? demoClips() : [],
  );
  useEffect(() => {
    const change = () => {
      const next = window.location.hash.startsWith('#/painel');
      setAdmin(next);
      if (window.location.hash.startsWith('#/')) window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return (
    <div
      className={`site-shell${CHRISTMAS_EDITION ? ' christmas-edition' : ''}`}
    >
      {CHRISTMAS_EDITION && <ChristmasDecor />}
      <header className="topbar">
        <Brand christmas={CHRISTMAS_EDITION} />
        <nav aria-label="Navegação principal">
          <a href="#/" className="nav-active">
            Enviar clipe
          </a>
          <a href="#como-funciona">Como funciona</a>
          <a
            href="https://www.youtube.com/@VegaClipes"
            target="_blank"
            rel="noreferrer"
          >
            O canal <ArrowUpRight size={15} />
          </a>
        </nav>
        <a href="#/painel" className="admin-link">
          Área da Vega <ArrowUpRight size={16} />
        </a>
      </header>
      {CHRISTMAS_EDITION && (
        <div className="christmas-ribbon">
          <Snowflake size={14} />
          <strong>EDIÇÃO DE NATAL</strong>
          <span>Seu melhor momento também merece entrar na lista.</span>
          <Snowflake size={14} />
        </div>
      )}
      {demo ? (
        <div className="demo-banner">
          <span className="live-dot" /> Demonstração · explore à vontade, nada é
          enviado para a Vega.
        </div>
      ) : !configured ? (
        <div className="demo-banner">
          Recebimento ainda não ativado · volte em breve.
        </div>
      ) : null}
      {admin ? (
        <Suspense
          fallback={<div className="center-state">Abrindo o painel…</div>}
        >
          <AdminPanel
            demoItems={demoItems}
            onDemoUpdate={(item) =>
              setDemoItems((items) =>
                items.map((c) => (c.id === item.id ? item : c)),
              )
            }
            onDemoDelete={(id) =>
              setDemoItems((items) => items.filter((c) => c.id !== id))
            }
          />
        </Suspense>
      ) : (
        <>
          <main className="submit-layout" id="principal">
            <section className="intro">
              <div className="eyebrow">
                <span /> DA COMUNIDADE. PRO CANAL.
              </div>
              <div className="hero-title-wrap">
                {CHRISTMAS_EDITION && (
                  <>
                    <div className="christmas-stamp">
                      <Snowflake size={13} /> ESPECIAL DE NATAL
                    </div>
                    <SantaHat className="hero-santa-hat" />
                  </>
                )}
                <h1>
                  A próxima
                  <br /> boa história
                  <br /> é <em>o seu clipe.</em>
                </h1>
              </div>
              <p>
                A jogada absurda. A reação que quebrou a call.
                <br className="desktop-break" /> Aquele momento que merece um
                replay.
              </p>
              <p className="intro-invite">Manda pra Vega. A gente dá o play.</p>
              <div className="clip-types">
                <span>
                  <Crosshair /> Jogadas
                </span>
                <span>
                  <Smile /> Reações
                </span>
                <span>
                  <Zap /> Momentos
                </span>
              </div>
              <div className="brand-art">
                <img
                  src={asset('vega-banner.png')}
                  alt="Arte do Vega Clipes com os heróis de Overwatch"
                />
                <div className="art-footer">
                  <span>
                    <Play size={13} fill="currentColor" /> VEGA CLIPES
                  </span>
                  <span>
                    A comunidade em cena <ArrowUpRight size={15} />
                  </span>
                </div>
              </div>
              {CHRISTMAS_EDITION && <ChristmasMusic />}
              <div className="editor-note">
                <Sparkles size={20} />
                <p>
                  Não precisa ser uma partida perfeita.
                  <br />
                  <strong>
                    Só precisa ser um momento que vale compartilhar.
                  </strong>
                </p>
              </div>
            </section>
            <SubmissionForm
              onDemoClip={(clip) => setDemoItems((items) => [clip, ...items])}
            />
          </main>
          <section className="how-section" id="como-funciona">
            <div className="eyebrow">DO SEU REPLAY AO PRÓXIMO VÍDEO</div>
            <div className="how-grid">
              <article>
                <span>01</span>
                <h3>Manda o momento</h3>
                <p>
                  Um link ou o arquivo original. Conta o contexto e deixa os
                  créditos.
                </p>
              </article>
              <article>
                <span>02</span>
                <h3>A Vega dá o play</h3>
                <p>
                  Cada clipe passa por uma seleção. Enviar não garante
                  participação.
                </p>
              </article>
              <article>
                <span>03</span>
                <h3>A comunidade aparece</h3>
                <p>
                  Se entrar no compilado, o criador ganha o crédito pelo
                  momento.
                </p>
              </article>
            </div>
          </section>
          <footer className="site-footer">
            <span>
              VegaClips <i>·</i> Feito pela comunidade, pra comunidade.
            </span>
            <a
              href="https://www.youtube.com/@VegaClipes"
              target="_blank"
              rel="noreferrer"
            >
              Nos vemos no próximo vídeo <ArrowUpRight size={15} />
            </a>
          </footer>
        </>
      )}
    </div>
  );
}
