/** Laboratoire d'expériences parallèles : hypothèse → conditions → mesure initiale → comparaison → conclusion. */
import { useState } from "react";
import { PRESETS, pollutantMeta, runExperiment, type Setup, type Strategy, type Point } from "../game/experiment";
import { POLLUTIONS, POS, cellOf } from "../sim/model";
import { ACTIONS, actionById, SCENARIOS, verdict, VERDICT_LABEL } from "../sim/content";
import { LineChart } from "./Charts";

const COL = { a: "#f7c566", b: "#5ee0ac" };

function StrategyForm({ name, st, set, color }: { name: string; st: Strategy; set: (s: Strategy) => void; color: string }) {
  return (
    <fieldset className="card space-y-1.5" style={{ borderColor: color }}>
      <legend className="px-1 font-bold" style={{ color }}>{name}</legend>
      <input className="select w-full" value={st.label} aria-label={`Nom ${name}`} onChange={(e) => set({ ...st, label: e.target.value })} />
      <label className="block text-xs">Débit : <b>{st.flow.toFixed(1)}×</b>
        <input type="range" min={0.5} max={2} step={0.1} value={st.flow} className="w-full accent-cyan-400" onChange={(e) => set({ ...st, flow: Number(e.target.value) })} /></label>
      <label className="block text-xs">Intensité du rejet : <b>{Math.round(st.intensity * 100)} %</b>
        <input type="range" min={0.3} max={1.7} step={0.1} value={st.intensity} className="w-full accent-cyan-400" onChange={(e) => set({ ...st, intensity: Number(e.target.value) })} /></label>
      <label className="block text-xs">Délai avant intervention : <b>{st.delay} j</b>
        <input type="range" min={0} max={15} step={1} value={st.delay} className="w-full accent-cyan-400" onChange={(e) => set({ ...st, delay: Number(e.target.value) })} /></label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={st.stopSource} onChange={(e) => set({ ...st, stopSource: e.target.checked })} /> Fermer la source</label>
      <details>
        <summary className="cursor-pointer text-xs">Interventions ({st.actions.length})</summary>
        <div className="grid gap-0.5 pt-1">
          {ACTIONS.map((a) => (
            <label key={a.id} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={st.actions.includes(a.id)} onChange={(e) => set({ ...st, actions: e.target.checked ? [...st.actions, a.id] : st.actions.filter((x) => x !== a.id) })} />
              {a.icon} {a.name}
            </label>
          ))}
        </div>
      </details>
    </fieldset>
  );
}

