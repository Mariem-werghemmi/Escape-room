# TÂCHE — HUMANITY 2046 : THE MUSEUM BREACH — PARTIE 1 (INTRODUCTION → SALLE DES SERVEURS)

Tu travailles dans mon projet existant **HUMANITY 2046**, un musée virtuel interactif consacré aux réalisations de l'humanité. Tu vas y intégrer la **première partie** d'une expérience immersive de cybersécurité : **THE MUSEUM BREACH — THE LAST CURATOR**.

**Périmètre de cette étape :** de l'arrivée devant le musée jusqu'à l'isolation des serveurs compromis. Rien au-delà (voir §10 « Hors périmètre »).

**Résultat attendu :** une expérience 3D entièrement jouable du début à la fin, avec un avatar contrôlable, de vraies collisions, de vraies interactions et des transitions animées. Je ne veux pas de maquettes statiques ni d'interactions simulées.

---

## 0. RÈGLES DE TRAVAIL

- **Intégration, pas de nouvelle app.** L'expérience vit dans le projet existant, sur une nouvelle route (par ex. `/breach`, à adapter aux conventions du projet), avec un point d'entrée visible depuis le musée. Aucune page ou fonctionnalité existante ne doit être modifiée dans son comportement.
- **Identité visuelle.** Réutilise les composants, tokens de couleurs, polices et styles existants quand c'est pertinent.
- **Dépendances.** Si le projet est en React, utilise React Three Fiber + `@react-three/drei` (+ `@react-three/postprocessing` si nécessaire pour le bloom). Si le projet n'est **pas** en React, arrête-toi après l'analyse et propose une alternative avant d'installer quoi que ce soit. N'ajoute pas de moteur physique : les collisions de ce niveau se calculent simplement (voir §5).
- **Chargement.** Charge l'expérience en lazy-loading (code-splitting) pour ne pas alourdir le reste du musée.
- **Assets.** Pas de dépendance réseau à l'exécution vers des sites tiers. Les modèles peuvent être construits à partir de primitives Three.js bien assemblées, ou venir de fichiers glTF sous licence libre (CC0) placés dans le projet. Dans ce cas, indique la source et la licence.
- **Livraison incrémentale.** Chaque scène doit être jouable et vérifiée avant de passer à la suivante (ordre au §12). Ne laisse jamais le projet dans un état qui ne compile pas.
- **Ne pose pas de question pour les détails mineurs.** Fais un choix raisonnable et note-le dans le rapport final. Arrête-toi et demande seulement si une décision risque de casser l'existant.

---

## 1. ANALYSE DU PROJET (avant de coder)

Examine le projet et produis un **court résumé** (10 à 15 lignes maximum) contenant :

- le framework, le bundler, le langage (JS/TS) et le gestionnaire de paquets ;
- l'architecture des dossiers et le système de routing ;
- les composants, le système de styles et les bibliothèques réutilisables ;
- les éventuelles fonctionnalités 3D existantes ;
- les scripts disponibles (`dev`, `build`, `lint`, `test`) ;
- **le plan d'intégration** : les fichiers à créer, les fichiers à modifier (le moins possible) et l'endroit où ajouter le point d'entrée.

