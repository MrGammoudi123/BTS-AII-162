/** Mission d'urgence : priorisation sous budget FICTIF. */
import { useMemo, useState } from "react";
import type { Game } from "../game/Game";
import { costOf, familyOf, MISSIONS, SAMPLE_COST } from "../game/mission";
import { ACTIONS, actionById, VERDICT_LABEL } from "../sim/content";
import { VERDICT_CLASS } from "./Panels";

export function MissionList({ game }: { game: Game }) {
  return (
    <details className="card">
      <summary className="cursor-pointer text-sm font-bold text-white">🚒 Missions d'urgence (facultatif)</summary>
      <p className="mt-1 text-xs text-slate-400">Budget en crédits fictifs et échéance : il faut choisir. Tout activer n'est pas possible.</p>
      <div className="mt-2 grid gap-1">
        {MISSIONS.map((m) => <button key={m.id} className="btn btn-sm justify-between" onClick={() => game.startMission(m.id)}><span>{m.title}</span><small>{m.budget} cr · {m.days} j</small></button>)}
      </div>
    </details>
  );
}

export function MissionPanel({ game }: { game: Game }) {
  const m = game.mission!, sim = game.sim;
  return (
    <div className="space-y-2.5 text-xs text-slate-200">
      <h2 className="panel-title">Mission : {m.def.title}</h2>
      <p className="rounded-lg border border-rose-400/40 bg-rose-500/10 p-2 text-[13px]">{m.def.brief}</p>
      <div className="grid grid-cols-2 gap-1.5 text-center">
        <div className="card"><b className="block text-lg text-white">{m.left} / {m.def.budget}</b>crédits (fictifs)</div>
        <div className="card"><b className="block text-lg text-white">{Math.min(m.def.days, m.elapsed(sim)).toFixed(0)} / {m.def.days}</b>jours écoulés</div>
      </div>
      <div className="flex gap-1">
        {!m.done && <button className="btn btn-sm btn-primary flex-1" onClick={() => game.togglePause()}>{game.paused ? "▶ Lancer le temps" : "❚❚ Pause"}</button>}
        {!m.done && <button className="btn btn-sm flex-1" onClick={() => game.skip(3)}>⏩ +3 j</button>}
        {m.done && <button className="btn btn-sm btn-primary flex-1" onClick={() => { game.modal = "mission"; game.emit(); }}>📋 Voir le bilan</button>}
      </div>
      <h3 className="panel-title">Surveillance ({SAMPLE_COST} crédit)</h3>
      <div className="grid grid-cols-3 gap-1">
        {(["A", "B", "C"] as const).map((s) => <button key={s} className="btn btn-sm" disabled={m.done || m.left < SAMPLE_COST} onClick={() => game.takeSample(s)}>🧪 {s}</button>)}
      </div>
      {game.inv!.samples.slice(-3).map((s, k) => <p key={k} className="tabular-nums">J{(s.day - m.startDay).toFixed(0)} · {s.station} : O₂ {s.dox.toFixed(1)} · {s.temp.toFixed(1)} °C · métaux {s.metal.toFixed(0)} · huile {s.oil.toFixed(1)} · déchets {s.waste.toFixed(0)}</p>)}
      <h3 className="panel-title">Interventions</h3>
      {ACTIONS.map((a) => {
        const on = sim.actions[a.id] !== undefined;
        return (
          <button key={a.id} className={`btn btn-sm w-full justify-between text-left ${on ? "!border-emerald-400 !bg-emerald-500/20" : ""}`}
            disabled={on || !m.canBuy(a.id)} onClick={() => game.toggleAction(a.id)}>
            <span>{a.icon} {a.name}<small className="block text-slate-400">{familyOf(a.id)}</small></span>
            <b>{on ? "✓" : `${costOf(a.id)} cr`}</b>
          </button>
        );
      })}
      <button className="btn btn-sm w-full" onClick={() => game.startInvestigation()}>Quitter la mission</button>
    </div>
  );
}

export function Debrief({ game }: { game: Game }) {
  const m = game.mission;
  const [name, setName] = useState("");
  const d = useMemo(() => (m?.done ? m.debrief(game.sim) : null), [m, m?.done, game.sim]);
  if (!m || !d) return <p>La mission n'est pas encore terminée.</p>;
  const r = game.sim.residual();
  return (
    <>
      <p className="text-3xl font-black text-white">{d.score} / 100</p>
      <table className="w-full text-xs"><tbody>
        {([["Protection du milieu (comparée à l'inaction et à une intervention de référence)", d.protection, 60], ["Dommages restants limités", d.residual, 20], ["Surveillance (prélèvements)", d.monitoring, 10], ["Pertinence des dépenses", d.relevance, 10]] as const).map(([l, v, max]) =>
          <tr key={l} className="border-t border-white/10"><td className="py-1">{l}</td><td className="text-right font-bold">{v}/{max}</td></tr>)}
      </tbody></table>
      {!d.verdicts.length && <p>Aucune intervention engagée : le milieu a subi toute la pollution.</p>}
      {d.verdicts.map((v) => (
        <p key={v.a} className="text-xs"><b>{actionById[v.a].name}</b> (jour {v.day.toFixed(0)}, {costOf(v.a)} cr · {v.family}) <span className={`chip ${VERDICT_CLASS[v.v]}`}>{VERDICT_LABEL[v.v]}</span> {v.text}</p>
      ))}
      {d.wasted > 0 && <p className="text-amber-200">{d.wasted} crédits dépensés dans des solutions sans effet sur cette pollution.</p>}
      <p className="text-xs"><b>Ce qui persiste :</b> sédiments {r.sediment.toFixed(1)} · berges (huile {r.bankOil.toFixed(1)}, déchets {r.bankWaste.toFixed(1)}) · microplastiques {r.micro.toFixed(2)} · sols {r.soil.toFixed(1)}.
        {game.sim.recoveredOil > 0.5 && ` Hydrocarbures récupérés : ${game.sim.recoveredOil.toFixed(0)} (indice) — un déchet dangereux à traiter.`}</p>
      <div className="card text-center">
        <p className="text-xs uppercase tracking-widest text-cyan-300">RiverLab — attestation pédagogique</p>
        <input className="select mx-auto mt-2 block w-64 text-center" placeholder="Nom de l'élève ou du groupe" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="mt-2 text-sm">{name || "……………"} a mené la mission « {m.def.title} » : {d.score}/100, {m.samples} prélèvement(s), {d.verdicts.length} intervention(s).</p>
        <p className="text-[10px] text-slate-400">Exercice simulé, sans valeur de certification. Crédits fictifs, sans rapport avec des coûts réels.</p>
      </div>
      <div className="no-print flex gap-2">
        <button className="btn btn-primary" onClick={() => window.print()}>🖨 Imprimer</button>
        <button className="btn" onClick={() => game.startMission(m.def.id)}>Essayer une autre stratégie</button>
      </div>
    </>
  );
}
