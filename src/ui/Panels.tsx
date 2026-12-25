import { POLLUTIONS, type PollutionId } from "../sim/model";
import { ACTIONS, SCENARIOS, verdict, VERDICT_LABEL, actionById } from "../sim/content";
import { GUIDE } from "../game/guide";
import type { Game } from "../game/Game";

export const VERDICT_CLASS = { eff: "chip-ok", part: "chip-part", no: "chip-no", risk: "chip-risk" } as const;

export function GuidedPanel({ game }: { game: Game }) {
  const i = game.guideStep;
  const s = GUIDE[i];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Visite guidée · {i + 1}/{GUIDE.length}</span>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={game.guideAuto} onChange={(e) => { game.guideAuto = e.target.checked; game.guideElapsed = 0; game.emit(); }} />
          Lecture auto (≈ 4 min)
        </label>
      </div>
      <div className="flex gap-1" aria-hidden>
        {GUIDE.map((g, k) => (
          <button key={g.title} tabIndex={-1} title={g.title} onClick={() => game.goStep(k)}
            className={`h-1.5 flex-1 rounded-full ${k < i ? "bg-cyan-500" : k === i ? "bg-cyan-200" : "bg-white/15"}`} />
        ))}
      </div>
      <h2 className="text-lg font-bold leading-tight text-white">{s.title}</h2>
      <p className="text-sm leading-relaxed text-slate-200">{s.text}</p>
      <p className="rounded-lg border-l-4 border-cyan-400 bg-cyan-400/10 px-3 py-2 text-sm font-medium text-cyan-100">💡 {s.takeaway}</p>
      <div className="flex gap-2">
        <button className="btn" disabled={i === 0} onClick={() => game.goStep(i - 1)}>← Précédent</button>
        {i < GUIDE.length - 1 ? (
          <button className="btn btn-primary flex-1" onClick={() => game.goStep(i + 1)}>Suivant →</button>
        ) : (
          <button className="btn btn-primary flex-1" onClick={() => { game.modal = "compare"; game.emit(); }}>Comparer les 5 pollutions</button>
        )}
      </div>
      {i === GUIDE.length - 1 && <button className="btn w-full" onClick={() => game.startInvestigation()}>🔎 À la classe de mener l'enquête</button>}
    </div>
  );
}

