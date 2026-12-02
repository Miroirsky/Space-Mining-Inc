# Space Miners Inc.

Fondations techniques et premier prototype jouable de **Space Miners Inc.**, un jeu incrémental spatial 2D en pixel art construit avec **TypeScript**, **Vite** et **PixiJS 8**.

---

## 1. Présentation de Space Miners Inc.

**Space Miners Inc.** est un jeu incrémental et physique en 2D se déroulant dans les profondeurs de l'espace. Le joueur pilote un petit vaisseau minier évoluant autour d'astéroïdes riches en minerais rares, au sein d'un environnement régi par l'inertie et la gravité.

Ce dépôt pose l'architecture modulaire de référence du moteur de jeu ainsi que la première brique de gameplay : **le pilotage physique et fluide du vaisseau spatial**.

---

## 2. Concept et vision du jeu

À terme, l'expérience de **Space Miners Inc.** s'articule autour de cinq piliers :

- **Pilotage spatial tactile** : un petit vaisseau réactif doté d'une inertie légère, d'une rotation fluide et d'une propulsion physique agréable.
- **Astéroïdes procéduraux destructibles** : un grand astéroïde central généré procéduralement pixel par pixel, composé de différentes strates et filons de minerais.
- **Gravité universelle** : chaque corps céleste et entité possède une masse et exerce une attraction gravitationnelle mutuelle.
- **Boucle d'extraction et de récolte** : forage des minerais, récupération des fragments en orbite et gestion de la soute.
- **Progression incrémentale** : réinvestissement des ressources dans un arbre d'améliorations (propulseurs, lasers de minage, drones autonomes, raffinerie, résistance gravitationnelle).

---

## 3. Technologies utilisées et raisons des choix

| Technologie | Rôle | Justification |
| :--- | :--- | :--- |
| **TypeScript 5 (strict)** | Langage principal | Typage fort (`strict`, `noUncheckedIndexedAccess`), contrats clairs entre systèmes et maintenance fiable à mesure que la simulation grandit. |
| **Vite 6** | Bundler & serveur de dev | Démarrage instantané, Hot Module Replacement (HMR) propre et build de production optimisé sans configuration lourde. |
| **PixiJS 8 (HTML5 Canvas / WebGL / WebGPU)** | Rendu graphique 2D | Rendu matériel haute performance, gestion native des textures *nearest-neighbor* (`BufferImageSource` en `rgba8unorm`) idéale pour le pixel art net et les futurs astéroïdes procéduraux pixel par pixel. |
| **Vitest 3** | Tests unitaires | Exécution ultra-rapide partageant la configuration Vite pour valider les mathématiques vectorielles et la physique hors navigateur. |

Aucune bibliothèque superflue n'est ajoutée afin de garder une maîtrise totale sur la boucle de simulation et le pipeline de rendu.

---

## 4. Prérequis d'installation

- **Node.js** : version `20.0.0` ou supérieure (testé avec Node `v24`).
- **npm** : version `10+` (fourni avec Node.js).
- Un navigateur moderne supportant HTML5 Canvas / WebGL2 / WebGPU.

---

## 5. Installation des dépendances

Cloner le dépôt puis installer les paquets depuis la racine du projet :

```bash
npm install
```

---

## 6. Commandes disponibles

| Commande | Description |
| :--- | :--- |
| `npm run dev` | Lance le serveur de développement Vite avec rechargement à chaud (`http://localhost:5173`). |
| `npm run build` | Vérifie le typage TypeScript (`tsc`) puis compile le bundle de production dans `dist/`. |
| `npm run preview` | Sert localement le build de production généré dans `dist/`. |
| `npm test` | Exécute la suite de tests unitaires Vitest une fois. |
| `npm run test:watch` | Lance Vitest en mode observation continue. |
| `npm run typecheck` | Vérifie uniquement le typage strict TypeScript sans émettre de fichiers. |

---

## 7. Architecture et explication des dossiers

L'architecture sépare strictement **l'état des entités**, **la logique de simulation (systèmes)** et **l'affichage PixiJS** :

