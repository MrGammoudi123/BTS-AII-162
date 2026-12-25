/**
 * Ambiance et effets ORIGINAUX, synthétisés en temps réel (aucun fichier, aucune licence tierce).
 * L'ambiance suit la caméra et l'état simulé : moins d'oiseaux quand la biodiversité chute,
 * gargouillis près d'une fuite active, moteurs quand un chantier fonctionne.
 */
import { audio } from "./engine";

export type Scene = {
  /** proximité 0..1 de la caméra avec chaque ambiance */
  source: number; industry: number; city: number; coast: number; close: number;
  /** état simulé */
  nature: number; leak: number; dredge: number; bubbles: number; works: number;
  narrating: boolean; paused: boolean;
};

type Layer = { gain: GainNode; value: number };

let layers: Record<"water" | "falls" | "sea" | "factory" | "city" | "motor" | "bed", Layer> | null = null;
let bus: GainNode | null = null;
const timers = { bird: 2, thump: 0, gurgle: 0, bubble: 0, hammer: 0 };

function loop(filter: BiquadFilterType, freq: number, q: number, lfoHz: number, lfoDepth: number) {
  const ctx = audio.ctx!;
  const src = ctx.createBufferSource();
  src.buffer = audio.noiseBuffer();
  src.loop = true;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  lfo.frequency.value = lfoHz;
  depth.gain.value = lfoDepth;
  lfo.connect(depth).connect(f.frequency);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(f).connect(gain).connect(bus!);
  src.start(0, Math.random() * 2);
  lfo.start();
  return { gain, value: 0 };
}

function drone(freqs: number[], cutoff: number, type: OscillatorType) {
  const ctx = audio.ctx!;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = cutoff;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  for (const hz of freqs) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.connect(f);
    o.start();
  }
  f.connect(gain).connect(bus!);
  return { gain, value: 0 };
}

function build() {
  const ctx = audio.ctx!;
  bus = ctx.createGain();
  bus.gain.value = 1.3;
  bus.connect(audio.ambienceBus!);
  layers = {
    water: loop("bandpass", 700, 0.7, 0.23, 220),
    falls: loop("highpass", 900, 0.5, 0.4, 200),
    sea: loop("lowpass", 520, 0.6, 0.11, 380),
    factory: drone([49, 73.5, 98.7], 260, "sawtooth"),
    city: loop("lowpass", 240, 0.4, 0.07, 80),
    motor: drone([61, 92], 420, "square"),
    bed: loop("lowpass", 300, 0.3, 0.05, 120),
  };
}

type ToneOpts = { type?: OscillatorType; gain?: number; to?: number; at?: number; attack?: number; dest?: AudioNode; pan?: number };

