"""
Generate clean, locally bundled CC0 / MIT glTF 2.0 binary (.glb) assets
for CityShield AI's Three.js CustomLayerInterface:
- 8 3D Vegetation assets (trees, palm, bushes, shrubs, canopy, grass patch)
- 9 3D Vehicle + Visible Interior + Seated Humanoid Driver assemblies
  (hatchback, sedan, suv, van, delivery, bus, motorcycle, scooter, emergency)

Run from workspace root:
    backend\\.venv\\Scripts\\python.exe scripts/generate_glb_assets.py
"""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path
from typing import Any

OUT_DIR = Path(__file__).resolve().parents[1] / "frontend" / "public" / "assets" / "models"


def _make_box_data(
    cx: float,
    cy: float,
    cz: float,
    sx: float,
    sy: float,
    sz: float,
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]], list[int]]:
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    # 6 faces x 4 vertices = 24 vertices for sharp shading
    faces = [
        # +X front
        ((+1, 0, 0), [(cx + hx, cy - hy, cz - hz), (cx + hx, cy + hy, cz - hz), (cx + hx, cy + hy, cz + hz), (cx + hx, cy - hy, cz + hz)]),
        # -X back
        ((-1, 0, 0), [(cx - hx, cy + hy, cz - hz), (cx - hx, cy - hy, cz - hz), (cx - hx, cy - hy, cz + hz), (cx - hx, cy + hy, cz + hz)]),
        # +Y left
        ((0, +1, 0), [(cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz + hz), (cx + hx, cy + hy, cz + hz)]),
        # -Y right
        ((0, -1, 0), [(cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz + hz), (cx - hx, cy - hy, cz + hz)]),
        # +Z top
        ((0, 0, +1), [(cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz), (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz)]),
        # -Z bottom
        ((0, 0, -1), [(cx - hx, cy + hy, cz - hz), (cx + hx, cy + hy, cz - hz), (cx + hx, cy - hy, cz - hz), (cx - hx, cy - hy, cz - hz)]),
    ]
    positions: list[tuple[float, float, float]] = []
    normals: list[tuple[float, float, float]] = []
    indices: list[int] = []
    for norm, verts in faces:
        base = len(positions)
        positions.extend(verts)
        normals.extend([norm] * 4)
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return positions, normals, indices


def _make_prism_data(
    cx: float,
    cy: float,
    cz: float,
    r_bottom: float,
    r_top: float,
    height: float,
    segments: int = 8,
    tilt_x: float = 0.0,
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]], list[int]]:
    positions: list[tuple[float, float, float]] = []
    normals: list[tuple[float, float, float]] = []
    indices: list[int] = []
    z0 = cz - height * 0.5
    z1 = cz + height * 0.5

    for i in range(segments):
        a0 = 2.0 * math.pi * i / segments
        a1 = 2.0 * math.pi * ((i + 1) % segments) / segments
        ca0, sa0 = math.cos(a0), math.sin(a0)
        ca1, sa1 = math.cos(a1), math.sin(a1)
        b0 = (cx + r_bottom * ca0, cy + r_bottom * sa0, z0)
        b1 = (cx + r_bottom * ca1, cy + r_bottom * sa1, z0)
        t1 = (cx + tilt_x + r_top * ca1, cy + r_top * sa1, z1)
        t0 = (cx + tilt_x + r_top * ca0, cy + r_top * sa0, z1)
        amid = 2.0 * math.pi * (i + 0.5) / segments
        norm = (math.cos(amid), math.sin(amid), 0.25 if r_top < r_bottom else 0.0)
        nlen = math.sqrt(norm[0] ** 2 + norm[1] ** 2 + norm[2] ** 2) or 1.0
        n = (norm[0] / nlen, norm[1] / nlen, norm[2] / nlen)
        base = len(positions)
        positions.extend([b0, b1, t1, t0])
        normals.extend([n] * 4)
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    # Top cap
    base = len(positions)
    center_top = (cx + tilt_x, cy, z1)
    positions.append(center_top)
    normals.append((0.0, 0.0, 1.0))
    for i in range(segments):
        a = 2.0 * math.pi * i / segments
        positions.append((cx + tilt_x + r_top * math.cos(a), cy + r_top * math.sin(a), z1))
        normals.append((0.0, 0.0, 1.0))
    for i in range(segments):
        nxt = (i + 1) % segments
        indices.extend([base, base + 1 + i, base + 1 + nxt])

    return positions, normals, indices