function ActionList({ game }: { game: Game }) {
  const active = Object.keys(game.sim.sources) as PollutionId[];
  return (
    <div className="space-y-1.5">
      {ACTIONS.map((a) => {
        const on = game.sim.actions[a.id] !== undefined;
        const eff = game.sim.eff(a.id);
        const vs = active.map((p) => ({ p, ...verdict(p, a.id) }));
        return (
          <div key={a.id} className={`rounded-lg border p-2 ${on ? "border-emerald-400/50 bg-emerald-400/10" : "border-white/10 bg-white/5"}`}>
            <div className="flex items-center gap-2">
              <span className="text-lg" aria-hidden>{a.icon}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => game.pick(`site:${a.id}`)}>
                <span className="block text-[13px] font-semibold leading-tight text-white">{a.name}</span>
                <span className="text-[11px] text-slate-400">{a.kind} · {a.cost} · {a.delay}</span>
              </button>
              <button className={`btn btn-sm ${on ? "" : "btn-primary"}`} aria-pressed={on} onClick={() => game.toggleAction(a.id)}>
                {on ? "Retirer" : "Activer"}
              </button>
            </div>
            {on && eff < 1 && <div className="mt-1.5 h-1 rounded bg-white/10"><div className="h-full rounded bg-emerald-400" style={{ width: `${eff * 100}%` }} /></div>}
            {on && vs.map((x) => (
              <p key={x.p} className="mt-1.5 text-[11px] leading-snug text-slate-300">
                <span className={`chip ${VERDICT_CLASS[x.v]}`}>{VERDICT_LABEL[x.v]}</span> {vs.length > 1 && <b>{SCENARIOS[x.p].short} : </b>}{x.text}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function LabPanel({ game }: { game: Game }) {
  const sim = game.sim;
  const key = game.labKey;
  const sc = key === "free" ? null : SCENARIOS[key];
  const list: PollutionId[] = key === "free" ? POLLUTIONS : [key];
  return (
    <div className="space-y-3">
      <h2 className="panel-title">Laboratoire libre</h2>
      <div className="grid grid-cols-3 gap-1.5">
        {POLLUTIONS.map((p) => (
          <button key={p} className={`scen ${key === p ? "scen-on" : ""}`} onClick={() => game.selectLab(p)}>
            <span aria-hidden className="text-lg">{SCENARIOS[p].icon}</span>{SCENARIOS[p].short}
          </button>
        ))}
        <button className={`scen ${key === "free" ? "scen-on" : ""}`} onClick={() => game.selectLab("free")}>
          <span aria-hidden className="text-lg">🧩</span>Mélange
        </button>
      </div>
      <p className="text-[11px] text-slate-400">Chaque scénario garde son propre état : vous pouvez passer de l'un à l'autre pour comparer.</p>

      {sc && (
        <details className="card" open={sim.sources[key as PollutionId] === undefined}>
          <summary className="cursor-pointer text-sm font-semibold text-white">{sc.title}</summary>
          <dl className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
            <div><dt className="dt">Nature</dt><dd>{sc.nature}</dd></div>
            <div><dt className="dt">Source</dt><dd>{sc.source}</dd></div>
            <div><dt className="dt">Transport</dt><dd>{sc.transport}</dd></div>
            <div><dt className="dt">Effets en aval</dt><dd>{sc.downstream}</dd></div>
            <div><dt className="dt">Remèdes</dt><dd>{sc.remediation}</dd></div>
            <div><dt className="dt">Prévention</dt><dd>{sc.prevention}</dd></div>
            <div><dt className="dt">Persistance</dt><dd>{sc.persistence}</dd></div>
          </dl>
        </details>
      )}

      <div className="flex flex-wrap gap-1.5">
        {list.map((p) => {
          const on = sim.sources[p] !== undefined;
          return (
            <button key={p} className={`btn ${on ? "btn-danger" : "btn-warn"} ${key === "free" ? "btn-sm" : "w-full"}`}
              onClick={() => (on ? game.stopSource(p) : game.triggerPollution(p))}>
              {on ? "⏹ Arrêter" : "☣ Déclencher"} {key === "free" ? SCENARIOS[p].short : on ? "le rejet" : "la pollution"}
            </button>
          );
        })}
      </div>

      <label className="block text-xs text-slate-300">
        Intensité du rejet : <b>{Math.round(sim.intensity * 100)} %</b>
        <input type="range" min={0.3} max={1.7} step={0.1} value={sim.intensity} className="w-full accent-cyan-400"
          onChange={(e) => { sim.intensity = Number(e.target.value); game.emit(); }} />
      </label>
      <label className="block text-xs text-slate-300">
        Débit de la rivière : <b>{sim.flow < 0.8 ? "étiage (sécheresse)" : sim.flow > 1.3 ? "crue" : "normal"}</b>
        <input type="range" min={0.5} max={2} step={0.1} value={sim.flow} className="w-full accent-cyan-400"
          onChange={(e) => { sim.flow = Number(e.target.value); game.emit(); }} />
        <span className="text-[11px] text-slate-400">Moins d'eau = moins de dilution et transport plus lent.</span>
      </label>

      <div className="flex gap-2">
        <button className="btn btn-sm flex-1" onClick={() => game.skip(5)}>⏩ +5 jours</button>
        <button className="btn btn-sm flex-1" onClick={() => game.skip(30)}>⏩ +30 jours</button>
        <button className="btn btn-sm flex-1" onClick={() => { game.modal = "report"; game.emit(); }}>📄 Rapport</button>
      </div>

      <h3 className="panel-title">Solutions</h3>
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={game.showSites} onChange={(e) => { game.showSites = e.target.checked; game.emit(); }} />
        Afficher les chantiers dans la vallée
      </label>
      <ActionList game={game} />
    </div>
  );
}

export function InvestigatePanel({ game }: { game: Game }) {
  const inv = game.inv!;
  const sc = SCENARIOS[inv.culprit];
  const acted = Object.keys(game.sim.actions).length > 0;
  const recovered = acted && game.impacts.aquatic >= 80 && game.impacts.biodiversity >= 70;
  const steps = [
    { done: game.sampledBoth, t: "Prélever en amont (A) et en aval (B ou C)", h: "Cliquez sur les stations 🧪." },
    { done: inv.inspected.length >= 2, t: `Inspecter des suspects (${inv.inspected.length} vu(s), 2 minimum)`, h: "Cliquez sur les 🔍 près de la zone industrielle." },
    { done: inv.solved, t: "Identifier la cause", h: "Recoupez analyses et observations." },
    { done: acted, t: "Mettre en œuvre des solutions", h: "Cliquez sur un chantier ou utilisez la liste." },
    { done: recovered, t: "Suivre le rétablissement", h: "Vie aquatique ≥ 80 et biodiversité ≥ 70. Accélérez le temps." },
  ];
  const current = steps.findIndex((s) => !s.done);
  return (
    <div className="space-y-3">
      <h2 className="panel-title">Enquête environnementale</h2>
      <p className="rounded-lg border border-rose-400/40 bg-rose-500/10 p-2.5 text-[13px] leading-snug text-rose-100">🚨 {sc.alert}</p>
      <ol className="space-y-1.5">
        {steps.map((s, k) => (
          <li key={k} className={`flex gap-2 rounded-lg p-2 ${k === current ? "bg-cyan-400/10 ring-1 ring-cyan-400/40" : "bg-white/5"}`}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${s.done ? "bg-emerald-400 text-slate-900" : "bg-white/15"}`}>{s.done ? "✓" : k + 1}</span>
            <span className="text-[13px] leading-tight text-slate-100">{s.t}{k === current && <em className="mt-0.5 block text-[11px] not-italic text-cyan-200">{s.h}</em>}</span>
          </li>
        ))}
      </ol>
      {!inv.solved && (
        <>
          <div className="flex gap-2">
            <button className="btn btn-sm flex-1" onClick={() => game.flyTo("industry")}>🏭 Voir les suspects</button>
            <button className="btn btn-sm flex-1" onClick={() => game.flyTo("overview")}>🧪 Voir les stations</button>
          </div>
          <button className="btn btn-primary w-full" disabled={!game.sampledBoth || inv.inspected.length < 2}
            onClick={() => { game.modal = "diagnose"; game.emit(); }}>🧠 Poser mon diagnostic</button>
          {(!game.sampledBoth || inv.inspected.length < 2) && <p className="text-[11px] text-slate-400">Disponible après les étapes 1 et 2.</p>}
        </>
      )}
      {inv.solved && (
        <>
          <p className="card text-xs leading-relaxed text-slate-300"><b className="text-white">{sc.title}.</b> {sc.transport}</p>
          {recovered && <p className="rounded-lg bg-emerald-400/15 p-2.5 text-sm font-semibold text-emerald-200">🎉 La rivière se rétablit ! Consultez le rapport : certains risques peuvent subsister.</p>}
          <div className="flex gap-2">
            <button className="btn btn-sm flex-1" onClick={() => game.skip(5)}>⏩ +5 j</button>
            <button className="btn btn-sm flex-1" onClick={() => game.skip(30)}>⏩ +30 j</button>
            <button className="btn btn-sm btn-primary flex-1" onClick={() => { game.modal = "report"; game.emit(); }}>📄 Rapport final</button>
          </div>
          <h3 className="panel-title">Boîte à outils</h3>
          <ActionList game={game} />
        </>
      )}
      <button className="btn btn-sm w-full" onClick={() => game.startInvestigation()}>↻ Nouvelle enquête</button>
    </div>
  );
}

export function InspectCard({ game }: { game: Game }) {
  const ins = game.inspect;
  if (!ins) return null;
  const close = () => { game.inspect = null; game.emit(); };
  const sim = game.sim;
  let icon = "", title = "", body: React.ReactNode = null;

  if (ins.kind === "alert" && game.inv) {
    icon = "🚨";
    title = "Alerte pollution !";
    body = (
      <>
        <p>{SCENARIOS[game.inv.culprit].alert}</p>
        <p className="text-slate-400">Vous êtes l'inspecteur ou l'inspectrice de l'environnement. Prélevez, observez, diagnostiquez, puis restaurez la rivière.</p>
        <button className="btn btn-primary w-full" onClick={close}>Commencer l'enquête</button>
      </>
    );
  } else if (ins.kind === "station") {
    const names = { A: "Station A — amont (référence)", B: "Station B — aval de la zone industrielle", C: "Station C — estuaire" };
    icon = "🧪";
    title = names[ins.id];
    const s = sim.sample(ins.id);
    const taken = game.inv?.samples.filter((x) => x.station === ins.id).pop();
    const show = game.mode === "investigate" ? taken : s;
    body = (
      <>
        {show ? (
          <ul className="grid grid-cols-2 gap-1.5 tabular-nums">
            {[["Température", `${show.temp.toFixed(1)} °C`], ["Oxygène", `${show.dox.toFixed(1)} mg/L`], ["DBO₅", `${show.bod.toFixed(1)} mg/L`], ["E. coli", `${show.path.toFixed(0)}/100 mL`], ["Métaux", `${show.metal.toFixed(0)} µg/L`], ["Sédiments", show.sed.toFixed(0)], ["Hydrocarbures", show.oil.toFixed(1)], ["Déchets", show.waste.toFixed(0)]].map(([k, v]) => (
              <li key={k} className="rounded bg-white/5 px-2 py-1"><span className="block text-[10px] text-slate-400">{k}</span><b>{v}</b></li>
            ))}
          </ul>
        ) : <p>La sonde attend un prélèvement : eau, sédiments et observation des berges.</p>}
        {game.mode === "investigate" && <button className="btn btn-primary w-full" onClick={() => game.takeSample(ins.id)}>🧪 Prélever un échantillon</button>}
      </>
    );
  } else if (ins.kind === "source") {
    const sc = SCENARIOS[ins.id];
    const active = sim.sources[ins.id] !== undefined;
    const flowing = sim.sourceStrength(ins.id) > 0.2;
    const investigating = game.mode === "investigate" && !game.inv!.solved;
    const names: Record<PollutionId, string> = { thermal: "Canal de refroidissement", wastewater: "Canalisation de rejet", metals: "Atelier de traitement de surface", oil: "Cuve à fioul", waste: "Dépôt en bord de berge" };
    const calm: Record<PollutionId, string> = {
      thermal: "Le canal rejette de l'eau à température normale, sans vapeur.",
      wastewater: "Rien d'anormal ne s'écoule de la canalisation.",
      metals: "Le petit tuyau est sec : pas de rejet visible.",
      oil: "La cuve est intacte, aucune trace au sol.",
      waste: "La berge est propre, aucun dépôt.",
    };
    icon = active && flowing ? "⚠️" : "🔍";
    title = names[ins.id];
    body = (
      <>
        <p>{active ? (flowing ? sc.clue : "La source est désormais maîtrisée : le rejet est fortement réduit.") : calm[ins.id]}</p>
        {!investigating && <p className="text-slate-400"><b className="text-slate-200">{sc.title}.</b> {sc.source}</p>}
        {game.mode === "lab" && (
          <button className="btn btn-warn w-full" onClick={() => {
            if (game.labKey !== "free" && game.labKey !== ins.id) game.selectLab(ins.id);
            if (game.sim.sources[ins.id] !== undefined) game.stopSource(ins.id);
            else game.triggerPollution(ins.id);
          }}>{active ? "⏹ Arrêter ce rejet" : "☣ Déclencher ce rejet"}</button>
        )}
      </>
    );
  } else if (ins.kind === "site") {
    const a = actionById[ins.id];
    const on = sim.actions[ins.id] !== undefined;
    const active = Object.keys(sim.sources) as PollutionId[];
    icon = a.icon;
    title = a.name;
    body = (
      <>
        <p>{a.how}</p>
        <p className="text-[11px] text-slate-400">{a.kind} · coût {a.cost} · délai {a.delay}</p>
        {on && active.map((p) => {
          const v = verdict(p, ins.id);
          return <p key={p}><span className={`chip ${VERDICT_CLASS[v.v]}`}>{VERDICT_LABEL[v.v]}</span> {v.text}</p>;
        })}
        {!on && <p className="text-cyan-200">Est-ce adapté à ce que vous observez ? Activez pour le vérifier.</p>}
        <button className={`btn w-full ${on ? "" : "btn-primary"}`} onClick={() => game.toggleAction(ins.id)}>{on ? "Retirer l'installation" : "🔨 Mettre en œuvre"}</button>
      </>
    );
  }

  return (
    <div className="inspect" role="dialog" aria-label={title}>
      <div className="flex items-start gap-2">
        <span className="text-2xl" aria-hidden>{icon}</span>
        <h3 className="flex-1 text-base font-bold leading-tight text-white">{title}</h3>
        <button className="btn btn-sm" aria-label="Fermer" onClick={close}>✕</button>
      </div>
      <div className="mt-2 space-y-2 text-[13px] leading-relaxed text-slate-200">{body}</div>
    </div>
  );
}
