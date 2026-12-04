# Rooms — point de branchement (Partie 2+)

Ce dossier est **volontairement vide** : il accueillera les Rooms de la suite de THE MUSEUM BREACH
(hors périmètre de la Partie 1).

- Room 1 — Network Forensics
- Room 2 — Log Investigation
- Room 3 — Malware Analysis
- Room 4 — Memory & Artifact Forensics
- puis le Core Server, la neutralisation de MNEMOS et le choix éthique final.

## Comment brancher la suite

1. Dans `src/breach/state/machine.ts`, l'état `ROOMS_HUB` est **réservé** et n'est atteignable par
   aucune transition. Pour l'activer, ajouter `'ROOMS_HUB'` à `SEQUENCE` juste après `PART1_END`
   (ou faire mener la porte de la salle des serveurs vers `ROOMS_HUB` au lieu de `PART1_END`),
   et ajouter les tests correspondants dans `machine.test.ts`.
2. Créer ici un composant de scène par Room (`Room1NetworkScene.tsx`, …) et un `RoomsHubScene.tsx`.
3. Dans `src/breach/index.tsx`, `sceneFor()` : associer `ROOMS_HUB` (et les états des Rooms) à ces scènes.
4. Mettre les paramètres des énigmes dans `breach.config.ts`, comme pour la Partie 1.
