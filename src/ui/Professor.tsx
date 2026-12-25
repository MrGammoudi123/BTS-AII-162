/** Mode Professeur / Projection : la scène d'abord, grands sous-titres, commandes simples. */
import { useState } from "react";
import type { Game } from "../game/Game";
import { GUIDE } from "../game/guide";
import { Dashboard } from "./Dashboard";

const REFLECT = [
  "Qui, dans la vallée, utilise la même eau ?", "Jusqu'où le rejet peut-il aller ?", "Pourquoi le minimum d'oxygène est-il décalé ?",
  "Quelle activité serait touchée en premier ?", "Pourquoi la vie revient-elle plus lentement que l'oxygène ?", "Comment prouver qu'une eau claire est polluée ?",
  "Que deviennent les boues draguées ?", "Qu'est-ce qui distingue une nappe d'un polluant dissous ?", "Pourquoi arrêter la fuite en premier ?",
  "Pourquoi les truites sont-elles sensibles à la chaleur ?", "Que peut-on faire avant que le déchet n'atteigne l'eau ?", "Quelle prévention proposez-vous pour votre ville ?",
];

export function ProfessorBar({ game, barRef }: { game: Game; barRef: (el: HTMLDivElement | null) => void }) {
  const [graph, setGraph] = useState(false);
  const [question, setQuestion] = useState(false);
  const guided = game.mode === "guided";
  const n = game.narrator, i = game.guideStep;
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => game.notify("Plein écran non disponible sur cet appareil.", "info")); };
  return (
    <>
      {graph && <aside className="prof-graph"><button className="btn btn-sm float-right" onClick={() => setGraph(false)}>✕</button><Dashboard game={game} /></aside>}
      {guided && question && <div className="prof-question" role="note">🤔 {REFLECT[i]}</div>}
      <div ref={barRef} className="prof-bar" role="toolbar" aria-label="Commandes de projection">
        {guided && (
          <div className="flex w-full items-center gap-1">
            {GUIDE.map((g, k) => <button key={k} className={`prof-chip ${k === i ? "prof-chip-on" : ""}`} title={g.title} aria-label={`Chapitre ${k + 1} : ${g.title}`} aria-current={k === i} onClick={() => game.goStep(k)}>{k + 1}</button>)}
          </div>
        )}
        {guided && <p className="w-full truncate text-center text-sm font-bold text-white">{i + 1}/12 · {GUIDE[i].title} <span className="font-normal text-cyan-200">· jour simulé {game.sim.t.toFixed(0)}</span></p>}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {guided ? (
            <>
              <button className="btn" disabled={i === 0} onClick={() => game.goStep(i - 1)} aria-label="Chapitre précédent">⏮</button>
              <button className="btn btn-primary min-w-28" onClick={() => (n.status === "ended" ? game.goStep(i) : game.togglePause())}>{n.status === "ended" ? "↻ Réécouter" : game.paused ? "▶ Reprendre" : "❚❚ Pause"}</button>
              <button className="btn" onClick={() => game.goStep(i)} aria-label="Rejouer le chapitre">↺</button>
              <button className="btn" disabled={i === 11} onClick={() => game.goStep(i + 1)} aria-label="Chapitre suivant">⏭</button>
              <button className={`btn ${question ? "btn-primary" : ""}`} aria-pressed={question} onClick={() => setQuestion(!question)}>🤔 Question</button>
              <button className="btn" onClick={() => game.startLab()}>🧪 Démonstrations</button>
            </>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => game.togglePause()}>{game.paused ? "▶" : "❚❚"}</button>
              <button className="btn" onClick={() => game.startGuided()}>🎓 Visite guidée</button>
              <button className="btn" onClick={() => game.openTool("scada")}>🏭 Supervision</button>
              <button className="btn" onClick={() => { game.modal = "experiment"; game.emit(); }}>⚗️ Expériences</button>
            </>
          )}
          <button className={`btn ${graph ? "btn-primary" : ""}`} aria-pressed={graph} onClick={() => setGraph(!graph)}>📈 Graphiques</button>
          <button className="btn" onClick={() => game.openTool("scanner")}>🔬 Scanner</button>
          <button className={`btn ${game.annotations ? "btn-primary" : ""}`} aria-pressed={game.annotations} onClick={() => { game.annotations = !game.annotations; game.emit(); }}>🏷 Annotations</button>
          <button className="btn" onClick={full}>⛶ Plein écran</button>
          <button className="btn" onClick={() => game.setProfessor(false)}>✕ Quitter la projection</button>
        </div>
      </div>
    </>
  );
}
