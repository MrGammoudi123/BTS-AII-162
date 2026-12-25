# RiverLab V3 — Rapport qualité et évaluation

## Environnement de test
Conteneur Linux, 2 cœurs, 2 Go, **sans carte graphique**. Chromium sans écran (WebGL logiciel SwiftShader), Playwright WebKit 27.2 et Firefox 162. **Aucun appareil physique, aucun GPU réel, aucune écoute humaine.**

Statuts : ✅ vérifié · 🟡 partiel · ⬜ non vérifié · ⏸ reporté.

## Tests automatiques
| Suite | Résultat |
|---|---|
| Tests scientifiques V2 (non modifiés) | ✅ 19/19 |
| Tests de jeu V2 (non modifiés) | ✅ 46/46 |
| Tests V3 (`tests/v3.test.ts`) | ✅ 42/42, dont 54 configurations de stress sur 150 jours |
| Vérification TypeScript, construction | ✅ |
| `npm audit` | ✅ 0 vulnérabilité |
| ZIP extrait à neuf : `npm ci` puis `npm run verify` | ✅ |

## Recette navigateur (`tests/browser.mjs`, réseau coupé, `file://`)
| Domaine | Statut | Preuve |
|---|---|---|
| Visite guidée complète, voix réelle | ✅ Chromium | 12 chapitres enchaînés (187 s), 14 événements : écart moyen 55 ms, maximal 82 ms |
| Audio : pause, reprise, chapitres rapides, blocage 2,5 s, suspension | ✅ Chromium | dérive 5 ms sur 8 s ; une seule source active |
| Enquête, 5 pollutions, à l'interface jusqu'au rapport | ✅ en carte 2D, WebGL désactivé | 5/5 |
| Labo libre | 🟡 | logique testée pour les 5 et le mélange ; interface parcourue (scénarios, scanner, supervision), pas chaque bouton |
| Missions | 🟡 | 5 missions testées en logique ; une jouée et capturée dans le navigateur |
| Expériences parallèles | ✅ | 5 protocoles en logique, lancement à l'interface |
| 3D : démarrage, profils, 12 chapitres capturés | ✅ rendu logiciel | |
| Perte de contexte WebGL (reprise et bascule 2D) | ✅ simulée | état conservé |
| Accessibilité axe WCAG A/AA, 6 écrans (vue 2D) | ✅ aucune violation sérieuse | lecteur d'écran réel ⬜ |
| Téléphone portrait/paysage, tablette, 1920×1080, tactile | 🟡 **émulation**, vue 2D | gestes tactiles sur la scène 3D ⬜ |
| WebKit | 🟡 | 3D + voix + scanner, sans erreur ; pas Safari ni iOS réels |
| Firefox | 🟡 | repli 2D (pas de WebGL sans écran), son suspendu → message de reprise affiché |
| Chrome / Edge de marque, Android, iOS, veille de l'appareil | ⬜ | |
| Stabilité 30 min | ✅ | 711 séquences, 0 erreur ; mémoire JS 35 → 36 Mo, géométries 115 → 118, textures 2 → 2 (lancée avant les derniers correctifs d'interface) |
| Narration inchangée | ✅ | SHA-256 `27db645563f966fe8b63e0f2abc681cf1638c4c8dc1dd22ea17dbc61ed6ef58a` |

## Performance V2 / V3 (mêmes scènes, 1280×720, deux passages)
| Mesure | V2 | V3 |
|---|---|---|
| Chargement de la page | 191–217 ms | 206–217 ms |
| Scène 3D prête | 2,0–6,2 s | 5,5–6,3 s |
| Images/s, scène saine (rendu logiciel) | 1,2–2,0 | 1,5 |
| Images/s, mélange | 1,3–1,5 | 1,4–1,7 |
| 95ᵉ percentile du temps d'image | 0,7–1,6 s | 0,75–1,35 s |
| Appels de dessin, sain / mélange | 102 / 126–142 | 102 / 93–95 |
| Triangles | ≈ 232 000 | ≈ 232 000 |
| Mémoire JS | 35 Mo | 37 Mo |
| Fichier (gzip) | 4,16 Mo (2,46) | 4,39 Mo (2,53) |
| 150 jours, 5 polluants (CPU) | 157 ms | 154 ms |
| Narration | 2,06 Mo | identique |

Lecture : les images/s en rendu logiciel **ne disent rien** d'un ordinateur réel. La dispersion du temps de préparation est forte et je ne conclus ni à un gain ni à une perte. L'écart d'appels en mélange vient aussi d'états de scène différents. **Objectifs 60 i/s (bureau) et 30 i/s (mobile Éco) : ⬜ non vérifiés.** Mémoire GPU non mesurable.

## Exigences non réalisées ou partielles
- ⏸ **Refonte graphique** : relief, végétation, faune et comportements, écume, équipements détaillés, éclairage. La 3D est essentiellement celle de la V2.
- ⏸ **Réécriture des plans des 12 chapitres** : revus sur captures et conservés.
- ⏸ **Nouveaux sons** (cascade, vanne, alarmes dédiées…) : les sons V2 sont conservés.
- ⏸ Drone, microscope, pluie/crue, vues éclatées d'équipements (P3).
- 🟡 Hydrocarbures : confinement et récupération restent une action commune.
- 🟡 Rétablissement écologique : coefficients inchangés, limite expliquée et risques résiduels affichés.
- ⏸ Références tunisiennes : aucune ajoutée faute de vérification.
- 🟡 Correspondance sous-titres / voix : alignement V2 conservé, non réécouté.
- ⬜ Impression papier des rapports.

## Évaluation (auto-évaluation, non indépendante)
| Catégorie | V2 (audit fourni) | V3 | Justification |
|---|---|---|---|
| Graphismes et cinéma | 8 | 8 | art inchangé ; marqueur et projection |
| Jouabilité | 8 | 9 | preuves exigées, missions, expériences |
| Audio et narration | 7,5 | 8 | synchronisation mesurée et reprise ; pas d'écoute humaine ni de nouveaux sons |
| Science et pédagogie | 8,5 | 9 | scanner, témoin, persistance ; modèle toujours non validé |
| Interface et accessibilité | 7 | 8 | repli, sous-titres, axe ; pas d'appareil réel |
| Performance et compatibilité | 6,5 | 7,5 | repli 2D et profils ; fluidité réelle inconnue |
| Ingénierie | 7,5 | 8,5 | tests et automatisation ; `Game.ts` reste volumineux |
| Originalité | 8,5 | 9 | environnement + automatisme reliés |
| **Total** | **77** | **84 /100** | objectif ≈ 92 **non atteint** |

## Verdict
**Présentable, sous conditions**, pas encore « validée ». Avant le jour J, sur l'ordinateur et le projecteur de la salle : (1) jouer la visite en 3D de bout en bout, son compris ; (2) vérifier la fluidité, sinon profil Éco ou carte 2D ; (3) essayer un téléphone Android et un iPhone s'ils seront utilisés ; (4) garder le fichier hors ligne sur une clé.
