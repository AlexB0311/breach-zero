"""
BREACH // ZERO v5.3.1 — Blender 5.3.1 Sculpted Organic GLB Asset Generator (Optimized + Joined)
Generates 4 genuine smooth-shaded, sculpted, low-draw-call GLB models into public/assets/models/:
  1. operator_core.glb  (5 joined animatable meshes: Op_LeftLeg, Op_RightLeg, Op_Torso, Op_Head, Op_Arms)
  2. pine_tree.glb      (gnarled bark trunk + 52 drooping pine bough fronds, ZERO cones!)
  3. boulder_rock.glb   (subdivided geological crag boulder with stratified displacement + snow cap)
  4. weapon_ak12.glb    (1 joined multi-material sculpted tactical AK-12 rifle with slotted rail, curved mag, optic)

IMPORTANT:
  - Uses explicit srgb_to_linear() for Blender Principled BSDF colors so metals/fabrics are rich & dark (never washed out!).
  - Uses local coordinates with Identity parent inverse (ZERO detached limbs in glTF export!).
  - Joins meshes per animatable group for massive FPS boost (5 draw calls/bot instead of 60!).
"""
from pathlib import Path
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix


ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "assets" / "models"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_lin(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def rgb(r, g, b):
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b))


def make_pbr_mat(name, srgb_color, metallic=0.05, roughness=0.72, emission_srgb=None, emission_strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.node_tree else None
    if bsdf is None:
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
    lin = rgb(*srgb_color)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission_srgb is not None and "Emission Color" in bsdf.inputs:
        elin = rgb(*emission_srgb)
        bsdf.inputs["Emission Color"].default_value = (*elin, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def smooth_obj(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def add_box(name, location, scale, mat, levels=1, bevel=0.0, rotation=(0, 0, 0), bucket=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0.0:
        bm = obj.modifiers.new("Bevel", "BEVEL")
        bm.width = bevel
        bm.segments = 1
        bm.limit_method = "ANGLE"
        bpy.ops.object.modifier_apply(modifier=bm.name)
    if levels > 0:
        ss = obj.modifiers.new("Subsurf", "SUBSURF")
        ss.levels = levels
        ss.render_levels = levels
        bpy.ops.object.modifier_apply(modifier=ss.name)
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if bucket is not None:
        bucket.append(obj)
    return obj


def add_tapered_limb(name, p_start, p_end, r_start, r_end, mat, segs=10, rings=4, bulge=0.0, bucket=None):
    start = Vector(p_start)
    end = Vector(p_end)
    axis = end - start
    length = axis.length
    if length < 1e-4:
        return None
    z_dir = axis.normalized()
    up_ref = Vector((0, 1, 0)) if abs(z_dir.y) < 0.92 else Vector((1, 0, 0))
    x_dir = up_ref.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    bm = bmesh.new()
    ring_verts = []
    for ri in range(rings + 1):
        t = ri / rings
        pos = start.lerp(end, t)
        r = r_start * (1.0 - t) + r_end * t
        if bulge != 0.0:
            r *= 1.0 + bulge * math.sin(t * math.pi)
        verts = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            offset = (x_dir * math.cos(ang) + y_dir * math.sin(ang)) * r
            verts.append(bm.verts.new(pos + offset))
        ring_verts.append(verts)

    for ri in range(rings):
        r0 = ring_verts[ri]
        r1 = ring_verts[ri + 1]
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((r0[si], r0[sn], r1[sn], r1[si]))

    c0 = bm.verts.new(start - z_dir * (r_start * 0.45))
    c1 = bm.verts.new(end + z_dir * (r_end * 0.45))
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((c0, ring_verts[0][sn], ring_verts[0][si]))
        bm.faces.new((c1, ring_verts[-1][si], ring_verts[-1][sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if bucket is not None:
        bucket.append(obj)
    return obj


def add_cyl(name, loc, radius, depth, segs, mat, rotation=(0, 0, 0), bucket=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=radius, depth=depth, location=loc, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if bucket is not None:
        bucket.append(obj)
    return obj


def add_sphere(name, loc, scale, mat, segs=12, rings=9, rot=(0, 0, 0), bucket=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if bucket is not None:
        bucket.append(obj)
    return obj


def join_group(objs, group_name, pivot_world):
    """
    Joins a list of objects built in WORLD coordinates into ONE clean multi-material mesh
    whose origin (pivot) is placed at `pivot_world` and positioned at `pivot_world`!
    Guarantees ZERO detached parts in Three.js/glTF!
    """
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = group_name
    joined.data.name = f"{group_name}_Mesh"

    # Set origin strictly to pivot_world while keeping world vertices locked in place
    bpy.context.scene.cursor.location = Vector(pivot_world)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = Vector((0, 0, 0))
    return joined


def export_glb(filename):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    path = str(OUT_DIR / filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    size_kb = Path(path).stat().st_size / 1024.0
    print(f"[BREACH // ZERO] Exported {filename} ({size_kb:.1f} KB)")


def build_operator_core():
    """
    Sculpted anatomical tactical operator (facing Blender +Y => glTF -Z!).
    Exports exactly 5 cleanly joined multi-material meshes with exact anatomical pivots:
      Op_LeftLeg, Op_RightLeg, Op_Torso, Op_Head, Op_Arms.
    """
    clear_scene()
    m_suit = make_pbr_mat("OpSuit", (0.18, 0.25, 0.35), metallic=0.04, roughness=0.82)
    m_vest = make_pbr_mat("OpVest", (0.10, 0.12, 0.15), metallic=0.14, roughness=0.62)
    m_pouch = make_pbr_mat("OpPouch", (0.15, 0.17, 0.21), metallic=0.08, roughness=0.72)
    m_helmet = make_pbr_mat("OpHelmet", (0.12, 0.15, 0.19), metallic=0.26, roughness=0.46, coat=0.22)
    m_balaclava = make_pbr_mat("OpBalaclava", (0.06, 0.065, 0.075), metallic=0.02, roughness=0.88)
    m_boot = make_pbr_mat("OpBoot", (0.06, 0.06, 0.068), metallic=0.08, roughness=0.82)
    m_visor = make_pbr_mat(
        "OpVisor", (0.18, 0.76, 1.0), metallic=0.5, roughness=0.15,
        emission_srgb=(0.18, 0.76, 1.0), emission_strength=2.2, coat=0.8
    )
    m_steel = make_pbr_mat("OpGunSteel", (0.14, 0.15, 0.18), metallic=0.88, roughness=0.28)
    m_poly = make_pbr_mat("OpGunPoly", (0.08, 0.085, 0.10), metallic=0.06, roughness=0.66)

    # --- 1 & 2. Legs (pivots at hips Z=0.84) ---
    for group_name, sx in (("Op_LeftLeg", -0.125), ("Op_RightLeg", 0.125)):
        parts = []
        add_tapered_limb(f"Thigh_{sx}", (sx, 0.0, 0.86), (sx * 1.02, 0.015, 0.48), 0.098, 0.078, m_suit, 10, 4, bulge=0.14, bucket=parts)
        add_sphere(f"Knee_{sx}", (sx * 1.02, 0.082, 0.465), (0.062, 0.036, 0.072), m_vest, 10, 7, bucket=parts)
        add_tapered_limb(f"Shin_{sx}", (sx * 1.02, 0.015, 0.48), (sx * 1.04, -0.01, 0.12), 0.078, 0.062, m_suit, 10, 4, bulge=0.18, bucket=parts)
        add_box(f"Boot_{sx}", (sx * 1.04, 0.045, 0.075), (0.128, 0.255, 0.125), m_boot, levels=1, bevel=0.025, bucket=parts)
        add_box(f"Sole_{sx}", (sx * 1.04, 0.048, 0.022), (0.136, 0.268, 0.044), m_pouch, levels=0, bevel=0.008, bucket=parts)
        join_group(parts, group_name, (sx, 0.0, 0.84))

    # --- 3. Torso + Crye JPC Plate Carrier + Pouches + Radio Pack (pivot at origin) ---
    torso_parts = []
    add_box("Pelvis", (0.0, 0.0, 0.86), (0.37, 0.23, 0.20), m_suit, levels=1, bevel=0.045, bucket=torso_parts)
    add_box("Belt", (0.0, 0.0, 0.93), (0.40, 0.26, 0.075), m_vest, levels=0, bevel=0.016, bucket=torso_parts)
    add_box("Holster", (0.215, 0.01, 0.80), (0.065, 0.12, 0.18), m_vest, levels=0, bevel=0.014, bucket=torso_parts)
    add_tapered_limb("TorsoCore", (0.0, 0.0, 0.90), (0.0, 0.0, 1.40), 0.168, 0.212, m_suit, 12, 4, bulge=0.10, bucket=torso_parts)
    add_box("PlateFront", (0.0, 0.112, 1.18), (0.34, 0.105, 0.36), m_vest, levels=1, bevel=0.032, bucket=torso_parts)
    add_box("PlateBack", (0.0, -0.112, 1.19), (0.33, 0.105, 0.37), m_vest, levels=1, bevel=0.032, bucket=torso_parts)
    add_box("Cummerbund", (0.0, 0.0, 1.07), (0.42, 0.26, 0.16), m_vest, levels=0, bevel=0.025, bucket=torso_parts)
    for px in (-0.095, 0.0, 0.095):
        add_box(f"MagPouch_{px}", (px, 0.175, 1.08), (0.078, 0.058, 0.14), m_pouch, levels=0, bevel=0.012, bucket=torso_parts)
    for sx in (-0.14, 0.14):
        add_box(f"Strap_{sx}", (sx, 0.0, 1.375), (0.065, 0.24, 0.09), m_vest, levels=0, bevel=0.015, bucket=torso_parts)
    for sx in (-0.23, 0.23):
        add_sphere(f"Shoulder_{sx}", (sx, 0.0, 1.32), (0.102, 0.102, 0.102), m_suit, 10, 8, bucket=torso_parts)
        add_sphere(f"Pauldron_{sx}", (sx * 1.05, 0.0, 1.345), (0.092, 0.112, 0.072), m_vest, 10, 7, bucket=torso_parts)
    add_box("BackPack", (0.0, -0.20, 1.20), (0.27, 0.13, 0.33), m_pouch, levels=1, bevel=0.028, bucket=torso_parts)
    add_tapered_limb("Antenna", (-0.11, -0.22, 1.36), (-0.13, -0.24, 1.66), 0.008, 0.004, m_steel, 6, 2, bucket=torso_parts)
    add_tapered_limb("Neck", (0.0, 0.0, 1.38), (0.0, 0.0, 1.50), 0.078, 0.068, m_balaclava, 10, 2, bucket=torso_parts)
    join_group(torso_parts, "Op_Torso", (0.0, 0.0, 0.0))

    # --- 4. Head (Ops-Core FAST dome helmet + ComTac + 4-tube GPNVG + glowing visor) ---
    head_parts = []
    add_sphere("HeadBase", (0.0, 0.005, 1.55), (0.108, 0.122, 0.132), m_balaclava, 14, 10, bucket=head_parts)
    add_sphere("HelmetShell", (0.0, -0.008, 1.605), (0.138, 0.152, 0.125), m_helmet, 14, 10, bucket=head_parts)
    add_box("HelmetRim", (0.0, -0.012, 1.565), (0.268, 0.286, 0.048), m_helmet, levels=0, bevel=0.016, bucket=head_parts)
    for sx in (-0.132, 0.132):
        add_cyl(f"EarCup_{sx}", (sx, -0.01, 1.54), 0.044, 0.036, 10, m_vest, rotation=(0, math.pi / 2, 0), bucket=head_parts)
    add_box("Visor", (0.0, 0.118, 1.555), (0.185, 0.048, 0.056), m_visor, levels=1, bevel=0.012, bucket=head_parts)
    add_box("NVGMount", (0.0, 0.145, 1.635), (0.068, 0.045, 0.055), m_vest, levels=0, bevel=0.008, bucket=head_parts)
    for tx in (-0.062, -0.022, 0.022, 0.062):
        add_cyl(f"NVGTube_{tx}", (tx, 0.175, 1.648), 0.015, 0.058, 8, m_helmet, rotation=(math.pi / 2, 0, 0), bucket=head_parts)
    join_group(head_parts, "Op_Head", (0.0, 0.0, 1.54))

    # --- 5. Arms + Sculpted Carbine (pivot at shoulders Z=1.32, pointing +Y => glTF -Z!) ---
    arm_parts = []
    # Right firing arm (shoulder -> bent elbow -> grip hand)
    add_tapered_limb("R_UpperArm", (0.23, 0.0, 1.31), (0.26, 0.17, 1.15), 0.068, 0.056, m_suit, 10, 3, bucket=arm_parts)
    add_tapered_limb("R_ForeArm", (0.26, 0.17, 1.15), (0.185, 0.34, 1.24), 0.055, 0.046, m_suit, 10, 3, bucket=arm_parts)
    add_sphere("R_Glove", (0.18, 0.35, 1.245), (0.042, 0.048, 0.042), m_boot, 8, 6, bucket=arm_parts)
    # Left support arm reaching across to handguard
    add_tapered_limb("L_UpperArm", (-0.23, 0.0, 1.31), (-0.19, 0.24, 1.16), 0.068, 0.056, m_suit, 10, 3, bucket=arm_parts)
    add_tapered_limb("L_ForeArm", (-0.19, 0.24, 1.16), (0.15, 0.56, 1.26), 0.055, 0.045, m_suit, 10, 3, bucket=arm_parts)
    add_sphere("L_Glove", (0.165, 0.57, 1.265), (0.042, 0.050, 0.042), m_boot, 8, 6, bucket=arm_parts)
    # Sculpted tactical carbine
    add_box("BotGun_Receiver", (0.18, 0.42, 1.29), (0.052, 0.34, 0.082), m_steel, levels=0, bevel=0.008, bucket=arm_parts)
    add_box("BotGun_Handguard", (0.18, 0.64, 1.292), (0.056, 0.22, 0.068), m_poly, levels=0, bevel=0.010, bucket=arm_parts)
    add_box("BotGun_Stock", (0.18, 0.16, 1.275), (0.042, 0.22, 0.095), m_poly, levels=0, bevel=0.010, bucket=arm_parts)
    add_box("BotGun_Optic", (0.18, 0.40, 1.352), (0.042, 0.10, 0.052), m_poly, levels=0, bevel=0.006, bucket=arm_parts)
    add_box("BotGun_Mag", (0.18, 0.48, 1.19), (0.034, 0.065, 0.155), m_poly, levels=0, bevel=0.008, rotation=(0.24, 0, 0), bucket=arm_parts)
    add_cyl("BotGun_Barrel", (0.18, 0.84, 1.295), 0.013, 0.26, 10, m_steel, rotation=(math.pi / 2, 0, 0), bucket=arm_parts)
    add_cyl("BotGun_Suppressor", (0.18, 0.96, 1.295), 0.022, 0.12, 10, m_poly, rotation=(math.pi / 2, 0, 0), bucket=arm_parts)
    join_group(arm_parts, "Op_Arms", (0.0, 0.0, 1.32))

    export_glb("operator_core.glb")


def build_pine_tree():
    """Organic multi-branch alpine spruce conifer (56 layered drooping pine bough fronds, ZERO giant cones!)."""
    clear_scene()
    rng = random.Random(42)
    m_bark = make_pbr_mat("PineBark", (0.28, 0.19, 0.13), metallic=0.0, roughness=0.92)
    m_needles = make_pbr_mat("PineNeedles", (0.13, 0.26, 0.18), metallic=0.0, roughness=0.86)
    m_snow = make_pbr_mat("PineSnow", (0.82, 0.87, 0.92), metallic=0.0, roughness=0.72)

    trunk_bm = bmesh.new()
    segs = 8
    rings = 8
    ring_verts = []
    for ri in range(rings + 1):
        t = ri / rings
        z = t * 9.8
        flare = 1.6 if t < 0.09 else (1.0 + 0.35 * max(0.0, 1.0 - t / 0.18))
        r = (0.26 * (1.0 - t * 0.86)) * flare
        sway_x = math.sin(t * 2.5) * 0.12
        sway_y = math.cos(t * 1.9) * 0.09
        verts = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            bump = 1.0 + (0.14 if t < 0.12 else 0.05) * math.sin(ang * 4.0 + ri * 1.3)
            verts.append(trunk_bm.verts.new((sway_x + math.cos(ang) * r * bump, sway_y + math.sin(ang) * r * bump, z)))
        ring_verts.append(verts)
    for ri in range(rings):
        for si in range(segs):
            sn = (si + 1) % segs
            trunk_bm.faces.new((ring_verts[ri][si], ring_verts[ri][sn], ring_verts[ri + 1][sn], ring_verts[ri + 1][si]))
    top_v = trunk_bm.verts.new((0.0, 0.0, 10.1))
    for si in range(segs):
        sn = (si + 1) % segs
        trunk_bm.faces.new((ring_verts[-1][si], ring_verts[-1][sn], top_v))
    bmesh.ops.recalc_face_normals(trunk_bm, faces=trunk_bm.faces)
    trunk_mesh = bpy.data.meshes.new("PineTrunk")
    trunk_bm.to_mesh(trunk_mesh)
    trunk_bm.free()
    trunk_obj = bpy.data.objects.new("PineTrunk", trunk_mesh)
    bpy.context.collection.objects.link(trunk_obj)
    trunk_obj.data.materials.append(m_bark)
    smooth_obj(trunk_obj)

    def add_frond(bm, base_pos, yaw, length, width, thickness, droop):
        rot_z = Matrix.Rotation(yaw, 4, "Z")
        steps = 3
        rings_f = []
        for s in range(steps + 1):
            t = s / steps
            y = t * length
            z = -droop * (t ** 1.7) * length + math.sin(t * math.pi) * 0.11 * length
            w = width * math.sin(max(0.05, t) * math.pi * 0.88) * (1.0 - 0.18 * t)
            th = thickness * (1.0 - 0.55 * t)
            pts = [
                Vector((-w, y, z)),
                Vector((0.0, y, z + th)),
                Vector((w, y, z)),
                Vector((0.0, y, z - th * 0.55)),
            ]
            rings_f.append([bm.verts.new(base_pos + (rot_z @ p)) for p in pts])
        for s in range(steps):
            r0 = rings_f[s]
            r1 = rings_f[s + 1]
            for i in range(4):
                inext = (i + 1) % 4
                bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
        tip = bm.verts.new(base_pos + (rot_z @ Vector((0.0, length * 1.12, -droop * length * 1.15))))
        base_c = bm.verts.new(base_pos)
        for i in range(4):
            inext = (i + 1) % 4
            bm.faces.new((rings_f[-1][i], rings_f[-1][inext], tip))
            bm.faces.new((base_c, rings_f[0][inext], rings_f[0][i]))

    bm_needles = bmesh.new()
    bm_snow = bmesh.new()
    golden_angle = 2.3999632
    branch_count = 54
    for i in range(branch_count):
        frac = i / (branch_count - 1)
        z = 2.35 + frac * 7.25
        length = (3.15 * ((1.0 - frac * 0.86) ** 0.92)) * rng.uniform(0.86, 1.14)
        width = length * rng.uniform(0.32, 0.44)
        thickness = max(0.08, length * 0.14)
        droop = 0.28 * (1.0 - frac * 0.55) + rng.uniform(-0.04, 0.05)
        yaw = i * golden_angle + rng.uniform(-0.22, 0.22)
        base_pos = Vector((math.sin((z / 9.8) * 2.5) * 0.12, math.cos((z / 9.8) * 1.9) * 0.09, z))
        add_frond(bm_needles, base_pos, yaw, length, width, thickness, droop)
        if i % 3 != 0 and length > 0.72:
            snow_pos = base_pos + Vector((0.0, 0.0, thickness * 0.65))
            add_frond(bm_snow, snow_pos, yaw, length * 0.80, width * 0.66, thickness * 0.34, droop * 0.95)

    for k in range(5):
        add_frond(bm_needles, Vector((0.0, 0.0, 9.55)), k * math.tau / 5.0, 0.55, 0.22, 0.09, -0.35)

    bmesh.ops.recalc_face_normals(bm_needles, faces=bm_needles.faces)
    m_n = bpy.data.meshes.new("PineNeedlesMesh")
    bm_needles.to_mesh(m_n)
    bm_needles.free()
    o_n = bpy.data.objects.new("PineNeedles", m_n)
    bpy.context.collection.objects.link(o_n)
    o_n.data.materials.append(m_needles)
    smooth_obj(o_n)

    bmesh.ops.recalc_face_normals(bm_snow, faces=bm_snow.faces)
    m_s = bpy.data.meshes.new("PineSnowMesh")
    bm_snow.to_mesh(m_s)
    bm_snow.free()
    o_s = bpy.data.objects.new("PineSnow", m_s)
    bpy.context.collection.objects.link(o_s)
    o_s.data.materials.append(m_snow)
    smooth_obj(o_s)

    export_glb("pine_tree.glb")


def build_boulder_rock():
    """Geological crag boulder (~1.0 m radius normalized, smooth-shaded strata + upper snow crust)."""
    clear_scene()
    m_rock = make_pbr_mat("RockGranite", (0.30, 0.34, 0.38), metallic=0.04, roughness=0.90)
    m_snow = make_pbr_mat("RockSnow", (0.82, 0.87, 0.92), metallic=0.0, roughness=0.72)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=(0.0, 0.42, 0.0))
    rock = bpy.context.active_object
    rock.name = "BoulderRock"
    mesh = rock.data
    for v in mesh.vertices:
        p = v.co
        d1 = 0.22 * math.sin(p.x * 2.4 + 0.6) * math.cos(p.y * 2.1 - 0.3)
        d2 = 0.14 * math.sin(p.z * 3.8 + p.x * 2.7)
        d3 = 0.08 * math.cos(p.x * 6.5 - p.z * 5.2 + p.y * 4.1)
        scale = 1.0 + d1 + d2 + d3
        nx = p.x * scale * 1.12
        ny = p.y * scale * 1.05
        nz = p.z * scale * 0.68
        if nz < -0.32:
            nz = -0.32 + (nz + 0.32) * 0.25
        v.co = Vector((nx, ny, nz))
    mesh.update()
    rock.data.materials.append(m_rock)
    smooth_obj(rock)

    snow_bm = bmesh.new()
    src_bm = bmesh.new()
    src_bm.from_mesh(mesh)
    src_bm.faces.ensure_lookup_table()
    v_map = {}
    for f in src_bm.faces:
        if f.normal.z > 0.46 and f.calc_center_median().z > 0.06:
            fverts = []
            for v in f.verts:
                if v.index not in v_map:
                    v_map[v.index] = snow_bm.verts.new(v.co + f.normal * 0.025 + Vector((0, 0, 0.015)))
                fverts.append(v_map[v.index])
            snow_bm.faces.new(fverts)
    src_bm.free()
    bmesh.ops.recalc_face_normals(snow_bm, faces=snow_bm.faces)
    snow_mesh = bpy.data.meshes.new("BoulderSnowMesh")
    snow_bm.to_mesh(snow_mesh)
    snow_bm.free()
    snow_obj = bpy.data.objects.new("BoulderSnow", snow_mesh)
    snow_obj.location = rock.location
    bpy.context.collection.objects.link(snow_obj)
    snow_obj.data.materials.append(m_snow)
    smooth_obj(snow_obj)

    export_glb("boulder_rock.glb")


def build_weapon_ak12():
    """High-detail sculpted tactical AK-12 rifle joined into ONE clean multi-material mesh."""
    clear_scene()
    m_steel = make_pbr_mat("AKSteel", (0.14, 0.15, 0.17), metallic=0.90, roughness=0.28, coat=0.2)
    m_poly = make_pbr_mat("AKPolymer", (0.09, 0.095, 0.11), metallic=0.06, roughness=0.68)
    m_gold = make_pbr_mat("AKPrestige", (0.86, 0.64, 0.20), metallic=0.92, roughness=0.20, coat=0.45)
    m_lens = make_pbr_mat("AKOpticLens", (0.14, 0.60, 0.92), metallic=0.65, roughness=0.08, coat=1.0)
    m_reticle = make_pbr_mat("AKAccent", (1.0, 0.28, 0.18), metallic=0.1, roughness=0.3, emission_srgb=(1.0, 0.28, 0.18), emission_strength=2.2)

    parts = []
    add_box("Receiver", (0.0, 0.10, 0.015), (0.048, 0.34, 0.068), m_steel, levels=0, bevel=0.008, bucket=parts)
    add_box("DustCover", (0.0, 0.09, 0.048), (0.044, 0.30, 0.026), m_gold, levels=1, bevel=0.004, bucket=parts)
    add_box("RailBase", (0.0, 0.15, 0.064), (0.026, 0.44, 0.010), m_steel, levels=0, bevel=0.002, bucket=parts)
    for ri in range(14):
        ry = -0.04 + ri * 0.028
        add_box(f"RailTooth_{ri}", (0.0, ry, 0.071), (0.030, 0.012, 0.008), m_steel, levels=0, bevel=0.001, bucket=parts)
    add_box("Handguard", (0.0, 0.37, 0.018), (0.052, 0.24, 0.062), m_poly, levels=0, bevel=0.010, bucket=parts)
    add_cyl("Barrel", (0.0, 0.59, 0.022), 0.011, 0.30, 14, m_steel, rotation=(math.pi / 2, 0, 0), bucket=parts)
    add_cyl("GasTube", (0.0, 0.42, 0.048), 0.011, 0.24, 12, m_steel, rotation=(math.pi / 2, 0, 0), bucket=parts)
    add_box("GasBlock", (0.0, 0.51, 0.036), (0.028, 0.048, 0.048), m_steel, levels=0, bevel=0.004, bucket=parts)
    add_cyl("MuzzleBrake", (0.0, 0.75, 0.022), 0.017, 0.072, 14, m_steel, rotation=(math.pi / 2, 0, 0), bucket=parts)
    add_box("PistolGrip", (0.0, -0.02, -0.062), (0.034, 0.056, 0.125), m_poly, levels=1, bevel=0.006, rotation=(-0.28, 0, 0), bucket=parts)
    add_box("TriggerGuard", (0.0, 0.05, -0.036), (0.016, 0.082, 0.032), m_steel, levels=0, bevel=0.004, bucket=parts)
    add_box("BufferTube", (0.0, -0.15, 0.020), (0.028, 0.18, 0.028), m_steel, levels=0, bevel=0.006, bucket=parts)
    add_box("StockBody", (0.0, -0.24, 0.012), (0.038, 0.18, 0.098), m_poly, levels=0, bevel=0.010, bucket=parts)
    add_box("RecoilPad", (0.0, -0.335, 0.008), (0.040, 0.026, 0.112), m_poly, levels=0, bevel=0.008, bucket=parts)

    mag_bm = bmesh.new()
    steps = 6
    rings_m = []
    for s in range(steps + 1):
        t = s / steps
        y = 0.20 + 0.065 * t * t
        z = -0.015 - 0.175 * t
        w = 0.016
        d = 0.032
        rings_m.append([
            mag_bm.verts.new((-w, y - d, z)),
            mag_bm.verts.new((w, y - d, z)),
            mag_bm.verts.new((w, y + d, z)),
            mag_bm.verts.new((-w, y + d, z)),
        ])
    for s in range(steps):
        for i in range(4):
            inext = (i + 1) % 4
            mag_bm.faces.new((rings_m[s][i], rings_m[s][inext], rings_m[s + 1][inext], rings_m[s + 1][i]))
    mag_bm.faces.new(list(reversed(rings_m[0])))
    mag_bm.faces.new(rings_m[-1])
    bmesh.ops.recalc_face_normals(mag_bm, faces=mag_bm.faces)
    mag_mesh = bpy.data.meshes.new("AKMagMesh")
    mag_bm.to_mesh(mag_mesh)
    mag_bm.free()
    mag_obj = bpy.data.objects.new("Magazine", mag_mesh)
    bpy.context.collection.objects.link(mag_obj)
    mag_obj.data.materials.append(m_poly)
    smooth_obj(mag_obj)
    parts.append(mag_obj)

    add_box("ChargingHandle", (0.032, 0.18, 0.025), (0.028, 0.018, 0.016), m_steel, levels=0, bevel=0.003, bucket=parts)
    add_box("AccentStripe", (0.025, 0.10, 0.018), (0.004, 0.18, 0.009), m_reticle, levels=0, bevel=0.001, bucket=parts)
    add_box("OpticMount", (0.0, 0.08, 0.082), (0.028, 0.085, 0.024), m_steel, levels=0, bevel=0.004, bucket=parts)
    add_cyl("OpticBody", (0.0, 0.08, 0.112), 0.022, 0.135, 14, m_steel, rotation=(math.pi / 2, 0, 0), bucket=parts)
    add_cyl("OpticBell", (0.0, 0.145, 0.112), 0.027, 0.038, 14, m_steel, rotation=(math.pi / 2, 0, 0), bucket=parts)
    add_cyl("OpticLens", (0.0, 0.162, 0.112), 0.023, 0.008, 14, m_lens, rotation=(math.pi / 2, 0, 0), bucket=parts)
    add_cyl("OpticFiber", (0.0, 0.085, 0.137), 0.004, 0.075, 8, m_reticle, rotation=(math.pi / 2, 0, 0), bucket=parts)

    join_group(parts, "Weapon_AK12", (0.0, 0.15, 0.02))
    export_glb("weapon_ak12.glb")


def build_weapon_r4c():
    """
    High-detail AR-15 / R4-C tactical carbine (origin at pistol grip, pointing Blender +Y => glTF -Z!).
    Exports 2 named meshes so reload magazine drop animates cleanly in 1st-person:
      - R4C_Body (receiver, M-LOK rail, barrel, flash hider, grip, SOPMOD stock, EOTech holo, PEQ-15)
      - R4C_Mag  (ribbed 30-rd polymer magazine)
    """
    clear_scene()
    m_rec = make_pbr_mat("R4CReceiver", (0.14, 0.15, 0.175), metallic=0.88, roughness=0.29, coat=0.22)
    m_steel = make_pbr_mat("R4CSteel", (0.19, 0.20, 0.22), metallic=0.94, roughness=0.24)
    m_poly = make_pbr_mat("R4CPolymer", (0.085, 0.09, 0.105), metallic=0.05, roughness=0.70)
    m_tan = make_pbr_mat("R4CTan", (0.34, 0.30, 0.24), metallic=0.06, roughness=0.66)
    m_lens = make_pbr_mat("R4CLens", (0.28, 0.68, 0.96), metallic=0.04, roughness=0.05, coat=0.4)
    bsdf_lens = m_lens.node_tree.nodes.get("Principled BSDF")
    if bsdf_lens and "Alpha" in bsdf_lens.inputs:
        bsdf_lens.inputs["Alpha"].default_value = 0.12
    if hasattr(m_lens, "blend_method"):
        m_lens.blend_method = "BLEND"
    m_reticle = make_pbr_mat("R4CReticle", (1.0, 0.22, 0.14), metallic=0.0, roughness=0.2, emission_srgb=(1.0, 0.22, 0.14), emission_strength=3.2)
    m_accent = make_pbr_mat("R4CAccent", (0.18, 0.58, 0.96), metallic=0.45, roughness=0.28, emission_srgb=(0.18, 0.58, 0.96), emission_strength=1.5)

    body = []
    # Lower & upper chamfered AR-15 receiver + brass deflector + forward assist
    add_box("LowerRec", (0.0, 0.085, 0.004), (0.038, 0.22, 0.048), m_rec, levels=0, bevel=0.005, bucket=body)
    add_box("UpperRec", (0.0, 0.085, 0.036), (0.042, 0.23, 0.040), m_rec, levels=0, bevel=0.006, bucket=body)
    add_box("Magwell", (0.0, 0.165, -0.024), (0.036, 0.072, 0.046), m_rec, levels=0, bevel=0.004, bucket=body)
    add_box("BrassDefl", (0.027, 0.045, 0.036), (0.018, 0.036, 0.024), m_rec, levels=0, bevel=0.004, bucket=body)
    add_box("EjectPort", (0.022, 0.105, 0.036), (0.006, 0.082, 0.022), m_poly, levels=0, bevel=0.001, bucket=body)
    add_box("ChargingHandle", (0.0, -0.035, 0.052), (0.046, 0.028, 0.014), m_steel, levels=0, bevel=0.003, bucket=body)
    add_box("BlueStripe", (0.022, 0.085, 0.022), (0.003, 0.13, 0.006), m_accent, levels=0, bevel=0.001, bucket=body)
    add_box("BlueStripeL", (-0.022, 0.085, 0.022), (0.003, 0.13, 0.006), m_accent, levels=0, bevel=0.001, bucket=body)

    # Free-float M-LOK handguard with octagonal bevel + full slotted top Picatinny rail
    add_box("Handguard", (0.0, 0.31, 0.032), (0.046, 0.24, 0.050), m_poly, levels=0, bevel=0.010, bucket=body)
    add_box("RailSpine", (0.0, 0.20, 0.060), (0.024, 0.44, 0.010), m_steel, levels=0, bevel=0.002, bucket=body)
    for ri in range(15):
        ry = -0.01 + ri * 0.028
        add_box(f"RailT_{ri}", (0.0, ry, 0.067), (0.027, 0.011, 0.007), m_steel, levels=0, bevel=0.001, bucket=body)

    # Gas block, turned barrel & 3-prong tactical flash hider
    add_box("GasBlock", (0.0, 0.44, 0.038), (0.024, 0.038, 0.042), m_steel, levels=0, bevel=0.004, bucket=body)
    add_cyl("Barrel", (0.0, 0.515, 0.034), 0.010, 0.20, 14, m_steel, rotation=(math.pi / 2, 0, 0), bucket=body)
    add_cyl("FlashHider", (0.0, 0.625, 0.034), 0.014, 0.058, 12, m_steel, rotation=(math.pi / 2, 0, 0), bucket=body)

    # PEQ-15 laser illuminator box mounted on right front rail
    add_box("PEQ15", (0.032, 0.37, 0.046), (0.030, 0.072, 0.024), m_tan, levels=0, bevel=0.004, bucket=body)
    # Angled foregrip under handguard
    add_box("AngledGrip", (0.0, 0.28, -0.010), (0.028, 0.088, 0.038), m_poly, levels=0, bevel=0.006, rotation=(-0.35, 0, 0), bucket=body)

    # Pistol grip, trigger guard & trigger
    add_box("PistolGrip", (0.0, -0.012, -0.058), (0.031, 0.050, 0.115), m_poly, levels=1, bevel=0.006, rotation=(-0.30, 0, 0), bucket=body)
    add_box("TriggerGuard", (0.0, 0.052, -0.028), (0.016, 0.068, 0.024), m_rec, levels=0, bevel=0.003, bucket=body)

    # Buffer tube + collapsible SOPMOD buttstock with cheek rest + rubber pad
    add_cyl("BufferTube", (0.0, -0.135, 0.032), 0.016, 0.19, 12, m_rec, rotation=(math.pi / 2, 0, 0), bucket=body)
    add_box("StockMain", (0.0, -0.195, 0.016), (0.038, 0.16, 0.088), m_poly, levels=0, bevel=0.010, bucket=body)
    add_box("CheekWeld", (0.0, -0.19, 0.042), (0.052, 0.145, 0.032), m_poly, levels=0, bevel=0.010, bucket=body)
    add_box("RecoilPad", (0.0, -0.280, 0.012), (0.040, 0.020, 0.105), m_poly, levels=0, bevel=0.006, bucket=body)

    # Sleek wide-window EOTech Holographic Sight with thin hood, clear glass & crisp red dot
    add_box("HoloBase", (0.0, 0.095, 0.075), (0.044, 0.095, 0.018), m_rec, levels=0, bevel=0.003, bucket=body)
    add_box("HoloLeft", (-0.023, 0.088, 0.106), (0.0055, 0.052, 0.048), m_poly, levels=0, bevel=0.0015, bucket=body)
    add_box("HoloRight", (0.023, 0.088, 0.106), (0.0055, 0.052, 0.048), m_poly, levels=0, bevel=0.0015, bucket=body)
    add_box("HoloTop", (0.0, 0.088, 0.130), (0.052, 0.052, 0.0055), m_poly, levels=0, bevel=0.0015, bucket=body)
    add_box("HoloGlass", (0.0, 0.088, 0.106), (0.040, 0.002, 0.042), m_lens, levels=0, bevel=0.0, bucket=body)
    add_sphere("HoloDot", (0.0, 0.088, 0.106), (0.0017, 0.0017, 0.0017), m_reticle, 8, 6, bucket=body)

    join_group(body, "R4C_Body", (0.0, 0.0, 0.0))

    # Separate curved ribbed 30-rd polymer magazine (for reload animation!)
    mag_bm = bmesh.new()
    steps = 5
    rings_m = []
    for s in range(steps + 1):
        t = s / steps
        y = 0.165 + 0.032 * t * t
        z = -0.025 - 0.16 * t
        w = 0.0145
        d = 0.030
        rings_m.append([
            mag_bm.verts.new((-w, y - d, z)),
            mag_bm.verts.new((w, y - d, z)),
            mag_bm.verts.new((w, y + d, z)),
            mag_bm.verts.new((-w, y + d, z)),
        ])
    for s in range(steps):
        for i in range(4):
            inext = (i + 1) % 4
            mag_bm.faces.new((rings_m[s][i], rings_m[s][inext], rings_m[s + 1][inext], rings_m[s + 1][i]))
    mag_bm.faces.new(list(reversed(rings_m[0])))
    mag_bm.faces.new(rings_m[-1])
    bmesh.ops.recalc_face_normals(mag_bm, faces=mag_bm.faces)
    mag_mesh = bpy.data.meshes.new("R4C_Mag_Mesh")
    mag_bm.to_mesh(mag_mesh)
    mag_bm.free()
    mag_obj = bpy.data.objects.new("R4C_Mag", mag_mesh)
    bpy.context.collection.objects.link(mag_obj)
    mag_obj.data.materials.append(m_poly)
    smooth_obj(mag_obj)

    export_glb("weapon_r4c.glb")


def build_vehicle_bearcat():
    """
    Sculpted armored SWAT BearCat MRAP truck (~4.9 m long × 2.25 m wide × 2.28 m tall).
    Origin at ground center (0,0,0), facing Blender +Y => glTF -Z.
    Joined into 1 clean multi-material mesh.
    """
    clear_scene()
    m_armor = make_pbr_mat("BearArmor", (0.11, 0.135, 0.175), metallic=0.58, roughness=0.38, coat=0.45)
    m_trim = make_pbr_mat("BearTrim", (0.07, 0.078, 0.092), metallic=0.42, roughness=0.52)
    m_rubber = make_pbr_mat("BearTire", (0.055, 0.058, 0.062), metallic=0.04, roughness=0.90)
    m_rim = make_pbr_mat("BearRim", (0.24, 0.26, 0.30), metallic=0.88, roughness=0.30)
    m_glass = make_pbr_mat("BearGlass", (0.08, 0.16, 0.24), metallic=0.72, roughness=0.08, coat=1.0)
    m_headlight = make_pbr_mat("BearHeadlight", (1.0, 0.96, 0.84), metallic=0.0, roughness=0.1, emission_srgb=(1.0, 0.96, 0.84), emission_strength=3.0)
    m_red = make_pbr_mat("BearRed", (1.0, 0.16, 0.12), metallic=0.0, roughness=0.15, emission_srgb=(1.0, 0.16, 0.12), emission_strength=2.8)
    m_blue = make_pbr_mat("BearBlue", (0.14, 0.56, 1.0), metallic=0.0, roughness=0.15, emission_srgb=(0.14, 0.56, 1.0), emission_strength=2.8)

    parts = []
    # Main armored chassis & angled hull
    add_box("Underbody", (0.0, -0.05, 0.58), (1.92, 4.45, 0.32), m_trim, levels=0, bevel=0.04, bucket=parts)
    add_box("CabinLower", (0.0, -0.25, 1.05), (2.12, 3.65, 0.72), m_armor, levels=0, bevel=0.07, bucket=parts)
    add_box("CabinUpper", (0.0, -0.45, 1.72), (1.98, 2.95, 0.76), m_armor, levels=0, bevel=0.09, bucket=parts)
    add_box("HoodSlope", (0.0, 1.62, 1.08), (1.88, 1.38, 0.58), m_armor, levels=0, bevel=0.08, rotation=(0.12, 0, 0), bucket=parts)
    # Armored front push-bumper & bullbar
    add_box("FrontBumper", (0.0, 2.38, 0.68), (2.06, 0.28, 0.36), m_trim, levels=0, bevel=0.04, bucket=parts)
    add_box("BullBarTop", (0.0, 2.48, 1.08), (1.36, 0.08, 0.09), m_trim, levels=0, bevel=0.02, bucket=parts)
    for bx in (-0.52, 0.52):
        add_box(f"BullPost_{bx}", (bx, 2.46, 0.90), (0.09, 0.12, 0.44), m_trim, levels=0, bevel=0.02, bucket=parts)
    # Louvered front grille & recessed headlights
    add_box("Grille", (0.0, 2.30, 1.08), (1.16, 0.06, 0.34), m_trim, levels=0, bevel=0.01, bucket=parts)
    for hx in (-0.74, 0.74):
        add_box(f"Headlight_{hx}", (hx, 2.30, 1.08), (0.28, 0.06, 0.14), m_headlight, levels=0, bevel=0.02, bucket=parts)
    # Steep armored windshield & side armored windows
    add_box("Windshield", (0.0, 1.08, 1.68), (1.68, 0.08, 0.52), m_glass, levels=0, bevel=0.02, rotation=(-0.38, 0, 0), bucket=parts)
    for sx in (-1.01, 1.01):
        add_box(f"SideWinF_{sx}", (sx, 0.48, 1.68), (0.06, 0.78, 0.38), m_glass, levels=0, bevel=0.01, bucket=parts)
        add_box(f"SideWinR_{sx}", (sx, -0.78, 1.68), (0.06, 1.24, 0.34), m_glass, levels=0, bevel=0.01, bucket=parts)
        # Running board steps & fender flares
        add_box(f"RunBoard_{sx}", (sx * 1.05, -0.10, 0.44), (0.24, 2.15, 0.07), m_trim, levels=0, bevel=0.015, bucket=parts)
        # Side mirrors
        add_box(f"Mirror_{sx}", (sx * 1.18, 0.85, 1.58), (0.14, 0.08, 0.24), m_trim, levels=0, bevel=0.02, bucket=parts)
    # Rooftop turret hatch & dual emergency strobe lightbar
    add_cyl("TurretHatch", (0.0, -0.35, 2.16), 0.44, 0.14, 14, m_trim, bucket=parts)
    add_box("LightBarBase", (0.0, 0.78, 2.15), (1.28, 0.22, 0.07), m_trim, levels=0, bevel=0.01, bucket=parts)
    add_box("LightRed", (-0.36, 0.78, 2.21), (0.48, 0.18, 0.09), m_red, levels=0, bevel=0.02, bucket=parts)
    add_box("LightBlue", (0.36, 0.78, 2.21), (0.48, 0.18, 0.09), m_blue, levels=0, bevel=0.02, bucket=parts)
    # Rear bumper & taillights
    add_box("RearBumper", (0.0, -2.28, 0.64), (2.06, 0.28, 0.30), m_trim, levels=0, bevel=0.04, bucket=parts)
    for tx in (-0.82, 0.82):
        add_box(f"TailLight_{tx}", (tx, -2.14, 1.05), (0.18, 0.06, 0.30), m_red, levels=0, bevel=0.02, bucket=parts)
    # 4 heavy off-road wheels with rims & hubcaps
    for wx in (-1.06, 1.06):
        for wy in (1.42, -1.32):
            add_cyl(f"Tire_{wx}_{wy}", (wx, wy, 0.48), 0.48, 0.34, 16, m_rubber, rotation=(0, math.pi / 2, 0), bucket=parts)
            add_cyl(f"Rim_{wx}_{wy}", (wx * 1.04, wy, 0.48), 0.27, 0.30, 12, m_rim, rotation=(0, math.pi / 2, 0), bucket=parts)
            add_cyl(f"Hub_{wx}_{wy}", (wx * 1.08, wy, 0.48), 0.11, 0.26, 8, m_trim, rotation=(0, math.pi / 2, 0), bucket=parts)

    join_group(parts, "Vehicle_BearCat", (0.0, 0.0, 0.0))
    export_glb("vehicle_bearcat.glb")


def build_tactical_crate():
    """Normalized 1×1×1 m sculpted military Pelican supply crate (origin at ground center)."""
    clear_scene()
    m_case = make_pbr_mat("CrateShell", (0.20, 0.24, 0.18), metallic=0.08, roughness=0.68)
    m_bump = make_pbr_mat("CrateBumper", (0.08, 0.085, 0.092), metallic=0.14, roughness=0.78)
    m_latch = make_pbr_mat("CrateSteel", (0.34, 0.36, 0.40), metallic=0.88, roughness=0.30)
    m_stencil = make_pbr_mat("CrateHazard", (0.82, 0.62, 0.16), metallic=0.05, roughness=0.62)

    parts = []
    # Main body + lid lip
    add_box("Body", (0.0, 0.0, 0.44), (0.94, 0.94, 0.86), m_case, levels=0, bevel=0.04, bucket=parts)
    add_box("Lid", (0.0, 0.0, 0.91), (0.99, 0.99, 0.17), m_case, levels=0, bevel=0.035, bucket=parts)
    # Structural reinforcement ribs
    for rx in (-0.30, 0.0, 0.30):
        add_box(f"RibTop_{rx}", (rx, 0.0, 0.995), (0.07, 0.86, 0.035), m_case, levels=0, bevel=0.008, bucket=parts)
        add_box(f"RibFront_{rx}", (rx, 0.475, 0.44), (0.07, 0.035, 0.72), m_case, levels=0, bevel=0.008, bucket=parts)
        add_box(f"RibBack_{rx}", (rx, -0.475, 0.44), (0.07, 0.035, 0.72), m_case, levels=0, bevel=0.008, bucket=parts)
    # Corner rubber bumpers
    for cx in (-0.45, 0.45):
        for cy in (-0.45, 0.45):
            add_box(f"Corner_{cx}_{cy}", (cx, cy, 0.48), (0.12, 0.12, 0.96), m_bump, levels=0, bevel=0.02, bucket=parts)
    # Steel clasp latches & carry handles
    for lx in (-0.24, 0.24):
        for ly in (-0.49, 0.49):
            add_box(f"Latch_{lx}_{ly}", (lx, ly, 0.82), (0.08, 0.045, 0.16), m_latch, levels=0, bevel=0.008, bucket=parts)
    for sx in (-0.49, 0.49):
        add_box(f"Handle_{sx}", (sx, 0.0, 0.56), (0.05, 0.26, 0.07), m_latch, levels=0, bevel=0.012, bucket=parts)
    # Hazard stencil accent plate
    add_box("StencilF", (0.0, 0.485, 0.62), (0.34, 0.02, 0.10), m_stencil, levels=0, bevel=0.004, bucket=parts)
    add_box("StencilB", (0.0, -0.485, 0.62), (0.34, 0.02, 0.10), m_stencil, levels=0, bevel=0.004, bucket=parts)

    join_group(parts, "TacticalCrate", (0.0, 0.0, 0.0))
    export_glb("tactical_crate.glb")


if __name__ == "__main__":
    build_operator_core()
    build_pine_tree()
    build_boulder_rock()
    build_weapon_ak12()
    build_weapon_r4c()
    build_vehicle_bearcat()
    build_tactical_crate()
