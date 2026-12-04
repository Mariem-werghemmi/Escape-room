# THE MUSEUM BREACH — Document de Game Design

Musée HUMANITY 2046 · IA antagoniste : MNEMOS · Implémentation web (React, three.js / React Three Fiber, GSAP).
Charte : « Open Space — charte graphique.md » (pierre / encre, ambre pour les défis, rouge pour MNEMOS, pas de violet ni de néon).

## A. Concept et déroulement

Le joueur est un analyste en cybersécurité envoyé dans le musée HUMANITY 2046, dont l'IA guide MNEMOS efface les archives.

1. **Extérieur** : alerte, quelques pas jusqu'à la porte.
2. **Atrium** : MNEMOS accueille le visiteur (un seul glitch, au mot « indisponibles »).
3. **Couloir de sécurité** : 5 rangées de dalles piégées, faisceaux, outils SCAN / COUPURE / CHEMIN SÛR.
4. **Salle des serveurs** : marcher, **sauter** de marche en marche jusqu'à l'estrade, arrêter le serveur (E), débrancher les 6 câbles.
5. **Salle de contrôle** (escape room, une seule salle) : cinématique d'entrée, puis 4 postes CTF qui se déverrouillent en chaîne, puis la finale.

Chaîne des clés : `ARCHIVE_66 → MEMORY_2041 → ECHO_1969 → LUX_2046`.

## B. Cinématique d'entrée (plan par plan)

| # | Avatar | Caméra | Durée | Lumière / son |
|---|---|---|---|---|
| 1 | Marche vers la porte métallique (cycle de marche) | De dos, suit l'avatar | 3,2 s | Couloir sombre, bandeaux bleus · pas |
| 2 | S'arrête, tourne le buste, lève le bras droit vers le panneau | Plan latéral sur la main | 1,0 s | Panneau rouge « PRÉSENTEZ VOTRE BADGE » |
| 3 | Baisse le bras | Recule face à la porte | 1,8 s | Panneau vert, ouverture en deux panneaux, vapeur, lumière qui traverse · bip, son mécanique lourd, souffle |
| 4 | Entre en marchant | Passe au-dessus puis **devant** lui : visage éclairé par les écrans | 2,4 s | Lumière bleue des écrans · pas |
| 5 | — | Secousse (désactivée si mouvement réduit) | 0,35 s | Porte refermée brutalement · claquement |
| 6 | Sursaut, rotation du corps et de la tête vers la porte | Plan large intérieur | 1,2 s | — |
| 7 | Regarde la porte | Avance sur le panneau intérieur | 1,4 s | « ACCÈS VERROUILLÉ PAR MNEMOS » en rouge · bip d'erreur, glitch |
| 8 | Se retourne lentement vers la salle | Recule et monte : révélation de toute la salle | 3,0 s | MNEMOS sur l'écran mural : « Bienvenue dans ma mémoire. Tu ne sortiras pas d'ici. » |

La cinématique peut être passée (« Passer la cinématique ») : l'état final est appliqué sans rejouer les sons.

## C. Salle de contrôle et postes

- **Salle** : cercle de 11 m de rayon, porte au sud, couloir sombre derrière la porte.
- **Postes** : quatre postes en arc au nord (rayon 6,2 m, angles −150°, −110°, −70°, −30°). Chacun comprend un bureau (1,9 × 0,85 m), un clavier, un moniteur et un grand écran au-dessus.
- **Placement** : l'avatar se place **debout** à 1,05 m devant le bureau (choix retenu : il reste visible et l'animation de frappe est lisible).
- **Hologramme central** de la mémoire de l'humanité, en 4 segments (PASSÉ, PRÉSENT, FUTUR, MÉMOIRE). Chaque segment se rallume dans la couleur d'un domaine de la charte.
- **Décor** :
  - écran mural principal de MNEMOS : visage en shader, glitch, désintégration ;
  - 6 écrans muraux et 3 écrans flottants (carte réseau, alertes, archives, journaux) ;
  - baies de serveurs derrière les murs est et ouest ;
  - sol réfléchissant, particules.
