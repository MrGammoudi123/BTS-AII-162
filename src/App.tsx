import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Game } from "./game/Game";
import { INTRO_CAPTIONS } from "./game/guide";
import { World, ZONES } from "./world/World";
import { LENSES } from "./sim/content";
import { Dashboard } from "./ui/Dashboard";
import { InspectCard, InvestigatePanel, LabPanel } from "./ui/Panels";
import { AudioMixer, Caption, Cinematics, GuidedPanel } from "./ui/Narration";
import { audio } from "./audio/engine";
import narrationUrl from "../assets/narration/RiverLab_Narration_AI_Studio.mp3";
import { Modals } from "./ui/Modals";
import { downloadProject } from "./export";

function useViewport() {
  const get = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [v, set] = useState(get);
  useEffect(() => {
    const on = () => set(get());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return v;
}

const gameInstance = new Game(narrationUrl);
// accès de diagnostic pour les tests automatisés : uniquement avec ?debug
if (location.search.includes("debug")) Object.assign(window, { __riverlab: gameInstance, __riverlabAudio: audio });

export default function App() {
  const game = gameInstance;
  useSyncExternalStore(game.subscribe, game.getVersion);
  const stage = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<"mission" | "data" | "none">("mission");
  const [showData, setShowData] = useState(true);
  const { w, h } = useViewport();
  // hauteur réelle de la barre de commandes (elle passe sur deux lignes sur petit écran)
  const [ctrlH, setCtrlH] = useState(50);
  const controlsRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setCtrlH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // téléphone tenu à l'horizontale : panneau latéral plutôt que feuille en bas
  const landscape = h < 500 && w > h && w >= 600;
  const mobile = w < 900 && !landscape;
  useEffect(() => { if (landscape) setShowData(false); }, [landscape]);

  useEffect(() => {
    // l'audio ne peut démarrer qu'après un geste de l'utilisateur
    const unlock = () => { audio.unlock(); void game.narrator.load(); };
    const visibility = () => {
      if (!audio.ctx) return;
      if (document.hidden) void audio.ctx.suspend();
      else void audio.ctx.resume();
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [game]);

  useEffect(() => {
    if (!stage.current) return;
    let world: World;
    try {
      world = new World(stage.current, game.tick, game.pick);
    } catch (e) {
      console.error(e);
      setError("Impossible d'initialiser la 3D (WebGL). Essayez un navigateur récent avec l'accélération matérielle activée.");
      return;
    }
    game.attach(world);
    return () => { world.dispose(); game.world = null; };
  }, [game]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,select,textarea,[role=slider],.hold")) return;
      if (e.key === "Escape") {
        if (game.introCaption !== null) game.skipIntro();
        else { game.modal = null; game.inspect = null; game.emit(); }
      }
      if (game.mode === "welcome" || game.modal) return;
      if (e.code === "Space" && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); game.togglePause(); }
      if (game.mode === "guided" && e.key === "ArrowRight") game.goStep(game.guideStep + 1);
      if (game.mode === "guided" && e.key === "ArrowLeft") game.goStep(game.guideStep - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game]);

  const playing = game.mode !== "welcome" && game.introCaption === null;
  const sheetH = sheet === "none" ? 44 : Math.round(h * 0.42);

  const carded = !!game.inspect && game.inspect.kind !== "alert";

  useEffect(() => {
    game.world?.setInsets(
      !playing ? { left: game.introCaption === null && !mobile ? 420 : 0, right: 0, top: 0, bottom: game.introCaption === null && mobile ? Math.round(h * 0.5) : 0 }
        // une fiche ouverte : la scène se recentre dans l'espace qu'elle laisse libre
        : mobile ? { left: 0, right: 0, top: carded ? Math.round(h * 0.5) : 90, bottom: sheetH + 90 }
          : { left: 332, right: showData ? 342 : landscape && carded ? 310 : 0, top: 96, bottom: landscape ? 60 : carded ? Math.round(h * 0.48) : 70 },
    );
  }, [game, playing, mobile, landscape, sheetH, showData, carded, game.world, game.introCaption === null]);

  // sur mobile, ouvrir une fiche replie le panneau pour laisser voir la scène
  useEffect(() => {
    if (mobile && game.inspect && game.inspect.kind !== "alert") setSheet("none");
  }, [mobile, game.inspect]);

  const panel = game.mode === "guided" ? <GuidedPanel game={game} />
    : game.mode === "investigate" ? <InvestigatePanel game={game} />
      : game.mode === "lab" ? <LabPanel game={game} /> : null;

  const lensLocked = game.mode === "investigate" && !game.inv?.solved;
  const lens = LENSES.find((l) => l.id === game.lens)!;
  const openModal = (m: "compare" | "help" | "report") => { game.modal = m; game.emit(); };

  return (
    <main className="app">
      <div ref={stage} className="stage" />
      <div className="vignette" aria-hidden />
      {playing && <Cinematics game={game} left={mobile ? 0 : 332} right={mobile || !showData ? 0 : 342} top={96} />}
      {playing && (!mobile || sheet === "none") && <Caption game={game} bottom={(mobile ? sheetH + 6 : 10) + ctrlH + 8} left={mobile ? 8 : 340} right={mobile || !showData ? 8 : 350} />}
      {!playing && <AudioMixer floating />}
      {error && <div className="absolute inset-x-4 top-20 z-50 rounded-xl bg-rose-900 p-4 text-white">{error}</div>}

      {playing && (
        <header className="topbar">
          <button className="flex items-center gap-2" onClick={() => game.home()} title="Accueil">
            <Logo />
            <span className="hidden text-base font-black tracking-widest text-white sm:block">RIVERLAB</span>
          </button>
          <nav className="flex gap-1 rounded-xl bg-white/10 p-1" aria-label="Modes">
            {([["guided", "🎓", "Visite guidée"], ["investigate", "🔎", "Enquête"], ["lab", "🧪", "Labo libre"]] as const).map(([m, ic, label]) => (
              <button key={m} className={`tab ${game.mode === m ? "tab-on" : ""}`}
                onClick={() => (m === "guided" ? game.startGuided() : m === "investigate" ? game.startInvestigation() : game.startLab())}>
                <span aria-hidden>{ic}</span> <span className={mobile && game.mode !== m ? "sr-only" : ""}>{label}</span>
              </button>
            ))}
          </nav>
          <div className="flex gap-1">
            <AudioMixer />
            <button className="btn btn-sm" onClick={() => openModal("compare")} title="Comparer les scénarios" aria-label="Comparer">⚖️<span className="hidden lg:inline"> Comparer</span></button>
            <button className="btn btn-sm" onClick={() => openModal("report")} title="Rapport" aria-label="Rapport">📄<span className="hidden lg:inline"> Rapport</span></button>
            <button className="btn btn-sm" onClick={() => openModal("help")} title="Aide et références" aria-label="Aide">❔<span className="hidden lg:inline"> Aide</span></button>
          </div>
        </header>
      )}

      {playing && (
        <div className="zonebar" style={mobile ? undefined : { left: 332, right: showData ? 342 : 12 }}>
          {ZONES.map((z) => (
            <button key={z.id} className={`zone ${game.view === z.id ? "zone-on" : ""}`} onClick={() => game.flyTo(z.id)} title={z.label}>
              <span aria-hidden>{z.icon}</span> {z.label}
            </button>
          ))}
        </div>
      )}

      {playing && (
        <div ref={controlsRef} className="controls" style={mobile ? { bottom: sheetH + 6, left: 6, right: 6 } : { left: 332, right: showData ? 342 : 12, bottom: 10 }}>
          <div className="pill">
            <button className="btn btn-sm btn-primary w-9" aria-label={game.paused ? "Reprendre" : "Pause"} onClick={() => game.togglePause()}>
              {game.paused ? "▶" : "❚❚"}
            </button>
            <select className="select !w-auto" aria-label="Vitesse" value={game.speed} onChange={(e) => { game.speed = Number(e.target.value); game.emit(); }}>
              {![0.5, 1, 3, 8].includes(game.speed) && <option value={game.speed}>{game.speed.toLocaleString("fr-FR")} j/s</option>}
              <option value={0.5}>0,5 j/s</option><option value={1}>1 j/s</option><option value={3}>3 j/s</option><option value={8}>8 j/s</option>
            </select>
            <span className="whitespace-nowrap px-1 text-xs font-semibold tabular-nums text-white">Jour {game.sim.t.toFixed(0)}</span>
            <button className="btn btn-sm" onClick={() => game.reset()} title="Réinitialiser ce scénario" aria-label="Réinitialiser">↺</button>
          </div>
          <div className="pill">
            <select className="select !w-auto" aria-label="Vue de la rivière" value={game.lens} disabled={lensLocked}
              title={lensLocked ? "Débloqué après le diagnostic" : "Ce que la rivière montre"}
              onChange={(e) => { game.lens = e.target.value as typeof game.lens; game.emit(); }}>
              {LENSES.map((l) => <option key={l.id} value={l.id}>{l.id === "natural" ? "👁 " : "📡 "}{l.label}</option>)}
            </select>
            <button className="btn btn-sm" aria-label="Tourner à gauche" onClick={() => game.world?.rotate(-0.4)}>⟲</button>
            <button className="btn btn-sm" aria-label="Tourner à droite" onClick={() => game.world?.rotate(0.4)}>⟳</button>
            <button className="btn btn-sm" aria-label="Zoom avant" onClick={() => game.world?.zoom(0.75)}>＋</button>
            <button className="btn btn-sm" aria-label="Zoom arrière" onClick={() => game.world?.zoom(1.33)}>－</button>
          </div>
          {game.lens !== "natural" && (
            <div className="pill text-[11px] text-white">
              <span>{lens.low}</span>
              <span className="h-2 w-24 rounded-full" style={{ background: "linear-gradient(90deg,#1a8ced,#33d98c,#ffd126,#db1f38)" }} />
              <span>{lens.high}</span>
            </div>
          )}
        </div>
      )}

      {playing && !mobile && (
        <>
          <aside className="side left-3">{panel}</aside>
          {showData ? (
            <aside className="side right-3">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="panel-title !mb-0">Tableau de bord</h2>
                <button className="btn btn-sm" onClick={() => setShowData(false)}>Masquer ›</button>
              </div>
              <Dashboard game={game} />
            </aside>
          ) : (
            <button className="btn absolute right-3 top-16 z-20" onClick={() => setShowData(true)}>‹ 📊 Tableau de bord</button>
          )}
        </>
      )}

      {playing && mobile && (
        <section className="sheet" style={{ height: sheetH }}>
          <div className="flex gap-1 px-2 py-1.5">
            <button className={`tab flex-1 ${sheet === "mission" ? "tab-on" : ""}`} onClick={() => setSheet("mission")}>🎯 Mission</button>
            <button className={`tab flex-1 ${sheet === "data" ? "tab-on" : ""}`} onClick={() => setSheet("data")}>📊 Données</button>
            <button className="tab" aria-label="Replier le panneau" onClick={() => setSheet(sheet === "none" ? "mission" : "none")}>{sheet === "none" ? "▲" : "▼"}</button>
          </div>
          {sheet !== "none" && <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">{sheet === "mission" ? panel : <Dashboard game={game} />}</div>}
        </section>
      )}

      {playing && <InspectCard game={game} />}

      {playing && game.toast && !game.inspect && (
        <div key={game.toast.id} className={`toast toast-${game.toast.tone}`} role="status"
          style={mobile ? { top: 96, left: 8, right: 8 } : { top: 100, left: 344, right: showData ? 354 : 12 }}>
          {game.toast.text}
        </div>
      )}

      {game.paused && playing && <div className="paused-badge">❚❚ Simulation en pause</div>}

      {game.mode === "welcome" && game.introCaption === null && !error && (
        <div className="welcome">
          <div className="welcome-card">
            <div className="flex items-center gap-3"><Logo big /><div>
              <h1 className="text-3xl font-black tracking-[0.18em] text-white sm:text-4xl">RIVERLAB</h1>
              <p className="text-sm font-medium text-cyan-200">Sauver la rivière</p>
            </div></div>
            <p className="text-sm leading-relaxed text-slate-200">Une vallée vivante, cinq pollutions industrielles. Observez-les se propager, enquêtez, choisissez les bons remèdes… et découvrez ce qui ne se répare pas.</p>
            <div className="grid gap-2">
              <button className="btn btn-primary btn-lg" onClick={() => game.startGuided()}>🎓 Visite guidée <small>documentaire narré, 3 min</small></button>
              <button className="btn btn-lg" onClick={() => game.startInvestigation()}>🔎 Mener l'enquête <small>cause mystère</small></button>
              <button className="btn btn-lg" onClick={() => game.startLab()}>🧪 Laboratoire libre <small>expérimenter</small></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-sm" onClick={() => game.playIntro()}>🎬 Introduction</button>
              <button className="btn btn-sm" onClick={() => openModal("help")}>❔ Aide & sources</button>
              <button className="btn btn-sm" onClick={downloadProject}>⬇ Projet (ZIP)</button>
            </div>
            <p className="text-[11px] text-slate-400">Simulation pédagogique : les valeurs affichées sont illustratives.</p>
          </div>
        </div>
      )}

      {game.introCaption !== null && (
        <div className="cinema">
          <div className="cinema-bar" />
          <div key={game.introCaption} className="caption">
            <p className="text-2xl font-bold sm:text-4xl">{INTRO_CAPTIONS[game.introCaption][0]}</p>
            <p className="mt-1 text-sm text-cyan-100 sm:text-lg">{INTRO_CAPTIONS[game.introCaption][1]}</p>
          </div>
          <button className="btn pointer-events-auto absolute bottom-4 right-4" onClick={() => game.skipIntro()}>Passer l'introduction ⏭</button>
        </div>
      )}

      <Modals game={game} />
    </main>
  );
}

function Logo({ big }: { big?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={big ? "h-14 w-14 shrink-0" : "h-8 w-8 shrink-0"} aria-hidden>
      <path d="M24 3C24 3 8 22 8 31a16 16 0 0 0 32 0C40 22 24 3 24 3Z" fill="#0ea5c6" />
      <path d="M9 31c5-5 9 3 15 0s9-5 15-1c0 9-7 16-15 16S9 39 9 31Z" fill="#0b6e8f" />
      <path d="M13 30c4-3 7 2 11 0s7-4 11-1" stroke="#c6f4ff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}
