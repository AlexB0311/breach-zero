# BREACH // ZERO v5.3.0 : Core Edition

FPS tactique 3D inspiré de **Rainbow Six Siege** et **Call of Duty**, construit en **TypeScript + Three.js WebGL2** (21 packs PBR WebP CC0 / 63 textures avec cartes AO + rugosité + métal, 3 HDRI dynamiques, ombres directionnelles resserrées qui suivent le joueur, occlusion ambiante GTAO sur PC Ultra, étalonnage couleur par carte, flaques réfléchissantes, faisceaux volumétriques, `InstancedMesh` et ombres de contact), **Rapier3D WASM**, **Armurerie Gunsmith 3D**, **Multijoueur Online WebRTC P2P**, jouable sur **PC Windows (`.exe`)**, **navigateur web**, **téléphone Android (`.apk` natif)** et **manette PlayStation DualShock 4 / DualSense**.

▶ **Jouer en ligne** : https://alexb0311.github.io/breach-zero/

---

## Nouveautés v5.3.0

- **Poids divisé par 5** : suppression de `rough.jpg` inutilisés, du pack `marble` orphelin et des cartes retirées (`Citadel Bank`, `Villa Kilo`). Conversion de toutes les textures PBR en **WebP** (52,96 Mo → 10,25 Mo, soit **-42,71 Mo**).
- **Moteur graphique amélioré** :
  - Occlusion ambiante **GTAO** sur PC Ultra (désactivable dans Paramètres).
  - Ombres directionnelles resserrées (`d = 24`) avec suivi de la caméra calé sur la grille de texels (zéro scintillement).
  - Étalonnage couleur cinématique propre à chaque carte.
  - Faisceaux volumétriques, flaques réfléchissantes (Metro // Labs & Port Kraken), poussières/spores animées et lots `InstancedMesh`.
  - Ombres de contact au sol sous tous les soldats et meubles majeurs, même en mode Mobile/Perf.
  - Nettoyage mémoire GPU (`disposeHierarchy`) à chaque changement de carte et d'aperçu Armurerie.
  - Studio Armurerie 3D avec plateau radar procédural et softbox overhead.
- **Pipeline Blender / GLB prêt à l'emploi** : `ModelAssetLoader` (`GLTFLoader`) charge automatiquement `public/assets/models/operator_core.glb` et `weapon_ak12.glb` s'ils sont présents (repli silencieux hors-ligne sinon). Voir [docs/BLENDER_PIPELINE.md](docs/BLENDER_PIPELINE.md).
- **Équilibrage & confort (`jeu-qualite`)** :
  - RPG-7V retiré des armes secondaires.
  - Rééquilibrage `AK-12`, `M249`, `SPAS-12`, `M590` et vrais compromis sur les accessoires Armurerie.
  - Secousse caméra quadratique, option confort (réduction secousses/flashs) et prise en charge de `prefers-reduced-motion`.
  - Correction de la bannière d'objectif sur mobile (plus de chevauchement avec le marqueur central).
  - Compteur `FPS · Draw Calls · Triangles` intégré.

---

## 4 Cartes Tactiques Multi-Niveaux (Core Edition)
- **Horizon Outpost** : Base 108 m (héliport, hangar 2 étages, tour sniper, balises et brume dorée).
- **Alpine Chalet** : Chalet 3 étages sous neige (cheminée, cave à vin, garage, lumière chaude).
- **Metro // Labs** : Terminal souterrain (2 rames traversables, labo bio-confinement, flaques et faisceaux cyan).
- **Port Kraken** : Terminal portuaire à conteneurs (flaques de pluie, tour Dispatch, projecteurs ambre).

## 3 Modes de Jeu
Match à Mort par Équipe (TDM), Conquête (Domination) et Jeu d'Armes (Gun Game).

---

## Compiler localement

```powershell
cd "D:\Projets-Communs\Breach-Zero"
npm install
npm test                # Suites unitaires et contrôles de sécurité/architecture
npm run build           # TypeScript + build Vite (dist/)
npm run package:win     # Génère release/BreachZero-win32-x64/BreachZero.exe
npm run package:android # Compile release/BreachZero-v5.3.0.apk
```

## Crédits Assets
Textures PBR (21 packs / 63 textures WebP) et 3 HDRI sous licence **CC0** par [Poly Haven](https://polyhaven.com/).
