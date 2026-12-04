# Charte graphique — Musée de l’Humanité

Référence visuelle pour Open Space (prototype 2D et musée 3D).  
Langue d’interface : français. Formes simples, peu de décor.

---

## 1. Identité

| Élément | Valeur |
| --- | --- |
| Nom | Musée de l’Humanité |
| Espace | Open Space |
| Ambiance | Musée contemporain : pierre claire, encre, accents métier par domaine |
| Typo (prototype) | Inter 400 / 500 / 600 · repli système |
| Rayons | 14 px (couches, tuiles, panneaux) · 8 px (guide) · pastilles / champs en « pill » |
| Contours | 2–3 px, nets — pas d’ombre multi-couches, pas de glow |

**À éviter :** violet générique, néons, gradients décoratifs, emojis, cartes empilées.

---

## 2. Palette de base (scène)

| Rôle | Clair | Sombre | Usage |
| --- | --- | --- | --- |
| Fond | `#F7F6F2` | `#141413` | Scène, page |
| Encre | `#1B1B1A` | `#F1F0EA` | Texte, avatar, traits « réel », porte fermée |
| Atténué | `#55554F` | `#B5B4AC` | Légendes, sous-titres |
| Panneau | `#FFFFFF` | `#1E1E1C` | Popouts, barres, tuile porte |
| Ligne | `#D9D8D2` | `#3A3A37` | Séparateurs, bordures UI |
| Hachure futur | `rgba(0,0,0,.06)` | `rgba(255,255,255,.07)` | Zone 2026–2046 |

---

## 3. Structure spatiale

### Chemin · 2026

| Token | Clair | Sombre |
| --- | --- | --- |
| Bordure / trait | `#C81E1E` | `#F26B6B` |
| Fond léger | `rgba(200,30,30,.06)` | `rgba(242,107,107,.10)` |
| Libellé | `#9B1515` | `#FFB4B4` |

Colonne verticale unique : repère temporel, jamais une couleur de domaine.

### Passages

Cercle 28 px · bordure encre · fond panneau · symbole ↕. Neutres (pas teintés domaine).

### Fantômes (même année, autre domaine)

Cercle 16 px · bordure encre · opacite 0,45 · sans remplissage.

### Avatar

Disque encre, anneau fond, ombre-trait encre. Libellé « Vous êtes ici » en pastille encre / fond.

---

## 4. Domaines

Cinq domaines éditoriaux (`exploits_humanite_2006_2046.md`).  
Le prototype n’en affiche que trois (D1–D3) : chaque couche prend **une** de ces palettes dès que le nom est fixé.

| Domaine | Accent (bordure / points) | Fond couche clair | Fond couche sombre | Sens |
| --- | --- | --- | --- | --- |
| **Technologies** | `#2F5D8C` | `#E8F0F7` | `#152432` | Acier, invention |
| **Santé** | `#B84A5E` | `#F8E8EB` | `#2A151A` | Vivant, soin |
| **Énergie** | `#C47A12` | `#F8EED9` | `#2A2110` | Soleil, puissance |
| **Transport** | `#1F7A6B` | `#E4F3EF` | `#123028` | Mouvement, liens |
| **Société** | `#6B5A3E` | `#F1EBE0` | `#241F16` | Communauté, institutions |

**Tokens CSS suggérés** (par domaine `tech`, `sante`, `energie`, `transport`, `societe`) :

```
--{id}-bd   /* accent */
--{id}-bg   /* fond couche */
```

### Timeline dans une couche

| Élément | Règle |
| --- | --- |
| Passé réel | Trait **plein** 3 px encre · points **pleins** encre |
| Futur imaginé | Trait **pointillé** 3 px encre · zone hachurée · points **creux** (cœur panneau, anneau encre) |
| Nom de domaine | Accent du domaine (ou encre) · 16 px · semibold |
| Point d’exploit | Couleur = accent du domaine · plein si réel, creux si imaginé |
| Popout article | Fond panneau · titre en accent domaine · corps en encre · date en atténué |

---

## 5. Défis (challenges)

Famille visuelle distincte des domaines : **ambre / cuivre** (expérience partenaire, hors timeline).

| Token | Clair | Sombre | Usage |
| --- | --- | --- | --- |
| Fond tuile | `#FFF3E0` | `#3A2A14` | `.ch` |
| Bordure | `#B45309` | `#F0A04B` | Tuile + focus |
| Texte secondaire | `#7A3A05` | `#FFD7A6` | `ch1 · entrée…` |
| Lien en pointillés | = bordure défi | = bordure défi | Stub vers D3 / chemin |

| Id | Nom | Traitement |
| --- | --- | --- |
| **ch1** | Museum breach | Palette défis standard · focus = anneau bordure · panneau « code » |
| **ch2** | Doc Agent | Même palette · pas de variante couleur (éviter de les confondre avec des domaines) |

Option 3D : icône / matériau cuivre partagé ; différencier par **nom et contenu**, pas par teinte.

---

## 6. Autres éléments

### Porte du passé

| État | Style |
| --- | --- |
| Verrouillée | Bordure **pleine** encre · fond panneau · libellé « Verrouillée » atténué |
| Ouverte | Bordure **pointillée** encre · même fond · « Ouverte » |
| Lien depuis D1 | Trait pointillé **encre** (pas ambre défi) |
| Focus | Anneau encre |

Pas de couleur domaine : la porte est hors timeline.

### Guide

Bloc encre, texte fond · bec bas · pastille « Guide » panneau / encre. Panneau conversation = panneau standard.

### Barres UI (haut / bas)

Fond panneau · bordure ligne · titre encre · légende atténuée.  
Légende minimale : trait plein = réel · pointillé = imaginé · cercle = passage · fantôme = même année.

### Popout / panneau contextuel

Fond panneau · bordure ligne · ombre légère unique `0 4px 18px rgba(0,0,0,.12)` · coins 14 px.  
Boutons / chips : fond scène · bordure ligne · pill.

---

## 7. Modes clair / sombre

- Tout passe par des variables CSS sur `:root` (+ variante sombre).
- Contraste texte ≥ lisible à 12 px.
- Les accents domaine restent reconnaissables dans les deux modes (bordure saturée, fond couche plus sombre en dark).

---

## 8. Mapping prototype actuel → charte

Le HTML actuel utilise D1 neutre / D2 violet / D3 vert et une seule teinte défis. À aligner :

| Actuel | Cible charte |
| --- | --- |
| D1 `#1B1B1A` / `#ECECE8` | Remplacer par la palette du domaine nommé |
| D2 violet `#A21CAF` | **Abandonner** le violet ; choisir un des 5 accents ci-dessus |
| D3 vert `#1D7A5A` | Preferer **Transport** `#1F7A6B` ou autre domaine retenu |
| Défis ambre | Conserver (déjà conforme) |
| Chemin rouge | Conserver (déjà conforme) |
| Base pierre / encre | Conserver (déjà conforme) |

---

## 9. Checklist rapide

1. Domaine → accent + fond couche (tableau §4)  
2. Exploit → point = accent domaine + plein/creux selon réel/imaginé  
3. Défi → toujours ambre (§5), jamais couleur domaine  
4. Chemin → toujours rouge 2026  
5. Porte / passages / guide / avatar → neutre encre–panneau  
6. Futur → hachure + pointillé, quel que soit le domaine  
