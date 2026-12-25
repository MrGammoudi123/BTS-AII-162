/** Visite guidée commentée (panneau, sous-titres) et mixage audio. */
import { useEffect, useState } from "react";
import type { Game } from "../game/Game";
import { GUIDE } from "../game/guide";
import { SEGMENTS } from "../audio/narrationData";
import { audio } from "../audio/engine";
import { sfx } from "../audio/sound";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function GuidedPanel({ game }: { game: Game }) {
  const i = game.guideStep;
  const s = GUIDE[i];
  const n = game.narrator;
  const seg = SEGMENTS[i];
  const dur = seg.end - seg.start;
  const pos = n.index === i ? n.position : 0;
  const ended = n.status === "ended";
  const playing = !game.paused && !ended;
  const total = SEGMENTS[SEGMENTS.length - 1].end;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Documentaire guidé · {i + 1}/{GUIDE.length}</span>
        <span className="tabular-nums">{clock(seg.start + pos)} / {clock(total)}</span>
      </div>
      <div className="flex gap-1">
        {GUIDE.map((g, k) => (
          <button key={g.title} aria-label={`Chapitre ${k + 1} : ${g.title}`} title={g.title} onClick={() => game.goStep(k)} className="chapter">
            <span style={{ width: `${k < i ? 100 : k === i ? (pos / dur) * 100 : 0}%` }} />
          </button>
        ))}
      </div>
      <h2 className="text-lg font-bold leading-tight text-white">{s.title}</h2>

      <div className="flex gap-1.5">
        <button className="btn px-3" disabled={i === 0} onClick={() => game.goStep(i - 1)} aria-label="Chapitre précédent" title="Précédent (←)">⏮</button>
        <button className="btn btn-primary flex-1" onClick={() => (ended ? game.goStep(i) : game.togglePause())} aria-label={playing ? "Pause" : ended ? "Réécouter" : "Reprendre"}>
          {n.status === "loading" ? "Chargement…" : ended ? "↻ Réécouter" : playing ? "❚❚ Pause" : "▶ Reprendre"}
        </button>
        <button className="btn px-3" onClick={() => game.goStep(i)} aria-label="Rejouer le chapitre" title="Rejouer le chapitre">↺</button>
        <button className="btn px-3" disabled={i === GUIDE.length - 1} onClick={() => game.goStep(i + 1)} aria-label="Chapitre suivant" title="Suivant (→)">⏭</button>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-slate-300">
        <input type="checkbox" checked={game.guideAuto} onChange={(e) => { game.guideAuto = e.target.checked; game.emit(); }} />
        Enchaîner les chapitres automatiquement
      </label>
      {!n.hasVoice && <p className="text-xs text-amber-300">Voix indisponible sur ce navigateur : suivez les sous-titres.</p>}

      <p className="text-sm leading-relaxed" aria-label="Transcription">
        {seg.cues.map((c, k) => (
          <span key={c.t} className={ended ? "text-slate-200" : k === game.cueIndex ? "cue-on" : k < game.cueIndex ? "text-slate-300" : "text-slate-500"}>{c.text} </span>
        ))}
      </p>
      <p className="rounded-lg border-l-4 border-cyan-400 bg-cyan-400/10 px-3 py-2 text-sm font-medium text-cyan-100">💡 {s.takeaway}</p>
      {i === GUIDE.length - 1 && (
        <div className="space-y-2">
          <button className="btn btn-primary w-full" onClick={() => { game.modal = "compare"; game.emit(); }}>Comparer les 5 pollutions</button>
          <button className="btn w-full" onClick={() => game.startInvestigation()}>🔎 À la classe de mener l'enquête</button>
        </div>
      )}
    </div>
  );
}

export function Caption({ game, bottom, left, right, overCard }: { game: Game; bottom: number; left: number; right: number; overCard?: boolean }) {
  if (game.mode !== "guided" || !audio.settings.captions || game.narrator.status === "ended" || game.modal || (game.inspect && !overCard)) return null;
  const cue = SEGMENTS[game.guideStep].cues[game.cueIndex];
  return (
    <div className="subtitles" style={{ bottom, left, right }} aria-hidden>
      <span key={`${game.guideStep}-${game.cueIndex}`}>{cue.text}</span>
    </div>
  );
}

export function Cinematics({ game, left, right, top }: { game: Game; left: number; right: number; top: number }) {
  return (
    <div className="cine-layer" style={{ left, right, top }} aria-hidden>
      {game.mode === "guided" && !game.inspect && (
        <div key={game.guideStep} className="chapter-card">
          <small>Chapitre {game.guideStep + 1}</small>
          <strong>{GUIDE[game.guideStep].title}</strong>
        </div>
      )}
      {game.callout && !game.inspect && <div key={game.callout.id} className="callout">{game.callout.text}</div>}
    </div>
  );
}

export function AudioMixer({ floating = false }: { floating?: boolean }) {
  const [open, setOpen] = useState(false);
  const [, bump] = useState(0);
  const s = audio.settings;
  const set = (p: Partial<typeof s>) => { audio.set(p); bump((x) => x + 1); };
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".mixer")) setOpen(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div className={`mixer ${floating ? "mixer-floating" : "relative"}`}>
      <button className="btn btn-sm" aria-expanded={open} aria-label="Réglages du son" title="Son" onClick={() => setOpen(!open)}>{s.muted ? "🔇" : "🔊"}</button>
      {open && (
        <div className="mixer-pop" role="group" aria-label="Son">
          <label>Voix <b>{Math.round(s.voice * 100)} %</b>
            <input type="range" min={0} max={1.5} step={0.05} value={s.voice} onChange={(e) => set({ voice: Number(e.target.value), muted: false })} />
          </label>
          <label>Ambiance <b>{Math.round(s.ambience * 100)} %</b>
            <input type="range" min={0} max={1.5} step={0.05} value={s.ambience} onChange={(e) => set({ ambience: Number(e.target.value), muted: false })} />
          </label>
          <label>Effets d'interaction <b>{Math.round(s.sfx * 100)} %</b>
            <input type="range" min={0} max={1.5} step={0.05} value={s.sfx} onChange={(e) => set({ sfx: Number(e.target.value), muted: false })} onPointerUp={() => sfx("complete")} />
          </label>
          <label className="row"><input type="checkbox" checked={s.captions} onChange={(e) => set({ captions: e.target.checked })} /> Sous-titres</label>
          <button className={`btn btn-sm w-full ${s.muted ? "btn-warn" : ""}`} aria-pressed={s.muted} onClick={() => set({ muted: !s.muted })}>{s.muted ? "🔇 Réactiver le son" : "Couper tout le son"}</button>
        </div>
      )}
    </div>
  );
}
