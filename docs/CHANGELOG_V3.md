# RiverLab — V2 → V3

Format : avant → faiblesse → solution → preuve → limite. Coût global mesuré : fichier construit 4,16 → 4,39 Mo (+5,7 %), gzip 2,46 → 2,53 Mo (+2,8 %). Captures : `docs/screenshots/`.

## Corrections critiques
| Sujet | V2 et faiblesse | V3 | Preuve | Limite |
|---|---|---|---|---|
| Rapport après arrêt de source | Cas reproduit : métaux 135,2 µg/L, sédiments 36,1, vie aquatique 20,2, mais « Aucune pollution n'a été déclenchée » | Journal permanent d'événements ; chronologie, état des sources, traitements et risques restants | Tests sur les 5 polluants, répétitions, mélange, réinitialisation | Le journal repart à zéro à la réinitialisation (voulu) |
| Sans WebGL | Message d'erreur, application inutilisable | Carte 2D Canvas, même moteur ; automatique ou manuelle | 5 enquêtes complètes à l'interface avec WebGL désactivé | Schématique, pas de cinématique |
| Perte de contexte WebGL | Non gérée | Reprise, sinon bascule 2D après 4 s, état conservé | `WEBGL_lose_context` | Perte réelle de GPU non testée |
| Synchronisation | Pas de temps plafonné : science en retard à bas débit d'images | La science de la visite est calculée à partir de la position audio | 12 chapitres identiques à 60, 5 et 1,3 images/s ; voix réelle : 14 événements, écart max 82 ms | Mesuré dans Chromium sans écran |
| Son bloqué / interrompu | Aucun recours | Bouton « Activer le son » ou « Continuer avec les sous-titres » | Chromium (suspension forcée), capture Firefox | Interruption iOS non testée |
| Hors ligne | Un fichier, non vérifié | Décodage direct de l'audio inclus ; paquet USB + notice | Tests en `file://`, réseau coupé, zéro requête externe | Liens de références en ligne uniquement |
| Diagnostic | `diagnose()` acceptait sans preuve | Règle dans la logique + choix de la mesure probante | Test | — |
| Changements de mode | Chantiers en attente partagés entre scénarios, intro non annulée | État par simulation, annulation propre, doublons ignorés | Tests | — |
| Mélange | Une seule conséquence annoncée | Efficace / partiel / sans effet / risque, par pollution | Test | — |

## Nouvelles fonctions
- **Scanner scientifique** : coupe surface / eau / lit / berges à partir des valeurs de la cellule choisie ; « à l'œil nu » contre « avec instruments ». Verrouillé pendant l'enquête non résolue et les missions.
- **Expériences parallèles** : clone exact de l'état, 5 protocoles, hypothèse, courbes, tableau, conclusion, impression.
- **Missions d'urgence** : 5 missions, crédits fictifs, échéance, familles d'action, score comparé à l'inaction et à une référence, attestation.
- **Supervision** : 6 capteurs, alarmes, acquittement, manuel/automatique, journal, comparaison de délai.
- **Mode Projection**, profils **Auto/Éco/Standard/Cinéma**, mouvements réduits, volume d'ambiance séparé, téléchargement de l'édition hors ligne.
- **Marqueur 3D** du point de rejet et du front suivi par la caméra.

Impact performance : calculs légers (15 ms environ pour 15 jours simulés) ; le comparateur manuel/auto et le bilan de mission calculent quelques centaines de millisecondes au plus, à la demande.

## Tableau de bord
Nouveau bloc « Persistance et extrêmes » : sources actives, temps depuis la dernière intervention, O₂ minimal, amont/aval, maxima, six contaminations résiduelles ; prélèvements datés.

## Défauts trouvés par auto-audit pendant la V3 et corrigés
Scanner et tableau de bord révélant les mesures avant prélèvement ; bilan de mission modifiable après l'échéance ; nettoyage oublié à peine pénalisé ; marqueur persistant d'un chapitre à l'autre ; marqueurs et légende 2D encombrants.

## Science
- Microplastiques : part mobile (transportée vers la mer) et part retenue (persistante). Les valeurs de déchets diffèrent donc légèrement de la V2.
- Barrages : rétention réduite au-delà du débit normal (jusqu'à 35 %) ; aucune différence à débit normal ou faible. Huile récupérée comptabilisée. L'intervention combinée barrages + écrémeurs est conservée.
- Les autres coefficients sont inchangés. Références NOAA et OMS (baignade) ajoutées ; les liens n'ont pas été revérifiés un à un pendant cette version.

## Interface et accessibilité
Sous-titres visibles sur mobile panneau ouvert ; petits textes agrandis ; focus visible ; fenêtre avec piège et retour du focus ; audit axe (WCAG A/AA) sans violation sérieuse sur 6 écrans.

## Ce qui n'a pas changé
Narration (SHA-256 `27db6455…ef58a`), découpage, 12 chapitres et leurs repères, direction artistique 3D, plans de caméra, comparateur, cinq scénarios, trois modes. Le décor, la faune, les bâtiments et l'éclairage sont ceux de la V2 ; seuls la transparence des hauts-fonds, le scintillement en profil Cinéma et le marqueur sont nouveaux en 3D.

## Outils
`npm run verify` (types, 65 tests d'origine non modifiés, tests V3, construction), `npm run test:browser`, `npm run release`. Vite 7.3.7 → 7.3.8 (alerte de sécurité). Version 3.0.0 et scripts ajoutés avec `npm pkg set`.
