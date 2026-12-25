/** Identifiants de plans de caméra, sans dépendance à la 3D (utilisés aussi par les tests). */
import type { ActionId } from "../sim/model";

export type ViewId = "overview" | "mountain" | "industry" | "city" | "farm" | "marsh" | "coast"
  | "bridge" | "intake" | "beach"
  | "src:wastewater" | "src:metals" | "src:waste" | "src:oil" | "src:thermal" | "st:A" | "st:B" | "st:C"
  | `works:${ActionId}`;

/** caméra qui suit un phénomène calculé par la simulation */
export type FollowId = "bod" | "oil" | "waste" | "doxmin";

export type MoodId = "dawn" | "day" | "overcast" | "heat" | "golden";
