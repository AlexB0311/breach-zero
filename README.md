# BREACH // ZERO v3.0 — Operation Apex

FPS tactique 3D inspiré de **Rainbow Six Siege** × **Call of Duty**, construit en **TypeScript + Three.js WebGL2 (22 packs PBR photo CC0 / 88 textures, 3 HDRI dynamiques, neige, pluie, faisceaux volumétriques) + Rapier3D WASM + Armurerie Gunsmith 3D temps réel + Multijoueur Online WebRTC P2P**, jouable en **`.exe` Windows autonome** ou directement dans le navigateur.

▶ **Jouer en ligne maintenant** : https://alexb0311.github.io/breach-zero/

---

## Nouveautés majeures v3.0 — Operation Apex

- **Menu Command Hub AAA Multi-Onglets** : `JOUER` · `ARMURERIE & CLASSES` · `OPÉRATEURS (12)` · `MULTI EN LIGNE` · `CARRIÈRE` · `PARAMÈTRES` sur fond 3D temps réel.
- **Armurerie Gunsmith 3D temps réel** : 5 classes personnalisables sauvegardées, **16 armes** (AR, SMG, LMG M249, DMR thermique, Shotguns, Desert Eagle .50), 5 catégories d'accessoires (Optiques dont Thermique FLIR, Bouches/Silencieux, Poignées/Laser PEQ-15, Chargeurs, **7 camouflages PBR** dont Cyber Néon & Prestige Or) avec **aperçu 3D rotatif à la souris** et barres de statistiques en direct.
- **12 Opérateurs Spécialistes** : 6 Assaut (`VIPER`, `ANVIL`, `THERM-9`, `BREACH`, `TITAN`, `MARKSMAN`) et 6 Tactique (`SPECTER`, `MEDIC`, `PULSE-V`, `FROST-K`, `PHANTOM`, `VALKYRIE`) avec **9 gadgets uniques** dont **Charge Thermite** (perce l'acier renforcé !), **Capteur Cardiaque**, **Mine de Proximité** et **Surcharge Adrénaline**.
- **Balistique & Traceurs réalistes** : traceurs supersoniques fins, courts et discrets (1 tir sur 3 en rafale, **0 traceur** avec silencieux), fumée de bouche et impacts circulaires radiaux.
- **Carrière & Progression** : XP, niveaux, grades (de *Recrue* à *Légende Apex*) et statistiques persistées (Kills, K/D, Headshots, Wallbangs, Victoires, Murs détruits).

---

## 5 Cartes Tactiques Multi-Niveaux

- **ALPINE CHALET** *(NEW · R6 Chalet)* : Chalet alpin 3 étages sous chutes de neige et montagnes enneigées — Cheminée centrale en pierre embrasée, Bar, Cave à vin, Garage motoneige, Suite Master et mezzanine vitrée.
- **METRO // LABS** *(NEW · Labs CQB)* : Terminal de métro souterrain à **2 rames traversables** aux vitres brisables, **Labo Bio-Confinement** aux cuves cyan lumineuses et passerelle de contrôle panoramique.
- **VILLA KILO** *(R6 House)* : Maison 3 étages (Garage sous-sol, Salon/Cuisine RDC, Chambre/Bureau Ops 1er étage) sous pluie crépusculaire.
- **CITADEL BANK** *(R6 Bank)* : Grand Atrium marbre, guichets vitrés, Mezzanine exécutive et Salle des Coffres aux lingots d'or.
- **PORT KRAKEN** *(Cargo CQB)* : Terminal portuaire à conteneurs traversables, passerelle aérienne et tour Dispatch.

## 6 Modes de Jeu (Solo + Bots IA ou Online P2P)

- **Point Stratégique (Hardpoint — NEW)** : Zone lumineuse rotative toutes les 45 s (alerte 10 s avant), premier à 150 pts.
- **Jeu d'Armes (Gun Game FFA — NEW)** : Chacun pour soi ! 12 armes à enchaîner de la R4-C jusqu'au Desert Eagle .50.
- **Bombe (R6 Siege — Attaque / Défense)** : Phase de préparation (Drone Recon / Renforts acier `[F]`), 1 vie par manche, pose/désamorçage 40 s, premier à 3 manches.
- **Capture de Drapeau (CTF COD)** : Drapeaux 3D animés, premier à 3 captures.
- **Conquête de Zone (Domination COD × R6)** : 3 zones multi-étages A/B/C, premier à 200 pts.
- **Match à Mort par Équipe (TDM)** : 3v3 / 4v4 / 5v5, premier à 35 kills.

## Multijoueur En Ligne (WebRTC P2P — Zéro Serveur)

Onglet dédié **MULTI EN LIGNE** :
- Création de salon avec code court `BZ-XXXX`, changement d'équipe Alpha/Bravo, **chat radio de salon & en jeu**, bots IA optionnels, et synchronisation complète des positions, tirs et destructions.

## Contrôles

| Action | Touche |
|---|---|
| Déplacement | `Z Q S D` (AZERTY) ou `W A S D` (QWERTY) |
| Se pencher (Leaning R6) | `A` / `E` (AZERTY) ou `Q` / `E` (QWERTY) |
| Sprinter / S'accroupir / Sauter | `Maj` / `C` ou `Ctrl` / `Espace` |
| Tirer / Viser (ADS) | `Clic Gauche` / `Clic Droit` |
| Recharger / Armes | `R` / `1` `2` ou Molette |
| Mêlée / Gadget Opérateur / Grenade | `V` / `G` / `4` |
| Bombe / Renforcer mur / Rappel | `F` |
| Drone Sonar / Lampe / Ping Escouade | `X` / `L` / `T` (ou Clic Molette) |
| Radio Tactique Rapide | `F1` · `F2` · `F3` · `F4` |
| Passer phase prépa (Bombe) | `F5` |
| Scores / Pause / Plein écran | `Tab` / `Échap` / `F11` |

---

## Compiler localement

```bash
npm install
npm run start       # Lance via Electron
npm run package:win # Génère le .exe autonome dans release/BreachZero-win32-x64/
```

## Crédits Assets
Textures PBR (22 packs / 88 textures) et 3 HDRI sous licence **CC0** par [Poly Haven](https://polyhaven.com/).
