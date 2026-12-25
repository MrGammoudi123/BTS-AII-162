/** Gestes de terrain : maintenir, tourner une vanne, tirer un barrage, ramasser. */
import { useEffect, useRef, useState } from "react";
import type { Game } from "../game/Game";
import type { ActionId } from "../sim/model";
import { sfx } from "../audio/sound";

export function HoldButton({ label, duration = 1500, onProgress, onDone, tick = "ratchet", color }: {
  label: string; duration?: number; onProgress?: (k: number) => void; onDone: () => void; tick?: "ratchet" | "fill"; color?: string;
}) {
  const [k, setK] = useState(0);
  const raf = useRef(0);
  const holding = useRef(false);
  const stop = () => {
    if (!holding.current) return;
    holding.current = false;
    cancelAnimationFrame(raf.current);
    setK(0);
    onProgress?.(0);
  };
  const start = () => {
    if (holding.current) return;
    holding.current = true;
    const t0 = performance.now();
    let last = 0;
    const step = (now: number) => {
      const v = Math.min(1, (now - t0) / duration);
      setK(v);
      onProgress?.(v);
      if (now - last > 140) { last = now; sfx(tick); }
      if (v >= 1) { holding.current = false; setK(0); onDone(); }
      else raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <button className="hold" style={{ touchAction: "none" }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start(); }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={stop} onBlur={stop}>
      <span className="hold-fill" style={{ width: `${k * 100}%`, background: color }} />
      <span className="relative">{label}</span>
    </button>
  );
}

function ValveWheel({ onProgress, onDone }: { onProgress: (k: number) => void; onDone: () => void }) {
  const [angle, setAngle] = useState(0);
  const total = useRef(0);
  const prev = useRef<number | null>(null);
  const done = useRef(false);
  const TURNS = 540;
  const turn = (delta: number) => {
    if (done.current) return;
    const before = Math.floor(total.current / 30);
    total.current = Math.max(0, Math.min(TURNS, total.current + delta));
    if (Math.floor(total.current / 30) !== before) sfx("valve");
    setAngle(total.current);
    onProgress(total.current / TURNS);
    if (total.current >= TURNS) { done.current = true; onDone(); }
  };
  const read = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI;
  };
  return (
    <div className="flex items-center gap-3">
      <div role="slider" tabIndex={0} aria-label="Vanne de la cuve : tournez dans le sens horaire" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((angle / TURNS) * 100)}
        className="h-28 w-28 shrink-0 cursor-grab rounded-full" style={{ touchAction: "none" }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); prev.current = read(e); }}
        onPointerMove={(e) => {
          if (prev.current === null) return;
          const a = read(e);
          let d = a - prev.current;
          if (d > 180) d -= 360;
          if (d < -180) d += 360;
          prev.current = a;
          turn(d);
        }}
        onPointerUp={() => (prev.current = null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); turn(45); }
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); turn(-45); }
        }}>
        <svg viewBox="-50 -50 100 100" style={{ transform: `rotate(${angle}deg)` }}>
          <circle r="40" fill="none" stroke="#e0483b" strokeWidth="10" />
          {[0, 60, 120].map((a) => <rect key={a} x="-40" y="-4" width="80" height="8" fill="#b9362c" transform={`rotate(${a})`} />)}
          <circle r="11" fill="#f4f1e8" />
          <circle cx="0" cy="-40" r="6" fill="#ffe27a" />
        </svg>
      </div>
      <p>Saisissez le volant et <b>tournez dans le sens horaire</b> pour fermer la vanne. <b className="tabular-nums">{Math.round((angle / TURNS) * 100)} %</b></p>
    </div>
  );
}

function PullBoom({ onProgress, onDone }: { onProgress: (k: number) => void; onDone: () => void }) {
  const [v, setV] = useState(0);
  const release = () => { if (v < 100) { setV(0); onProgress(0); } };
  return (
    <label className="block">
      <span><b>Tirez le barrage</b> d'une rive à l'autre :</span>
      <span className="boom-track">
        <span className="boom-line" style={{ width: `${v}%` }} />
        <input type="range" min={0} max={100} value={v} aria-label="Déployer le barrage flottant"
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Math.floor(n / 12) !== Math.floor(v / 12)) sfx("ratchet");
            setV(n);
            onProgress(n / 100);
            if (n >= 100) onDone();
          }}
          onPointerUp={release} onPointerCancel={release} />
      </span>
      <span className="flex justify-between text-[10px] text-slate-400"><span>Rive sud</span><span>Rive nord</span></span>
    </label>
  );
}

const SPOTS = [[12, 30], [28, 68], [41, 24], [55, 58], [70, 28], [84, 66], [20, 52], [64, 78], [88, 30]];

function Gather({ icons, hint, onProgress, onDone }: { icons: string[]; hint: string; onProgress: (k: number) => void; onDone: () => void }) {
  const [gone, setGone] = useState<number[]>([]);
  const list = useRef<number[]>([]);
  const down = useRef(false);
  const take = (i: number) => {
    if (list.current.includes(i)) return;
    list.current = [...list.current, i];
    setGone(list.current);
    sfx("collect");
    onProgress(list.current.length / SPOTS.length);
    if (list.current.length === SPOTS.length) onDone();
  };
  return (
    <div>
      <p><b>{hint}</b> ({gone.length}/{SPOTS.length})</p>
      <div className="gather" style={{ touchAction: "none" }}
        onPointerDown={(e) => { down.current = true; (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); }}
        onPointerUp={() => (down.current = false)} onPointerLeave={() => (down.current = false)}
        onPointerMove={(e) => {
          if (!down.current) return;
          const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
          const i = el?.dataset.spot;
          if (i !== undefined) take(Number(i));
        }}>
        {SPOTS.map(([x, y], i) => !gone.includes(i) && (
          <button key={i} data-spot={i} style={{ left: `${x}%`, top: `${y}%` }} aria-label="Élément à traiter" onClick={() => take(i)}>{icons[i % icons.length]}</button>
        ))}
      </div>
    </div>
  );
}

/** choisit le geste adapté à l'intervention ; le modèle scientifique n'est déclenché qu'à la fin */
export function Intervention({ game, action }: { game: Game; action: ActionId }) {
  const progress = (k: number) => { game.preview = k > 0 ? { action, k } : null; };
  const done = () => {
    game.preview = null;
    if (game.sim.actions[action] === undefined) game.toggleAction(action);
  };
  useEffect(() => () => { game.preview = null; }, [game, action]);

  if (action === "tank") return <ValveWheel onProgress={progress} onDone={done} />;
  if (action === "booms") return <PullBoom onProgress={progress} onDone={done} />;
  if (action === "cleanup") return <Gather icons={["🥤", "🛢️", "🛍️"]} hint="Glissez pour ramasser les débris des berges" onProgress={progress} onDone={done} />;
  if (action === "dredge") return <Gather icons={["🟤", "🟫"]} hint="Passez la drague sur les poches de vase contaminée" onProgress={progress} onDone={done} />;
  if (action === "riparian") return <Gather icons={["🌱"]} hint="Plantez chaque jeune arbre sur la berge" onProgress={progress} onDone={done} />;
  return <HoldButton label="🔨 Maintenir pour construire" onProgress={progress} onDone={done} />;
}
