import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Experiments } from "./Experiments";
import { Debrief } from "./Mission";
import { POLLUTIONS, Sim, type ActionId, type PollutionId } from "../sim/model";
import { actionById, REFERENCES, SCENARIOS, verdict, VERDICT_LABEL } from "../sim/content";
import type { Game, Variable } from "../game/Game";
import { IMPACTS, DisclaimerBadge } from "./Dashboard";
import { LineChart } from "./Charts";
import { VERDICT_CLASS } from "./Panels";
import { downloadProject } from "../export";

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal print-area" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0d2231] px-4 py-3">
          <h2 className="text-lg font-bold text-white">{title}</h2>
          <button className="btn btn-sm no-print" onClick={onClose} autoFocus>✕ Fermer</button>
        </header>
        <div className="space-y-4 p-4 text-sm text-slate-200">{children}</div>
      </div>
    </div>
  );
}

function Diagnose({ game }: { game: Game }) {
  const [pick, setPick] = useState<PollutionId | null>(null);
  const inv = game.inv!;
  const down = [...inv.samples].reverse().find((s) => s.station !== "A");
  const up = [...inv.samples].reverse().find((s) => s.station === "A");
  if (!game.canDiagnose || !up || !down) return <p>Prélevez en amont et en aval, puis inspectez au moins deux suspects avant de conclure.</p>;
  const proofs: [Variable, string, string][] = [
    ["dox", "Oxygène dissous (mg/L)", `${up.dox.toFixed(1)} → ${down.dox.toFixed(1)}`],
    ["bod", "DBO₅ (mg/L)", `${up.bod.toFixed(1)} → ${down.bod.toFixed(1)}`],
    ["temp", "Température (°C)", `${up.temp.toFixed(1)} → ${down.temp.toFixed(1)}`],
    ["metal", "Métaux dissous (µg/L)", `${up.metal.toFixed(0)} → ${down.metal.toFixed(0)}`],
    ["oil", "Hydrocarbures (indice)", `${up.oil.toFixed(1)} → ${down.oil.toFixed(1)}`],
    ["waste", "Déchets (indice)", `${up.waste.toFixed(0)} → ${down.waste.toFixed(0)}`],
  ];
  return (
    <>
      <p><b>1. Mon hypothèse.</b> Quelle est la cause la plus probable ?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {POLLUTIONS.map((p) => (
          <button key={p} disabled={inv.wrong.includes(p)} aria-pressed={pick === p} className={`btn justify-start text-left ${pick === p ? "btn-primary" : ""}`} onClick={() => setPick(p)}>
            <span className="mr-2 text-xl">{SCENARIOS[p].icon}</span>{SCENARIOS[p].title}{inv.wrong.includes(p) && " ✗"}
          </button>
        ))}
      </div>
      <p><b>2. Ma preuve.</b> Quelle mesure (amont → aval) la démontre le mieux ?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {proofs.map(([v, label, val]) => (
          <button key={v} className="btn justify-between text-left" disabled={!pick} onClick={() => game.diagnose(pick!, v)}><span>{label}</span><b className="tabular-nums">{val}</b></button>
        ))}
      </div>
      {game.toast?.tone === "warn" && <p role="status" className="rounded-lg bg-amber-300/15 p-2 text-amber-100">{game.toast.text}</p>}
    </>
  );
}

function remainingRisks(game: Game): string[] {
  const s = game.sim;
  const out: string[] = [];
  const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0) / a.length;
  const max = (a: Float32Array) => a.reduce((x, y) => Math.max(x, y), 0);
  for (const p of Object.keys(s.sources) as PollutionId[])
    if (s.sourceStrength(p) > 0.3) out.push(`La source « ${SCENARIOS[p].short} » rejette encore : aucune restauration durable n'est possible.`);
  if (max(s.f.metal) > 10) out.push(`Métaux dissous encore présents (jusqu'à ${max(s.f.metal).toFixed(0)} µg/L, indicateur illustratif).`);
  if (max(s.f.oil) > 1) out.push("Une nappe d'hydrocarbures dérive encore.");
  if (max(s.f.dT) > 1.5) out.push("La rivière reste anormalement chaude.");
  if (max(s.f.bod) > 5) out.push("La charge organique reste élevée en certains points.");
  if (max(s.f.sed) > 8) out.push("Des métaux restent piégés dans les sédiments et peuvent être relargués (crues, dragage).");
  if (s.fishAcc > 3) out.push("Les poissons ont accumulé des métaux : la consommation reste à surveiller.");
  if (s.soil > 8) out.push("Les sols irrigués conservent une contamination : analyses nécessaires avant de cultiver sans restriction.");
  if (max(s.f.oilBank) > 0.8) out.push("Des hydrocarbures subsistent dans les berges et le marais.");
  if (max(s.f.wasteB) > 5) out.push("Des déchets échoués restent à collecter.");
  if (sum(s.f.micro) + sum(s.f.microW) > 0.3) out.push("Des microplastiques ont été dispersés : ils sont pratiquement irrécupérables.");
  if (game.impacts.biodiversity < 85) out.push("La biodiversité n'est pas encore rétablie : la recolonisation prend du temps.");
  if (!out.length) out.push("Risque résiduel faible dans la simulation ; une surveillance et la prévention restent indispensables.");
  return out;
}

