/**
 * Moteur audio commun (Web Audio) : un bus « voix », un bus « effets + ambiance ».
 * Tout est local : la voix est le fichier fourni, les sons sont synthétisés ici (œuvre originale).
 */
export type AudioSettings = { voice: number; sfx: number; ambience: number; muted: boolean; captions: boolean };

const KEY = "riverlab-audio-v2";
const DEFAULTS: AudioSettings = { voice: 1, sfx: 0.7, ambience: 0.6, muted: false, captions: true };

function loadSettings(): AudioSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

class Engine {
  ctx: AudioContext | null = null;
  settings = loadSettings();
  voiceBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  ambienceBus: GainNode | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  /** à appeler depuis un geste utilisateur (politique d'autoplay des navigateurs) */
  unlock = () => {
    const AC = typeof window !== "undefined" ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined;
    if (!AC) return;
    if (!this.ctx) {
      try {
        const ctx = new AC();
        this.ctx = ctx;
        this.master = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.ratio.value = 6;
        this.master.connect(limiter).connect(ctx.destination);
        this.voiceBus = ctx.createGain();
        this.sfxBus = ctx.createGain();
        this.ambienceBus = ctx.createGain();
        this.ambienceBus.connect(this.master);
        this.voiceBus.connect(this.master);
        this.sfxBus.connect(this.master);
        this.apply();
      } catch (e) {
        console.warn("Audio indisponible", e);
        return;
      }
    }
    // iPhone (Safari 16.4+) : lecture audible même avec le bouton silencieux
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== "playback") session.type = "playback";
    if (this.ctx.state !== "running" && !document.hidden) void this.ctx.resume();
  };

  set(patch: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...patch };
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(this.settings)); } catch { /* stockage refusé */ }
    this.apply();
  }

  private apply() {
    const ctx = this.ctx;
    if (!ctx) return;
    const { voice, sfx, muted, ambience } = this.settings;
    this.ambienceBus!.gain.setTargetAtTime(ambience, ctx.currentTime, 0.05);
    this.master!.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
    this.voiceBus!.gain.setTargetAtTime(voice, ctx.currentTime, 0.02);
    this.sfxBus!.gain.setTargetAtTime(sfx, ctx.currentTime, 0.05);
  }

  noiseBuffer() {
    const ctx = this.ctx!;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        // mélange bruit blanc / bruit brun : plus naturel pour l'eau et le vent
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = w * 0.5 + last * 2.2;
      }
    }
    return this.noise;
  }
}

export const audio = new Engine();
