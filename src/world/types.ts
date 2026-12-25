/** Contrat commun à la scène 3D (World) et à la carte 2D de secours (Map2D). */
import type { ActionId, PollutionId } from "../sim/model";
import type { Hotspot } from "./World";
import type { ViewId, FollowId, MoodId } from "./views";

export type Insets = { left: number; right: number; top: number; bottom: number };
export type Quality = "auto" | "eco" | "standard" | "cinema";
export type Listening = { source: number; industry: number; city: number; coast: number; close: number };

export interface SceneView {
  readonly kind: "3d" | "2d";
  cinematic: boolean;
  flyTo(id: ViewId, dur?: number): void;
  follow(id: FollowId): void;
  setInsets(i: Insets): void;
  setMood(id: MoodId): void;
  setRunning(speed: number): void;
  setAlarms(on: boolean): void;
  setPreview(p: { action: ActionId; k: number } | null): void;
  setHotspots(list: Hotspot[]): void;
  installed(a: ActionId): void;
  celebrate(a: ActionId): void;
  sampleAt(st: "A" | "B" | "C"): void;
  listening(): Listening;
  zoom(k: number): void;
  rotate(a: number): void;
  playIntro(onCaption: (i: number) => void, onEnd: () => void): void;
  stopIntro(): void;
  cancelIntro(): void;
  /** désigne le point de rejet au moment où il démarre */
  spotlight(p: PollutionId | null): void;
  setQuality(q: Quality): void;
  setReducedMotion(on: boolean): void;
  dispose(): void;
}