function tone(freq: number, dur: number, o: ToneOpts = {}) {
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime + (o.at ?? 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.gain ?? 0.15, t + (o.attack ?? 0.008));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out: AudioNode = g;
  if (o.pan !== undefined && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = o.pan;
    g.connect(p);
    out = p;
  }
  osc.connect(g);
  out.connect(o.dest ?? audio.sfxBus!);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function burst(dur: number, filter: BiquadFilterType, freq: number, o: { gain?: number; to?: number; at?: number; q?: number; attack?: number } = {}) {
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime + (o.at ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = audio.noiseBuffer();
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(freq, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.gain ?? 0.2, t + (o.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(audio.sfxBus!);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.05);
}

export type SfxName =
  | "click" | "whoosh" | "alert" | "sample" | "drop" | "fill" | "ratchet" | "valve" | "splash"
  | "install" | "complete" | "restore" | "error" | "collect";

export const played: SfxName[] = [];

export function sfx(name: SfxName) {
  played.push(name);
  if (played.length > 60) played.shift();
  switch (name) {
    case "click": tone(1100, 0.05, { gain: 0.05, type: "triangle" }); break;
    case "whoosh": burst(0.9, "bandpass", 250, { to: 1600, gain: 0.09, attack: 0.35 }); break;
    case "alert":
      for (let i = 0; i < 3; i++) {
        tone(740, 0.16, { at: i * 0.38, type: "triangle", gain: 0.13 });
        tone(554, 0.18, { at: i * 0.38 + 0.17, type: "triangle", gain: 0.13 });
      }
      break;
    case "drop": tone(420, 0.14, { to: 1300, gain: 0.16 }); burst(0.25, "bandpass", 1800, { gain: 0.07 }); break;
    case "sample":
      tone(2100, 0.25, { gain: 0.08 }); tone(3150, 0.35, { at: 0.05, gain: 0.05 });
      for (let i = 0; i < 6; i++) tone(350 + Math.random() * 500, 0.08, { at: 0.1 + i * 0.07, to: 1000, gain: 0.07 });
      break;
    case "fill": tone(300 + Math.random() * 500, 0.1, { to: 900 + Math.random() * 400, gain: 0.08 }); break;
    case "ratchet": burst(0.05, "highpass", 2500, { gain: 0.18 }); tone(190, 0.06, { type: "square", gain: 0.05 }); break;
    case "valve": tone(95 + Math.random() * 30, 0.22, { type: "sawtooth", gain: 0.05, to: 70 }); burst(0.1, "bandpass", 3200, { gain: 0.08, q: 6 }); break;
    case "splash": burst(0.7, "bandpass", 1800, { to: 400, gain: 0.16 }); tone(160, 0.2, { to: 60, gain: 0.12 }); break;
    case "install":
      for (let i = 0; i < 4; i++) {
        tone(130 - i * 8, 0.16, { at: i * 0.19, type: "square", gain: 0.06, to: 60 });
        burst(0.09, "bandpass", 2600, { at: i * 0.19, gain: 0.1, q: 4 });
      }
      break;
    case "complete": [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, { at: i * 0.09, gain: 0.09, type: "triangle" })); break;
    case "restore":
      [392, 494, 587, 784, 988].forEach((f, i) => tone(f, 1.1, { at: i * 0.14, gain: 0.07, attack: 0.05 }));
      burst(1.4, "highpass", 4000, { gain: 0.025, attack: 0.5 });
      break;
    case "error": tone(220, 0.18, { type: "square", gain: 0.06 }); tone(165, 0.28, { at: 0.15, type: "square", gain: 0.06 }); break;
    case "collect": tone(660 + Math.random() * 200, 0.12, { to: 1320, gain: 0.1, type: "triangle" }); break;
  }
}

function bird() {
  const base = 2200 + Math.random() * 2200;
  const pan = Math.random() * 1.6 - 0.8;
  const n = 1 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++)
    tone(base * (1 + Math.random() * 0.15), 0.09 + Math.random() * 0.06, { at: i * 0.13, to: base * (0.75 + Math.random() * 0.55), gain: 0.028, pan, dest: bus! });
}

/** à chaque image */
export function updateSoundscape(s: Scene, dt: number) {
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== "running") return;
  if (!layers) build();
  const L = layers!;
  const set = (l: Layer, v: number) => {
    if (Math.abs(v - l.value) < 0.002) return;
    l.value = v;
    l.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.35);
  };
  // l'ambiance s'efface sous la voix et se tait presque en pause
  const duck = s.narrating ? 0.6 : s.paused ? 0.5 : 1;
  set(L.water, duck * (0.06 + 0.08 * s.close));
  set(L.falls, duck * 0.09 * s.source);
  set(L.sea, duck * 0.2 * s.coast);
  set(L.factory, duck * 0.06 * s.industry);
  set(L.city, duck * 0.12 * s.city);
  set(L.motor, duck * 0.03 * s.dredge);
  set(L.bed, duck * 0.05);
  if (s.paused || document.hidden) return;

  timers.bird -= dt;
  if (timers.bird <= 0) {
    timers.bird = 0.6 + Math.random() * 2 + (1 - s.nature) * 9;
    if (s.nature > 0.25 && (!s.narrating || Math.random() < 0.4)) bird();
  }
  timers.thump -= dt;
  if (timers.thump <= 0) {
    timers.thump = 1.15;
    if (s.industry > 0.35) tone(68, 0.2, { to: 38, gain: 0.09 * s.industry * duck, dest: bus! });
  }
  timers.gurgle -= dt;
  if (timers.gurgle <= 0) {
    timers.gurgle = 0.08 + Math.random() * 0.2;
    if (s.leak > 0.05) tone(130 + Math.random() * 180, 0.09, { to: 380, gain: 0.06 * s.leak * duck, dest: bus! });
  }
  timers.bubble -= dt;
  if (timers.bubble <= 0) {
    timers.bubble = 0.06 + Math.random() * 0.08;
    if (s.bubbles > 0.05) tone(500 + Math.random() * 700, 0.05, { to: 1500, gain: 0.03 * s.bubbles * duck, dest: bus! });
  }
  timers.hammer -= dt;
  if (timers.hammer <= 0) {
    timers.hammer = 0.35 + Math.random() * 0.5;
    if (s.works > 0.05) tone(900 + Math.random() * 500, 0.05, { type: "square", gain: 0.025 * s.works * duck, dest: bus! });
  }
}
