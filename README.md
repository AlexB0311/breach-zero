# BREACH // ZERO v4.0 : Operation Vanguard

FPS tactique 3D inspiré de **Rainbow Six Siege** et **Call of Duty**, construit en **TypeScript + Three.js WebGL2** (22 packs PBR photo CC0 / 88 textures avec cartes AO + rugosité + métal, 3 HDRI dynamiques, neige, pluie, faisceaux volumétriques), **Rapier3D WASM**, **Armurerie Gunsmith 3D temps réel**, **Multijoueur Online WebRTC P2P**, jouable sur **PC Windows (`.exe`)**, **navigateur web**, **téléphone Android (`.apk` natif)** et **manette PlayStation DualShock 4 / DualSense**.

▶ **Jouer en ligne** : https://alexb0311.github.io/breach-zero/

---

## Nouveautés majeures v4.0 : Operation Vanguard

### 1. Graphismes sculptés, plus réalistes et moins carrés
- **Armes & mains 1ère personne sculptées** : profils biseautés `ExtrudeGeometry`, canons et silencieux tournés au tour (`LatheGeometry`), boîtiers arrondis (`RoundedBoxGeometry`), silhouettes distinctes pour chaque famille (AK-12 à chargeur banane et tube gaz, KRISS Vector inclinée, MP5 tubulaire, Bullpups L85A2/OTs-03, LMG M249 avec bande de cartouches, pompes rainurés, Desert Eagle .50), optiques vitrées anti-reflets, flash de bouche en étoile multi-plans, mains gantées anatomiques avec montre tactique et inspection d'arme (`I`).
- **Opérateurs anatomiques** : membres articulés en capsules, genouillères, bottes, gilet porte-plaques Crye JPC, sac dorsal, radio, casque Ops-Core FAST, casque ComTac, lunettes de vision nocturne 4 tubes GPNVG-18, animations de respiration, recul d'impact et chute.
- **Décors & véhicules réalistes** : chaîne de montagnes alpines organique à 360 degrés (zéro cônes), sapins multi-étages enneigés, toit en pente à pignons sur Alpine Chalet, fourgons blindés SWAT BearCat à gyrophares clignotants, rames de métro à toit voûté et phares LED ronds, canapés moelleux à coussins arrondis, cheminée animée, cuves bio-lab à bulles montantes, colonnes cylindriques, barrières Jersey inclinées, débris facettés et ondes de choc.
- **Rendu PBR amélioré** : utilisation complète des cartes Poly Haven `arm.jpg` (AO + rugosité + métal), micro-reliefs procéduraux sur métal/polymère/tissu, matériaux `MeshPhysicalMaterial` vernis, mapping UV monde 6 faces anti-étirement et filtre de netteté CAS.

### 2. Manette PlayStation DualShock 4 / DualSense native
- Détection automatique USB et Bluetooth via l'API Gamepad HTML5 avec badge de connexion et glyphes PlayStation en direct sur le HUD (`✕ ○ □ △`, `L1 R1 L2 R2`, `L3 R3`, `OPTIONS`, `TOUCHPAD`).
- Inclinaison R6 Siege au stick (`L3` / `R3` en visée ADS), glissade tactique (`○` en sprint), navigation dans les menus, rotation 3D de l'Armurerie au stick droit, vibrations double moteur et aide à la visée intelligente (avec vérif ligne de vue).

### 3. Compatible Mobile & APK Android natif
- **HUD multi-touch FPS** : joystick flottant gauche avec verrouillage auto-sprint, visée tactile sur la moitié droite, gâchette de tir avec suivi de visée, tir auxiliaire gauche (prise claw), boutons ADS, inclinaison, saut, accroupir/glissade, recharge, mêlée, gadget, grenade, drone, ping, lampe, bouton contextuel doré dynamique et visée gyroscope optionnelle.
- **Menus et Armurerie responsives** : rotation tactile + pincement zoom 3D dans l'Armurerie, marges `env(safe-area-inset-*)` et wrapper Android 15+ conforme Edge-to-Edge (`FrameLayout` parent pour `systemBars`, `displayCutout` et `ime`).

### 4. Corrections de bugs & cohérence des cartes
- **Sous-sols sans sol blanc** : remplacement du plan de sol extérieur plein à `Y = -0.45` par une jupe périphérique autour du bâtiment (plus aucun sol blanc ne traverse la rampe ou les escaliers du sous-sol).
- **Drones sous les portes** : ouverture inférieure de `0.34 m` sur toutes les barricades de portes et garages au niveau du sol pour laisser passer les drones de reconnaissance tout en bloquant les joueurs.
- **Drone anti-passage sous le bâtiment** : apparition sécurisée par raycast face aux murs, glissement mural à 3 capteurs, montée précise des marches d'escalier, balayage vertical anti-tunneling et filet de sécurité `minFloorY`.
- **Corrections géométriques des cartes** : dalle manquante comblée au 1er étage d'Alpine Chalet derrière la cheminée, fin du Z-fighting sur l'escalier Ouest et la trappe CEO de Citadel Bank, trou en haut de l'escalier de Citadel Bank comblé, fosses corrigées autour de la trappe Dispatch sur Port Kraken, et suppression de l'étirement de textures.

---

## 5 Cartes Tactiques Multi-Niveaux
- **Alpine Chalet** : Chalet 3 étages sous neige, montagnes organiques, cheminée, cave à vin, garage.
- **Metro // Labs** : Terminal souterrain avec 2 rames traversables, labo bio-confinement et passerelle vitrée.
- **Villa Kilo** : Maison 3 étages sous pluie crépusculaire.
- **Citadel Bank** : Grand Atrium marbre, mezzanine exécutive et salle des coffres.
- **Port Kraken** : Terminal portuaire à conteneurs traversables et tour Dispatch.

## 6 Modes de Jeu
Point Stratégique (Hardpoint), Jeu d'Armes (Gun Game), Bombe R6 (Attaque/Défense), Capture de Drapeau (CTF), Conquête de Zone (Domination) et Match à Mort par Équipe (TDM).

---

## Compiler localement

```bash
npm install
npm run start           # Lance en mode PC via Electron
npm run package:win     # Génère le .exe autonome dans release/BreachZero-win32-x64/
npm run test:android    # Vérifie les règles Android 15+ de la coque mobile
npm run package:android # Compile l'APK Android dans release/BreachZero-v4.0.0.apk
```

## Crédits Assets
Textures PBR (22 packs / 88 textures) et 3 HDRI sous licence **CC0** par [Poly Haven](https://polyhaven.com/).