```text
space-miners-inc/
├── public/
│   └── assets/
│       ├── sprites/              # Emplacement réservé aux futures planches de sprites externes
│       └── fonts/                # Emplacement réservé aux polices bitmap / pixel art
│
├── src/
│   ├── core/
│   │   ├── Game.ts               # Orchestrateur principal (cycle de vie, câblage des systèmes, resize)
│   │   ├── GameLoop.ts           # Boucle requestAnimationFrame avec deltaTime borné
│   │   └── GameConfig.ts         # Paramètres centralisés (physique, vaisseau, palette, résolution)
│   │
│   ├── entities/
│   │   ├── Entity.ts             # Entité physique de base (position, vitesse, masse, forces, rayon)
│   │   └── Ship.ts               # Entité du vaisseau joueur et ses propriétés de propulsion
│   │
│   ├── systems/
│   │   ├── InputSystem.ts        # Capture souris/clavier et conversion vers l'écran virtuel
│   │   ├── MovementSystem.ts     # Orientation fluide, poussée, approche progressive et freinage
│   │   ├── PhysicsSystem.ts      # Intégration newtonienne (forces, amortissement, vitesse max)
│   │   └── RenderSystem.ts       # Synchronisation en lecture seule du World vers les sprites PixiJS
│   │
│   ├── world/
│   │   ├── World.ts              # Registre des entités actives, du vaisseau et de la caméra
│   │   └── Camera.ts             # Projection Monde <-> Écran virtuel (origine (0, 0) centrée)
│   │
│   ├── rendering/
│   │   ├── Renderer.ts           # Gestion de PixiJS Application, calques et mise à l'échelle entière
│   │   └── PixelArt.ts           # Génération de textures pixel-perfect via buffers RGBA bruts
│   │
│   ├── utils/
│   │   └── Vector2.ts            # Vecteur 2D immuable et fonctions trigonométriques d'angles
│   │
│   ├── styles/
│   │   └── main.css              # Reset plein écran et règles CSS image-rendering: pixelated
│   │
│   └── main.ts                   # Point d'entrée applicatif et nettoyage HMR
│
├── tests/
│   ├── Vector2.test.ts           # Tests unitaires des opérations vectorielles et angulaires
│   └── MovementSystem.test.ts    # Tests unitaires de rotation, propulsion, freinage et deltaTime
│
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

Principes clés respectés :
- **Aucune logique métier dans le rendu** : `Renderer` et `RenderSystem` ne modifient jamais la position ou la vitesse des entités.
- **Systèmes testables à pur état** : `MovementSystem`, `PhysicsSystem`, `World`, `Camera` et `Vector2` n'importent ni `window`, ni `document`, ni `pixi.js`.
- **Extensibilité native** : `Entity` intègre déjà `mass`, `radius`, `applyForce(force)` et `applyAcceleration(accel)` pour accueillir la gravité mutuelle et les collisions sans refonte.

---

## 8. Fonctionnement de la boucle de jeu

`GameLoop` pilote l'exécution via `requestAnimationFrame` :

1. Calcul du temps écoulé `deltaTime` en secondes à partir du timestamp haute précision :
   $$\Delta t = \min\left(\max\left(0, \frac{t_n - t_{n-1}}{1000}\right), \text{maxDeltaTime}\right)$$
2. Plafonnement à `maxDeltaTime` (`0.1 s`) pour empêcher tout saut physique lors d'un changement d'onglet navigateur.
3. À chaque tick, `Game` exécute dans un ordre déterministe :
   - `InputSystem.getState()` : lecture de l'instantané des entrées joueur.
   - `MovementSystem.update(world, inputState, dt)` : calcul de la rotation et des forces de poussée/freinage du vaisseau.
   - `PhysicsSystem.update(world, dt)` : intégration des forces, amortissement exponentiel, limitation de vitesse et intégration trapézoïdale des positions.
   - `RenderSystem.update(world, inputState, dt)` : mise à jour des transformations graphiques et rendu de la frame PixiJS.

---

## 9. Fonctionnement du système de déplacement

Le déplacement du vaisseau combine `MovementSystem` et `PhysicsSystem` pour obtenir un comportement spatial fluide et indépendant du taux de rafraîchissement :

1. **Orientation permanente vers le curseur** :
   - La position écran du curseur est projetée dans le repère monde via `Camera.screenToWorld`.
   - L'écart angulaire minimal est calculé dans $[-\pi, \pi]$ via `shortestAngleDelta` pour éviter tout demi-tour parasite autour de la coupure $\pm\pi$.
   - La rotation suit une interpolation exponentielle indépendante du framerate (`1 - exp(-rotationResponsiveness * dt)`), plafonnée par `maxRotationSpeed * dt`.
2. **Propulsion progressive et arcs de vol** :
   - Tant que le clic gauche est maintenu, le vaisseau applique une force `F = m * a` le long de son axe longitudinal, modulée par son alignement avec la cible.
   - Grâce à la combinaison rotation progressive + inertie, un changement brusque de cap produit une courbe de vol naturelle plutôt qu'un déplacement rigide instantané.
3. **Approche douce du curseur (`arrivalSlowingRadius`)** :
   - À l'approche du pointeur (`< 42 px`), la vitesse cible décroît linéairement jusqu'à `arrivalStopRadius` (`4 px`), stabilisant le vaisseau sous le curseur sans oscillation.
4. **Inertie et freinage progressif** :
   - Un léger amortissement exponentiel (`exp(-linearDamping * dt)`) agit en continu.
   - Dès le relâchement du clic gauche, `brakingDeceleration` ralentit progressivement le vaisseau jusqu'à l'arrêt complet (`restVelocityThreshold`).
   - Un freinage rétro-propulseur plus puissant (`activeBrakingDeceleration`) est disponible via clic droit ou `Espace`.

---

## 10. Paramètres physiques modifiables

Tous les réglages sont centralisés dans [`src/core/GameConfig.ts`](src/core/GameConfig.ts) :

| Paramètre | Chemin dans `GameConfig` | Valeur par défaut | Rôle |
| :--- | :--- | :--- | :--- |
| Résolution de référence | `display.referenceWidth` / `referenceHeight` | `480 × 270` | Base virtuelle servant au calcul du facteur d'échelle entier pixel-perfect. |
| Masse du vaisseau | `ship.mass` | `10` | Masse utilisée par `applyForce` et prête pour l'attraction gravitationnelle. |
| Accélération | `ship.acceleration` | `240` px/s² | Puissance de poussée principale vers l'avant. |
| Vitesse maximale | `ship.maxSpeed` | `150` px/s | Plafond de vélocité du vaisseau. |
| Décélération passive | `ship.brakingDeceleration` | `110` px/s² | Freinage progressif automatique au relâchement de la poussée. |
| Freinage actif | `ship.activeBrakingDeceleration` | `280` px/s² | Décélération renforcée (clic droit / `Espace` et stabilisation d'arrivée). |
| Amortissement linéaire | `ship.linearDamping` | `0.65` s⁻¹ | Friction spatiale légère donnant la sensation d'inertie contrôlée. |
| Vitesse de rotation max | `ship.maxRotationSpeed` | `9.5` rad/s | Vitesse angulaire maximale lors des grands virages. |
| Réactivité angulaire | `ship.rotationResponsiveness` | `14` s⁻¹ | Souplesse d'alignement final du nez vers la souris. |
| Rayon de ralentissement | `ship.arrivalSlowingRadius` | `42` px | Distance sous laquelle le vaisseau réduit progressivement les gaz. |
| Rayon d'arrêt | `ship.arrivalStopRadius` | `4` px | Zone morte autour du curseur évitant le tremblement sur place. |

---

## 11. Contrôles du joueur

| Entrée | Action |
| :--- | :--- |
| **Déplacer la souris** | Oriente continuellement le vaisseau vers le curseur (réticule pixel art). |
| **Clic gauche (clic ou maintien)** | Allume le propulseur cyan et déplace progressivement le vaisseau vers le curseur. |
| **Relâcher le clic gauche** | Coupe la poussée ; le vaisseau conserve une légère inertie puis freine progressivement. |
| **Clic droit ou `Espace` (optionnel)** | Active le freinage rétro-propulseur rapide. |

---

## 12. État actuel du développement

**Étape 1 — Initialisation & Pilotage (terminée)** :
- Projet Vite + TypeScript strict + PixiJS 8 + Vitest configuré et opérationnel.
- Architecture modulaire découplant entités, systèmes de simulation, caméra et rendu.
- Rendu pixel art *nearest-neighbor* avec mise à l'échelle entière pixel-perfect et gestion dynamique du redimensionnement de fenêtre.
- Fond spatial bleu nuit / noir profond avec champ d'étoiles procédural déterministe, vaisseau pixelisé avec panache de propulsion animé et réticule de visée.
- Déplacement physique complet (orientation fluide, accélération, vitesse max, inertie, approche douce et freinage progressif) indépendant du framerate.
- Suite de tests unitaires couvrant `Vector2`, les calculs angulaires, la physique et l'indépendance au framerate.

---

## 13. Roadmap des futures fonctionnalités

1. **Étape 2 — Gravité spatiale & Corps massifs** :
   - Implémentation de l'attraction gravitationnelle mutuelle ($F = G \frac{m_1 m_2}{r^2}$) dans `PhysicsSystem`.
   - Intégration d'orbites et d'interactions gravitationnelles autour d'un corps central.
2. **Étape 3 — Astéroïde procédural pixel par pixel & Collisions** :
   - Génération procédurale d'un grand astéroïde central via buffers de pixels (`PixelArt` / `BufferImageSource`).
   - Détection et réponse aux collisions entre le vaisseau et la surface de l'astéroïde.
3. **Étape 4 — Minerais, Forage & Collecte** :
   - Intégration de filons de minerais variés (fer, cobalt, cristal cyan, noyau rare) au sein de l'astéroïde.
   - Système de laser de minage, destruction locale pixel par pixel et récupération des ressources.
4. **Étape 5 — Progression incrémentale & Arbre d'améliorations** :
   - Stockage des ressources, économie incrémentale et sauvegarde locale.
   - Arbre d'upgrades modifiant dynamiquement les statistiques du vaisseau, du minage et d'unités automatisées.