export function Experiments() {
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [setup, setSetup] = useState<Setup>(PRESETS[0].setup);
  const [hyp, setHyp] = useState("");
  const [concl, setConcl] = useState("");
  const [res, setRes] = useState<{ r: ReturnType<typeof runExperiment>; setup: Setup } | null>(null);
  const change = (p: Partial<Setup>) => { setSetup({ ...setup, ...p }); setRes(null); };
  const load = (id: string) => { const p = PRESETS.find((x) => x.id === id)!; setPreset(id); setSetup(p.setup); setRes(null); setHyp(""); setConcl(""); };
  const question = PRESETS.find((p) => p.id === preset)!.question;

  const chart = (title: string, unit: string, key: keyof Point, yMax: number) => res && (
    <div>
      <h4 className="text-xs font-semibold text-white">{title}</h4>
      <LineChart unit={unit} yMax={yMax} xLabel={["jour 0", `jour ${res.setup.days}`]}
        series={(["a", "b"] as const).map((k) => ({ label: res.setup[k].label, color: COL[k], dashed: k === "a", points: res.r[k].points.map((p) => [p.t, p[key]] as [number, number]) }))} />
    </div>
  );
  const meta = pollutantMeta(setup.pollutions[0]);
  const init = res?.r.start;

  return (
    <>
      <p>Deux rivières virtuelles partent <b>exactement du même état</b>. Seuls vos choix diffèrent : c'est le principe d'un témoin scientifique.</p>
      <div className="flex flex-wrap gap-1 no-print">
        {PRESETS.map((p) => <button key={p.id} className={`btn btn-sm ${preset === p.id ? "btn-primary" : ""}`} onClick={() => load(p.id)}>{p.name}</button>)}
      </div>
      <label className="block">1. Question : <i>{question}</i>
        <textarea className="select mt-1 w-full" rows={2} placeholder="2. Mon hypothèse : je pense que… parce que…" value={hyp} onChange={(e) => setHyp(e.target.value)} />
      </label>
      <div className="no-print space-y-2">
        <fieldset className="flex flex-wrap gap-2 text-xs">
          <legend className="font-semibold text-white">3. Conditions communes</legend>
          {POLLUTIONS.map((p) => (
            <label key={p} className="flex items-center gap-1">
              <input type="checkbox" checked={setup.pollutions.includes(p)} disabled={setup.pollutions.length === 1 && setup.pollutions[0] === p}
                onChange={(e) => change({ pollutions: e.target.checked ? [...setup.pollutions, p] : setup.pollutions.filter((x) => x !== p) })} />
              {SCENARIOS[p].short}
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label>Pollution avant l'expérience : <b>{setup.lead} j</b><input type="range" min={0} max={20} step={0.5} value={setup.lead} className="w-full accent-cyan-400" onChange={(e) => change({ lead: Number(e.target.value) })} /></label>
          <label>Durée observée : <b>{setup.days} j</b><input type="range" min={10} max={90} step={5} value={setup.days} className="w-full accent-cyan-400" onChange={(e) => change({ days: Number(e.target.value) })} /></label>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <StrategyForm name="Scénario A (témoin)" color={COL.a} st={setup.a} set={(a) => change({ a })} />
          <StrategyForm name="Scénario B" color={COL.b} st={setup.b} set={(b) => change({ b })} />
        </div>
        <button className="btn btn-primary w-full" onClick={() => setRes({ r: runExperiment(setup), setup })}>▶ Lancer l'expérience</button>
      </div>

      {res && init && (
        <div className="space-y-3">
          <p className="rounded-lg bg-white/5 p-2 text-xs"><b>4. Mesure initiale commune (station B, jour 0) :</b> O₂ {init.f.dox[cellOf(POS.stationB)].toFixed(2)} mg/L · {meta.label.split(" à ")[0]} {meta.read(init).toFixed(2)} {meta.unit} · biodiversité aval {init.downstreamMean("bio", 0.3).toFixed(1)}/100 — identique pour A et B.</p>
          <p className="flex gap-4 text-xs"><span style={{ color: COL.a }}>- - A : {res.setup.a.label}</span><span style={{ color: COL.b }}>— B : {res.setup.b.label}</span></p>
          <div className="grid gap-3 sm:grid-cols-2">
            {chart("Oxygène minimal dans la rivière", "mg/L", "dox", 12)}
            {chart(pollutantMeta(res.setup.pollutions[0]).label, pollutantMeta(res.setup.pollutions[0]).unit, "pollutant", 1)}
            {chart("Métaux dans les sédiments (maximum)", "indice", "sed", 10)}
            {chart("Biodiversité moyenne en aval", "/100", "bio", 100)}
          </div>
          <table className="w-full text-center text-xs tabular-nums">
            <thead><tr><th className="text-left">5. Comparaison</th><th style={{ color: COL.a }}>A</th><th style={{ color: COL.b }}>B</th></tr></thead>
            <tbody>
              {([
                ["O₂ minimal observé (mg/L)", (k: "a" | "b") => res.r[k].minDo.toFixed(1)],
                [`${pollutantMeta(res.setup.pollutions[0]).label}, fin`, (k: "a" | "b") => res.r[k].points.at(-1)!.pollutant.toFixed(1)],
                ["Vie aquatique, fin (/100)", (k: "a" | "b") => res.r[k].impacts.aquatic.toFixed(0)],
                ["Biodiversité, fin (/100)", (k: "a" | "b") => res.r[k].impacts.biodiversity.toFixed(0)],
                ["Retour de l'habitat ≥ 75 (jour)", (k: "a" | "b") => res.r[k].recovery?.toFixed(0) ?? (res.r[k].points.every((p) => p.aquatic >= 75) ? "jamais dégradé" : "non atteint")],
                ["Risque restant : sédiments (indice)", (k: "a" | "b") => res.r[k].residual.sediment.toFixed(1)],
                ["Risque restant : berges huile / déchets", (k: "a" | "b") => `${res.r[k].residual.bankOil.toFixed(1)} / ${res.r[k].residual.bankWaste.toFixed(1)}`],
                ["Risque restant : microplastiques", (k: "a" | "b") => res.r[k].residual.micro.toFixed(2)],
                ["Risque restant : sols", (k: "a" | "b") => res.r[k].residual.soil.toFixed(1)],
              ] as [string, (k: "a" | "b") => string][]).map(([label, get]) => (
                <tr key={label} className="border-t border-white/10"><td className="py-1 text-left">{label}</td><td>{get("a")}</td><td>{get("b")}</td></tr>
              ))}
            </tbody>
          </table>
          {(["a", "b"] as const).map((k) => res.setup[k].actions.length > 0 && (
            <div key={k} className="text-xs">
              <b style={{ color: COL[k] }}>Pertinence des choix {k.toUpperCase()} :</b>
              {res.setup[k].actions.map((a) => <p key={a}>{actionById[a].name} — {res.setup.pollutions.map((p) => `${SCENARIOS[p].short} : ${VERDICT_LABEL[verdict(p, a).v].toLowerCase()}`).join(" · ")}</p>)}
            </div>
          ))}
          <textarea className="select w-full" rows={2} placeholder="6. Ma conclusion : les résultats confirment / contredisent mon hypothèse car…" value={concl} onChange={(e) => setConcl(e.target.value)} />
          <p className="text-[11px] text-amber-200">⚠ Modèle pédagogique à temps compressé : les écarts illustrent des mécanismes, ils ne prédisent aucune rivière réelle.</p>
          <button className="btn btn-primary no-print" onClick={() => window.print()}>🖨 Imprimer le compte rendu</button>
        </div>
      )}
    </>
  );
}
