# RIVERLAB — Sauver la rivière

**Version 2** — documentaire narré, ambiance sonore originale, gestes de terrain et rendu 3D retravaillé.

Petit jeu de simulation 3D, en français, sur la pollution industrielle de l'eau.
Une vallée (montagne, industrie, ville, cultures, zone humide, littoral), cinq pollutions, douze interventions.

> Les valeurs affichées sont **simulées à but pédagogique** : ni mesures de terrain, ni prévisions validées.

## Jouer
- Ouvrir `dist/index.html` : un seul fichier, sans serveur ni connexion.
- **Visite guidée** : documentaire interactif narré (12 chapitres, ≈ 3 min 10) · **Enquête** (cause mystère) · **Labo libre**.
- Commandes de la visite : Espace (pause/reprise), ← → (chapitres), ↺ (rejouer), 🔊 (voix, ambiance, sous-titres, sourdine).

## Développer
```bash
npm install        # Node 20.19+ ou 22+
npm run dev        # serveur local
npm run build      # produit dist/index.html (autonome)
# recaler la narration si l'enregistrement change (Python)
pip install faster-whisper && python3 scripts/align-narration.py   # supprimer d'abord docs/narration-words.json
# tests du modèle et de la logique de jeu
npx esbuild scripts/test-sim.ts --bundle --platform=node --outfile=/tmp/t.cjs && node /tmp/t.cjs
npx esbuild scripts/test-game.ts --bundle --platform=node --outfile=/tmp/g.cjs && node /tmp/g.cjs
# archive du projet
node scripts/make-zip.mjs
```

## Déployer gratuitement
- **Netlify Drop** : glisser le dossier `dist/` sur https://app.netlify.com/drop
- **GitHub Pages** : publier le contenu de `dist/` sur la branche `gh-pages` (chemins relatifs sans objet : tout est intégré).
- **Cloudflare Pages / Vercel** : commande `npm run build`, dossier de sortie `dist`.

Aucun backend, compte utilisateur, ni API payante.

## Architecture
| Dossier | Rôle |
|---|---|
| `src/sim/model.ts` | Moteur 1D (96 tronçons), indépendant de l'affichage |
| `src/sim/content.ts` | Textes, scénarios, verdicts, références |
| `src/game/` | Modes de jeu, visite guidée (événements ancrés aux mots prononcés) |
| `src/audio/` | Narrateur (une seule source), mixage, sons synthétisés, découpage généré |
| `src/world/` | Scène Three.js : relief, eau (shader), décor, vie, installations |
| `src/ui/` | Interface React, graphiques SVG, rapport, comparateur |

## Modèle en bref
| Polluant | Transport et devenir | Réponses adaptées |
|---|---|---|
| Eaux usées | DBO dégradée en consommant l'O₂, réaération (Streeter-Phelps), germes qui décroissent | Station d'épuration, marais filtrant |
| Métaux lourds | Dissous → sédiments → relargage lent, bioaccumulation | Traitement physico-chimique, dragage prudent |
| Déchets | Flottent, s'échouent, microplastiques irréversibles | Gestion à la source, barrage, nettoyage |
| Hydrocarbures | Nappe en surface, évaporation, berges, moins de réaération | Réparation, barrages/écrémeurs, nettoyage |
| Thermique | Dissipation, moins d'O₂ soluble, métabolisme accru | Tour de refroidissement, ripisylve |

La biodiversité chute vite et se rétablit lentement. Le débit dilue et accélère le transport.

## Limites
Modèle unidimensionnel et qualitatif ; pas de saisons, de nutriments (N, P), d'eaux souterraines ni de chimie des métaux (spéciation). Les indices d'impact sont des règles pédagogiques.

## Assets et licences
Tous les modèles 3D, couleurs, animations **et sons d'ambiance/effets** sont générés par le code (originaux, aucun échantillon tiers). La voix est l'enregistrement fourni par le porteur du projet (Google AI Studio), intégré tel quel, jamais régénéré. Les icônes sont les émojis et polices du système. Bibliothèques : Three.js, React, fflate, Vite, Tailwind CSS (licences MIT).

Voir `docs/GUIDE_PROFESSEUR.md` et `docs/REFERENCES.md`.
