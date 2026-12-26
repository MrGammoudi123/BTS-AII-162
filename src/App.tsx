import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Analytics } from "@vercel/analytics/react";
import { Game } from "./game/Game";
import { INTRO_CAPTIONS } from "./game/guide";
import { World, ZONES } from "./world/World";
import { Map2D } from "./world/Map2D";
import type { Quality, SceneView } from "./world/types";
import { Scanner } from "./ui/Scanner";
import { Scada } from "./ui/Scada";
import { ProfessorBar } from "./ui/Professor";
import { sfx } from "./audio/sound";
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

const pref = <T extends string>(k: string, d: T) => { try { return (localStorage.getItem(k) as T) || d; } catch { return d; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* stockage refusé */ } };

/** la page est elle-même l'application complète : on peut l'enregistrer pour un usage hors ligne */
async function downloadOffline() {
  const html = await (await fetch(location.href.split("?")[0])).text();
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "RiverLab_V3_Hors_ligne.html";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function App() {
  const game = gameInstance;
  useSyncExternalStore(game.subscribe, game.getVersion);
  const stage = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState("");
  const [force2d, setForce2d] = useState(() => location.search.includes("2d") || pref<string>("riverlab-view", "auto") === "2d");
  const [quality, setQuality] = useState<Quality>(() => pref<Quality>("riverlab-quality", "auto"));
  const [calm, setCalm] = useState(() => pref("riverlab-calm", window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "1" : "0") === "1");
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<"mission" | "data" | "none">("mission");
  const [showData, setShowData] = useState(true);
  const { w, h } = useViewport();
  // hauteur réelle de la barre de commandes (elle passe sur deux lignes sur petit écran)
  const [ctrlH, setCtrlH] = useState(50);
  const [profH, setProfH] = useState(130);
  const profRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setProfH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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

  // la vue est remplaçable (3D ↔ 2D) sans rien perdre : tout l'état vit dans `game`
  useEffect(() => {
    if (!stage.current) return;
    let view: SceneView | null = null;
    let timer = 0;
    if (!force2d) {
      try {
        const w = new World(stage.current, game.tick, game.pick);
        w.onContext = (lost) => {
          window.clearTimeout(timer);
          if (lost) {
            setNotice("Affichage 3D interrompu. Récupération en cours… Votre simulation est conservée.");
            timer = window.setTimeout(() => {
              setNotice("La 3D n'a pas pu redémarrer : la carte 2D prend le relais, sans rien perdre.");
              setForce2d(true);
            }, 4000);
          } else setNotice("Affichage 3D rétabli.");
        };
        view = w;
      } catch (e) {
        console.warn("WebGL indisponible", e);
        stage.current.replaceChildren();
        setNotice("La 3D (WebGL) n'est pas disponible sur cet appareil : carte 2D activée, toutes les activités restent possibles.");
      }
    }
    view ??= new Map2D(stage.current, game.tick, game.pick);
    game.attach(view);
    view.flyTo(game.view);
    return () => { window.clearTimeout(timer); view.dispose(); game.world = null; };
  }, [game, force2d]);

  useEffect(() => { game.world?.setQuality(quality); save("riverlab-quality", quality); }, [game, quality, game.world]);
  useEffect(() => { game.world?.setReducedMotion(calm); save("riverlab-calm", calm ? "1" : "0"); document.documentElement.classList.toggle("calm", calm); }, [game, calm, game.world]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 9000);
    return () => window.clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".menu")) setMenu(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,select,textarea,[role=slider],.hold")) return;
      if (e.key === "Escape") {
        if (game.introCaption !== null) game.skipIntro();
        else { if (game.modal) game.modal = null; else if (game.tool) game.tool = null; else game.inspect = null; game.emit(); }
        setMenu(false);
      }
      if (game.mode === "welcome" || game.modal) return;
      if (e.key.toLowerCase() === "p" && !e.ctrlKey && !e.metaKey) game.setProfessor(!game.professor);
      if (e.code === "Space" && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); game.togglePause(); }
      if (game.mode === "guided" && e.key === "ArrowRight") game.goStep(game.guideStep + 1);
      if (game.mode === "guided" && e.key === "ArrowLeft") game.goStep(game.guideStep - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game]);

  const playing = game.mode !== "welcome" && game.introCaption === null;
  const sheetH = sheet === "none" ? 44 : Math.round(h * 0.42);

  const prof = game.professor && playing;
  const carded = !!game.inspect && game.inspect.kind !== "alert";

  useEffect(() => {
    game.world?.setInsets(
      prof ? { left: 0, right: 0, top: 0, bottom: profH + 50 } : !playing ? { left: game.introCaption === null && !mobile ? 420 : 0, right: 0, top: 0, bottom: game.introCaption === null && mobile ? Math.round(h * 0.5) : 0 }
        // une fiche ouverte : la scène se recentre dans l'espace qu'elle laisse libre
        : mobile ? { left: 0, right: 0, top: carded ? Math.round(h * 0.5) : 90, bottom: sheetH + 90 }
          : { left: 332, right: showData ? 342 : landscape && carded ? 310 : 0, top: 96, bottom: landscape ? 60 : carded ? Math.round(h * 0.48) : 70 },
    );
  }, [game, prof, profH, playing, mobile, landscape, sheetH, showData, carded, game.world, game.introCaption === null]);

  // sur mobile, ouvrir une fiche replie le panneau pour laisser voir la scène
  useEffect(() => {
    if (mobile && game.inspect && game.inspect.kind !== "alert") setSheet("none");
  }, [mobile, game.inspect]);

  const panel = game.mode === "guided" ? <GuidedPanel game={game} />
    : game.mode === "investigate" ? <InvestigatePanel game={game} />
      : game.mode === "lab" ? <LabPanel game={game} /> : null;

  const lensLocked = game.blind;
  const lens = LENSES.find((l) => l.id === game.lens)!;
  const openModal = (m: "compare" | "help" | "report") => { game.modal = m; game.emit(); };

  return (
    <main className={`app ${prof ? "professor" : ""} ${game.annotations ? "" : "no-annot"} ${game.world?.kind === "2d" ? "is-2d" : ""}`}>
      <div ref={stage} className="stage" />
      <div className="vignette" aria-hidden />
      {playing && <Cinematics game={game} left={mobile ? 0 : 332} right={mobile || !showData ? 0 : 342} top={96} />}
      {playing && !prof && <Caption game={game} overCard={mobile} bottom={(mobile ? sheetH + 6 : 10) + ctrlH + 8} left={mobile ? 8 : 340} right={mobile || !showData ? 8 : 350} />}
      {prof && <Caption game={game} overCard bottom={profH + 18} left={20} right={20} />}
      {!playing && <AudioMixer floating />}
      {notice && <div className="notice" role="alert">{notice} <button className="btn btn-sm" onClick={() => setNotice("")}>OK</button></div>}
      {game.narrator.blocked && (
        <div className="notice notice-audio" role="alert">
          🔈 Le navigateur a suspendu le son.
          <button className="btn btn-sm btn-primary" onClick={() => { audio.unlock(); game.emit(); }}>Activer le son</button>
          <button className="btn btn-sm" onClick={() => { game.narrator.continueSilently(); game.emit(); }}>Continuer avec les sous-titres</button>
        </div>
      )}

      {playing && !prof && (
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
            <button className="btn btn-sm hide-narrow" onClick={() => openModal("report")} title="Rapport">📄<span className="hidden xl:inline"> Rapport</span></button>
            <button className="btn btn-sm hide-narrow" onClick={() => game.setProfessor(true)} title="Mode Professeur / Projection (P)">📽<span className="hidden xl:inline"> Projection</span></button>
            <div className="menu relative">
              <button className="btn btn-sm" aria-expanded={menu} aria-label="Menu des outils" onClick={() => setMenu(!menu)}>☰<span className="hidden xl:inline"> Outils</span></button>
              {menu && (
                <div className="menu-pop" role="group" aria-label="Outils et affichage" onClick={(e) => { if ((e.target as HTMLElement).closest("button")) setMenu(false); }}>
                  <button className="btn btn-sm" onClick={() => game.openTool("scanner")}>🔬 Scanner de la rivière</button>
                  <button className="btn btn-sm" onClick={() => game.openTool("scada")}>🏭 Supervision industrielle</button>
                  <button className="btn btn-sm" onClick={() => { game.modal = "experiment"; game.emit(); }}>⚗️ Expériences parallèles</button>
                  <button className="btn btn-sm" onClick={() => game.setProfessor(true)}>📽 Mode Projection</button>
                  <button className="btn btn-sm" onClick={() => openModal("compare")}>⚖️ Comparer</button>
                  <button className="btn btn-sm" onClick={() => openModal("report")}>📄 Rapport</button>
                  <button className="btn btn-sm" onClick={() => openModal("help")}>❔ Aide et références</button>
                  <label className="text-xs text-slate-300">Qualité d'affichage
                    <select className="select w-full" value={quality} onChange={(e) => setQuality(e.target.value as Quality)}>
                      <option value="auto">Automatique</option><option value="eco">Éco</option><option value="standard">Standard</option><option value="cinema">Cinéma</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={calm} onChange={(e) => setCalm(e.target.checked)} /> Réduire les mouvements</label>
                  <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={force2d} onChange={(e) => { setForce2d(e.target.checked); save("riverlab-view", e.target.checked ? "2d" : "auto"); }} /> Carte 2D (sans WebGL)</label>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {playing && !prof && (
        <div className="zonebar" style={mobile ? undefined : { left: 332, right: showData ? 342 : 12 }}>
          {ZONES.map((z) => (
            <button key={z.id} className={`zone ${game.view === z.id ? "zone-on" : ""}`} onClick={() => game.flyTo(z.id)} title={z.label}>
              <span aria-hidden>{z.icon}</span> {z.label}
            </button>
          ))}
        </div>
      )}

      {playing && !prof && (
        <div ref={controlsRef} className="controls" style={mobile ? { bottom: sheetH + 6, left: 6, right: 6 } : { left: 332, right: showData ? 342 : 12, bottom: 10 }}>
          <div className="pill">
            <button className="btn btn-sm btn-primary w-9" aria-label={game.paused ? "Reprendre" : "Pause"} onClick={() => game.togglePause()}>
              {game.paused ? "▶" : "❚❚"}
            </button>
            <select className="select !w-auto" aria-label="Vitesse" disabled={game.mode === "guided"} title={game.mode === "guided" ? "Rythme réglé sur la narration" : "Vitesse du temps simulé"} value={game.speed} onChange={(e) => { game.speed = Number(e.target.value); game.emit(); }}>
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

      {playing && !prof && !mobile && (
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

      {playing && !prof && mobile && (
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
      {prof && <ProfessorBar game={game} barRef={profRef} />}
      {playing && game.tool && (
        <section className={`drawer ${game.tool === "scada" ? "drawer-wide" : ""}`} role="dialog" aria-label={game.tool === "scada" ? "Supervision industrielle" : "Scanner scientifique"}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">{game.tool === "scada" ? "🏭 Supervision industrielle (virtuelle)" : "🔬 Scanner scientifique"}</h2>
            <span className="flex gap-1">
              <button className="btn btn-sm btn-primary" onClick={() => game.togglePause()} aria-label={game.paused ? "Reprendre le temps" : "Pause"}>{game.paused ? "▶" : "❚❚"}</button>
              <button className="btn btn-sm" onClick={() => { game.tool = null; game.emit(); }}>✕ Fermer</button>
            </span>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{game.tool === "scada" ? <Scada game={game} /> : <Scanner game={game} />}</div>
        </section>
      )}

      {playing && game.toast && !game.inspect && (
        <div key={game.toast.id} className={`toast toast-${game.toast.tone}`} role="status"
          style={mobile ? { top: 96, left: 8, right: 8 } : { top: 100, left: 344, right: showData ? 354 : 12 }}>
          {game.toast.text}
        </div>
      )}

      {game.paused && playing && <div className="paused-badge">❚❚ Simulation en pause</div>}

      {game.mode === "welcome" && game.introCaption === null && (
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
              <button className="btn btn-sm" onClick={() => { sfx("click"); game.setProfessor(true); }}>📽 Projection</button>
              <button className="btn btn-sm" onClick={downloadProject}>⬇ Sources (ZIP)</button>
              {location.protocol.startsWith("http") && <button className="btn btn-sm" onClick={() => void downloadOffline()}>⬇ Édition hors ligne</button>}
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
      <Analytics />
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
