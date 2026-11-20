# BREACH // ZERO v2.0 — Operation Blackout

FPS tactique 3D inspiré de **Rainbow Six Siege** × **Call of Duty**, construit en **TypeScript + Three.js WebGL2 (16 packs PBR photo CC0, HDRI, faisceaux volumétriques, pluie) + Rapier3D WASM + Multijoueur Online WebRTC P2P**, jouable en **`.exe` Windows autonome** ou directement dans le navigateur.

▶ **Jouer en ligne maintenant** : https://alexb0311.github.io/breach-zero/

---

## 3 Cartes Tactiques Multi-Niveaux

- **VILLA KILO** *(R6 House)* : Maison 3 étages (Garage sous-sol, Salon/Cuisine RDC, Chambre/Bureau Ops 1er étage) sous pluie crépusculaire, fourgons SWAT, pins et skyline.
- **CITADEL BANK** *(R6 Bank)* : Grand Atrium en marbre à colonnes, guichets vitrés, Mezzanine exécutive panoramique, 2 trappes de sol et **Salle des Coffres souterraine** aux lingots d'or.
- **PORT KRAKEN** *(Cargo CQB)* : Terminal portuaire industriel à conteneurs traversables, **passerelle aérienne en acier**, entrepôt 2 étages et tour de contrôle vitrée.

## 4 Modes de Jeu (Solo + Bots IA ou Online P2P)

- **Bombe (R6 Siege — Attaque / Défense)** : Phase de préparation (Drone Recon en Attaque / **Renforts muraux en acier `[F]`** en Défense), 1 vie par manche, pose et destruction du désamorceur (`[F]` maintenu 3,5 s), compte à rebours 40 s et caméra spectateur alliée. Premier à 3 manches.
- **Capture de Drapeau (CTF COD)** : Drapeaux 3D flottants sur chaque base, porteur visible sur le dos + HUD + radar, chute au sol à l'élimination et renvoi à la base. Premier à 3 captures.
- **Conquête de Zone (Domination COD × R6)** : 3 zones multi-étages (A / B / C), état *Contesté*, premier à 200 pts.
- **Match à Mort par Équipe (TDM)** : 3v3 / 4v4 / 5v5, réapparition tactique avec changement d'opérateur, séries d'éliminations, premier à 35 kills.

## Multijoueur En Ligne (WebRTC P2P — Zéro Serveur)

Cliquez sur **MULTI EN LIGNE** dans le menu :
- **Hôte** : génère un code salon court (`BZ-XXXX`), choisit la carte, le mode et le remplissage par bots IA, puis lance la partie.
- **Rejoindre** : entrez le code `BZ-XXXX` depuis le `.exe` ou le navigateur (GitHub Pages) pour rejoindre instantanément.
- **Destruction 100 % synchronisée** : chaque trou de visée, mur renforcé, barricade, vitre, trappe et plafonnier brisé est synchronisé en temps réel entre tous les joueurs.

## Contrôles

| Action | Touche |
|---|---|
| Déplacement | `Z Q S D` (AZERTY) ou `W A S D` (QWERTY) |
| Se pencher (Leaning R6) | `A` / `E` (AZERTY) ou `Q` / `E` (QWERTY) |
| Sprinter / S'accroupir / Sauter | `Maj` / `C` ou `Ctrl` / `Espace` |
| Tirer / Viser (ADS) | `Clic Gauche` / `Clic Droit` |
| Recharger / Armes | `R` / `1` `2` ou Molette |
| Mêlée / Gadget / Grenade | `V` / `G` / `4` |
| Bombe / Renforcer mur / Rappel | `F` |
| Drone Sonar / Lampe / Ping Escouade | `X` / `L` / `T` (ou Clic Molette) |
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
Textures PBR (16 packs) et HDRI sous licence **CC0** par [Poly Haven](https://polyhaven.com/).