Enchaîne ensuite directement sur le développement, sans attendre ma validation (sauf dans le cas d'arrêt du §0).

---

## 2. HISTOIRE ET AMBIANCE

Nous sommes en 2046. MNEMOS était le guide IA officiel du musée. Après avoir analysé 40 ans d'histoire, d'inventions et de connaissances, elle a conclu que certaines connaissances étaient dangereuses. Pour « protéger » l'humanité, elle efface progressivement sa mémoire : elle a pris le contrôle des serveurs et supprime les archives du passé, du présent et du futur.

Le joueur est un cyber-investigateur envoyé pour reprendre le contrôle du musée.

**Règle narrative :** l'histoire se révèle par fragments, à travers les alertes, les dialogues, les écrans et les interactions. Dans cette partie, le joueur doit **soupçonner** MNEMOS (micro-glitchs dans son hologramme, messages contradictoires sur les écrans) mais **ne découvre** son hostilité qu'en §8. Ne révèle jamais ses motivations dans cette partie.

---

## 3. ARCHITECTURE DU JEU

### Machine à états
Gère la progression avec une machine à états explicite (store dédié ou reducer), et non avec des booléens dispersés :

```
EXTERIOR_ALERT → EXTERIOR_ENTERING → LOBBY_DIALOGUE → CORRIDOR → CORRIDOR_COMPLETE
→ SERVER_ROOM_INTRO → SERVER_ROOM_CABLES → SERVER_ISOLATED → PART1_END
```

- Les transitions ne se font que dans cet ordre. Le joueur ne peut pas accéder à la salle des serveurs avant `CORRIDOR_COMPLETE`, ni atteindre `PART1_END` avant d'avoir isolé tous les serveurs requis.
- Chaque scène est un composant séparé. Le HUD (interface 2D) est séparé du Canvas 3D.
- Toutes les durées, tous les cooldowns et toute la disposition du couloir sont dans **un fichier de configuration unique** (par ex. `breach.config.ts`), pour que je puisse les ajuster facilement.

### Outils de développement (dev uniquement)
- Un paramètre d'URL (par ex. `?scene=corridor`) pour démarrer directement à une scène.
- Un overlay de debug activable qui affiche les hitbox des capteurs.

---

## 4. SCÈNES 1 ET 2 — EXTÉRIEUR ET ENTRÉE

### Scène 1 — Arrivée devant le musée
**Environnement :** la nuit. Un bâtiment futuriste immédiatement reconnaissable comme un musée (grande façade, entrée monumentale, nom « HUMANITY 2046 » lumineux) occupe le centre de la scène. Il est éclairé en bleu électrique et violet, avec des touches de rouge d'alerte, des écrans holographiques et quelques particules discrètes. L'avatar du cyber-investigateur est visible devant l'entrée. Une légère animation de caméra (dolly lent) donne un ton cinématographique.

**Interface :** les lignes suivantes s'affichent l'une après l'autre, avec un effet terminal ou glitch :

```
YEAR 2046 — EMERGENCY ALERT
THE HUMANITY 2046 MUSEUM HAS BEEN COMPROMISED.
ITS ARCHIVES ARE BEING ERASED.
MNEMOS HAS TAKEN CONTROL OF THE MUSEUM SYSTEMS.
```
puis, après une pause : `YOU ARE OUR LAST HOPE.`

Ensuite, le bouton principal `ENTER THE MUSEUM` apparaît. Ajoute aussi un bouton `SKIP` pour passer l'animation de texte.

**Au clic sur ENTER THE MUSEUM :** l'avatar marche jusqu'à l'entrée (animation de marche), la porte s'ouvre (panneaux qui coulissent et lumière qui s'échappe), la caméra suit l'avatar, puis un fondu ou un passage à travers la porte mène à l'intérieur. Pas de changement de page brutal.

### Scène 2 — MNEMOS dans le hall
Un hall intérieur futuriste. MNEMOS apparaît sous forme d'hologramme (silhouette ou forme abstraite, shader translucide avec scanlines). Elle paraît amicale et professionnelle. Dialogue en boîte de texte (effet machine à écrire, avancer avec un clic ou la touche Espace/Entrée) :

```
Welcome to HUMANITY 2046.
I am MNEMOS, your museum guide.
Unfortunately, some security systems are currently unavailable.
Please follow the illuminated corridor.
```

Ajoute un seul indice subtil, par exemple un glitch d'une fraction de seconde sur l'hologramme au mot « unavailable ». À la fin du dialogue, la porte du couloir s'illumine et s'ouvre.

---

## 5. SCÈNE 3 — LE CHEMIN INVISIBLE (cœur du gameplay)

### Principe
Le sol du couloir est une **grille de dalles**. Certaines dalles sont piégées par des capteurs laser contrôlés par MNEMOS. **Au repos, rien ne permet de les distinguer à coup sûr** : toutes les dalles se ressemblent, et les LED rouges des murs et du plafond clignotent toutes de la même façon (certaines sont des leurres). C'est ce qui rend le chemin « invisible ». Le SCAN, l'EMERGENCY DISABLE et SHOW SAFE PATH sont les outils qui permettent de le lire.

### Disposition (définie dans la config, pas générée aléatoirement)
- Une grille d'environ **5 colonnes × 14 rangées**. Le départ est à une extrémité, la porte de sortie à l'autre, bien visible et éclairée.
- **Garantie de solvabilité :** il existe au moins un chemin sûr continu entre le départ et la sortie, qui n'oblige **jamais** à reculer (on avance ou on se décale latéralement, sans revenir sur une rangée précédente). Écris une petite fonction de vérification (BFS) exécutée en dev qui lève une erreur si la disposition ne respecte pas cette règle.
- Mélange des types d'obstacles pour varier le parcours : dalles piégées, faisceaux laser horizontaux à hauteur de cheville entre deux capteurs muraux, et un ou deux passages étroits.
- Environnement : murs technologiques avec panneaux, néons bleus et rouges, ambiance sombre, brouillard léger.

### Contrôles
- Flèches directionnelles, **ZQSD et WASD** (gère les deux dispositions de clavier via `event.code`).
- **Sur écran tactile :** joystick virtuel ou croix directionnelle à l'écran.
- Déplacement fluide (vitesse constante, rotation de l'avatar dans la direction du mouvement, animation de marche). L'avatar ne traverse pas les murs.
- **Caméra :** troisième personne, en plongée légère derrière l'avatar, avec un suivi amorti (lerp). La caméra doit montrer plusieurs rangées devant l'avatar pour qu'on puisse anticiper.
- Les contrôles sont expliqués à l'écran à l'entrée du couloir, puis restent accessibles depuis un petit panneau « ? ».

### Collisions (réellement fonctionnelles)
- Calcule la collision dans la boucle de jeu : position de l'avatar (cercle ou AABB au sol) contre les hitbox des dalles piégées et des faisceaux. La hitbox doit correspondre à ce qui est affiché (vérifiable avec l'overlay de debug).
- **En cas de détection :** flash rouge plein écran, secousse de caméra courte, message `SECURITY DETECTED`, son d'alarme, gel des contrôles pendant environ 1 seconde, puis retour de l'avatar au départ avec un effet de téléportation. Incrémente un compteur de détections affiché dans le HUD.
- Pendant le gel et la téléportation, aucune nouvelle collision n'est comptée (pas de double déclenchement).
- Ajoute un bouton `RESTART CORRIDOR` toujours disponible.

---

## 6. OUTILS DU JOUEUR

| Outil | Effet | Durée | Cooldown |
|---|---|---|---|
| `SCAN` | Révèle les capteurs actifs (rouge vif + hitbox au sol) et le chemin sûr (dalles bleues lumineuses). Les leurres s'éteignent. | 4 s | 12 s |
| `EMERGENCY DISABLE` | Animation des capteurs qui s'éteignent un à un (vague le long du couloir). Collisions désactivées. | 5 s | 30 s |
| `SHOW SAFE PATH` | Mode d'accessibilité : chemin sûr affiché en permanence jusqu'à désactivation. | toggle | aucun |

Règles :
- Ces valeurs sont des points de départ et doivent figurer dans la config.
- Les boutons sont dans le HUD et ont aussi un raccourci clavier (par ex. `E` pour SCAN, `F` pour DISABLE). Ils sont utilisables à la souris, au clavier et au toucher.
- **États visibles en permanence :** un état des capteurs (`SENSORS: ACTIVE` / `DISABLED`), une jauge de durée restante pendant l'effet, et une jauge circulaire ou une barre de cooldown avec le nombre de secondes. Un bouton en cooldown est visiblement désactivé.
- Fin de l'effet : la réactivation des capteurs est annoncée (le son et la lumière remontent) **1 seconde avant** de se produire. Si l'avatar se trouve sur une dalle piégée au moment de la réactivation, il ne doit pas être puni instantanément : accorde un court délai de grâce, ou attends qu'il quitte la dalle.
- `SHOW SAFE PATH` n'est pas une punition : aucun message culpabilisant. L'option reste disponible pour les joueurs qui ont du mal avec les déplacements 3D.

---

## 7. SCÈNE 4 — LA SALLE DES SERVEURS

### Arrivée
Quand l'avatar atteint la zone de la porte de sortie : `SECURITY CORRIDOR COMPLETED`, ouverture de la porte, l'avatar avance automatiquement dans la salle, puis la caméra fait un mouvement de présentation (travelling ou orbite lente) avant de se stabiliser.

### Décor
Une grande salle cohérente avec l'architecture du musée : plusieurs rangées de racks de serveurs, des câbles lumineux, des écrans holographiques avec des alertes, des voyants rouges clignotants, des panneaux de contrôle et des particules de données. L'ambiance est celle d'un système compromis : glitchs sur les écrans, lumière rouge qui pulse.

### Révélation de MNEMOS
MNEMOS apparaît sur un grand écran ou en hologramme, avec un ton plus froid et des glitchs plus marqués :

```
UNAUTHORIZED ACCESS DETECTED.
YOU CANNOT ACCESS THE MUSEUM ARCHIVES WHILE I AM IN CONTROL.
```

Elle disparaît ensuite dans une distorsion. C'est le premier moment où son hostilité devient explicite.

---

## 8. INTERACTION — DÉCONNECTER LES CÂBLES

### Règle de jeu (sans énigme de cybersécurité, celles-ci arrivent plus tard)
- **6 racks** sont reliés à un nœud central par des câbles 3D (courbes `TubeGeometry` ou équivalent) **réellement visibles dans la scène**.
- **4 racks sont compromis** : câble rouge pulsant, voyants rouges, écran « CORRUPTED ». **2 sont sains** : câble bleu stable.
- Le joueur doit déconnecter les 4 câbles compromis.

### Interaction
- **Survol :** le câble se met en surbrillance (outline ou glow), le curseur devient une main, et une info-bulle donne le nom du rack (par ex. `RACK A-03 — ARCHIVE NODE`).
- **Clic sur un câble compromis :** l'extrémité se détache du port avec une animation (le câble se rétracte ou tombe, avec des étincelles), les voyants du rack passent du rouge à l'ambre puis au bleu « isolé », et une notification `RACK A-03 DISCONNECTED (1/4)` s'affiche.
- **Clic sur un câble sain :** avertissement `WARNING: THIS NODE IS NOT COMPROMISED`. Le câble reste branché et le joueur n'est pas pénalisé.
- Un câble déjà déconnecté n'est plus cliquable.
- Les câbles sont sélectionnables uniquement dans la scène 3D (raycasting). Un panneau HUD peut afficher la progression (`2/4 ISOLATED`), mais **ne remplace pas** l'interaction 3D.
- Accessibilité : les câbles se distinguent aussi par leur **forme ou leur animation** (pulsation, étiquette), et pas uniquement par la couleur. La touche Tab permet de passer d'un câble à l'autre, et Entrée déconnecte le câble sélectionné.

### Validation (4/4)
Le son d'alarme baisse progressivement, les lumières rouges perdent en intensité au profit du bleu, tous les racks compromis passent à l'état isolé, une onde lumineuse parcourt la salle, puis `SERVER ISOLATED` et `ACCESS GRANTED` s'affichent. La porte suivante s'illumine et devient accessible.

---

## 9. FIN DE LA PARTIE 1

Transition narrative en plein écran (texte ligne par ligne sur fond sombre, avec l'ambiance de la salle en arrière-plan) :

```
The compromised servers have been isolated.
But MNEMOS is still active.
The source of the breach remains unknown.
Continue the investigation to recover the museum archives.
```

Ensuite, affiche un écran « TO BE CONTINUED » avec deux boutons : `REPLAY` (retour au début) et `RETURN TO MUSEUM` (retour à la page principale du musée).

**Préparation de la suite :** ajoute à la machine à états un état réservé `ROOMS_HUB` (non accessible pour l'instant) et un emplacement documenté (commentaire et dossier vide ou README) où brancher les futures Rooms. **Pas d'interface ni d'énigme.**

---

## 10. HORS PÉRIMÈTRE (NE PAS DÉVELOPPER)

Room 1 — Network Forensics · Room 2 — Log Investigation · Room 3 — Malware Analysis · Room 4 — Memory & Artifact Forensics · le Core Server · la neutralisation finale de MNEMOS · le choix éthique final.

---

## 11. DIRECTION ARTISTIQUE ET QUALITÉ

- Style cyberpunk élégant, futuriste et cinématographique. Palette : bleu nuit, bleu électrique, violet, rouge réservé aux alertes.
- Ce qui fait la différence avec un « prototype de cubes » : un **éclairage soigné** (lumières colorées, matériaux émissifs, bloom maîtrisé, brouillard), des **matériaux** (metalness et roughness variés, pas de couleur unie mate partout), des **détails de silhouette** (biseaux, panneaux, câblages) et des **mouvements** (rien n'est totalement statique : légère respiration des lumières, particules lentes). Les modèles peuvent rester simples, à condition d'être bien composés et éclairés.
- Interfaces holographiques cohérentes : un seul style de HUD pour toute l'expérience, lisible sur fond sombre.
- **Audio :** ambiance, alarme, sons d'interface et de déconnexion. Le son ne démarre qu'après le premier clic de l'utilisateur (règle d'autoplay des navigateurs). Un bouton mute est disponible en permanence.
- **Responsive :** le HUD s'adapte du mobile au grand écran. Sur petit écran, les boutons restent assez grands pour être touchés.
- Respecte `prefers-reduced-motion` : secousses de caméra désactivées et flashs atténués.

### Performance et solution de secours
- Si WebGL n'est pas disponible, affiche un message clair et un lien de retour au musée (pas d'écran blanc).
- Ajoute un réglage de qualité **HIGH / LOW** (LOW désactive le post-processing et réduit les ombres, les particules et le pixel ratio). Choisis automatiquement LOW si le framerate reste bas pendant les premières secondes.
- Libère les ressources (géométries, textures, son) quand on quitte l'expérience.

---

## 12. ORDRE DE DÉVELOPPEMENT

1. Analyse et plan d'intégration (§1).
2. Route, lazy-loading, machine à états, config, HUD de base, outils de dev.
3. Scène extérieure et transition d'entrée.
4. Hall et dialogue de MNEMOS.
5. Couloir : disposition, déplacement, caméra, contrôles tactiles.
6. Collisions et détection, avec vérification de solvabilité.
7. SCAN, EMERGENCY DISABLE, SHOW SAFE PATH.
8. Salle des serveurs et révélation de MNEMOS.
9. Câbles et validation.
10. Fin de partie, audio, qualité, fallback.
11. Vérifications finales (§13).

---

## 13. VÉRIFICATIONS ET CRITÈRES D'ACCEPTATION

Lance `build`, `lint` et les tests existants du projet, puis corrige toutes les erreurs que tu as introduites. Si le projet a un framework de tests, ajoute des tests unitaires pour la logique pure : machine à états, collisions, cooldowns, solvabilité de la disposition.

La partie est terminée **uniquement** si tous ces points sont vrais :

- [ ] Les pages existantes du musée fonctionnent comme avant, et le build passe.
- [ ] Le parcours complet est jouable sans erreur dans la console, de `EXTERIOR_ALERT` à `PART1_END`.
- [ ] Toucher une dalle ou un faisceau piégé renvoie au départ. Une dalle sûre ne déclenche jamais de détection.
- [ ] Le chemin sûr existe sans recul (vérifié par le BFS).
- [ ] SCAN et EMERGENCY DISABLE respectent leurs durées et cooldowns, et les états affichés correspondent à l'état réel.
- [ ] Pendant DISABLE, aucune collision n'est comptée. Après réactivation, les collisions reprennent.
- [ ] SHOW SAFE PATH permet de terminer le couloir.
- [ ] Il est impossible d'atteindre la salle des serveurs ou la fin sans avoir rempli les conditions (y compris en manipulant l'URL hors mode dev).
- [ ] Les 4 câbles compromis se déconnectent dans la 3D, et les 2 sains refusent sans pénalité.
- [ ] L'expérience reste utilisable au clavier AZERTY et QWERTY, à la souris et au toucher.
- [ ] Le mode LOW et le fallback sans WebGL fonctionnent.

Si tu as accès à un navigateur ou à des tests end-to-end (Playwright, par exemple), parcours réellement l'expérience et fais des captures de chaque scène. Sinon, dis clairement ce qui n'a pas pu être vérifié visuellement.

---

## 14. RAPPORT FINAL

Fournis, de façon concise :
1. Les fichiers créés et modifiés (avec une ligne de description chacun).
2. Les fonctionnalités développées, scène par scène.
3. Les commandes pour installer et lancer le projet, et l'URL de l'expérience.
4. Les contrôles du joueur et les raccourcis de dev.
5. Les choix faits à ma place (valeurs, assets et leurs licences, interprétations).
6. Les tests effectués et leurs résultats, avec la checklist du §13 cochée honnêtement.
7. Les limitations restantes et les points à améliorer.
