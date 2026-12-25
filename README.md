# RIVERLAB V3 — Laboratoire environnemental interactif

Simulation pédagogique, en français, de la pollution industrielle de l'eau (projet BTS AII 162).

> Les valeurs affichées sont **simulées à but pédagogique** : ni mesures de terrain, ni prévisions validées.

## Jouer
- `release/RiverLab_V3_Hors_ligne.html` (ou `dist/index.html`) : un seul fichier, sans serveur ni connexion.
- Trois modes : **Visite guidée** (12 chapitres narrés) · **Enquête** (+ missions d'urgence) · **Laboratoire libre**.
- Outils : 🔬 scanner · 🏭 supervision · ⚗️ expériences parallèles · 📽 projection (P).
- Paramètres d'adresse : `?2d` force la carte sans WebGL.

## Développer
```bash
npm ci                 # Node 20.19+ ou 22+
npm run dev
npm run verify         # types + 65 tests d'origine + tests V3 + build
npx playwright install chromium && npm run test:browser   # recette navigateur
npm run release        # édition hors ligne et ZIP du projet dans release/
```
La recette écrit ses captures dans `/tmp/shots` (Linux/macOS ; créer le dossier avant).

## Architecture
| Dossier | Rôle |
|---|---|
| `src/sim/` | Moteur 1D (96 tronçons) et textes scientifiques |
| `src/game/` | Modes, visite, automate (`supervisor`), missions, expériences |
| `src/audio/` | Narration, mixage, sons synthétisés |
| `src/world/` | Scène Three.js et carte 2D de secours (même contrat `SceneView`) |
| `src/ui/` | Interface React |
| `tests/` | Régressions (Vitest) et recette navigateur (Playwright) |

## Documentation
[Guide du professeur](docs/GUIDE_PROFESSEUR.md) · [Changements V2 → V3](docs/CHANGELOG_V3.md) · [Rapport qualité](docs/QA_REPORT.md) · [Références](docs/REFERENCES.md) · [Licences](LICENSES.md)

## Déploiement
Hébergement statique gratuit (Vercel : `npm run build`, dossier `dist`). **Ne pas publier la V3 sur la production sans accord explicite.**
