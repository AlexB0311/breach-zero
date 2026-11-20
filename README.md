# BREACH // ZERO — Tactical CQB FPS

FPS tactique 3D inspiré de **Rainbow Six Siege** × **Call of Duty**, construit en **TypeScript + Three.js WebGL2 (PBR / HDRI / Post-Processing) + Rapier3D WASM**, jouable en **application Windows `.exe` autonome** ou dans le navigateur.

---

## Modes de jeu inclus

- **Conquête de Zone (Domination — 5v5)** : 3 zones multi-étages sur **Villa Kilo** — **A (Garage Sous-sol)**, **B (Salon Atrium RDC)** et **C (Bureau Ops 1er Étage)**. Capture dynamique, état *Contesté*, radar tactique avec altitude, premier à **200 pts**.
- **Match à Mort par Équipe (TDM — 5v5)** : Escouade **Task Force Alpha** vs **OPFOR Bravo** avec réapparition tactique, changement d'opérateur entre deux vies, séries d'éliminations et premier à **35 kills**.

## Caractéristiques R6 × COD

- **Destruction micro-parcellaire** :
  - Murs mous (*soft walls*) subdivisés en grille de cellules destructibles sur ossature bois 3D → trous de visée balle par balle (*peek holes*), ouvertures de passage au fusil à pompe / masse / grenade d'impact / frag / lanceur M120, et **pénétration balistique (*wallbang*)**.
  - Vraies ouvertures architecturales avec vitres brisables et barricades détruites planche par planche.
  - Trappes de sol (*hatches*) entre le 1er étage, le RDC et le sous-sol.
  - **Luminaires intérieurs destructibles** : tirez sur les néons/plafonniers pour plonger une pièce dans l'obscurité et exploitez la lampe torche tactique (`L`) ou l'optique thermique (`KALI-X`).
- **Rappel extérieur (`F`)** : grimpez le long des façades pour attaquer directement par les fenêtres du 1er étage.
- **6 Opérateurs tactiques** : `VIPER` (R4-C + M120 Breach + Flashbang), `ANVIL` (L85A2 ACOG + M590 Pompe + Masse + Frag), `SPECTER` (MP7 Silencieux + Impact C4 + Fumigène), `DOC-04` (MP5 ACOG + Pistolet Stim surcharge + Fumigène), `BUCK-12` (C8-SFW + M590 + Drone Sonar + Frag), `KALI-X` (OTs-03 Optique Thermique 3x + Drone + Fumigène).
- **Rendu & Physique** : textures photo PBR CC0 (Poly Haven : Albedo + Normal + Roughness), ciel HDRI crépusculaire avec réflexions IBL, Bloom + post-processing tactique, physique **Rapier3D WASM** (rebonds de grenades, débris 3D, douilles, escaliers fluides, accroupissement réel).
- **Audio 3D spatialisé procédural** : Web Audio API HRTF avec occlusion basse-fréquence derrière les murs, acouphène flashbang et réverbération intérieure.

---

## Contrôles

| Action | Touche |
|---|---|
| Déplacement | `Z Q S D` (AZERTY) ou `W A S D` (QWERTY) |
| Se pencher (Leaning R6) | `A` / `E` (AZERTY) ou `Q` / `E` (QWERTY) |
| Sprinter / S'accroupir / Sauter | `Maj` / `C` ou `Ctrl` / `Espace` |
| Tirer / Viser (ADS) | `Clic Gauche` / `Clic Droit` |
| Recharger / Armes | `R` / `1` `2` ou Molette |
| Mêlée / Gadget / Grenade | `V` / `G` / `4` |
| Drone Recon / Rappel / Lampe | `X` / `F` / `L` |
| Ping d'escouade / Scores / Pause | `T` (ou Clic Molette) / `Tab` / `Échap` |

---

## Lancer ou compiler

```bash
npm install
npm run assets      # Télécharge les textures CC0 Poly Haven (déjà incluses)
npm run dev         # Version web locale
npm run start       # Lance la version desktop Electron
npm run package:win # Génère le .exe autonome dans release/BreachZero-win32-x64/
```

## Crédits Assets

Textures PBR et environnement HDRI sous licence **CC0** fournis par [Poly Haven](https://polyhaven.com/).
