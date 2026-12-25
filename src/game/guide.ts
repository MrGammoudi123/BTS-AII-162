import type { ActionId, PollutionId } from "../sim/model";
import type { Lens } from "../sim/content";
import type { ViewId } from "../world/World";

export type GuideStep = {
  title: string;
  text: string;
  takeaway: string;
  seconds: number; // durée conseillée (lecture automatique)
  view: ViewId;
  lens: Lens;
  speed: number; // jours simulés par seconde
  tab: "measures" | "profile" | "timeline" | "impacts";
  variable?: "dox" | "bod" | "temp" | "metal" | "oil" | "waste" | "bio" | "sed";
  setup: { pollution?: PollutionId; prerun?: number; actions?: ActionId[]; after?: number };
  later?: { seconds: number; actions?: ActionId[]; lens?: Lens; view?: ViewId };
};

export const GUIDE: GuideStep[] = [
  {
    title: "Une vallée en bonne santé",
    text: "De la source en montagne jusqu'à la mer, une seule rivière relie l'industrie, la ville, les cultures, une zone humide et le littoral. Eau claire, poissons actifs, hérons, plage fréquentée.",
    takeaway: "Ce qui se passe en amont voyage vers l'aval.",
    seconds: 18, view: "overview", lens: "natural", speed: 0.8, tab: "impacts", setup: {},
  },
  {
    title: "L'alerte : un rejet non traité",
    text: "L'usine agroalimentaire rejette ses eaux usées brutes. Regardez le front brun avancer avec le courant : la rivière ne change pas d'un coup, la pollution se PROPAGE.",
    takeaway: "Source → transport par le courant → effets en aval.",
    seconds: 22, view: "industry", lens: "natural", speed: 0.6, tab: "measures", setup: { pollution: "wastewater" },
    later: { seconds: 9, view: "city" },
  },
  {
    title: "L'oxygène s'effondre… plus loin",
    text: "Vue capteurs « Oxygène ». Les bactéries dégradent la matière organique en consommant l'oxygène dissous. Le minimum n'est pas au tuyau mais en aval : c'est la courbe en sac de Streeter-Phelps.",
    takeaway: "Le point le plus touché n'est pas forcément le point de rejet.",
    seconds: 25, view: "overview", lens: "dox", speed: 0.4, tab: "profile", variable: "dox",
    setup: { pollution: "wastewater", prerun: 12 },
  },
  {
    title: "Des conséquences bien réelles",
    text: "Poissons morts, germes à la prise d'eau, baigneurs partis, drapeau rouge à la plage, cultures irriguées fragilisées. Les barres d'impacts résument la santé de la vallée.",
    takeaway: "Santé, biodiversité, agriculture, pêche et tourisme sont liés à la même eau.",
    seconds: 20, view: "city", lens: "natural", speed: 0.6, tab: "impacts",
    setup: { pollution: "wastewater", prerun: 18 },
    later: { seconds: 11, view: "coast" },
  },
  {
    title: "Traiter avant de rejeter",
    text: "On construit une station d'épuration biologique, complétée par un marais filtrant. L'oxygène remonte en quelques jours ; la vie, elle, revient beaucoup plus lentement.",
    takeaway: "La solution agit à la source ; la nature a besoin de temps.",
    seconds: 25, view: "industry", lens: "dox", speed: 2, tab: "timeline", variable: "dox",
    setup: { pollution: "wastewater", prerun: 14, actions: ["step", "wetland"] },
    later: { seconds: 10, view: "overview", lens: "natural" },
  },
  {
    title: "Piège : l'eau paraît propre",
    text: "Changement de scénario : des métaux lourds. À l'œil nu, presque rien ! Pourtant les poissons disparaissent. Seule l'analyse révèle la contamination.",
    takeaway: "Transparent ne veut pas dire sain.",
    seconds: 18, view: "marsh", lens: "natural", speed: 0.5, tab: "measures",
    setup: { pollution: "metals", prerun: 14 },
    later: { seconds: 9, lens: "metal", view: "overview" },
  },
  {
    title: "Les métaux ne disparaissent pas",
    text: "La source est coupée par un traitement physico-chimique… mais les sédiments restent contaminés et relarguent. Un dragage ciblé aide, avec des précautions, sans tout effacer.",
    takeaway: "Certains polluants persistent : mieux vaut prévenir.",
    seconds: 24, view: "overview", lens: "metal", speed: 2, tab: "profile", variable: "sed",
    setup: { pollution: "metals", prerun: 14, actions: ["physchem"], after: 5 },
    later: { seconds: 10, actions: ["dredge"] },
  },
  {
    title: "Accident : une cuve fuit",
    text: "Le fioul flotte : il forme une nappe irisée qui s'étale, colle aux berges et bloque les échanges d'oxygène.",
    takeaway: "Un polluant flottant n'a pas le même comportement qu'un polluant dissous.",
    seconds: 18, view: "src:oil", lens: "natural", speed: 0.5, tab: "measures",
    setup: { pollution: "oil", prerun: 2 },
    later: { seconds: 8, view: "city" },
  },
  {
    title: "Agir vite : stopper, contenir, récupérer",
    text: "On répare la cuve, on tend un barrage flottant avec écrémeurs, puis on nettoie les berges. Ces barrages n'auraient aucun effet sur des métaux dissous.",
    takeaway: "À chaque polluant sa technique.",
    seconds: 22, view: "industry", lens: "natural", speed: 1.5, tab: "impacts",
    setup: { pollution: "oil", prerun: 6, actions: ["tank", "booms", "cleanup"] },
    later: { seconds: 11, view: "marsh" },
  },
  {
    title: "La pollution invisible : la chaleur",
    text: "L'eau de refroidissement ne contient aucun produit. La vue « Température » montre pourtant un long panache chaud : moins d'oxygène, poissons stressés. Puis on installe une tour de refroidissement.",
    takeaway: "Sans résidu, la température récupère vite, contrairement aux métaux.",
    seconds: 24, view: "overview", lens: "temp", speed: 1, tab: "profile", variable: "temp",
    setup: { pollution: "thermal", prerun: 14 },
    later: { seconds: 10, actions: ["tower", "riparian"] },
  },
  {
    title: "Les déchets : ramasser ne suffit pas",
    text: "Un dépôt sauvage alimente la rivière : les débris s'échouent dans le marais et sur la plage. On sécurise le stockage, on pose un barrage, on nettoie… les microplastiques, eux, restent.",
    takeaway: "Fermer le robinet avant d'éponger.",
    seconds: 24, view: "marsh", lens: "natural", speed: 1.5, tab: "impacts",
    setup: { pollution: "waste", prerun: 16 },
    later: { seconds: 9, actions: ["wastemgmt", "booms", "cleanup"] },
  },
  {
    title: "À retenir",
    text: "Cinq pollutions, cinq mécanismes, des remèdes différents. Ouvrez le comparateur, puis laissez la classe mener l'enquête. La meilleure dépollution reste celle qu'on évite : prévention et contrôle à la source.",
    takeaway: "Prévenir > traiter > réparer.",
    seconds: 20, view: "overview", lens: "natural", speed: 1, tab: "impacts", setup: {},
  },
];

export const INTRO_CAPTIONS = [
  ["Là-haut, une source.", "L'eau naît claire et froide dans la montagne."],
  ["Elle longe des usines…", "Qui prélèvent l'eau, et la rendent."],
  ["… traverse une ville,", "qui boit, pêche et se promène au bord de l'eau,"],
  ["… nourrit cultures et marais,", "refuges d'une vie discrète et fragile,"],
  ["… et rejoint la mer.", "Tout ce qui entre dans la rivière finit par voyager."],
  ["RIVERLAB", "À vous de sauver la rivière."],
];
