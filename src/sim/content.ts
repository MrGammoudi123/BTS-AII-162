import type { ActionId, PollutionId } from "./model";

export type Scenario = {
  title: string; short: string; icon: string; color: string;
  alert: string;
  source: string; clue: string; transport: string; downstream: string;
  remediation: string; prevention: string; persistence: string;
  keyIndicator: string;
  nature: string; // état physique du polluant
  lens: Lens;
  recommended: ActionId[];
};

export type Lens = "natural" | "dox" | "temp" | "bod" | "metal" | "oil" | "waste";

export const LENSES: { id: Lens; label: string; low: string; high: string }[] = [
  { id: "natural", label: "Vue naturelle", low: "", high: "" },
  { id: "dox", label: "Oxygène", low: "≥ 9 mg/L", high: "≤ 2 mg/L" },
  { id: "bod", label: "Matière organique", low: "DBO₅ faible", high: "≥ 25 mg/L" },
  { id: "temp", label: "Température", low: "15 °C", high: "≥ 23 °C" },
  { id: "metal", label: "Métaux", low: "0 µg/L", high: "≥ 120 µg/L" },
  { id: "oil", label: "Hydrocarbures", low: "aucun", high: "nappe épaisse" },
  { id: "waste", label: "Déchets", low: "aucun", high: "nombreux" },
];

