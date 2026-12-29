import os
import json
import shutil
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "public" / "assets" / "textures"
MANIFEST_PATH = ROOT / "public" / "assets" / "manifest.json"

MAX_DIM = 1024
QUALITY_MAP = {
    "diff": 82,
    "arm": 82,
    "nor": 86,
}

def main() -> None:
    if not TEX_DIR.exists():
        raise FileNotFoundError(f"Missing textures directory: {TEX_DIR}")

    # 1. Remove unused marble pack (Citadel Bank removed in v5.0+)
    marble_dir = TEX_DIR / "marble"
    removed_bytes = 0
    if marble_dir.exists():
        for p in marble_dir.rglob("*"):
            if p.is_file():
                removed_bytes += p.stat().st_size
        shutil.rmtree(marble_dir)
        print(f"Removed unused marble/ directory")

    # 2. Remove unused rough.jpg files (MaterialLibrary uses ARM)
    rough_removed = 0
    for rough_file in sorted(TEX_DIR.rglob("rough.jpg")):
        removed_bytes += rough_file.stat().st_size
        rough_file.unlink()
        rough_removed += 1
    print(f"Removed {rough_removed} unused rough.jpg files")

    # 3. Convert remaining diff/nor/arm .jpg to .webp
    before_bytes = 0
    after_bytes = 0
    converted_count = 0
    manifest_textures = {}

    for pack_dir in sorted(p for p in TEX_DIR.iterdir() if p.is_dir()):
        pack_name = pack_dir.name
        entry = {}
        for kind in ("diff", "nor", "arm"):
            jpg_path = pack_dir / f"{kind}.jpg"
            webp_path = pack_dir / f"{kind}.webp"
            if jpg_path.exists():
                before_bytes += jpg_path.stat().st_size
                with Image.open(jpg_path) as img:
                    if img.mode not in ("RGB", "RGBA"):
                        img = img.convert("RGB")
                    w, h = img.size
                    if max(w, h) > MAX_DIM:
                        scale = MAX_DIM / max(w, h)
                        new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
                        img = img.resize(new_size, Image.Resampling.LANCZOS)
                    img.save(webp_path, format="WEBP", quality=QUALITY_MAP[kind], method=4)
                after_bytes += webp_path.stat().st_size
                jpg_path.unlink()
                converted_count += 1
                entry[kind] = f"assets/textures/{pack_name}/{kind}.webp"
            elif webp_path.exists():
                after_bytes += webp_path.stat().st_size
                entry[kind] = f"assets/textures/{pack_name}/{kind}.webp"
        if entry:
            manifest_textures[pack_name] = entry

    # 4. Update manifest.json preserving env HDRIs
    manifest = {}
    if MANIFEST_PATH.exists():
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest["textures"] = manifest_textures
    if "env" not in manifest:
        manifest["env"] = {
            "dusk_sky": "assets/env/dusk_sky.hdr",
            "winter_sky": "assets/env/winter_sky.hdr",
            "overcast_sky": "assets/env/overcast_sky.hdr",
        }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    total_before_mb = (before_bytes + removed_bytes) / (1024 * 1024)
    total_after_mb = after_bytes / (1024 * 1024)
    print(f"Converted {converted_count} textures to WebP ({len(manifest_textures)} packs)")
    print(f"Textures size: {total_before_mb:.2f} MB -> {total_after_mb:.2f} MB (saved {total_before_mb - total_after_mb:.2f} MB)")

if __name__ == "__main__":
    main()
