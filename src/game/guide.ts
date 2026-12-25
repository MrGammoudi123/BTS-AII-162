import type { ActionId, PollutionId } from "../sim/model";
import type { Lens } from "../sim/content";
import type { ViewId, FollowId, MoodId } from "../world/views";
import { SEGMENTS } from "../audio/narrationData";
import type { SfxName } from "../audio/sound";

/** Un événement accroché à un mot précis de la narration (ancre) ou à un instant en secondes. */
export type Beat = {
  at: string | number;
  view?: ViewId;
  follow?: FollowId;
  lens?: Lens;
  tab?: "measures" | "profile" | "timeline" | "impacts";
  variable?: "dox" | "bod" | "temp" | "metal" | "oil" | "waste" | "bio" | "sed";
  speed?: number;
  pollute?: PollutionId;
  actions?: ActionId[];
  sample?: "A" | "B" | "C";
  sfx?: SfxName;
  callout?: string;
};

export type GuideStep = {
  title: string;
  takeaway: string;
  view: ViewId;
  mood: MoodId;
  lens: Lens;
  speed: number; // jours simulés par seconde
  tab: NonNullable<Beat["tab"]>;
  variable?: Beat["variable"];
  setup: { pollution?: PollutionId; prerun?: number; actions?: ActionId[]; after?: number };
  beats: Beat[];
};