def _make_sphere_data(
    cx: float,
    cy: float,
    cz: float,
    rx: float,
    ry: float,
    rz: float,
    stacks: int = 5,
    slices: int = 8,
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]], list[int]]:
    positions: list[tuple[float, float, float]] = []
    normals: list[tuple[float, float, float]] = []
    indices: list[int] = []
    for st in range(stacks + 1):
        phi = math.pi * st / stacks - math.pi / 2.0
        cphi, sphi = math.cos(phi), math.sin(phi)
        for sl in range(slices + 1):
            theta = 2.0 * math.pi * sl / slices
            cth, sth = math.cos(theta), math.sin(theta)
            nx, ny, nz = cphi * cth, cphi * sth, sphi
            positions.append((cx + rx * nx, cy + ry * ny, cz + rz * nz))
            normals.append((nx, ny, nz))
    stride = slices + 1
    for st in range(stacks):
        for sl in range(slices):
            a = st * stride + sl
            b = a + stride
            indices.extend([a, a + 1, b + 1, a, b + 1, b])
    return positions, normals, indices


def _hex_rgba(hex_str: str, alpha: float = 1.0) -> list[float]:
    h = hex_str.lstrip("#")
    return [
        round(int(h[0:2], 16) / 255.0, 4),
        round(int(h[2:4], 16) / 255.0, 4),
        round(int(h[4:6], 16) / 255.0, 4),
        alpha,
    ]


def _write_glb(
    path: Path,
    nodes_spec: list[dict[str, Any]],
) -> None:
    """
    Build a standards-compliant glTF 2.0 binary (.glb) with distinct named nodes,
    multiple PBR materials (including BLEND translucent glass), and padded chunks.
    Each node item: {'name': str, 'parts': [(pos, norm, idx, mat_idx), ...]}
    """
    materials: list[dict[str, Any]] = []
    mat_lookup: dict[tuple[str, float, float, float], int] = {}

    def get_mat(hex_color: str, alpha: float = 1.0, rough: float = 0.7, metal: float = 0.1) -> int:
        key = (hex_color, alpha, rough, metal)
        if key in mat_lookup:
            return mat_lookup[key]
        idx = len(materials)
        mat: dict[str, Any] = {
            "name": f"mat_{hex_color.lstrip('#')}_{idx}",
            "pbrMetallicRoughness": {
                "baseColorFactor": _hex_rgba(hex_color, alpha),
                "roughnessFactor": rough,
                "metallicFactor": metal,
            },
            "doubleSided": alpha < 1.0,
        }
        if alpha < 1.0:
            mat["alphaMode"] = "BLEND"
        materials.append(mat)
        mat_lookup[key] = idx
        return idx

    bin_chunks = bytearray()
    buffer_views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    meshes: list[dict[str, Any]] = []
    nodes: list[dict[str, Any]] = []
    root_children: list[int] = []

    def append_bytes(raw: bytes, target: int) -> int:
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(raw)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(raw),
                "target": target,
            }
        )
        return bv_idx

    for node_spec in nodes_spec:
        primitives: list[dict[str, Any]] = []
        for pos, norm, idx, mat_def in node_spec["parts"]:
            mat_idx = get_mat(*mat_def)
            pos_bytes = b"".join(struct.pack("<3f", *p) for p in pos)
            norm_bytes = b"".join(struct.pack("<3f", *n) for n in norm)
            idx_bytes = b"".join(struct.pack("<I", i) for i in idx)

            bv_pos = append_bytes(pos_bytes, 34962)
            bv_norm = append_bytes(norm_bytes, 34962)
            bv_idx = append_bytes(idx_bytes, 34963)

            xs = [p[0] for p in pos]
            ys = [p[1] for p in pos]
            zs = [p[2] for p in pos]

            acc_pos = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_pos,
                    "componentType": 5126,
                    "count": len(pos),
                    "type": "VEC3",
                    "min": [min(xs), min(ys), min(zs)],
                    "max": [max(xs), max(ys), max(zs)],
                }
            )
            acc_norm = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_norm,
                    "componentType": 5126,
                    "count": len(norm),
                    "type": "VEC3",
                }
            )
            acc_idx = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_idx,
                    "componentType": 5125,
                    "count": len(idx),
                    "type": "SCALAR",
                }
            )
            primitives.append(
                {
                    "attributes": {"POSITION": acc_pos, "NORMAL": acc_norm},
                    "indices": acc_idx,
                    "material": mat_idx,
                }
            )

        mesh_idx = len(meshes)
        meshes.append({"name": node_spec["name"], "primitives": primitives})
        node_idx = len(nodes)
        nodes.append({"name": node_spec["name"], "mesh": mesh_idx})
        root_children.append(node_idx)

    root_idx = len(nodes)
    nodes.append({"name": "root", "children": root_children})

    while len(bin_chunks) % 4 != 0:
        bin_chunks.append(0)

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "CityShield AI CC0 Procedural glTF 2.0 Asset Builder",
            "copyright": "CC0-1.0 CityShield AI",
        },
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    header = struct.pack("<3I", 0x46546C67, 2, total_length)
    json_chunk_hdr = struct.pack("<2I", len(json_bytes), 0x4E4F534A)
    bin_chunk_hdr = struct.pack("<2I", len(bin_chunks), 0x004E4942)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + json_chunk_hdr + json_bytes + bin_chunk_hdr + bytes(bin_chunks))