function Report({ game }: { game: Game }) {
  const sim = game.sim;
  const sources = sim.everPolluted();
  const actions = Object.keys(sim.actions) as ActionId[];
  const risks = remainingRisks(game);
  const inv = game.mode === "investigate" ? game.inv : null;
  if (game.mission && !game.mission.done) return <p>Le rapport sera disponible à la fin de la mission.</p>;
  if (inv && !inv.solved) return <p>Posez d'abord votre diagnostic : le rapport final sera alors disponible.</p>;
  if (!sources.length) return <p>Aucune pollution n'a été déclenchée dans ce scénario depuis sa dernière réinitialisation. La rivière est en bon état (simulé).</p>;
  const h3 = "mb-1 text-sm font-bold uppercase tracking-wide text-cyan-300";
  return (
    <>
      <p className="text-slate-400">Rapport d'enquête RIVERLAB — jour simulé {sim.t.toFixed(0)}
        {inv && ` · ${inv.samples.length} échantillon(s) · ${inv.wrong.length} fausse(s) piste(s)`}</p>
      <section>
        <h3 className={h3}>Chronologie</h3>
        <ul className="text-xs">
          {sim.events.map((e, k) => (
            <li key={k}>Jour {e.t.toFixed(1)} — {e.type === "start" ? `début du rejet « ${SCENARIOS[e.id as PollutionId].short} »` : e.type === "stop" ? `source « ${SCENARIOS[e.id as PollutionId].short} » arrêtée` : `${actionById[e.id as ActionId].name} ${e.type === "on" ? "engagé(e)" : "retiré(e)"}`}</li>
          ))}
        </ul>
        <p className="mt-1 text-xs"><b>État des sources :</b> {sources.map((p) => `${SCENARIOS[p].short} : ${sim.sources[p] === undefined ? "arrêtée" : sim.sourceStrength(p) > 0.3 ? "active" : "maîtrisée"}`).join(" · ")}</p>
        {actions.length > 0 && <p className="text-xs"><b>Traitements :</b> {actions.map((x) => `${actionById[x].name} (${sim.eff(x) >= 1 ? "en service" : `${Math.round(sim.eff(x) * 100)} %`})`).join(" · ")}</p>}
        {sim.recoveredOil > 0.5 && <p className="text-xs">Hydrocarbures récupérés : {sim.recoveredOil.toFixed(0)} (indice) — déchet dangereux à traiter.</p>}
      </section>
      <section>
        <h3 className={h3}>1. Source de la pollution</h3>
        {sources.map((p) => <p key={p}><b>{SCENARIOS[p].title}.</b> {SCENARIOS[p].source} <br /><span className="text-slate-400">{SCENARIOS[p].transport}</span></p>)}
      </section>
      <section>
        <h3 className={h3}>2. Conséquences observées</h3>
        {sources.map((p) => <p key={p}>{SCENARIOS[p].downstream}</p>)}
        <p className="mt-1 text-slate-300">
          Pics en aval (simulés) : O₂ minimal {sim.peak.doMin.toFixed(1)} mg/L · DBO₅ {sim.peak.bod.toFixed(1)} mg/L · métaux {sim.peak.metal.toFixed(0)} µg/L ·
          hydrocarbures {sim.peak.oil.toFixed(0)} · déchets {sim.peak.waste.toFixed(0)} · échauffement +{sim.peak.dT.toFixed(1)} °C.
        </p>
        <table className="mt-2 w-full text-xs tabular-nums">
          <thead><tr className="text-slate-400"><th className="text-left">Domaine (0–100)</th><th className="text-right">Pire</th><th className="text-right">Actuel</th></tr></thead>
          <tbody>
            {IMPACTS.map((i) => (
              <tr key={i.k} className="border-t border-white/10">
                <td className="py-1">{i.icon} {i.label}</td>
                <td className="text-right text-rose-300">{sim.worst[i.k].toFixed(0)}</td>
                <td className="text-right text-emerald-300">{game.impacts[i.k].toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h3 className={h3}>3. Solutions choisies</h3>
        {!actions.length && <p>Aucune intervention pour l'instant.</p>}
        {actions.map((a) => (
          <div key={a} className="mb-1.5">
            <b>{actionById[a].icon} {actionById[a].name}</b> <span className="text-slate-400">(jour {sim.actions[a]!.toFixed(0)})</span>
            {sources.map((p) => {
              const v = verdict(p, a);
              return <p key={p} className="text-xs"><span className={`chip ${VERDICT_CLASS[v.v]}`}>{VERDICT_LABEL[v.v]}</span> {v.text}</p>;
            })}
          </div>
        ))}
        {sources.map((p) => {
          const missing = SCENARIOS[p].recommended.filter((a) => sim.actions[a] === undefined);
          return missing.length ? <p key={p} className="text-amber-200">Pour aller plus loin : {missing.map((a) => actionById[a].name).join(", ")}.</p> : null;
        })}
      </section>
      <section>
        <h3 className={h3}>4. Risques restants</h3>
        <ul className="list-disc pl-5">{risks.map((r) => <li key={r}>{r}</li>)}</ul>
      </section>
      <section>
        <h3 className={h3}>5. Prévention</h3>
        {sources.map((p) => <p key={p}>{SCENARIOS[p].prevention}</p>)}
      </section>
      <DisclaimerBadge />
      <button className="btn btn-primary no-print" onClick={() => window.print()}>🖨 Imprimer / enregistrer en PDF</button>
    </>
  );
}

function runScenario(p: PollutionId) {
  const s = new Sim();
  s.pollute(p);
  const series: { t: number; bio: number }[] = [];
  const rec = () => series.push({ t: s.t, bio: s.downstreamMean("bio", 0.3) });
  rec();
  for (let d = 0; d < 16; d++) { s.advance(1); rec(); }
  const polluted = s.impacts();
  SCENARIOS[p].recommended.forEach((a) => s.toggleAction(a, true));
  for (let d = 0; d < 40; d++) { s.advance(1); rec(); }
  return { p, polluted, after: s.impacts(), series };
}

const COLORS: Record<PollutionId, string> = { wastewater: "#d6a84a", metals: "#a8d14a", waste: "#ff8a5c", oil: "#b7a6ff", thermal: "#ff5f7a" };

function Compare() {
  const runs = useMemo(() => POLLUTIONS.map(runScenario), []);
  const [when, setWhen] = useState<"polluted" | "after">("polluted");
  return (
    <>
      <p>Même rivière, même protocole : 16 jours de rejet, puis 40 jours avec les solutions adaptées.</p>
      <div className="flex gap-2">
        <button className={`btn btn-sm ${when === "polluted" ? "btn-primary" : ""}`} onClick={() => setWhen("polluted")}>Pendant la pollution</button>
        <button className={`btn btn-sm ${when === "after" ? "btn-primary" : ""}`} onClick={() => setWhen("after")}>Après remédiation</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-center text-xs tabular-nums">
          <thead>
            <tr><th className="text-left">Santé (0–100)</th>{runs.map((r) => <th key={r.p} className="px-1">{SCENARIOS[r.p].icon}<br />{SCENARIOS[r.p].short}</th>)}</tr>
          </thead>
          <tbody>
            {IMPACTS.map((i) => (
              <tr key={i.k}>
                <td className="py-0.5 text-left">{i.icon} {i.label}</td>
                {runs.map((r) => {
                  const v = r[when][i.k];
                  return <td key={r.p} className="p-0.5"><span className="block rounded py-1 font-semibold text-slate-950" style={{ background: v > 75 ? "#5ee0ac" : v > 45 ? "#f7c566" : "#ff8585" }}>{v.toFixed(0)}</span></td>;
                })}
              </tr>
            ))}
            <tr className="border-t border-white/20 align-top text-[11px]"><td className="py-1 text-left">Nature</td>{runs.map((r) => <td key={r.p} className="px-1 py-1">{SCENARIOS[r.p].nature}</td>)}</tr>
            <tr className="align-top text-[11px]"><td className="py-1 text-left">Solutions adaptées</td>{runs.map((r) => <td key={r.p} className="px-1 py-1">{SCENARIOS[r.p].recommended.map((a) => actionById[a].name).join(" + ")}</td>)}</tr>
            <tr className="align-top text-[11px]"><td className="py-1 text-left">Persistance</td>{runs.map((r) => <td key={r.p} className="px-1 py-1 text-slate-400">{SCENARIOS[r.p].persistence}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <div className="mx-auto max-w-xl">
        <h3 className="mb-1 font-semibold text-white">Biodiversité aquatique en aval (le trait vertical = début des solutions)</h3>
        <LineChart unit="indice" yMax={100} xLabel={["jour 0", "jour 56"]} markers={[{ x: 16, label: "solutions" }]}
          series={runs.map((r) => ({ label: SCENARIOS[r.p].short, color: COLORS[r.p], points: r.series.map((x) => [x.t, x.bio]) }))} />
      </div>
      <DisclaimerBadge />
    </>
  );
}

function Help() {
  const h3 = "text-sm font-bold uppercase tracking-wide text-cyan-300";
  return (
    <>
      <h3 className={h3}>Commandes</h3>
      <ul className="list-disc pl-5">
        <li>Glisser : tourner · clic droit ou deux doigts : déplacer · molette ou pincement : zoomer.</li>
        <li>Boutons de zones : transitions de caméra. Cliquez les pastilles dans la vallée pour inspecter, prélever ou construire.</li>
        <li>Clavier : Espace = pause · ← → = étapes de la visite guidée · P = mode Projection · Échap = fermer.</li>
        <li>Outils : 🔬 Scanner (coupe de la rivière) · 🏭 Supervision (automate virtuel) · ⚗️ Expériences (témoin contre intervention) · ⚙ Affichage (qualité, carte 2D, mouvements réduits).</li>
      </ul>
      <h3 className={h3}>Présenter en 3 minutes</h3>
      <ol className="list-decimal pl-5">
        <li>Lancer « Visite guidée » : le documentaire narré enchaîne les 12 chapitres (≈ 3 min 10). Espace = pause, ← → = chapitre.</li>
        <li>Bouton 🔊 : volume de la voix, de l'ambiance, sous-titres et sourdine.</li>
        <li>Insister sur deux contrastes : eau claire mais toxique (métaux) ; chaleur invisible mais réversible.</li>
        <li>Finir par le comparateur, puis proposer au professeur de choisir une solution « inadaptée » dans le labo.</li>
      </ol>
      <h3 className={h3}>Le modèle, honnêtement</h3>
      <p>Rivière découpée en 96 tronçons. Advection, dilution par le débit, dégradation de la DBO et réaération (Streeter-Phelps), sédimentation et relargage des métaux, évaporation et échouage des hydrocarbures, échouage et fragmentation des déchets, dissipation de la chaleur. Les indices (biodiversité, santé, tourisme…) sont des règles pédagogiques. Les coefficients sont choisis pour la lisibilité : ce n'est pas un outil de prévision.</p>
      <h3 className={h3}>Limites à connaître</h3>
      <ul className="list-disc pl-5">
        <li>Temps compressé : la « vie aquatique » peut remonter en quelques dizaines de jours simulés ; une vraie rivière met souvent des mois ou des années.</li>
        <li>Un indice élevé ne signifie pas « sans risque » : sédiments, sols, bioaccumulation et microplastiques sont suivis séparément.</li>
        <li>Les « métaux » sont un indicateur générique, pas la concentration d'un métal précis ; aucun seuil affiché ne prouve une conformité réglementaire.</li>
        <li>Les textes européens cités sont des exemples : ils ne s'appliquent pas automatiquement en Tunisie.</li>
      </ul>
      <h3 className={h3}>Références scientifiques</h3>
      <ul className="space-y-1.5">
        {REFERENCES.map((r) => (
          <li key={r.title}><a className="font-semibold text-cyan-200 underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a><span className="block text-xs text-slate-400">{r.detail}</span></li>
        ))}
      </ul>
      <p className="text-xs text-slate-400">Tous les modèles 3D, textures et icônes sont générés par le code (aucun asset tiers ; les émojis sont ceux du système). Sons d'ambiance et effets : synthèse originale. Voix : enregistrement fourni par le porteur du projet (Google AI Studio). Bibliothèques : Three.js, React, fflate (licences MIT).</p>
      <button className="btn btn-primary" onClick={downloadProject}>⬇ Télécharger le projet complet (ZIP)</button>
    </>
  );
}

export function Modals({ game }: { game: Game }) {
  const open = !!game.modal;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    // le focus reste dans la fenêtre ouverte, puis revient à son point de départ
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = [...document.querySelectorAll<HTMLElement>(".modal button:not(:disabled), .modal input, .modal textarea, .modal a, .modal summary")];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", trap);
    return () => { window.removeEventListener("keydown", trap); before?.focus?.(); };
  }, [open]);
  if (!game.modal) return null;
  const close = () => { game.modal = null; game.emit(); };
  const titles = { report: "Rapport final", compare: "Comparer les cinq pollutions", help: "Aide, méthode et sources", diagnose: "Votre diagnostic", experiment: "Expériences parallèles", mission: "Bilan de mission" };
  return (
    <Shell title={titles[game.modal]} onClose={close}>
      {game.modal === "diagnose" && <Diagnose game={game} />}
      {game.modal === "report" && <Report game={game} />}
      {game.modal === "compare" && <Compare />}
      {game.modal === "help" && <Help />}
      {game.modal === "experiment" && <Experiments />}
      {game.modal === "mission" && <Debrief game={game} />}
    </Shell>
  );
}