export const GUIDE: GuideStep[] = [
  {
    title: "Une vallée en bonne santé",
    takeaway: "Ce qui se passe en amont voyage vers l'aval.",
    view: "overview", mood: "dawn", lens: "natural", speed: 0.8, tab: "impacts", setup: {},
    beats: [
      { at: "montagne", view: "mountain", callout: "⛰️ La source" },
      { at: "usines", view: "industry", callout: "🏭 Les usines" },
      { at: "villes", view: "city", callout: "🏘️ La ville" },
      { at: "marsh", view: "marsh", callout: "🦩 La zone humide" },
      { at: "question", view: "overview", callout: "Et si une usine polluait en amont ?" },
    ],
  },
  {
    title: "L'alerte : un rejet non traité",
    takeaway: "Source → transport par le courant → effets en aval.",
    view: "src:wastewater", mood: "day", lens: "natural", speed: 0.25, tab: "measures", setup: {},
    beats: [
      { at: "rejet", pollute: "wastewater", sfx: "alert", callout: "🚨 Rejet non traité" },
      { at: "panache", follow: "bod", callout: "Suivez le front du panache" },
      { at: "ville", speed: 0.9 },
      { at: "littoral", view: "coast", speed: 1.4, callout: "Jusqu'au littoral" },
      { at: "bilan", view: "overview", speed: 0.6 },
    ],
  },
  {
    title: "L'oxygène s'effondre… plus loin",
    takeaway: "Le point le plus touché n'est pas forcément le point de rejet.",
    view: "city", mood: "overcast", lens: "natural", speed: 0.4, tab: "profile", variable: "dox",
    setup: { pollution: "wastewater", prerun: 12 },
    beats: [
      { at: "lens", view: "overview", lens: "dox", sfx: "whoosh", callout: "Capteurs : oxygène dissous" },
      { at: "bacteries", view: "src:wastewater", callout: "🦠 Les bactéries consomment l'O₂" },
      { at: "critique", follow: "doxmin", callout: "📍 Minimum d'oxygène, bien en aval" },
      { at: "poissons", view: "bridge", lens: "natural", callout: "🐟 La faune asphyxiée" },
    ],
  },
  {
    title: "Des conséquences bien réelles",
    takeaway: "Santé, biodiversité, agriculture, pêche et tourisme sont liés à la même eau.",
    view: "bridge", mood: "overcast", lens: "natural", speed: 0.6, tab: "impacts",
    setup: { pollution: "wastewater", prerun: 18 },
    beats: [
      { at: "sante", view: "intake", callout: "🚰 Prise d'eau potable" },
      { at: "cultures", view: "farm", callout: "🌽 Irrigation contaminée" },
      { at: "peche", view: "st:C", callout: "🎣 Pêche fragilisée" },
      { at: "tourisme", view: "beach", callout: "🏖️ Plage désertée" },
      { at: "meme", view: "overview", callout: "Une seule et même eau" },
    ],
  },
  {
    title: "Traiter avant de rejeter",
    takeaway: "La solution agit à la source ; la nature a besoin de temps.",
    view: "src:wastewater", mood: "day", lens: "natural", speed: 0.4, tab: "timeline", variable: "dox",
    setup: { pollution: "wastewater", prerun: 14 },
    beats: [
      { at: "station", actions: ["step"], view: "works:step", speed: 1.1, callout: "💧 Station d'épuration biologique" },
      { at: "marais", actions: ["wetland"], view: "works:wetland", callout: "🌾 Marais filtrant" },
      { at: "graphique", lens: "dox", view: "overview", speed: 1.6, callout: "📈 L'oxygène remonte" },
      { at: "bio", lens: "natural", view: "marsh", tab: "impacts", callout: "🐢 La vie revient lentement" },
    ],
  },
  {
    title: "Piège : l'eau paraît propre",
    takeaway: "Transparent ne veut pas dire sain.",
    view: "marsh", mood: "day", lens: "natural", speed: 0.5, tab: "measures",
    setup: { pollution: "metals", prerun: 14 },
    beats: [
      { at: "metaux", view: "src:metals", callout: "⚗️ Métaux lourds" },
      { at: "clair", view: "bridge", callout: "L'eau semble claire…" },
      { at: "analyses", view: "st:B", sample: "B", callout: "🧪 Prélèvement et analyse" },
      { at: "saine", view: "overview", lens: "metal", sfx: "alert", callout: "Danger invisible révélé" },
    ],
  },
  {
    title: "Les métaux ne disparaissent pas",
    takeaway: "Certains polluants persistent : mieux vaut prévenir.",
    view: "src:metals", mood: "overcast", lens: "metal", speed: 0.6, tab: "profile", variable: "metal",
    setup: { pollution: "metals", prerun: 14 },
    beats: [
      { at: "traitement", actions: ["physchem"], view: "works:physchem", speed: 1.4, callout: "🧪 Source traitée" },
      { at: "sediments", view: "marsh", variable: "sed", callout: "La vase reste contaminée" },
      { at: "dragage", actions: ["dredge"], view: "works:dredge", speed: 1, callout: "🏗️ Dragage ciblé" },
      { at: "boues", view: "overview", callout: "Boues à traiter en filière spécialisée" },
    ],
  },
  {
    title: "Accident : une cuve fuit",
    takeaway: "Un polluant flottant n'a pas le même comportement qu'un polluant dissous.",
    view: "src:oil", mood: "overcast", lens: "natural", speed: 0.25, tab: "measures", setup: {},
    beats: [
      { at: "fuit", pollute: "oil", sfx: "alert", callout: "🚨 Fuite de fioul" },
      { at: "nappe", follow: "oil", speed: 0.6, callout: "La nappe flotte et avance" },
      { at: "berges", speed: 1.1, callout: "Les berges sont souillées" },
      { at: "oxygene", view: "bridge", tab: "impacts", callout: "Échanges air–eau gênés" },
    ],
  },
  {
    title: "Agir vite : stopper, contenir, récupérer",
    takeaway: "À chaque polluant sa technique.",
    view: "src:oil", mood: "day", lens: "natural", speed: 0.5, tab: "impacts",
    setup: { pollution: "oil", prerun: 6 },
    beats: [
      { at: "stop", actions: ["tank"], speed: 0.9, callout: "1. Stopper la fuite" },
      { at: "barrages", actions: ["booms"], view: "works:booms", callout: "2. Contenir : barrage flottant" },
      { at: "recup", callout: "3. Récupérer : écrémeurs" },
      { at: "nettoie", actions: ["cleanup"], view: "works:cleanup", speed: 1.8, callout: "🧹 Nettoyage des berges" },
      { at: "limite", view: "overview", callout: "⚠️ Sans effet sur les métaux dissous" },
    ],
  },
  {
    title: "La pollution invisible : la chaleur",
    takeaway: "Sans résidu, la température récupère vite, contrairement aux métaux.",
    view: "src:thermal", mood: "heat", lens: "natural", speed: 0.6, tab: "profile", variable: "temp",
    setup: { pollution: "thermal", prerun: 14 },
    beats: [
      { at: "rejet", lens: "temp", sfx: "whoosh", callout: "🌡️ Eau rejetée plus chaude" },
      { at: "oxygene", view: "overview", callout: "Plus chaud = moins d'oxygène" },
      { at: "tour", actions: ["tower", "riparian"], view: "works:tower", speed: 2, callout: "Tour de refroidissement" },
    ],
  },
  {
    title: "Les déchets : ramasser ne suffit pas",
    takeaway: "Fermer le robinet avant d'éponger.",
    view: "src:waste", mood: "day", lens: "natural", speed: 0.8, tab: "impacts",
    setup: { pollution: "waste", prerun: 16 },
    beats: [
      { at: "courant", follow: "waste", callout: "Portés par le courant" },
      { at: "mer", view: "beach", callout: "Jusqu'à la mer" },
      { at: "collecte", actions: ["booms", "cleanup"], view: "works:cleanup", speed: 1.6, callout: "Collecter…" },
      { at: "micro", view: "beach", lens: "natural", callout: "…les microplastiques restent" },
      { at: "priorite", actions: ["wastemgmt"], view: "works:wastemgmt", callout: "♻️ Priorité : empêcher" },
    ],
  },
  {
    title: "À retenir",
    takeaway: "Prévenir > traiter > réparer.",
    view: "overview", mood: "golden", lens: "natural", speed: 1, tab: "impacts", setup: {},
    beats: [
      { at: "cinq", view: "industry", callout: "5 pollutions · 5 mécanismes" },
      { at: "illustratif", view: "bridge", callout: "Résultats illustratifs, pas des mesures" },
      { at: "idee", view: "mountain" },
      { at: "prevenir", view: "overview", sfx: "restore", callout: "🌿 Prévenir à la source" },
    ],
  },
];

export const beatTime = (step: number, b: Beat) => (typeof b.at === "number" ? b.at : SEGMENTS[step].anchors[b.at]);

export const stepSeconds = (step: number) => SEGMENTS[step].end - SEGMENTS[step].start;

export const INTRO_CAPTIONS = [
  ["Là-haut, une source.", "L'eau naît claire et froide dans la montagne."],
  ["Elle longe des usines…", "Qui prélèvent l'eau, et la rendent."],
  ["… traverse une ville,", "qui boit, pêche et se promène au bord de l'eau,"],
  ["… nourrit cultures et marais,", "refuges d'une vie discrète et fragile,"],
  ["… et rejoint la mer.", "Tout ce qui entre dans la rivière finit par voyager."],
  ["RIVERLAB", "À vous de sauver la rivière."],
];
