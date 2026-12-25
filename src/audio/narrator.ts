/**
 * Lecteur de la narration. UNE seule source sonore peut exister : toute nouvelle
 * lecture arrête d'abord la précédente — aucun chevauchement possible.
 * La position vient de l'horloge audio ; sans audio (tests, navigateur ancien),
 * une horloge virtuelle prend le relais pour que la visite reste synchronisée.
 */
import { audio } from "./engine";
import { SEGMENTS } from "./narrationData";

export type NarratorStatus = "idle" | "loading" | "playing" | "paused" | "ended";

/** Lit un fichier inclus dans la page (data:) sans requête : fonctionne aussi en file:// hors ligne. */
export async function readAsset(url: string): Promise<ArrayBuffer> {
  if (url.startsWith("data:")) {
    const bin = atob(url.slice(url.indexOf(",") + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  return (await fetch(url)).arrayBuffer();
}

export class Narrator {
  status: NarratorStatus = "idle";
  index = -1;
  private buffer: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private failed = false;
  /** choix « continuer sans le son » quand le navigateur bloque l'audio */
  private silent = false;
  private source: AudioBufferSourceNode | null = null;
  private envelope: GainNode | null = null;
  private offset = 0;      // position (s) dans le segment à la dernière (re)prise
  private startedAt = 0;   // ctx.currentTime à la dernière (re)prise
  private virtual = 0;
  private token = 0;
  /** nombre de sources actives (diagnostic / tests) */
  live = 0;

  constructor(private url: string | null) {}

  get duration() {
    return this.index < 0 ? 0 : SEGMENTS[this.index].end - SEGMENTS[this.index].start;
  }

  get position() {
    if (this.status === "ended") return this.duration;
    if (this.status === "playing" && this.source && audio.ctx)
      return Math.min(this.duration, this.offset + Math.max(0, audio.ctx.currentTime - this.startedAt));
    if (this.status === "playing") return this.virtual;
    return this.offset;
  }

  /** la voix devrait jouer mais le navigateur a suspendu l'audio */
  get blocked() {
    return this.status === "playing" && !!this.source && !!audio.ctx && audio.ctx.state !== "running";
  }

  /** bascule sur l'horloge virtuelle (sous-titres seuls) sans perdre la position */
  continueSilently(silent = true) {
    const pos = this.position;
    this.silent = silent;
    this.halt();
    this.offset = this.virtual = pos;
    if (this.status === "playing" && !silent) this.start();
  }

  get isSilent() { return this.silent; }

  /** true si la voix réelle est utilisable */
  get hasVoice() {
    return !!audio.ctx && !this.failed && !this.silent && !!this.url;
  }

  load(): Promise<void> {
    if (this.buffer || this.failed || !audio.ctx || !this.url) return this.loading ?? Promise.resolve();
    this.loading ??= (async () => {
      try {
        const data = await readAsset(this.url!);
        // décodage à 24 kHz (fréquence d'origine) : deux fois moins de mémoire sur mobile
        const Off = window.OfflineAudioContext;
        const decoder: BaseAudioContext = Off ? new Off(1, 1, 24000) : audio.ctx!;
        this.buffer = await new Promise<AudioBuffer>((ok, ko) => void decoder.decodeAudioData(data, ok, ko));
      } catch (e) {
        console.warn("Narration indisponible, sous-titres seuls", e);
        this.failed = true;
      }
    })();
    return this.loading;
  }

  /** lit le segment `i` depuis le début (ou depuis `from`), en pause si demandé */
  play(i: number, from = 0, paused = false) {
    this.halt();
    const token = ++this.token;
    this.index = i;
    this.offset = this.virtual = from;
    this.status = paused ? "paused" : "playing";
    if (this.hasVoice && !this.buffer) {
      this.status = "loading";
      void this.load().then(() => {
        if (token !== this.token || this.status !== "loading") return;
        this.status = "playing";
        this.start();
      });
    } else if (!paused) this.start();
  }

  pause() {
    if (this.status === "loading") { this.status = "paused"; return; }
    if (this.status !== "playing") return;
    this.offset = this.virtual = this.position;
    this.status = "paused";
    this.halt();
  }

  resume() {
    if (this.status !== "paused") return;
    if (this.hasVoice && !this.buffer) { this.play(this.index, this.offset); return; }
    this.status = "playing";
    this.start();
  }

  stop() {
    this.token++;
    this.halt();
    this.status = "idle";
    this.index = -1;
    this.offset = this.virtual = 0;
  }

  /** à chaque image */
  update(dt: number) {
    if (this.status !== "playing") return;
    if (!this.source) this.virtual += dt;
    if (this.position >= this.duration - 0.005) {
      this.halt();
      this.status = "ended";
    }
  }

  private start() {
    const ctx = audio.ctx;
    this.virtual = this.offset;
    if (this.silent || !ctx || !this.buffer || this.index < 0) return;
    this.halt();
    const seg = SEGMENTS[this.index];
    const left = seg.end - seg.start - this.offset;
    if (left <= 0.01) return;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = this.buffer;
    const t = ctx.currentTime;
    // micro-fondus (dans les silences) pour éviter les clics
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 0.008);
    src.connect(g).connect(audio.voiceBus!);
    src.onended = () => { this.live--; };
    src.start(t, seg.start + this.offset, left);
    this.live++;
    this.startedAt = t;
    this.source = src;
    this.envelope = g;
  }

  private halt() {
    const ctx = audio.ctx;
    if (!this.source || !ctx) { this.source = null; return; }
    const t = ctx.currentTime;
    this.envelope!.gain.cancelScheduledValues(t);
    this.envelope!.gain.setValueAtTime(0, t);
    try { this.source.stop(t); } catch { /* déjà arrêtée */ }
    this.source.disconnect();
    this.source = null;
    this.envelope = null;
  }
}