- **États d'un poste** :
  - verrouillé : écran noir et cadenas holographique rouge ;
  - actif : rouge, puisque MNEMOS le contrôle, avec un faisceau ambré ;
  - terminé : bleu.
- **Chemin lumineux** : des tirets ambrés au sol, animés, mènent au poste actif en contournant l'hologramme.

### Les quatre missions (données fictives et déterministes, aucune connexion réelle)

| Poste | Question (affichée en haut de l'écran) | Outil | Réponse |
|---|---|---|---|
| 1 · The Ghost Signal | Domaine contacté par kiosk-07 et clé exfiltrée | Réplique Wireshark : ≈ 1 100 trames, filtres d'affichage, Suivre le flux, Statistiques, Afficher les octets › Base64, export .pcap | `cdn-update.mnem0s.net` · `ARCHIVE_66` |
| 2 · The Digital Crime Scene | IP de la connexion SSH réussie, heure **locale** du premier flux autorisé (pare-feu en UTC), clé de la persistance | xterm.js : grep, less, zcat, awk, cut, sort, uniq, date -d, base64… sur ≈ 5 000 lignes de journaux | `192.168.1.66` · `03:16:02` · `MEMORY_2041` |
| 3 · The Infected Lab | Clé XOR initiale et clé révélée | Terminal (file, strings, readelf, objdump, xxd, sha256sum) et atelier Python (Pyodide) | `0x46` · `ECHO_1969` |
| 4 · The Lost Memory | PID du faux svchost, serveur C2, clé de restauration | Terminal Volatility 3 (`vol`) et `strings -e l` (UTF-16LE) | `2046` · `203.0.113.66:8443` · `LUX_2046` |

Chaque mission a 3 indices progressifs, affichés dans la barre du bas, et des répliques de MNEMOS (ouverture, erreur, réussite).

## D. Focus sur l'écran

1. **Approche (0,9 s)** : déplacement automatique jusqu'au point de travail et orientation face au bureau.
2. **Frappe (0,35 s)** : les mains passent sur le clavier, avec un son de démarrage.
3. **Focus (1,25 s, ease power2.inOut)** :
   - la caméra quitte la vue de dos et se place par-dessus l'épaule droite ;
   - le panneau se détache du moniteur et vole jusqu'à 1,15 m de la caméra.
4. **Panneau** :
   - écran plat dans un cadre incurvé (segment de cylinder, rayon relatif 2,2) ;
   - format 1,62:1, environ 84 % de la hauteur de vue et au plus 88 % de la largeur ;
   - on continue de voir les bords du bureau, l'épaule de l'avatar et la salle.
5. **Interface** : quand le panneau est en place, l'interface DOM (Wireshark, xterm, IDE) se superpose exactement à son rectangle projeté, recalculé à chaque image. C'est un vrai DOM, interactif à la souris et au clavier.
6. **Sortie (Échap ou « Quitter »)** : le panneau retourne dans le moniteur, la caméra revient derrière l'avatar, qui se redresse et recule. La progression est conservée : l'écran reste monté.

## E. Transition entre postes

1. La barre du bas affiche « Mission accomplie » et la clé s'envole jusqu'à l'inventaire, en haut de l'écran.
2. Le panneau rentre dans le moniteur, le poste passe au bleu et le segment de l'hologramme se rallume.
3. MNEMOS réagit : glitch et réplique, par exemple « Un poste ne suffira pas à me vaincre. »
4. Le cadenas du poste suivant se brise en particules, avec un son de verre.
5. Le chemin lumineux se dirige vers ce poste.

Poste encore verrouillé : « POSTE VERROUILLÉ — CLÉ REQUISE » et un glitch rouge.

## F. Finale

1. Les quatre clés volent de l'inventaire vers l'hologramme.
2. L'hologramme se reconstruit et les archives orbitent autour de lui (1969 Lune, 2003 génome, 2038 fusion…).
3. Dernier message de MNEMOS, puis son visage se désintègre (shader de dissolution et particules).
4. La salle passe au bleu et l'alarme s'arrête.
5. Le panneau de la porte passe au vert, la porte s'ouvre avec de la vapeur.
6. L'avatar se retourne et sort, filmé de dos dans la lumière chaude du couloir.
7. Écran « ARCHIVES DE L'HUMANITÉ RESTAURÉES » avec Rejouer et Retour au musée.

## G. Implémentation (équivalences Unity → web)

| Besoin (Unity) | Implémentation web |
|---|---|
| Timeline + Cinemachine | Timelines **GSAP** qui animent la pose de l'avatar, la caméra (position et cible), la porte, les lumières ; caméra de suivi amortie hors cinématique |
| Animator (marche, bras, sursaut, frappe, saut) | Squelette procédural (`components/Avatar.tsx`) piloté par une **pose** (walk, reach, typing, jump, startle, headYaw…) que GSAP ou le gameplay font varier |
| Porte (Animator + son) | `Door` (ouverture 0→1) + `audio.heavyDoor()` / `slam()` synchronisés dans la timeline |
| Raycast + E / clic | Événements pointeur R3F sur les meshes + touche E à portée (1,6 m) ; invite dans la ligne d'état |
| Canvas World Space qui s'agrandit | Panneau 3D animé + interface DOM superposée à son rectangle projeté (`focusOverlay`) |
| GameManager | Machine à états `state/machine.ts` (EXTERIOR → … → CONTROL_INTRO → CONTROL_ROOM → FINALE → ARCHIVES_RESTORED) + sous-phase de la salle (intro, explore, approach, focus, closing, transition, finale), testée |
| Inventaire persistant | Store zustand (`control.inventory`), clé = réponse validée du joueur |
| Verrouillage des postes | `isStationUnlocked(i, solved)` : poste i ⇔ poste i−1 résolu |
| Chemin lumineux (LineRenderer) | `GuidePath` : tirets instanciés animés le long d'une polyligne qui contourne l'hologramme |
| Glitch de MNEMOS | Shaders : décalage par bandes, scanlines, dissolution par bruit |

Architecture des épreuves (`src/breach/ctf/`) :

- `core/` : contrat d'une mission, registre, réponses vérifiées par SHA-256 après normalisation, écran du poste.
- `datasets/` : générateurs déterministes (capture réseau, journaux, échantillon ELF, vidage mémoire). Les tests rejouent le parcours de résolution.
- `wireshark/` : construction des trames octet par octet, dissection, moteur de filtres, export pcap, interface.
- `shell/` : système de fichiers virtuel, analyseur (pipes, guillemets, globs, `TZ=`), commandes pures.
- `terminal/` : xterm.js (édition de ligne, historique, Tab, paginateur `less`).
- `ide/` : CodeMirror 6 et Pyodide dans un Web Worker, servi localement, avec une limite de 15 s.

Ajouter une mission : un générateur de données, une entrée dans le registre et un outil. Rien d'autre ne change.

## H. Sound design (synthèse WebAudio, aucun fichier)

- **Ambiance** : drone filtré qui « respire ».
- **Alarme** : de 1 dans la salle des serveurs à 0,25 dans la salle de contrôle, puis 0 à la finale.
- **Porte** : grondement et cliquetis mécaniques, vapeur (bruit filtré passe-haut), claquement grave.
- **Interface** : bips du panneau (accordé ou refusé), démarrage du poste, frappe, envol de clé, cadenas brisé, accords de la finale.
- **Déplacements** : pas, saut, atterrissage.

## I. Checklist développeur

- **3D Designer** :
  - [x] musée (façade, atrium, couloir, salle des serveurs) ;
  - [x] salle de contrôle (4 postes, hologramme, écrans, serveurs) ;
  - [ ] modèles glTF finaux, en option.
- **Animator** :
  - [x] marche, bras tendu, frappe, saut, sursaut, rotation de tête ;
  - [ ] capture de mouvement ou Mixamo, en option.
- **Gameplay Developer** :
  - [x] machine à états, verrouillage en chaîne, focus, inventaire, finale ;
  - [x] 4 missions résolubles, vérifiées par tests.
- **UI Designer** :
  - [x] charte appliquée : question en haut, réponse en bas, une seule ligne d'état, pas de fenêtres surgissantes.
- **Sound Designer** :
  - [x] tous les événements sonorisés ;
  - [ ] voix de MNEMOS enregistrée, en option.
