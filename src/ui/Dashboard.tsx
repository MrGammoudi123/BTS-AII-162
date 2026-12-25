import { cellOf, N, POS, type Fields, type Impacts, type Sample } from "../sim/model";
import type { Game, Tab, Variable } from "../game/Game";
import { Bar, LineChart } from "./Charts";

export const VARS: Record<Variable, { label: string; unit: string; max: number; field: keyof Fields; key: keyof Sample; min?: number; threshold?: { y: number; label: string } }> = {
  dox: { label: "Oxygène dissous", unit: "mg/L", max: 12, field: "dox", key: "dox", threshold: { y: 5, label: "stress piscicole (≈5)" } },
  bod: { label: "Matière organique (DBO₅)", unit: "mg/L", max: 10, field: "bod", key: "bod" },
  temp: { label: "Température", unit: "°C", max: 26, min: 10, field: "dT", key: "temp" },
  metal: { label: "Métaux dissous", unit: "µg/L", max: 60, field: "metal", key: "metal" },
  sed: { label: "Métaux dans les sédiments", unit: "indice", max: 40, field: "sed", key: "sed" },
  oil: { label: "Nappe d'hydrocarbures", unit: "indice", max: 20, field: "oil", key: "oil" },
  waste: { label: "Déchets", unit: "indice", max: 30, field: "wasteF", key: "waste" },
  bio: { label: "Biodiversité aquatique", unit: "indice /100", max: 100, field: "bio", key: "bio" },
};

export const IMPACTS: { k: keyof Impacts; label: string; icon: string; low: string }[] = [
  { k: "health", label: "Santé humaine", icon: "🩺", low: "Eau de la ville et poissons risqués à consommer." },
  { k: "aquatic", label: "Vie aquatique", icon: "🐟", low: "Habitat hostile : asphyxie, toxicité ou chaleur." },
  { k: "biodiversity", label: "Biodiversité", icon: "🦩", low: "Les hérons et de nombreuses espèces disparaissent." },
  { k: "soil", label: "Sols", icon: "🟫", low: "L'irrigation et les berges transfèrent les polluants au sol." },
  { k: "agriculture", label: "Agriculture", icon: "🌽", low: "Cultures jaunies, récoltes moins sûres." },
  { k: "fisheries", label: "Pêche", icon: "🎣", low: "Stocks en baisse, bateaux à quai." },
  { k: "tourism", label: "Tourisme", icon: "⛱️", low: "Plage désertée, drapeau rouge." },
];

const profileValue = (f: Fields, v: Variable, i: number) =>
  v === "temp" ? 15 + f.dT[i] : v === "waste" ? f.wasteF[i] + f.wasteB[i] : f[VARS[v].field][i];

/** extrêmes, comparaison amont/aval et contamination qui subsiste */
export function Persistence({ game }: { game: Game }) {
  const sim = game.sim;
  if (!sim.hasPollution()) return null;
  const r = sim.residual(), up = sim.sample("A"), down = sim.sample("B");
  const sources = sim.everPolluted();
  const lastAction = Object.values(sim.actions).sort((a, b) => b! - a!)[0];
  const items: [string, number, number, string][] = [
    ["Sédiments (métaux)", r.sediment, 8, r.sediment.toFixed(0)], ["Bioaccumulation poissons", r.fish, 3, r.fish.toFixed(1)], ["Sols irrigués", r.soil, 8, r.soil.toFixed(0)],
    ["Berges : hydrocarbures", r.bankOil, 0.8, r.bankOil.toFixed(1)], ["Berges : déchets", r.bankWaste, 5, r.bankWaste.toFixed(1)], ["Microplastiques", r.micro, 0.3, r.micro.toFixed(2)],
  ];
  return (
    <section className="card space-y-1 text-xs text-slate-300">
      <h3 className="panel-title">Persistance et extrêmes · jour {sim.t.toFixed(0)}</h3>
      <p>Sources : {sources.filter((p) => sim.sources[p] !== undefined && sim.sourceStrength(p) > 0.3).length} active(s) sur {sources.length} déclenchée(s)
        {lastAction !== undefined && ` · ${(sim.t - lastAction).toFixed(0)} j depuis la dernière intervention`}</p>
      <p>O₂ minimal historique : <b>{sim.peak.doMin.toFixed(1)} mg/L</b> · Amont → aval (B) : {up.dox.toFixed(1)} → {down.dox.toFixed(1)} mg/L</p>
      <p>Maxima : DBO₅ {sim.peak.bod.toFixed(0)} mg/L · métaux {sim.peak.metal.toFixed(0)} µg/L · +{sim.peak.dT.toFixed(1)} °C</p>
      <p className="font-semibold text-white">Contamination résiduelle (indices illustratifs)</p>
      <ul className="grid grid-cols-2 gap-x-2">
        {items.map(([k, v, lim, txt]) => <li key={k} className={v > lim ? "font-bold text-amber-200" : ""}>{v > lim ? "▲ " : "✓ "}{k} : {txt}</li>)}
      </ul>
      <p className="text-[11px] text-slate-400">Une eau redevenue claire ne signifie pas un écosystème rétabli.</p>
    </section>
  );
}

