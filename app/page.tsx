import {
  ArrowUpRight,
  Play,
  Sparkles,
  Crosshair,
  Smile,
  Zap,
} from 'lucide-react';
import { useState, useEffect, Suspense, lazy } from 'react';
import { SubmissionForm } from '@/components/submission-form';
import { demo, configured } from '@/lib/backend';
import { demoClips } from '@/lib/demo';
import type { Clip } from '@/lib/domain';
const AdminPanel = lazy(() => import('@/components/admin-panel'));
export const asset = (name: string) =>
  `${import.meta.env.BASE_URL}assets/${name}`;
export function Brand() {
  return (
    <a className="brand" href="#/">
      <img src={asset('vega-logo.png')} alt="" />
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
    <div className="site-shell">
      <header className="topbar">
        <Brand />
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
              <h1>
                A próxima
                <br /> boa história
                <br /> é <em>o seu clipe.</em>
              </h1>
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
