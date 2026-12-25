/** Poste de supervision (IHM) : Mesurer → Détecter → Décider → Agir → Vérifier. */
import { useState } from "react";
import type { Game } from "../game/Game";
import { ACTUATORS, compareControl, DETECT_POS, SENSORS, VERIFY_POS } from "../game/supervisor";
import { POLLUTIONS } from "../sim/model";
import { SCENARIOS } from "../sim/content";

function Spark({ data, limit, max }: { data: number[]; limit: number; max: number }) {
  if (data.length < 2) return <svg viewBox="0 0 100 24" className="h-6 w-24" aria-hidden />;
  const top = Math.max(max / 2, limit * 1.3, ...data);
  const y = (v: number) => 23 - (v / top) * 22;
  return (
    <svg viewBox="0 0 100 24" className="h-6 w-24" preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2="100" y1={y(limit)} y2={y(limit)} stroke="#f7c566" strokeDasharray="3 3" />
      <polyline fill="none" stroke="#67e8f9" strokeWidth="1.5" points={data.map((v, i) => `${(i / (data.length - 1)) * 100},${y(v)}`).join(" ")} />
    </svg>
  );
}

export function Scada({ game }: { game: Game }) {
  const sup = game.scada, sim = game.sim;
  const [delay, setDelay] = useState(5);
  const [cmp, setCmp] = useState<ReturnType<typeof compareControl> | null>(null);
  const alarmed = SENSORS.filter((s) => sup.alarms[s.id] !== "normal");
  const stages: [string, boolean, string][] = [
    ["Mesurer", sup.trend.length > 0, "6 capteurs"],
    ["Détecter", sup.detectedAt !== null, sup.detectedAt !== null ? `jour ${sup.detectedAt.toFixed(1)}` : "en veille"],
    ["Décider", sup.detectedAt !== null && (sup.auto || sup.actedAt !== null), sup.auto ? "automate" : "opérateur"],
    ["Agir", sup.actedAt !== null, sup.actedAt !== null ? `jour ${sup.actedAt.toFixed(1)}` : "—"],
    ["Vérifier", sup.verifiedAt !== null, sup.verifiedAt !== null ? `jour ${sup.verifiedAt.toFixed(1)}` : "station B"],
  ];
  return (
    <div className="space-y-3 text-xs text-slate-200">
      <ol className="grid grid-cols-5 gap-1 text-center" aria-label="Boucle de supervision">
        {stages.map(([n, on, d]) => (
          <li key={n} className={`rounded-lg border px-1 py-1.5 ${on ? "border-emerald-400 bg-emerald-400/15" : "border-white/15 bg-white/5"}`}>
            <b className="block text-[11px] text-white">{on ? "✓ " : ""}{n}</b><span className="text-[10px] text-slate-400">{d}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="group" aria-label="Mode de conduite">
          <button className={`btn btn-sm ${!sup.auto ? "btn-primary" : ""}`} aria-pressed={!sup.auto} onClick={() => { sup.auto = false; game.emit(); }}>✋ Manuel</button>
          <button className={`btn btn-sm ${sup.auto ? "btn-primary" : ""}`} aria-pressed={sup.auto} onClick={() => { sup.auto = true; game.emit(); }}>🤖 Automatique</button>
        </div>
        <button className="btn btn-sm" disabled={!alarmed.some((s) => sup.alarms[s.id] === "active")} onClick={() => { sup.acknowledge(); game.emit(); }}>Acquitter les alarmes</button>
        <span role="status" className={alarmed.length ? "font-bold text-rose-300" : "text-emerald-300"}>{alarmed.length ? `🚨 ${alarmed.length} alarme(s)` : "● Système normal"}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-slate-400">Simuler un incident :</span>
        {POLLUTIONS.map((p) => <button key={p} className="btn btn-sm" disabled={sim.sources[p] !== undefined} onClick={() => game.triggerPollution(p)}>{SCENARIOS[p].icon} {SCENARIOS[p].short}</button>)}
      </div>

      <table className="w-full tabular-nums">
        <thead><tr className="text-slate-400"><th className="text-left">Capteur</th><th className="text-right">Détection</th><th className="text-right">Station B</th><th>Courbe</th><th className="text-left">État</th></tr></thead>
        <tbody>
          {SENSORS.map((s, k) => {
            const a = sup.alarms[s.id];
            return (
              <tr key={s.id} className={`border-t border-white/10 ${a === "active" ? "bg-rose-500/20" : ""}`}>
                <td className="py-1"><b className="text-white">{s.tag}</b> {s.name}<span className="block text-[10px] text-slate-400">seuil {s.low ? "<" : ">"} {s.limit} {s.unit}</span></td>
                <td className="text-right">{sup.value(sim, s.id, DETECT_POS).toFixed(s.digits)}</td>
                <td className="text-right">{sup.value(sim, s.id, VERIFY_POS).toFixed(s.digits)}</td>
                <td className="px-1"><Spark data={sup.trend.slice(-80).map((t) => t.detect[k])} limit={s.limit} max={s.max} /></td>
                <td>{a === "active" ? "🔴 ALARME" : a === "acquitted" ? "🟠 acquittée" : "🟢 normal"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div>
        <h4 className="panel-title">Actionneurs (commandent la vraie simulation)</h4>
        <div className="grid gap-1 sm:grid-cols-3">
          {ACTUATORS.map((a) => {
            const on = sim.actions[a.id] !== undefined, e = sim.eff(a.id);
            return (
              <button key={a.id} className={`btn btn-sm justify-between text-left ${on ? "!border-emerald-400 !bg-emerald-500/20" : ""}`} aria-pressed={on} onClick={() => game.toggleAction(a.id)}>
                <span><b>{a.tag}</b> {a.name}</span><b>{on ? (e < 1 ? `${Math.round(e * 100)} %` : "ON") : "OFF"}</b>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h4 className="panel-title">Journal d'événements</h4>
        <ul className="max-h-32 overflow-y-auto rounded-lg bg-black/30 p-2 font-mono text-[11px]" aria-live="polite">
          {sup.log.length === 0 && <li className="text-slate-400">Aucun événement. Déclenchez un incident puis laissez le temps avancer.</li>}
          {[...sup.log].reverse().map((l, k) => <li key={`${l.t}-${k}`}>J{l.t.toFixed(1)} [{l.kind}] {l.text}</li>)}
        </ul>
      </div>

      <div className="card space-y-2">
        <h4 className="font-bold text-white">Automatique contre manuel</h4>
        <p className="text-slate-400">Même état de départ (la situation actuelle), 20 jours. L'opérateur réagit avec un retard après la première alarme.</p>
        <label className="block">Retard de l'opérateur : <b>{delay} j</b>
          <input type="range" min={1} max={12} value={delay} className="w-full accent-cyan-400" onChange={(e) => { setDelay(Number(e.target.value)); setCmp(null); }} />
        </label>
        <button className="btn btn-sm btn-primary" disabled={!Object.keys(sim.sources).length} onClick={() => setCmp(compareControl(sim, delay))}>Calculer la comparaison</button>
        {!Object.keys(sim.sources).length && <span className="ml-2 text-slate-400">Déclenchez d'abord un incident.</span>}
        {cmp && (
          <table className="w-full text-center">
            <thead><tr className="text-slate-400"><th /><th>Automatique</th><th>Manuel (+{delay} j)</th></tr></thead>
            <tbody>
              <tr><td className="text-left">Dommage cumulé sur la vie aquatique (indice·jour)</td><td>{cmp.auto.damage.toFixed(0)}</td><td>{cmp.manual.damage.toFixed(0)}</td></tr>
              <tr><td className="text-left">O₂ minimal à la station B (mg/L)</td><td>{cmp.auto.worstDo.toFixed(1)}</td><td>{cmp.manual.worstDo.toFixed(1)}</td></tr>
              <tr><td className="text-left">Vie aquatique après 20 j (/100)</td><td>{cmp.auto.end.toFixed(0)}</td><td>{cmp.manual.end.toFixed(0)}</td></tr>
            </tbody>
          </table>
        )}
      </div>
      <p className="text-[11px] text-amber-200">⚠ Automate virtuel : seuils pédagogiques, non réglementaires. Aucun matériel réel n'est piloté. En réalité, un automate doit aussi gérer pannes de capteurs, sécurités et validation humaine.</p>
    </div>
  );
}