export const SCENARIOS: Record<PollutionId, Scenario> = {
  wastewater: {
    title: "Eaux usées industrielles non traitées",
    short: "Eaux usées",
    icon: "🚰", color: "#a3792f",
    nature: "Dissous et en suspension",
    alert: "Des pêcheurs signalent des poissons qui « happent l'air » en surface, une eau trouble et une odeur d'œuf pourri près de la ville.",
    source: "La canalisation de l'usine agroalimentaire rejette ses effluents bruts, riches en matière organique et en bactéries.",
    clue: "Un flot brunâtre et mousseux sort de la grosse canalisation grise : aucun traitement avant rejet.",
    transport: "Dissoute et en suspension, la matière organique suit le courant. Les bactéries la dégradent en consommant l'oxygène : le minimum d'oxygène apparaît PLUS LOIN en aval (courbe en sac).",
    downstream: "Chute de l'oxygène, asphyxie des poissons, germes pathogènes à la prise d'eau de la ville et à la plage, irrigation contaminée.",
    remediation: "Station d'épuration (traitement primaire, biologique et désinfection), complétée par un marais filtrant.",
    prevention: "Prétraitement obligatoire sur le site, autorisation de rejet avec valeurs limites, réutilisation de l'eau dans le procédé.",
    persistence: "Réversible : une fois la source traitée, l'oxygène revient en quelques jours ; la vie aquatique met bien plus longtemps.",
    keyIndicator: "Oxygène dissous & DBO₅",
    lens: "dox",
    recommended: ["step", "wetland"],
  },
  metals: {
    title: "Produits chimiques et métaux lourds",
    short: "Métaux lourds",
    icon: "⚗️", color: "#7c9a2e",
    nature: "Dissous + fixés aux sédiments",
    alert: "L'eau semble claire… mais une analyse de routine détecte du chrome et du cadmium dans la chair des poissons de l'estuaire.",
    source: "L'atelier de traitement de surface rejette ses bains de galvanisation contenant des métaux lourds.",
    clue: "Un petit tuyau rouillé, une traînée verdâtre : le rejet est discret. À l'œil nu, la rivière paraît presque normale.",
    transport: "Les métaux restent dissous puis se fixent sur les particules et s'accumulent dans la vase, surtout là où l'eau ralentit. Ils ne se dégradent JAMAIS.",
    downstream: "Toxicité pour la faune, bioaccumulation dans les poissons, contamination des sols irrigués, risque sanitaire à long terme.",
    remediation: "Précipitation chimique et substitution des produits à la source, puis dragage ciblé des sédiments et mise en décharge spécialisée.",
    prevention: "Procédés sans cadmium ni chrome VI, circuits fermés, double confinement des bains, contrôle continu des rejets.",
    persistence: "TRÈS persistant : les sédiments contaminés relarguent des métaux pendant des années.",
    keyIndicator: "Métaux dissous & sédiments",
    lens: "metal",
    recommended: ["physchem", "dredge"],
  },
  waste: {
    title: "Déchets solides industriels",
    short: "Déchets solides",
    icon: "🛢️", color: "#d0643b",
    nature: "Solide, flottant ou échoué",
    alert: "Des bidons et des sacs plastiques s'entassent dans le marais et sur la plage. Des oiseaux sont retrouvés emmêlés.",
    source: "Un dépôt sauvage en bord de rivière : fûts, big-bags et films d'emballage que le vent et les crues emportent.",
    clue: "Un tas de fûts et de sacs éventrés au ras de l'eau ; plusieurs ont déjà basculé dans le courant.",
    transport: "Les déchets flottent, puis s'échouent dans les méandres, les roseaux et sur le littoral. En se brisant, ils deviennent des microplastiques.",
    downstream: "Faune piégée ou qui ingère des débris, habitats étouffés, plages désertées, filets de pêche abîmés.",
    remediation: "Sécuriser le stockage et la filière de collecte (source), barrage flottant, puis nettoyage des berges.",
    prevention: "Stockage couvert et clos, tri, traçabilité des déchets, réduction des emballages, responsabilité du producteur.",
    persistence: "Les gros objets se ramassent ; les microplastiques sont pratiquement impossibles à récupérer.",
    keyIndicator: "Déchets flottants & échoués",
    lens: "waste",
    recommended: ["wastemgmt", "booms", "cleanup"],
  },
  oil: {
    title: "Fuite d'hydrocarbures et accident industriel",
    short: "Hydrocarbures",
    icon: "🛢", color: "#3c3c54",
    nature: "Flottant (non miscible)",
    alert: "Accident ! Des irisations et une forte odeur de fioul sont signalées. Des oiseaux sont englués près du marais.",
    source: "Une cuve de fioul fissurée, sans rétention suffisante, fuit directement vers la rivière.",
    clue: "La cuve est fendue : une coulée noire traverse la berge. La vanne n'a pas été fermée.",
    transport: "Le pétrole flotte et s'étale en nappe mince poussée par le courant. Une partie s'évapore, une autre colle aux berges et aux roseaux.",
    downstream: "Échanges d'oxygène bloqués en surface, plumage et branchies engluées, berges et marais souillés, pêche et baignade interdites.",
    remediation: "Stopper la fuite, confiner par barrages flottants, pomper avec des écrémeurs, nettoyer les berges.",
    prevention: "Cuves à double paroi, cuvettes de rétention, détection de fuite, plan d'urgence et exercices.",
    persistence: "La nappe se récupère si l'on agit vite ; les hydrocarbures piégés dans les berges et le marais persistent longtemps.",
    keyIndicator: "Nappe en surface & berges souillées",
    lens: "oil",
    recommended: ["tank", "booms", "cleanup"],
  },
  thermal: {
    title: "Pollution thermique (eaux de refroidissement)",
    short: "Thermique",
    icon: "🌡️", color: "#d6493a",
    nature: "Énergie (chaleur), aucun produit",
    alert: "En plein été, les truites disparaissent en aval de la zone industrielle. Pourtant les analyses chimiques sont presque normales.",
    source: "La centrale de l'usine rejette une eau de refroidissement plus chaude d'environ 10 °C.",
    clue: "Un large canal en béton déverse une eau fumante. Ni couleur ni odeur : seul le thermomètre la trahit.",
    transport: "La chaleur voyage avec l'eau et se dissipe progressivement vers l'atmosphère et par mélange.",
    downstream: "Une eau chaude contient moins d'oxygène alors que les organismes en consomment davantage ; les espèces d'eau froide fuient ou meurent.",
    remediation: "Tour de refroidissement ou circuit fermé ; récupération de chaleur ; ombrage des berges en complément.",
    prevention: "Limites de température de rejet, réduction de charge en période de canicule, valorisation de la chaleur fatale.",
    persistence: "Aucun résidu : la température revient vite à la normale, mais les peuplements se reconstituent lentement.",
    keyIndicator: "Température & oxygène",
    lens: "temp",
    recommended: ["tower", "riparian"],
  },
};

export type Action = {
  id: ActionId; name: string; icon: string; kind: "Source" | "Confinement" | "Traitement" | "Restauration" | "Urgence";
  cost: "€" | "€€" | "€€€"; delay: string; how: string;
};

