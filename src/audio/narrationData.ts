// GÉNÉRÉ par scripts/align-narration.py à partir de l'enregistrement réel — ne pas éditer à la main.
export type Cue = { t: number; text: string };
export type Segment = { start: number; end: number; firstWord: number; lastWord: number; cues: Cue[]; anchors: Record<string, number> };

export const NARRATION_DURATION = 171.500;

export const SEGMENTS: Segment[] = [
 {
  "start": 0.0,
  "end": 16.29,
  "cues": [
   {
    "t": 0,
    "text": "Bienvenue dans RiverLab."
   },
   {
    "t": 2.12,
    "text": "De la montagne jusqu’à la mer, une même rivière relie les usines,"
   },
   {
    "t": 6.16,
    "text": "les villes, les terres agricoles et les zones humides."
   },
   {
    "t": 9.22,
    "text": "Tant que l’eau reste propre, cet équilibre peut se maintenir."
   },
   {
    "t": 12.84,
    "text": "Mais que se passe-t-il lorsqu’une usine pollue en amont ?"
   }
  ],
  "anchors": {
   "montagne": 2.22,
   "mer": 3.3,
   "usines": 4.96,
   "villes": 6.26,
   "farm": 6.98,
   "marsh": 8.1,
   "question": 12.94
  },
  "firstWord": 0.0,
  "lastWord": 15.98
 },
 {
  "start": 16.29,
  "end": 30.89,
  "cues": [
   {
    "t": 0,
    "text": "Une usine agroalimentaire rejette maintenant des eaux usées sans traitement."
   },
   {
    "t": 4.15,
    "text": "Observez le panache brun : il avance progressivement avec le courant,"
   },
   {
    "t": 8.15,
    "text": "traverse les zones habitées et peut atteindre le littoral."
   },
   {
    "t": 11.49,
    "text": "La pollution n’est donc pas limitée à l’endroit du rejet."
   }
  ],
  "anchors": {
   "rejet": 1.45,
   "panache": 4.25,
   "courant": 7.21,
   "ville": 8.25,
   "littoral": 10.07,
   "bilan": 11.59
  },
  "firstWord": 16.54,
  "lastWord": 30.56
 },
 {
  "start": 30.89,
  "end": 46.66,
  "cues": [
   {
    "t": 0,
    "text": "Passons à la vue oxygène."
   },
   {
    "t": 2.53,
    "text": "En dégradant les matières organiques, les bactéries consomment l’oxygène dissous."
   },
   {
    "t": 7.17,
    "text": "Le point le plus critique peut apparaître bien après le rejet."
   },
   {
    "t": 10.67,
    "text": "Lorsque l’eau manque d’oxygène, les poissons et les autres organismes aquatiques sont en danger."
   }
  ],
  "anchors": {
   "lens": 0.93,
   "bacteries": 4.57,
   "critique": 7.27,
   "poissons": 12.69
  },
  "firstWord": 31.18,
  "lastWord": 46.3
 },
 {
  "start": 46.66,
  "end": 61.35,
  "cues": [
   {
    "t": 0,
    "text": "Les conséquences dépassent la rivière."
   },
   {
    "t": 2.84,
    "text": "Une eau contaminée menace la santé humaine, fragilise les cultures irriguées,"
   },
   {
    "t": 7.34,
    "text": "réduit les ressources de la pêche et peut décourager les touristes."
   },
   {
    "t": 11.3,
    "text": "Toutes ces activités dépendent de la qualité de la même eau."
   }
  ],
  "anchors": {
   "sante": 4.24,
   "cultures": 6.0,
   "peche": 8.48,
   "tourisme": 10.22,
   "meme": 11.4
  },
  "firstWord": 46.96,
  "lastWord": 61.1
 },
 {
  "start": 61.35,
  "end": 76.8,
  "cues": [
   {
    "t": 0,
    "text": "Installons une station d’épuration biologique et un marais filtrant."
   },
   {
    "t": 4.05,
    "text": "Ces dispositifs réduisent la charge organique et améliorent la qualité de l’eau."
   },
   {
    "t": 8.43,
    "text": "Sur le graphique, l’oxygène remonte progressivement."
   },
   {
    "t": 11.69,
    "text": "Cependant, la biodiversité ne se rétablit pas du jour au lendemain."
   }
  ],
  "anchors": {
   "station": 0.77,
   "marais": 2.73,
   "graphique": 8.53,
   "bio": 11.79
  },
  "firstWord": 61.62,
  "lastWord": 76.48
 },
 {
  "start": 76.8,
  "end": 91.48,
  "cues": [
   {
    "t": 0,
    "text": "Voici un autre type de pollution : les métaux lourds."
   },
   {
    "t": 4.08,
    "text": "L’eau semble encore transparente, mais elle peut contenir des substances toxiques."
   },
   {
    "t": 8.52,
    "text": "Les analyses permettent de détecter ce danger invisible."
   },
   {
    "t": 11.84,
    "text": "Une eau claire n’est pas forcément une eau saine."
   }
  ],
  "anchors": {
   "metaux": 2.7,
   "clair": 4.18,
   "analyses": 8.62,
   "saine": 11.94
  },
  "firstWord": 77.04,
  "lastWord": 91.02
 },
 {
  "start": 91.48,
  "end": 105.7,
  "cues": [
   {
    "t": 0,
    "text": "Le traitement physico-chimique limite les rejets de métaux à la source."
   },
   {
    "t": 3.88,
    "text": "Mais une partie de la contamination reste piégée dans les sédiments."
   },
   {
    "t": 7.7,
    "text": "Un dragage ciblé peut aider, à condition de maîtriser les risques de remise en suspension et de traiter les boues retirées."
   }
  ],
  "anchors": {
   "traitement": 0.24,
   "sediments": 6.54,
   "dragage": 7.8,
   "boues": 13.1
  },
  "firstWord": 91.72,
  "lastWord": 105.38
 },
 {
  "start": 105.7,
  "end": 116.11,
  "cues": [
   {
    "t": 0,
    "text": "Une cuve de fioul fuit près de la rivière."
   },
   {
    "t": 2.66,
    "text": "Les hydrocarbures forment une nappe à la surface, se propagent et souillent les berges."
   },
   {
    "t": 7.1,
    "text": "Cette couche peut gêner les échanges d’oxygène entre l’air et l’eau."
   }
  ],
  "anchors": {
   "fuit": 1.14,
   "nappe": 3.5,
   "berges": 5.88,
   "oxygene": 7.2
  },
  "firstWord": 105.9,
  "lastWord": 115.78
 },
 {
  "start": 116.11,
  "end": 128.72,
  "cues": [
   {
    "t": 0,
    "text": "Pour limiter les dégâts, on arrête d’abord la fuite."
   },
   {
    "t": 3.07,
    "text": "Des barrages flottants permettent ensuite de contenir les hydrocarbures,"
   },
   {
    "t": 5.99,
    "text": "tandis que des équipements récupèrent le produit et nettoient les berges."
   },
   {
    "t": 9.21,
    "text": "Ces mêmes barrages ne peuvent pas capturer des métaux dissous."
   }
  ],
  "anchors": {
   "stop": 1.63,
   "barrages": 3.17,
   "recup": 6.93,
   "nettoie": 7.99,
   "limite": 9.31
  },
  "firstWord": 116.66,
  "lastWord": 127.86
 },
 {
  "start": 128.72,
  "end": 142.81,
  "cues": [
   {
    "t": 0,
    "text": "La pollution peut aussi être thermique."
   },
   {
    "t": 2.6,
    "text": "Une usine rejette de l’eau de refroidissement trop chaude."
   },
   {
    "t": 5.34,
    "text": "La hausse de température réduit la quantité d’oxygène que l’eau peut contenir et perturbe certains organismes."
   },
   {
    "t": 10.94,
    "text": "Une tour de refroidissement aide à limiter ce rejet de chaleur."
   }
  ],
  "anchors": {
   "rejet": 2.7,
   "oxygene": 5.44,
   "tour": 11.04
  },
  "firstWord": 129.06,
  "lastWord": 142.26
 },
 {
  "start": 142.81,
  "end": 156.08,
  "cues": [
   {
    "t": 0,
    "text": "Les déchets solides sont transportés par le courant,"
   },
   {
    "t": 2.83,
    "text": "s’accumulent sur les berges et peuvent atteindre la mer."
   },
   {
    "t": 5.49,
    "text": "On peut les collecter, mais certains plastiques se fragmentent en microplastiques persistants."
   },
   {
    "t": 9.67,
    "text": "La priorité est donc d’empêcher les déchets d’entrer dans la rivière."
   }
  ],
  "anchors": {
   "courant": 2.09,
   "berges": 2.93,
   "mer": 4.27,
   "collecte": 5.59,
   "micro": 8.07,
   "priorite": 9.77
  },
  "firstWord": 143.18,
  "lastWord": 155.36
 },
 {
  "start": 156.08,
  "end": 171.5,
  "cues": [
   {
    "t": 0,
    "text": "Nous avons observé cinq pollutions industrielles, cinq mécanismes et plusieurs solutions."
   },
   {
    "t": 5.88,
    "text": "Les résultats de RiverLab sont illustratifs, et non des mesures réelles."
   },
   {
    "t": 9.52,
    "text": "Retenons surtout cette idée : prévenir la pollution à la source reste plus efficace que réparer les dégâts après coup."
   }
  ],
  "anchors": {
   "cinq": 1.4,
   "illustratif": 5.98,
   "idee": 9.62,
   "prevenir": 11.08
  },
  "firstWord": 156.58,
  "lastWord": 171.34
 }
];
