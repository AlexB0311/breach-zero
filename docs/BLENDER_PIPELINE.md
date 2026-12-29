# Pipeline Modèles 3D Blender (GLB) : BREACH // ZERO v5.3.0

Le moteur charge automatiquement les modèles `.glb` optionnels placés dans `public/assets/models/` grâce à `ModelAssetLoader` (`GLTFLoader`), avec repli silencieux vers la géométrie procédurale si un fichier est absent (fonctionnement 100 % hors-ligne préservé).

## Fichiers pris en charge

- `public/assets/models/operator_core.glb` : opérateur tactique complet (origine aux pieds `(0, 0, 0)`, < 3 500 triangles).
- `public/assets/models/weapon_ak12.glb` : AK-12 sculptée (origine à la poignée, < 2 800 triangles).

## Générer les modèles en une ligne (Blender 4.x)

```powershell
cd "D:\Projets-Communs\Breach-Zero"
blender --background --python scripts/blender/generate_breach_assets.py
```

Relancez ensuite `npm run build` pour embarquer les `.glb` dans `dist/`, puis vérifiez le rendu à taille réelle dans le jeu (PC et téléphone) avant d'étendre la série à d'autres armes ou accessoires.

## Règles qualité (skill `jeu-qualite`)

- Appliquer échelle et rotation avant export (`Apply Transforms`).
- Conserver les collisions simples (hitboxes existantes `headHitbox` / `bodyHitbox` préservées).
- Mesurer le poids ajouté à l'APK et les images par seconde sur téléphone réel après chaque modèle importé.