export const ACTIONS: Action[] = [
  { id: "step", name: "Station d'épuration biologique", icon: "💧", kind: "Traitement", cost: "€€€", delay: "3 j", how: "Décantation, bactéries en bassins aérés, clarification et désinfection avant rejet." },
  { id: "physchem", name: "Traitement physico-chimique", icon: "🧪", kind: "Source", cost: "€€€", delay: "2,5 j", how: "Précipitation des métaux en boues récupérées, substitution des produits dangereux." },
  { id: "tank", name: "Réparer la cuve + rétention", icon: "🔧", kind: "Source", cost: "€€", delay: "1 j", how: "Fermeture de la vanne, réparation et cuvette étanche autour de la cuve." },
  { id: "wastemgmt", name: "Gestion sécurisée des déchets", icon: "♻️", kind: "Source", cost: "€€", delay: "2 j", how: "Évacuation du dépôt, hangar couvert, tri et filières agréées." },
  { id: "tower", name: "Tour de refroidissement", icon: "🏭", kind: "Source", cost: "€€€", delay: "3 j", how: "La chaleur est cédée à l'air avant le retour de l'eau (circuit quasi fermé)." },
  { id: "retention", name: "Bassin de rétention d'urgence", icon: "🟦", kind: "Confinement", cost: "€€", delay: "1,5 j", how: "Recueille les écoulements accidentels et permet de fermer l'exutoire." },
  { id: "booms", name: "Barrages flottants + écrémeurs", icon: "🟠", kind: "Confinement", cost: "€", delay: "< 1 j", how: "Retient ce qui FLOTTE (huile, débris) puis le pompe ou le collecte." },
  { id: "wetland", name: "Marais filtrant construit", icon: "🌾", kind: "Traitement", cost: "€€", delay: "6 j", how: "Plantes, graviers et microbes affinent l'eau : finition, pas traitement principal." },
  { id: "cleanup", name: "Nettoyage des berges", icon: "🧹", kind: "Restauration", cost: "€", delay: "continu", how: "Équipes et bateaux ramassent les déchets et décapent les berges souillées." },
  { id: "dredge", name: "Dragage ciblé des sédiments", icon: "🏗️", kind: "Restauration", cost: "€€€", delay: "long", how: "Retire la vase contaminée (remise en suspension temporaire, à traiter ensuite)." },
  { id: "aeration", name: "Aération de secours", icon: "🫧", kind: "Urgence", cost: "€", delay: "immédiat", how: "Injecte de l'air localement : soulage les poissons sans supprimer la cause." },
  { id: "riparian", name: "Replanter la ripisylve", icon: "🌳", kind: "Restauration", cost: "€", delay: "≈ 25 j", how: "Arbres de berge : ombre, stabilisation, habitats." },
];

export const actionById = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<ActionId, Action>;

export type Verdict = "eff" | "part" | "no" | "risk";
export const VERDICT_LABEL: Record<Verdict, string> = {
  eff: "Efficace", part: "Appoint / partiel", no: "Inadapté", risk: "À utiliser avec prudence",
};

type V = [Verdict, string];
const V_: Record<PollutionId, Partial<Record<ActionId, V>>> = {
  wastewater: {
    step: ["eff", "Solution principale : elle élimine l'essentiel de la matière organique et des germes avant le rejet."],
    wetland: ["part", "Bon traitement de finition ; seul, il serait vite débordé par une telle charge."],
    physchem: ["part", "La coagulation retire une petite partie de la matière en suspension, pas la matière organique dissoute."],
    retention: ["part", "Permet de tamponner un à-coup, mais ne traite rien."],
    aeration: ["part", "Redonne un peu d'oxygène localement : un pansement, la source continue."],
    riparian: ["part", "Utile à long terme pour la résilience, négligeable face au rejet."],
  },
  metals: {
    physchem: ["eff", "Solution à la source : les métaux sont précipités puis récupérés dans des boues à éliminer."],
    dredge: ["risk", "Retire le stock des sédiments — seulement APRÈS avoir coupé la source, car la vase remise en suspension relargue des métaux."],
    step: ["part", "Une station biologique ne détruit pas les métaux (seule une petite part finit dans les boues)."],
    wetland: ["part", "Retient une partie des métaux dans son substrat, qu'il faudra ensuite gérer comme un déchet dangereux."],
    retention: ["part", "Utile en cas de débordement de bain, sans effet sur le rejet continu."],
  },
  waste: {
    wastemgmt: ["eff", "Indispensable : tant que le dépôt fuit, le ramassage est sans fin."],
    booms: ["eff", "Intercepte les déchets flottants avant la ville et le marais (ceux déjà passés restent)."],
    cleanup: ["eff", "Retire les déchets échoués ; impossible pour les microplastiques."],
    retention: ["no", "Le bassin ne capte pas le dépôt en bord de rivière."],
  },
  oil: {
    tank: ["eff", "Priorité absolue : arrêter la fuite à la source."],
    booms: ["eff", "Le pétrole flotte : barrages et écrémeurs sont adaptés (efficacité réduite par courant fort)."],
    cleanup: ["eff", "Décape les berges souillées ; lent et délicat dans un marais."],
    retention: ["part", "Aurait retenu une partie de la fuite : surtout une mesure de prévention."],
    wetland: ["no", "Les hydrocarbures bruts étouffent les plantes : un marais n'est pas un séparateur d'huile."],
    step: ["no", "La fuite part directement à la rivière : elle ne passe par aucune station."],
  },
  thermal: {
    tower: ["eff", "Traite la cause : la chaleur est évacuée vers l'air avant le rejet."],
    riparian: ["part", "L'ombre limite le réchauffement et favorise la recolonisation ; effet lent et modeste."],
    aeration: ["part", "Soulage le manque d'oxygène mais n'abaisse pas la température."],
    step: ["no", "Une station d'épuration ne refroidit pas l'eau."],
    booms: ["no", "La chaleur ne flotte pas : aucun barrage ne l'arrête."],
  },
};