def generate_vegetation_assets() -> None:
    bark = ("#6E5544", 1.0, 0.9, 0.05)
    dark_bark = ("#5A4435", 1.0, 0.92, 0.05)
    evergreen = ("#1F6D56", 1.0, 0.82, 0.04)
    jade_leaf = ("#2D8A6B", 1.0, 0.80, 0.04)
    bright_leaf = ("#4B8E55", 1.0, 0.80, 0.04)
    meadow_grass = ("#5FA360", 1.0, 0.88, 0.02)

    # Small / Medium / Large broadleaf trees
    for fname, trunk_h, trunk_r, crown_r, cmat in [
        ("tree_small.glb", 2.0, 0.25, 1.8, jade_leaf),
        ("tree_medium.glb", 3.0, 0.38, 2.7, evergreen),
        ("tree_large.glb", 4.2, 0.52, 3.8, bright_leaf),
    ]:
        t = _make_prism_data(0, 0, trunk_h * 0.5, trunk_r * 1.3, trunk_r, trunk_h, 7)
        c1 = _make_sphere_data(0, 0, trunk_h + crown_r * 0.45, crown_r, crown_r, crown_r * 0.88, 5, 8)
        c2 = _make_sphere_data(crown_r * 0.35, -crown_r * 0.25, trunk_h + crown_r * 0.2, crown_r * 0.65, crown_r * 0.65, crown_r * 0.6, 4, 7)
        _write_glb(
            OUT_DIR / fname,
            [
                {"name": "trunk", "parts": [(*t, bark)]},
                {"name": "foliage_crown", "parts": [(*c1, cmat), (*c2, jade_leaf)]},
            ],
        )

    # Palm tree with arched frond cluster
    palm_trunk = _make_prism_data(0, 0, 2.7, 0.34, 0.2, 5.4, 7, tilt_x=0.35)
    palm_fronds = [(*palm_trunk, dark_bark)]
    frond_parts = []
    for k in range(6):
        ang = 2.0 * math.pi * k / 6.0
        fx, fy = 1.45 * math.cos(ang), 1.45 * math.sin(ang)
        frond = _make_box_data(0.35 + fx * 0.65, fy * 0.65, 5.45, 2.1, 0.52, 0.14)
        frond_parts.append((*frond, bright_leaf))
    _write_glb(
        OUT_DIR / "tree_palm.glb",
        [
            {"name": "palm_trunk", "parts": palm_fronds},
            {"name": "palm_fronds", "parts": frond_parts},
        ],
    )

    # Bush & Shrub Cluster & Forest Canopy & Grass Patch
    b1 = _make_sphere_data(0, 0, 0.65, 0.95, 0.9, 0.72, 4, 7)
    _write_glb(OUT_DIR / "bush.glb", [{"name": "bush", "parts": [(*b1, jade_leaf)]}])

    s1 = _make_sphere_data(-0.7, 0.2, 0.55, 0.8, 0.75, 0.6, 4, 7)
    s2 = _make_sphere_data(0.65, -0.35, 0.65, 0.95, 0.85, 0.72, 4, 7)
    s3 = _make_sphere_data(0.0, 0.6, 0.45, 0.7, 0.7, 0.52, 4, 7)
    _write_glb(
        OUT_DIR / "shrub_cluster.glb",
        [{"name": "shrub_cluster", "parts": [(*s1, evergreen), (*s2, bright_leaf), (*s3, jade_leaf)]}],
    )

    fc_t = _make_prism_data(0, 0, 2.5, 0.6, 0.45, 5.0, 7)
    fc_c1 = _make_sphere_data(0, 0, 6.2, 4.6, 4.4, 2.6, 5, 9)
    fc_c2 = _make_sphere_data(-1.8, 1.4, 5.5, 3.0, 2.9, 2.0, 4, 8)
    _write_glb(
        OUT_DIR / "forest_canopy.glb",
        [
            {"name": "canopy_trunk", "parts": [(*fc_t, dark_bark)]},
            {"name": "forest_canopy", "parts": [(*fc_c1, evergreen), (*fc_c2, jade_leaf)]},
        ],
    )

    gp1 = _make_prism_data(0, 0, 0.16, 1.6, 1.25, 0.32, 6)
    gp2 = _make_prism_data(0.6, 0.4, 0.22, 0.9, 0.6, 0.4, 5)
    _write_glb(
        OUT_DIR / "grass_patch.glb",
        [{"name": "grass_patch", "parts": [(*gp1, meadow_grass), (*gp2, bright_leaf)]}],
    )


