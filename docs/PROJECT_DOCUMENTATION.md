# Documentation du projet — HUMANITY 2046

## Présentation

**HUMANITY 2046 — THE MUSEUM BREACH** est une expérience d’escape room jouable dans un navigateur. Le joueur incarne un analyste chargé d’arrêter MNEMOS, une intelligence artificielle qui menace les archives d’un musée consacré à l’humanité.

Le projet combine exploration en 3D, narration, énigmes et exercices pédagogiques de cybersécurité. Les scénarios et les données d’analyse sont fictifs et déterministes : les défis n’interagissent pas avec des systèmes réels.

## Déroulement du jeu

1. **Extérieur et atrium** — le joueur entre dans le musée et découvre l’incident.
2. **Couloir de sécurité** — il traverse un parcours de dalles et de faisceaux à l’aide des outils d’assistance disponibles.
3. **Salle des serveurs** — il identifie et isole les serveurs compromis.
4. **Salle de contrôle** — il résout quatre postes d’enquête. Ils se déverrouillent dans l’ordre; chaque poste validé ajoute une clé à l’inventaire.
5. **Finale** — les quatre clés restaurent l’hologramme et les archives. L’écran de fin affiche également une clé de récompense fixe : `H2046-7KQ4-M9XD-2PWA`.

### Les quatre postes

| Poste | Discipline | Activité |
|---|---|---|
| The Ghost Signal | Forensique réseau | Analyser une capture et décoder des données exfiltrées. |
| The Digital Crime Scene | Investigation de journaux | Corréler des journaux, distinguer les fuseaux horaires et retrouver une trace de persistance. |
| The Infected Lab | Analyse de malware | Examiner un binaire fictif et écrire un script Python pour décoder une charge. |
| The Lost Memory | Forensique mémoire | Examiner un dump mémoire simulé et identifier les informations utiles à la restauration. |

Les réponses sont normalisées puis vérifiées par empreinte dans le registre des missions. Les joueurs peuvent demander jusqu’à trois indices progressifs par poste.

## Commandes de jeu

| Action | Commande |
|---|---|
| Se déplacer | Flèches ou WASD / ZQSD |
| Scanner le couloir | `E` |
| Utiliser la coupure d’urgence | `F` |
| Afficher le chemin sûr | `P` |
| Afficher l’aide | `H` |
| Continuer un dialogue | `Espace` ou `Entrée` |
| Couper ou réactiver le son | `M` |

Les actions sont aussi accessibles depuis le HUD. Un joystick virtuel est proposé sur les écrans tactiles. Les interfaces des postes peuvent être utilisées au clavier ou à la souris.

## Architecture

Le projet est une application monopage React. La route `/` ouvre l’expérience; l’ancienne route `/breach` redirige vers `/`.

```text
src/
  App.tsx                  Routes de l’application
  main.tsx                 Initialisation React et styles partagés
  museum/                  Écrans liés au musée
  styles/                  Jetons CSS partagés
  breach/
    scenes/                Scènes 3D et progression spatiale
    components/            Avatar, décor, hologramme et composants 3D
    hud/                   Interface 2D et contrôles
    state/                 Machine à états et store de progression
    logic/                 Règles du couloir et outils temporisés
    ctf/                   Registre, données simulées et outils des défis
    audio/                 Effets sonores synthétisés
    input/                 Gestion du clavier et des contrôles tactiles
```

La machine à états contrôle le déroulement du jeu. Le store Zustand conserve la scène, la progression, les serveurs isolés, les défis réussis et les clés de l’inventaire. Le registre CTF définit les questions, les champs de réponse, les indices et les empreintes servant à valider les réponses.

Les défis utilisent des environnements simulés : interface d’analyse réseau, système de fichiers et terminal virtuels, et éditeur Python. Pyodide exécute Python dans un Web Worker et ses fichiers sont servis localement. Les exercices n’exécutent pas de commandes sur la machine du joueur.

## Technologies

- **React**, **TypeScript** et **Vite** pour l’application web.
- **Three.js**, **React Three Fiber** et **Drei** pour le rendu 3D.
- **Zustand** pour l’état du jeu et **GSAP** pour les animations.
- **xterm.js** et **CodeMirror** pour les interfaces terminal et éditeur.
- **Pyodide** pour l’exécution du Python des exercices dans le navigateur.
- **Vitest** pour les tests unitaires et **Playwright** pour les parcours de bout en bout.

## Installation et lancement

Prérequis : Node.js et npm.

```bash
npm install
npm run dev
```

Le serveur de développement affiche l’adresse locale, généralement `http://localhost:5173`.

### Commandes utiles

```bash
npm run build       # vérification TypeScript et build de production dans dist/
npm run preview     # prévisualisation du build
npm run lint        # analyse ESLint
npm test            # tests unitaires Vitest
```

Pour le parcours Playwright, installer Chromium une première fois puis démarrer le serveur de développement avant le script :

```bash
npx playwright install chromium
node tests/e2e/playthrough.mjs
```

Le script de préparation copie les fichiers Pyodide nécessaires dans `public/pyodide` lors du lancement et du build.

## Déploiement

Le projet contient `vercel.json`, qui configure Vercel avec Vite, la commande `npm run build`, le dossier de sortie `dist` et les règles de routage de l’application monopage. `.vercelignore` exclut les fichiers régénérables ou non nécessaires à l’envoi; Pyodide est recopié pendant le build depuis la dépendance npm.

## Documents complémentaires

- [README du projet](../README.md) — commandes, contrôles et détails développeur.
- [Game Design Document](./GDD.md) — conception narrative, scènes et missions.
- [Solution des épreuves](../solution.md) — document réservé aux organisateurs; il contient les réponses.