export function verdict(p: PollutionId, a: ActionId): { v: Verdict; text: string } {
  const e = V_[p][a];
  if (e) return { v: e[0], text: e[1] };
  const generic: Partial<Record<ActionId, string>> = {
    booms: "Les barrages ne retiennent que ce qui flotte.",
    physchem: "Ce traitement vise des substances chimiques dissoutes, pas ce polluant.",
    step: "La station d'épuration ne traite que les effluents qui la traversent.",
    tank: "La cuve de fioul n'est pas la cause ici.",
    tower: "La température n'est pas le problème ici.",
    dredge: "Inutile ici : les sédiments ne sont pas le réservoir de ce polluant (et le dragage abîme le lit).",
    aeration: "Sans rapport avec la cause observée.",
    wastemgmt: "Les déchets solides ne sont pas la cause ici.",
    cleanup: "Il n'y a ni déchets échoués ni berges souillées à nettoyer.",
  };
  return { v: "no", text: generic[a] ?? "Cette technique ne cible pas ce type de polluant." };
}

export const REFERENCES: { title: string; detail: string; url: string }[] = [
  { title: "Streeter & Phelps (1925), Public Health Bulletin n° 146", detail: "Modèle fondateur de la courbe en sac de l'oxygène dissous (désoxygénation / réaération).", url: "https://en.wikipedia.org/wiki/Streeter%E2%80%93Phelps_equation" },
  { title: "UNESCO – WWAP (2017), Les eaux usées : une ressource inexploitée", detail: "Rapport mondial des Nations Unies sur la mise en valeur des ressources en eau.", url: "https://unesdoc.unesco.org/ark:/48223/pf0000247553" },
  { title: "OMS – Directives de qualité pour l'eau de boisson (4ᵉ éd. et additifs)", detail: "Valeurs guides pour le cadmium, le chrome et les indicateurs microbiologiques.", url: "https://www.who.int/publications/i/item/9789240045064" },
  { title: "US EPA (2005), Contaminated Sediment Remediation Guidance, EPA-540-R-05-012", detail: "Dragage, recouvrement, atténuation naturelle surveillée ; risques de remise en suspension.", url: "https://semspub.epa.gov/work/HQ/174471.pdf" },
  { title: "US EPA (2000), Constructed Wetlands Treatment of Municipal Wastewaters, EPA/625/R-99/010", detail: "Domaines d'emploi et limites des marais filtrants.", url: "https://www.epa.gov/sites/default/files/2015-06/documents/constructed-wetlands-design-manual.pdf" },
  { title: "ITOPF – Technical Information Papers", detail: "Devenir des hydrocarbures, barrages flottants, écrémeurs, nettoyage des rivages.", url: "https://www.itopf.org/knowledge-resources/documents-guides/" },
  { title: "US EPA – Clean Water Act, section 316(a) : rejets thermiques", detail: "Encadrement des rejets d'eaux de refroidissement et effets sur les espèces.", url: "https://www.epa.gov/cooling-water-intakes" },
  { title: "PNUE (2021), From Pollution to Solution", detail: "Déchets marins, plastiques et microplastiques : sources, transport et persistance.", url: "https://www.unep.org/resources/pollution-solution-global-assessment-marine-litter-and-plastic-pollution" },
  { title: "NOAA Marine Debris Program — microplastiques", detail: "Définition, sources et devenir des fragments plastiques.", url: "https://marinedebris.noaa.gov/what-marine-debris/microplastics" },
  { title: "OMS — Guidelines for Safe Recreational Water Environments", detail: "Indicateurs microbiologiques et risques liés à la baignade.", url: "https://www.who.int/publications/i/item/9789240031302" },
  { title: "Directive 2000/60/CE (cadre sur l'eau)", detail: "Objectif de bon état des masses d'eau.", url: "https://eur-lex.europa.eu/eli/dir/2000/60/oj" },
  { title: "Directive (UE) 2024/3019 sur les eaux urbaines résiduaires", detail: "Exigences renforcées de traitement, micropolluants et responsabilité des producteurs.", url: "https://eur-lex.europa.eu/eli/dir/2024/3019/oj" },
  { title: "Directive 2010/75/UE sur les émissions industrielles", detail: "Meilleures techniques disponibles et autorisations de rejet.", url: "https://eur-lex.europa.eu/eli/dir/2010/75/oj" },
];