export function DisclaimerBadge() {
  return (
    <p className="rounded-lg border border-amber-300/30 bg-amber-300/10 px-2 py-1.5 text-[11px] leading-snug text-amber-200">
      ⚠ Valeurs simulées à but pédagogique — ni mesures de terrain, ni prévisions validées.
    </p>
  );
}

function SampleTable({ samples }: { samples: { name: string; s: Sample }[] }) {
  const rows: [string, (s: Sample) => number, number, (s: Sample) => boolean][] = [
    ["Température °C", (s) => s.temp, 1, (s) => s.temp > 17],
    ["O₂ dissous mg/L", (s) => s.dox, 1, (s) => s.dox < 6],
    ["DBO₅ mg/L", (s) => s.bod, 1, (s) => s.bod > 5],
    ["E. coli /100 mL", (s) => s.path, 0, (s) => s.path > 900],
    ["Métaux µg/L", (s) => s.metal, 0, (s) => s.metal > 10],
    ["Métaux sédiments", (s) => s.sed, 0, (s) => s.sed > 8],
    ["Hydrocarbures", (s) => s.oil, 1, (s) => s.oil > 2],
    ["Déchets", (s) => s.waste, 0, (s) => s.waste > 6],
    ["Biodiversité /100", (s) => s.bio, 0, (s) => s.bio < 70],
  ];
  return (
    <table className="w-full text-xs tabular-nums">
      <thead>
        <tr className="text-slate-400">
          <th className="py-1 text-left font-medium">Paramètre</th>
          {samples.map((x) => <th key={x.name} className="py-1 text-right font-medium">{x.name}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, get, d, bad]) => (
          <tr key={label} className="border-t border-white/10">
            <td className="py-1 text-slate-300">{label}</td>
            {samples.map((x) => (
              <td key={x.name} className={`py-1 text-right ${bad(x.s) ? "font-bold text-rose-300" : ""}`}>
                {get(x.s).toFixed(d)}{bad(x.s) ? " ▲" : ""}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Dashboard({ game }: { game: Game }) {
  const sim = game.sim;
  const inv = game.mode === "investigate" ? game.inv : null;

  // Enquête non résolue : seules les analyses d'échantillons sont disponibles
  if (inv && game.blind) {
    const latest = (["A", "B", "C"] as const)
      .map((k) => ({ k, s: [...inv.samples].reverse().find((x) => x.station === k) }))
      .filter((x) => x.s)
      .map((x) => ({ name: `${x.k} · j${x.s!.day.toFixed(0)}`, s: x.s! }));
    return (
      <div className="space-y-3">
        <h3 className="panel-title">Carnet d'analyses</h3>
        {latest.length ? <SampleTable samples={latest} /> : (
          <p className="text-sm text-slate-300">Aucun échantillon. Cliquez sur les stations 🧪 dans la vallée. La station A (amont) sert de référence.</p>
        )}
        <p className="text-xs text-slate-400">▲ = valeur inhabituelle par rapport à une rivière saine.</p>
        <DisclaimerBadge />
      </div>
    );
  }

  const tabs: [Tab, string][] = [["measures", "Mesures"], ["profile", "Amont→Aval"], ["timeline", "Évolution"], ["impacts", "Impacts"]];
  const v = VARS[game.variable];
  const snap = sim.snapshot;

  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-lg bg-white/5 p-1" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={game.tab === id} className={`tab ${game.tab === id ? "tab-on" : ""}`}
            onClick={() => { game.tab = id; game.emit(); }}>{label}</button>
        ))}
      </div>

      {(game.tab === "profile" || game.tab === "timeline") && (
        <select className="select" value={game.variable} aria-label="Variable affichée"
          onChange={(e) => { game.variable = e.target.value as Variable; game.emit(); }}>
          {Object.entries(VARS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
        </select>
      )}

      {game.tab === "measures" && (
        <>
          <SampleTable samples={[{ name: "A amont", s: sim.sample("A") }, { name: "B aval", s: sim.sample("B") }, { name: "C estuaire", s: sim.sample("C") }]} />
          {snap && (
            <div>
              <h4 className="mb-1 text-xs font-semibold text-slate-200">Station B : avant (j{snap.day.toFixed(0)}) / après</h4>
              <SampleTable samples={[{ name: "Avant", s: snap.B }, { name: "Maintenant", s: sim.sample("B") }]} />
            </div>
          )}
        </>
      )}

      {game.tab === "profile" && (
        <>
          <LineChart
            unit={v.unit} yMin={v.min ?? 0} yMax={v.max} threshold={v.threshold}
            xLabel={["⛰ source (amont)", "mer (aval) 🌊"]}
            markers={[{ x: POS.stationA, label: "A" }, { x: 0.34, label: "Usines" }, { x: POS.city + 0.02, label: "Ville" }, { x: POS.farm + 0.01, label: "Champs" }, { x: POS.marsh + 0.01, label: "Marais" }, { x: POS.stationC, label: "C" }]}
            series={[
              { label: "Maintenant", color: "#4fd1ff", points: Array.from({ length: N }, (_, i) => [(i + 0.5) / N, profileValue(sim.f, game.variable, i)]) },
              ...(snap ? [{ label: `Avant intervention (j${snap.day.toFixed(0)})`, color: "#ff9f6b", dashed: true, points: Array.from({ length: N }, (_, i) => [(i + 0.5) / N, profileValue(snap.f, game.variable, i)] as [number, number]) }] : []),
            ]}
          />
          <p className="text-xs text-slate-400">
            Amont (A) : {profileValue(sim.f, game.variable, cellOf(POS.stationA)).toFixed(1)} · aval (B) : {profileValue(sim.f, game.variable, cellOf(POS.stationB)).toFixed(1)} {v.unit}
          </p>
        </>
      )}

      {game.tab === "timeline" && (
        <LineChart
          unit={v.unit} yMin={v.min ?? 0} yMax={v.max} threshold={v.threshold}
          xLabel={["jour 0", `jour ${sim.t.toFixed(0)}`]}
          markers={snap ? [{ x: snap.day, label: "intervention" }] : []}
          series={([["A", "#8ee6a8", "A amont"], ["B", "#4fd1ff", "B aval"], ["C", "#c9a6ff", "C estuaire"]] as const).map(([k, color, label]) => ({
            label, color, points: [...sim.history.map((h) => [h.t, h[k][v.key] as number] as [number, number]), [sim.t, sim.sample(k)[v.key] as number]],
          }))}
        />
      )}

      {game.tab === "impacts" && (
        <div className="space-y-2.5">
          {IMPACTS.map((i) => <Bar key={i.k} icon={i.icon} label={i.label} value={game.impacts[i.k]} before={snap?.impacts[i.k]} />)}
          {IMPACTS.filter((i) => game.impacts[i.k] < 60).slice(0, 3).map((i) => (
            <p key={i.k} className="text-xs text-rose-200">{i.icon} {i.low}</p>
          ))}
          {snap && <p className="text-[11px] text-slate-400">Le trait blanc indique le niveau avant intervention.</p>}
        </div>
      )}
      <Persistence game={game} />
      <DisclaimerBadge />
    </div>
  );
}