def generate_vehicle_assets() -> None:
    specs = {
        "hatchback": {"len": 3.7, "wid": 1.68, "bodyH": 0.72, "cabH": 0.62, "cabLen": 2.0, "cabOff": -0.25, "color": "#16806A", "shirt": "#F2F5F2", "bike": False, "emergency": False},
        "sedan": {"len": 4.35, "wid": 1.74, "bodyH": 0.70, "cabH": 0.58, "cabLen": 2.15, "cabOff": -0.2, "color": "#3A5A53", "shirt": "#C9EA58", "bike": False, "emergency": False},
        "suv": {"len": 4.55, "wid": 1.88, "bodyH": 0.85, "cabH": 0.72, "cabLen": 2.45, "cabOff": -0.25, "color": "#183A34", "shirt": "#FAF9F5", "bike": False, "emergency": False},
        "van": {"len": 4.85, "wid": 1.90, "bodyH": 0.96, "cabH": 0.92, "cabLen": 3.3, "cabOff": -0.15, "color": "#4B6E8C", "shirt": "#C9EA58", "bike": False, "emergency": False},
        "delivery": {"len": 4.60, "wid": 1.82, "bodyH": 0.82, "cabH": 1.05, "cabLen": 1.65, "cabOff": 1.05, "color": "#C97A40", "shirt": "#FAF9F5", "bike": False, "emergency": False},
        "bus": {"len": 9.20, "wid": 2.38, "bodyH": 1.25, "cabH": 1.45, "cabLen": 8.6, "cabOff": 0.0, "color": "#183A34", "shirt": "#C9EA58", "bike": False, "emergency": False},
        "motorcycle": {"len": 1.95, "wid": 0.68, "bodyH": 0.65, "cabH": 0.3, "cabLen": 0.85, "cabOff": 0.0, "color": "#263531", "shirt": "#2E6F62", "bike": True, "emergency": False},
        "scooter": {"len": 1.78, "wid": 0.64, "bodyH": 0.60, "cabH": 0.25, "cabLen": 0.75, "cabOff": 0.0, "color": "#D69A32", "shirt": "#16806A", "bike": True, "emergency": False},
        "emergency": {"len": 4.95, "wid": 1.96, "bodyH": 0.92, "cabH": 0.98, "cabLen": 3.4, "cabOff": -0.2, "color": "#FAF9F5", "shirt": "#183A34", "bike": False, "emergency": True},
    }

    wheel_mat = ("#1F2B28", 1.0, 0.86, 0.1)
    glass_mat = ("#CBEAE2", 0.36, 0.12, 0.15)
    interior_mat = ("#2B3835", 1.0, 0.8, 0.1)
    headlight_mat = ("#FFF7CC", 1.0, 0.3, 0.0)
    skin_mat = ("#C69774", 1.0, 0.72, 0.02)
    emergency_beacon_red = ("#E24C3B", 1.0, 0.25, 0.1)

    for kind, s in specs.items():
        L, W, bH, cH, cL, cOff = s["len"], s["wid"], s["bodyH"], s["cabH"], s["cabLen"], s["cabOff"]
        body_mat = (s["color"], 1.0, 0.45, 0.25)
        shirt_mat = (s["shirt"], 1.0, 0.68, 0.05)

        body_parts = [(*_make_box_data(0, 0, bH * 0.5 + 0.24, L, W, bH), body_mat)]
        # Wheels
        wr = 0.44 if kind == "bus" else (0.28 if s["bike"] else 0.32)
        wpos = [(L * 0.34, 0), (-L * 0.34, 0)] if s["bike"] else [
            (L * 0.31, W * 0.48), (L * 0.31, -W * 0.48),
            (-L * 0.31, W * 0.48), (-L * 0.31, -W * 0.48),
        ]
        for wx, wy in wpos:
            body_parts.append((*_make_box_data(wx, wy, wr, wr * 1.8, 0.24, wr * 1.8), wheel_mat))
        body_parts.append((*_make_box_data(L * 0.5 + 0.03, 0, bH * 0.45 + 0.24, 0.12, W * 0.65, 0.16), headlight_mat))
        if s["emergency"]:
            body_parts.append((*_make_box_data(0.2, 0, bH + cH + 0.38, 0.45, 1.05, 0.22), emergency_beacon_red))

        glass_parts = []
        interior_parts = []
        wheel_parts = []
        seat_parts = []

        dx = (L * 0.36) if kind == "bus" else (cOff + (0.05 if kind == "delivery" else 0.18))
        dy = 0.0 if s["bike"] else (-0.55 if kind == "bus" else -W * 0.2)
        dz = bH + (0.22 if s["bike"] else 0.16)

        if not s["bike"]:
            # Translucent wraparound cabin glass & angled front windshield
            glass_parts.append((*_make_box_data(cOff, 0, bH + cH * 0.48 + 0.24, cL, W * 0.88, cH), glass_mat))
            # Slim painted roof slab leaving windows completely clear
            body_parts.append((*_make_box_data(cOff, 0, bH + cH + 0.25, cL * 0.92, W * 0.86, 0.08), body_mat))
            interior_parts.append((*_make_box_data(dx + 0.45, dy * 0.4, dz + 0.24, 0.32, W * 0.72, 0.22), interior_mat))
            seat_parts.append((*_make_box_data(dx - 0.22, dy, dz + 0.26, 0.12, 0.40, 0.52), interior_mat))
            wheel_parts.append((*_make_prism_data(dx + 0.30, dy, dz + 0.40, 0.17, 0.17, 0.06, 8), interior_mat))
        else:
            wheel_parts.append((*_make_box_data(dx + 0.34, dy, dz + 0.42, 0.08, 0.58, 0.08), interior_mat))

        driver_parts = [
            (*_make_box_data(dx - 0.04, dy, dz + 0.28, 0.25, 0.35, 0.44), shirt_mat),
            (*_make_sphere_data(dx + 0.02, dy, dz + 0.64, 0.15, 0.15, 0.15, 4, 7), wheel_mat if s["bike"] else skin_mat),
            (*_make_box_data(dx + 0.16, dy + 0.18, dz + 0.40, 0.36, 0.10, 0.10), shirt_mat),
            (*_make_box_data(dx + 0.16, dy - 0.18, dz + 0.40, 0.36, 0.10, 0.10), shirt_mat),
        ]

        nodes = [
            {"name": "vehicle_body", "parts": body_parts},
            {"name": "interior_dashboard", "parts": interior_parts or [(*_make_box_data(dx + 0.3, dy, dz + 0.3, 0.1, 0.2, 0.1), interior_mat)]},
            {"name": "steering_wheel", "parts": wheel_parts},
            {"name": "driver_seat", "parts": seat_parts or [(*_make_box_data(dx - 0.1, dy, dz + 0.1, 0.2, 0.2, 0.1), interior_mat)]},
            {"name": "humanoid_driver", "parts": driver_parts},
        ]
        if glass_parts:
            nodes.append({"name": "glass_windshield", "parts": glass_parts})

        _write_glb(OUT_DIR / f"vehicle_{kind}.glb", nodes)


if __name__ == "__main__":
    generate_vegetation_assets()
    generate_vehicle_assets()
    print(f"Generated {len(list(OUT_DIR.glob('*.glb')))} .glb models in {OUT_DIR}")
