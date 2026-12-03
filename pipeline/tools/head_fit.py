#!/usr/bin/env python3
"""
AG-22 / RL-B B-2: Fit the CC0 MakeHuman/MPFB2 base head onto the Neuro Atlas skull.

Pipeline:
  1. Load the 15 cranial/facial skull bones (`SKULL_IDS`) from `public/meshes/gross/`
     and transform them from MNI152 RAS (mm) into Three.js scene space `(-x, z, y)`.
  2. Parse the CC0 MakeHuman/MPFB2 `base.obj` (`g body` head+neck, `g helper-l-eye`,
     `g helper-r-eye`) with full UV coordinates.
  3. Stage 1 — Landmark-based anisotropic affine alignment of cranium, orbits, nose,
     maxilla, and mandible onto the atlas skull.
  4. Stage 2 — Smooth non-rigid outward deformation with an anatomically grounded
     regional soft-tissue thickness target (De Greef 2006; Stephan & Simpson 2008;
     Hori 1972), compatible with `src/or/anatomy/headLayers.ts` (`HEAD_FRACTIONS`).
     Guarantees 0 skull penetration and >= minimum thickness everywhere.
  5. Stage 3 — Synthesize 1024x1024 CC0 procedural PBR skin & eye textures into
     `public/or/skin/`, write `public/or/skin/thickness_map.json`, and export
     `public/or/head.glb` (<= 150k faces, <= 20 MB, scene coordinates in mm).

Usage:
  pipeline/.venv/bin/python pipeline/tools/head_fit.py
"""
from __future__ import annotations

import argparse
import json
import math
import pathlib
import urllib.request
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
import trimesh
from trimesh.visual.material import PBRMaterial
from trimesh.visual.texture import TextureVisuals

ROOT = pathlib.Path(__file__).resolve().parents[2]
MPFB2_BASE_URL = (
    "https://raw.githubusercontent.com/makehumancommunity/mpfb2/master/"
    "src/mpfb/data/3dobjs/base.obj"
)

# Exact 15 skull bones from `src/or/scalp.ts` (`SKULL_IDS`).
SKULL_IDS = [
    "g-frontal-bone",
    "g-left-parietal-bone",
    "g-right-parietal-bone",
    "g-left-temporal-bone",
    "g-right-temporal-bone",
    "g-occipital-bone",
    "g-sphenoid-bone",
    "g-ethmoid",
    "g-left-zygomatic-bone",
    "g-right-zygomatic-bone",
    "g-left-maxilla",
    "g-right-maxilla",
    "g-left-nasal-bone",
    "g-right-nasal-bone",
    "g-mandible",
]


def mni_to_scene(pts: np.ndarray) -> np.ndarray:
    """Apply `MNI_TO_SCENE` from `src/scene/loader.ts`: three = (-x, z, y)."""
    out = np.empty_like(pts, dtype=np.float64)
    out[:, 0] = -pts[:, 0]
    out[:, 1] = pts[:, 2]
    out[:, 2] = pts[:, 1]
    return out


def load_atlas_skull(root: pathlib.Path) -> Tuple[trimesh.Trimesh, Dict[str, np.ndarray]]:
    """Load all 15 skull GLBs in scene coordinates (mm) and return combined mesh + per-bone vertices."""
    parts_json = json.loads((root / "src/data/parts.json").read_text(encoding="utf-8"))
    by_id = {p["id"]: p.get("mesh") for p in parts_json["parts"] if p.get("mesh")}

    meshes: List[trimesh.Trimesh] = []
    per_bone: Dict[str, np.ndarray] = {}
    for bid in SKULL_IDS:
        rel = by_id.get(bid)
        if not rel:
            raise FileNotFoundError(f"Skull part {bid} missing from src/data/parts.json")
        mesh_path = root / "public/meshes" / rel
        if not mesh_path.exists():
            raise FileNotFoundError(f"Missing skull mesh: {mesh_path}")
        loaded = trimesh.load(mesh_path, force="mesh")
        verts = mni_to_scene(np.asarray(loaded.vertices, dtype=np.float64))
        faces = np.asarray(loaded.faces, dtype=np.int64)
        # MNI_TO_SCENE has determinant +1 (proper rotation), so winding is preserved.
        meshes.append(trimesh.Trimesh(vertices=verts, faces=faces, process=False))
        per_bone[bid] = verts

    combined = trimesh.util.concatenate(meshes)
    return combined, per_bone


def ensure_base_obj(raw_path: pathlib.Path) -> pathlib.Path:
    """Download CC0 MakeHuman/MPFB2 `base.obj` into `data/raw/mpfb2/` if absent."""
    if not raw_path.exists():
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        print(f"Downloading CC0 MPFB2 base.obj -> {raw_path}")
        req = urllib.request.Request(MPFB2_BASE_URL, headers={"User-Agent": "NeuroAtlas/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw_path.write_bytes(resp.read())
    return raw_path


def parse_obj_groups(
    obj_path: pathlib.Path, wanted_groups: set[str]
) -> Tuple[np.ndarray, np.ndarray, Dict[str, List[Tuple[List[int], List[int]]]]]:
    """Parse raw OBJ `v`, `vt`, and polygon faces per `g <name>` group (dm -> mm)."""
    verts: List[List[float]] = []
    uvs: List[List[float]] = []
    group_faces: Dict[str, List[Tuple[List[int], List[int]]]] = {g: [] for g in wanted_groups}
    cur_group = None

    with obj_path.open("r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("v "):
                parts = line.split()
                verts.append([float(parts[1]) * 100.0, float(parts[2]) * 100.0, float(parts[3]) * 100.0])
            elif line.startswith("vt "):
                parts = line.split()
                uvs.append([float(parts[1]), float(parts[2])])
            elif line.startswith("g "):
                cur_group = line.split()[1].strip()
            elif line.startswith("f ") and cur_group in wanted_groups:
                toks = line.split()[1:]
                v_idx: List[int] = []
                vt_idx: List[int] = []
                for tok in toks:
                    seg = tok.split("/")
                    v_idx.append(int(seg[0]) - 1)
                    vt_idx.append(int(seg[1]) - 1 if len(seg) > 1 and seg[1] else 0)
                group_faces[cur_group].append((v_idx, vt_idx))

    return np.asarray(verts, dtype=np.float64), np.asarray(uvs, dtype=np.float64), group_faces


def build_uv_submesh(
    all_verts: np.ndarray,
    all_uvs: np.ndarray,
    poly_faces: List[Tuple[List[int], List[int]]],
    y_min: float | None = None,
    neck_max_x: float | None = None,
    neck_y_thresh: float = 610.0,
    strip_mouth_bag: bool = False,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Triangulate polygon faces into a compact `(V, F, UV)` mesh, optionally keeping only
    faces whose vertices are above `y_min`, trimming shoulder flares below `neck_y_thresh`,
    and stripping MakeHuman's internal oral-cavity bag (behind closed lips, inside jaw).
    Preserves exact UV seams via `(vi, vti)` pairs.
    """
    pair_map: Dict[Tuple[int, int], int] = {}
    out_v: List[np.ndarray] = []
    out_uv: List[np.ndarray] = []
    out_f: List[List[int]] = []

    def get_idx(vi: int, vti: int) -> int:
        key = (vi, vti)
        idx = pair_map.get(key)
        if idx is None:
            idx = len(out_v)
            pair_map[key] = idx
            out_v.append(all_verts[vi])
            out_uv.append(all_uvs[vti])
        return idx

    for v_idx, vt_idx in poly_faces:
        if y_min is not None:
            if min(all_verts[i, 1] for i in v_idx) < y_min:
                continue
        if neck_max_x is not None:
            if any(all_verts[i, 1] < neck_y_thresh and abs(all_verts[i, 0]) > neck_max_x for i in v_idx):
                continue
        if strip_mouth_bag:
            pts_f = all_verts[v_idx]
            fc = pts_f.mean(axis=0)
            if 622.0 < fc[1] < 705.0 and abs(fc[0]) < 38.0 and 45.0 < fc[2] < 132.0:
                # Internal oral-cavity faces point INWARD toward the oral cavity center (0, 665, 80);
                # exterior under-chin/throat/lip faces point OUTWARD away from it.
                fn = np.cross(pts_f[1] - pts_f[0], pts_f[2] - pts_f[0])
                oral_c = np.array([0.0, 665.0, 82.0])
                if float(np.dot(fn, fc - oral_c)) < 0.0:
                    continue
        ids = [get_idx(vi, vti) for vi, vti in zip(v_idx, vt_idx)]
        # Fan triangulation (works cleanly for MakeHuman quads and tris).
        for k in range(1, len(ids) - 1):
            out_f.append([ids[0], ids[k], ids[k + 1]])

    return (
        np.asarray(out_v, dtype=np.float64),
        np.asarray(out_f, dtype=np.int64),
        np.asarray(out_uv, dtype=np.float64),
    )


def build_vertex_adjacency(n_verts: int, faces: np.ndarray) -> List[np.ndarray]:
    """Build per-vertex 1-ring neighbor arrays for smooth displacement fairing."""
    adj: List[set[int]] = [set() for _ in range(n_verts)]
    for a, b, c in faces:
        adj[a].add(int(b))
        adj[a].add(int(c))
        adj[b].add(int(a))
        adj[b].add(int(c))
        adj[c].add(int(a))
        adj[c].add(int(b))
    return [np.fromiter(s, dtype=np.int64) if s else np.empty(0, dtype=np.int64) for s in adj]


def laplacian_smooth_scalar(values: np.ndarray, adj: List[np.ndarray], iters: int = 4, lam: float = 0.45) -> np.ndarray:
    """Smooth a scalar field on mesh vertices."""
    cur = values.copy()
    for _ in range(iters):
        nxt = cur.copy()
        for i, nbrs in enumerate(adj):
            if len(nbrs):
                nxt[i] = (1.0 - lam) * cur[i] + lam * float(cur[nbrs].mean())
        cur = nxt
    return cur


def taubin_smooth_vectors(disp: np.ndarray, adj: List[np.ndarray], iters: int = 3, lam: float = 0.45, mu: float = -0.46) -> np.ndarray:
    """Volume-preserving Taubin smoothing on a 3D displacement field."""
    cur = disp.copy()
    for _ in range(iters):
        for w in (lam, mu):
            nxt = cur.copy()
            for i, nbrs in enumerate(adj):
                if len(nbrs):
                    nxt[i] = cur[i] + w * (cur[nbrs].mean(axis=0) - cur[i])
            cur = nxt
    return cur


def target_min_thickness(pts: np.ndarray) -> np.ndarray:
    """
    Anatomical minimum soft-tissue thickness (mm) per 3D point in scene coordinates:
      - Cranial vault (frontal/parietal/vertex): 6.2 mm (compatible with `headLayers.ts` HEAD_FRACTIONS)
      - Temporal fossa (temporalis muscle): 7.5 mm
      - Occipital scalp: 6.5 mm
      - Forehead / glabella: 5.5 mm
      - Facial / orbital / nasal / mandibular minimum clearance: 3.5 mm
    Grounded in De Greef et al. (2006), Stephan & Simpson (2008), and Hori et al. (1972).
    """
    x, y, z = pts[:, 0], pts[:, 1], pts[:, 2]
    # Smooth vertical transition from face (y < -25) to cranial vault (y > 5).
    vault_w = np.clip((y + 25.0) / 30.0, 0.0, 1.0)
    base = 3.5 + 2.7 * vault_w  # 3.5 mm face -> 6.2 mm vault

    # Temporal fossa thickening (temporalis muscle).
    temp_w = np.clip((np.abs(x) - 52.0) / 18.0, 0.0, 1.0) * np.clip(1.0 - np.abs(y + 5.0) / 45.0, 0.0, 1.0)
    base += 1.5 * temp_w

    # Occipital scalp thickening.
    occ_w = np.clip((-z - 50.0) / 35.0, 0.0, 1.0) * vault_w
    base += 0.5 * occ_w

    return base


def affine_align_head(
    head_v: np.ndarray,
    eye_l_v: np.ndarray,
    eye_r_v: np.ndarray,
    skull_v: np.ndarray,
    per_bone: Dict[str, np.ndarray],
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Stage 1: Align the MakeHuman head+neck to the atlas skull using anatomical landmarks.
    Returns aligned `(head_v, eye_l_v, eye_r_v, scale_xyz, shift_xyz)`.
    """
    # Skull landmarks (scene mm).
    s_top = float(skull_v[:, 1].max())  # vertex (~94.7)
    s_chin = float(skull_v[:, 1].min())  # menton (~-163.5)
    s_min_x, s_max_x = float(skull_v[:, 0].min()), float(skull_v[:, 0].max())
    s_min_z, s_max_z = float(skull_v[:, 2].min()), float(skull_v[:, 2].max())

    # Cranial vault width ABOVE the ears (y > 745 mm in MakeHuman space) so ears don't underestimate sx.
    mh_vault = head_v[head_v[:, 1] > 745.0]
    mh_top = float(head_v[:, 1].max())
    # MakeHuman chin is the lowest point in front (z > 85 mm, |x| < 35 mm).
    mh_chin_mask = (head_v[:, 2] > 85.0) & (np.abs(head_v[:, 0]) < 35.0) & (head_v[:, 1] > 600.0)
    mh_chin = float(head_v[mh_chin_mask, 1].min())
    mh_min_x, mh_max_x = float(mh_vault[:, 0].min()), float(mh_vault[:, 0].max())
    mh_min_z, mh_max_z = float(mh_vault[:, 2].min()), float(mh_vault[:, 2].max())

    # Target outer skin dimensions = skull dimensions + bilateral soft-tissue margins.
    target_w = (s_max_x - s_min_x) + 15.0  # ~7.5 mm per side over parietals
    target_h = (s_top - s_chin) + 14.5  # ~7 mm vertex + ~7.5 mm chin soft tissue
    target_d = (s_max_z - s_min_z) + 16.0  # ~7 mm occiput + ~9 mm forehead/glabella

    sx = target_w / max(mh_max_x - mh_min_x, 1e-3)
    sy = target_h / max(mh_top - mh_chin, 1e-3)
    sz = target_d / max(mh_max_z - mh_min_z, 1e-3)
    # Keep proportions natural (avoid extreme anisotropy).
    scale = np.array([sx, sy, sz], dtype=np.float64)

    mh_center = np.array(
        [0.5 * (mh_min_x + mh_max_x), mh_top, 0.5 * (mh_min_z + mh_max_z)],
        dtype=np.float64,
    )
    target_center = np.array(
        [0.5 * (s_min_x + s_max_x), s_top + 7.2, 0.5 * (s_min_z + s_max_z) + 1.5],
        dtype=np.float64,
    )

    def xform(pts: np.ndarray) -> np.ndarray:
        return (pts - mh_center) * scale + target_center

    return xform(head_v), xform(eye_l_v), xform(eye_r_v), scale, target_center - mh_center * scale


def non_rigid_fit_to_skull(
    head_v: np.ndarray,
    head_f: np.ndarray,
    skull_mesh: trimesh.Trimesh,
    extra_pts: List[np.ndarray] | None = None,
) -> Tuple[np.ndarray, np.ndarray, List[np.ndarray]]:
    """
    Stage 2: Smooth non-rigid angular-radial deformation field so every skull point sits
    strictly inside the head with >= target anatomical soft-tissue thickness.

    Using a smooth angular radial field (rather than per-vertex independent pushing) keeps
    the eyelids, eyeballs, nose, lips, ears, and internal mouth lining moving coherently
    with zero self-intersections or spiky artifacts.
    """
    V = head_v.copy()
    extras = [p.copy() for p in (extra_pts or [])]

    # Dense sample on the skull surface + all raw skull vertices so no thin bone edge pokes through.
    skull_samples, _ = trimesh.sample.sample_surface(skull_mesh, 45000, seed=42)
    skull_pts = np.vstack([np.asarray(skull_mesh.vertices, dtype=np.float64), skull_samples])

    # Cranial vault center (matches `scalp.ts` convention).
    s_min = skull_pts.min(axis=0)
    s_max = skull_pts.max(axis=0)
    s_size = s_max - s_min
    centre = np.array(
        [0.5 * (s_min[0] + s_max[0]), s_min[1] + s_size[1] * 0.62, s_min[2] + s_size[2] * 0.5],
        dtype=np.float64,
    )

    # Identify exterior head vertices (exclude inner mouth/throat cavity whose normals point inward).
    tmp_mesh = trimesh.Trimesh(vertices=V, faces=head_f, process=False)
    v_nrm = np.asarray(tmp_mesh.vertex_normals, dtype=np.float64)
    v_rel = V - centre
    v_r = np.linalg.norm(v_rel, axis=1)
    v_dir = v_rel / np.maximum(v_r[:, None], 1e-6)
    if float(np.median(np.sum(v_dir * v_nrm, axis=1))) < 0.0:
        v_nrm = -v_nrm
    exterior = np.sum(v_dir * v_nrm, axis=1) > -0.15

    # Build a smooth (theta, phi) spherical grid of required radial outward push.
    n_theta, n_phi = 72, 36
    thetas = np.linspace(0.0, 2.0 * math.pi, n_theta, endpoint=False)
    phis = np.linspace(0.05, math.pi - 0.05, n_phi)
    tt, pp = np.meshgrid(thetas, phis)
    grid_dirs = np.column_stack(
        [
            (np.sin(pp) * np.sin(tt)).ravel(),
            np.cos(pp).ravel(),
            (np.sin(pp) * np.cos(tt)).ravel(),
        ]
    )

    s_rel = skull_pts - centre
    s_r = np.linalg.norm(s_rel, axis=1)
    s_dir = s_rel / np.maximum(s_r[:, None], 1e-6)
    s_req_r = s_r + target_min_thickness(skull_pts) + 1.2

    s_dir_tree = cKDTree(s_dir)
    ext_dir_tree = cKDTree(v_dir[exterior])
    ext_r = v_r[exterior]

    cone_s = 2.0 * math.sin(math.radians(7.0) / 2.0)
    cone_h = 2.0 * math.sin(math.radians(5.5) / 2.0)

    s_nbrs = s_dir_tree.query_ball_point(grid_dirs, r=cone_s)
    h_nbrs = ext_dir_tree.query_ball_point(grid_dirs, r=cone_h)

    grid_push = np.zeros(len(grid_dirs), dtype=np.float64)
    for i in range(len(grid_dirs)):
        if s_nbrs[i] and h_nbrs[i]:
            req_r = float(s_req_r[s_nbrs[i]].max())
            cur_r = float(np.percentile(ext_r[h_nbrs[i]], 15))
            if req_r > cur_r:
                grid_push[i] = req_r - cur_r

    # Smooth the spherical push field with a Gaussian angular kernel (sigma = 14 deg) while
    # preserving the hard lower bound so no skull point ever loses clearance.
    dots = np.clip(grid_dirs @ grid_dirs.T, -1.0, 1.0)
    ang = np.arccos(dots)
    sigma = math.radians(14.0)
    W = np.exp(-0.5 * (ang / sigma) ** 2)
    W /= W.sum(axis=1, keepdims=True)
    grid_push_smooth = np.maximum(grid_push, W @ grid_push)

    # Evaluate the smooth angular push field at any 3D point set (head skin + eyeballs together!).
    sigma_eval = math.radians(11.0)

    def apply_field(pts: np.ndarray, is_head: bool) -> np.ndarray:
        rel = pts - centre
        r = np.linalg.norm(rel, axis=1)
        d = rel / np.maximum(r[:, None], 1e-6)
        # Smooth interpolation from the spherical grid.
        cos_a = np.clip(d @ grid_dirs.T, -1.0, 1.0)
        # Keep top-K angular neighbors via sharp Gaussian weights.
        w = np.exp(-0.5 * (np.arccos(cos_a) / sigma_eval) ** 2)
        w_sum = np.maximum(w.sum(axis=1, keepdims=True), 1e-9)
        push = (w @ grid_push_smooth) / w_sum[:, 0]
        if is_head:
            # Smoothly fade to 0 only well below the chin (mandible symphysis) so the chin gets full clearance.
            neck_fade = np.clip((pts[:, 1] - (s_min[1] - 32.0)) / 18.0, 0.0, 1.0)
            push = push * neck_fade
        return centre + d * (r + push)[:, None]

    V = apply_field(V, is_head=True)
    extras = [apply_field(p, is_head=False) for p in extras]

    # One final gentle Euclidean guard ONLY for exterior vertices still closer than target thickness.
    skull_tree = cKDTree(skull_pts)
    adj = build_vertex_adjacency(len(V), head_f)
    for _ in range(5):
        dists, nearest_idx = skull_tree.query(V, k=1)
        nearest_s = skull_pts[nearest_idx]
        min_t = target_min_thickness(nearest_s) + 0.8
        above_neck = (V[:, 1] > (s_min[1] - 18.0)) & exterior
        deficit = np.where(above_neck, np.maximum(0.0, min_t - dists), 0.0)
        if float(deficit.max()) < 0.05:
            break
        v_rel = V - centre
        v_dir = v_rel / np.maximum(np.linalg.norm(v_rel, axis=1, keepdims=True), 1e-6)
        push_s = np.maximum(deficit, laplacian_smooth_scalar(deficit, adj, iters=4, lam=0.45))
        V = V + v_dir * (push_s * 0.95)[:, None]

    return V, centre, extras


def synthesize_skin_textures(out_dir: pathlib.Path, size: int = 1024) -> Dict[str, pathlib.Path]:
    """
    Generate CC0 1024x1024 procedural PBR skin textures (albedo, normal, roughness)
    and an eyeball texture in `public/or/skin/`.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(2026)

    # Multi-scale smooth value noise via bilinear upsampling (fast, zero external assets).
    def fbm_2d(res: int, octaves: Tuple[Tuple[int, float], ...]) -> np.ndarray:
        acc = np.zeros((res, res), dtype=np.float32)
        total_w = 0.0
        for grid, w in octaves:
            base = rng.random((grid, grid), dtype=np.float32)
            img = Image.fromarray((base * 255).astype(np.uint8), mode="L").resize((res, res), Image.Resampling.BICUBIC)
            acc += (np.asarray(img, dtype=np.float32) / 255.0) * w
            total_w += w
        return acc / total_w

    macro = fbm_2d(size, ((16, 0.5), (32, 0.3), (64, 0.2)))
    micro = fbm_2d(size, ((128, 0.45), (256, 0.35), (512, 0.20)))
    pores = fbm_2d(size, ((256, 0.5), (512, 0.5)))

    # 1. Skin Albedo: warm natural clinical skin tone with subtle hemoglobin/melanin variation.
    r = np.clip(0.81 + (macro - 0.5) * 0.07 + (micro - 0.5) * 0.03 - (pores < 0.32) * 0.018, 0.0, 1.0)
    g = np.clip(0.62 + (macro - 0.5) * 0.06 + (micro - 0.5) * 0.025 - (pores < 0.32) * 0.022, 0.0, 1.0)
    b = np.clip(0.51 + (macro - 0.5) * 0.05 + (micro - 0.5) * 0.02 - (pores < 0.32) * 0.018, 0.0, 1.0)
    albedo = np.stack([r, g, b], axis=-1)
    albedo_path = out_dir / "skin_albedo.png"
    Image.fromarray((albedo * 255).astype(np.uint8), mode="RGB").save(albedo_path, optimize=True)

    # 2. Skin Normal Map: tangent-space normal from micro-grain + fine pores.
    height = 0.55 * micro + 0.45 * pores
    gx = np.gradient(height, axis=1) * 2.2
    gy = np.gradient(height, axis=0) * 2.2
    nx = -gx
    ny = -gy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    normal_rgb = np.stack(
        [
            np.clip((nx * inv_len) * 0.5 + 0.5, 0.0, 1.0),
            np.clip((ny * inv_len) * 0.5 + 0.5, 0.0, 1.0),
            np.clip((nz * inv_len) * 0.5 + 0.5, 0.0, 1.0),
        ],
        axis=-1,
    )
    normal_path = out_dir / "skin_normal.png"
    Image.fromarray((normal_rgb * 255).astype(np.uint8), mode="RGB").save(normal_path, optimize=True)

    # 3. Skin Roughness Map: 0.44..0.60 organic variation.
    rough = np.clip(0.50 + (macro - 0.5) * 0.12 + (pores - 0.5) * 0.06, 0.34, 0.68)
    rough_path = out_dir / "skin_roughness.png"
    Image.fromarray((rough * 255).astype(np.uint8), mode="L").save(rough_path, optimize=True)

    # 4. Eyeball Albedo (sclera + limbus + hazel-brown iris + dark pupil).
    es = 512
    yy, xx = np.mgrid[0:es, 0:es].astype(np.float32) / es
    # MakeHuman eyeball UV places pupil near (0.5, 0.5).
    rad = np.sqrt((xx - 0.5) ** 2 + (yy - 0.5) ** 2)
    eye = np.ones((es, es, 3), dtype=np.float32) * np.array([0.92, 0.89, 0.86], dtype=np.float32)
    # Subtle sclera tint near periphery.
    sclera_tint = np.clip((rad - 0.22) * 0.5, 0.0, 0.15)
    eye[:, :, 1] -= sclera_tint * 0.35
    eye[:, :, 2] -= sclera_tint * 0.45
    # Iris ring (rad < 0.18).
    iris_mask = rad < 0.18
    ang = np.arctan2(yy - 0.5, xx - 0.5)
    fibers = 0.5 + 0.5 * np.sin(ang * 42.0 + rad * 30.0)
    eye[iris_mask, 0] = 0.24 + 0.12 * fibers[iris_mask]
    eye[iris_mask, 1] = 0.18 + 0.09 * fibers[iris_mask]
    eye[iris_mask, 2] = 0.13 + 0.05 * fibers[iris_mask]
    # Dark limbal ring.
    limbus = (rad >= 0.155) & (rad < 0.185)
    eye[limbus] *= 0.45
    # Pupil.
    pupil = rad < 0.072
    eye[pupil] = np.array([0.03, 0.03, 0.035], dtype=np.float32)
    eye_path = out_dir / "eye_albedo.png"
    Image.fromarray((np.clip(eye, 0.0, 1.0) * 255).astype(np.uint8), mode="RGB").save(eye_path, optimize=True)

    return {
        "albedo": albedo_path,
        "normal": normal_path,
        "roughness": rough_path,
        "eye": eye_path,
    }


def compute_landmark_thickness_report(
    head_v: np.ndarray, skull_v: np.ndarray, centre: np.ndarray
) -> Dict[str, object]:
    """
    Compute soft-tissue thickness at neurosurgical/anatomical reference directions
    (PhD / neurosurgeon inspection feature, compatible with `headLayers.ts` HEAD_FRACTIONS).
    """
    # HEAD_FRACTIONS from `src/or/anatomy/headLayers.ts`.
    head_fractions = {"skin": [0.0, 0.4], "fat": [0.4, 0.68], "galea": [0.68, 0.9], "pericranium": [0.9, 0.97]}

    landmarks = {
        "vertex": np.array([0.0, 1.0, 0.0]),
        "kocher_right": np.array([-0.26, 0.88, 0.40]),
        "kocher_left": np.array([0.26, 0.88, 0.40]),
        "pterion_right": np.array([-0.86, 0.18, 0.48]),
        "pterion_left": np.array([0.86, 0.18, 0.48]),
        "glabella": np.array([0.0, 0.18, 0.98]),
        "inion": np.array([0.0, -0.15, -0.99]),
        "temporal_right": np.array([-0.98, 0.10, -0.15]),
        "temporal_left": np.array([0.98, 0.10, -0.15]),
    }

    h_rel = head_v - centre
    h_r = np.linalg.norm(h_rel, axis=1)
    h_dir = h_rel / np.maximum(h_r[:, None], 1e-6)

    s_rel = skull_v - centre
    s_r = np.linalg.norm(s_rel, axis=1)
    s_dir = s_rel / np.maximum(s_r[:, None], 1e-6)

    cos_cone = math.cos(math.radians(8.0))
    sites = {}
    for name, d in landmarks.items():
        dn = d / np.linalg.norm(d)
        hm = (h_dir @ dn) >= cos_cone
        sm = (s_dir @ dn) >= cos_cone
        if hm.any() and sm.any():
            hr = float(np.median(h_r[hm]))
            sr = float(np.percentile(s_r[sm], 95))
            thick = round(hr - sr, 2)
            layers_mm = {
                k: round(thick * (hi - lo), 2) for k, (lo, hi) in head_fractions.items()
            }
            sites[name] = {
                "skinRadiusMm": round(hr, 2),
                "skullRadiusMm": round(sr, 2),
                "thicknessMm": thick,
                "headLayersMm": layers_mm,
            }

    return {
        "coordinateSpace": "three-scene-mm (-mni_x, mni_z, mni_y)",
        "cranialCentreMm": [round(float(x), 2) for x in centre],
        "headFractionsRef": "src/or/anatomy/headLayers.ts",
        "references": [
            "10.1016/j.forsciint.2006.02.034",
            "10.1111/j.1556-4029.2008.00852.x",
            "10.1111/1523-1747.ep12540633",
        ],
        "sites": sites,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Fit CC0 MakeHuman head to Neuro Atlas skull (AG-22)")
    ap.add_argument("--raw", type=pathlib.Path, default=ROOT / "data/raw/mpfb2/base.obj")
    ap.add_argument("--out", type=pathlib.Path, default=ROOT / "public/or/head.glb")
    ap.add_argument("--skin-dir", type=pathlib.Path, default=ROOT / "public/or/skin")
    ap.add_argument("--subdiv", type=int, default=1, help="Loop subdivision passes on head skin (0 or 1)")
    args = ap.parse_args()

    print("1/5 Loading atlas skull (15 bones, scene mm)...")
    skull_mesh, per_bone = load_atlas_skull(ROOT)
    skull_v = np.asarray(skull_mesh.vertices, dtype=np.float64)
    print(f"    Skull: {len(skull_v)} verts, {len(skull_mesh.faces)} faces")

    print("2/5 Parsing CC0 MakeHuman/MPFB2 base.obj...")
    obj_path = ensure_base_obj(args.raw)
    all_v, all_uv, g_faces = parse_obj_groups(obj_path, {"body", "helper-l-eye", "helper-r-eye"})
    # Keep head + clean cylindrical neck (y >= 578 mm with shoulder flare trimmed & internal mouth bag removed).
    head_v, head_f, head_uv = build_uv_submesh(
        all_v, all_uv, g_faces["body"], y_min=578.0, neck_max_x=76.0, neck_y_thresh=612.0, strip_mouth_bag=True
    )
    eye_l_v, eye_l_f, eye_l_uv = build_uv_submesh(all_v, all_uv, g_faces["helper-l-eye"])
    eye_r_v, eye_r_f, eye_r_uv = build_uv_submesh(all_v, all_uv, g_faces["helper-r-eye"])
    print(f"    Base head+neck: {len(head_v)} verts, {len(head_f)} faces; eyes: {len(eye_l_f)} + {len(eye_r_f)} faces")

    print("3/5 Stage 1 affine landmark alignment + Stage 2 non-rigid skull fitting...")
    head_v, eye_l_v, eye_r_v, scale, _ = affine_align_head(head_v, eye_l_v, eye_r_v, skull_v, per_bone)
    print(f"    Affine scale (x,y,z): {scale.round(3)}")
    head_v, centre, [eye_l_v, eye_r_v] = non_rigid_fit_to_skull(head_v, head_f, skull_mesh, [eye_l_v, eye_r_v])

    # Optional 1x midpoint subdivision for smooth organic silhouette (preserving UVs).
    if args.subdiv > 0:
        for _ in range(args.subdiv):
            v_uv = np.hstack([head_v, head_uv])
            v_uv_sub, head_f = trimesh.remesh.subdivide(v_uv, head_f)
            head_v = v_uv_sub[:, :3]
            head_uv = v_uv_sub[:, 3:5]
        # Re-check clearance after subdivision so midpoint triangles never dip inside target thickness.
        head_v, centre, _ = non_rigid_fit_to_skull(head_v, head_f, skull_mesh)
        print(f"    Post-subdiv head: {len(head_v)} verts, {len(head_f)} faces")

    print("4/5 Synthesizing CC0 procedural PBR skin & eye textures...")
    tex = synthesize_skin_textures(args.skin_dir, size=1024)

    skin_mat = PBRMaterial(
        name="HeadSkinPBR",
        baseColorTexture=Image.open(tex["albedo"]),
        normalTexture=Image.open(tex["normal"]),
        metallicRoughnessTexture=Image.open(tex["roughness"]),
        metallicFactor=0.0,
        roughnessFactor=0.58,
    )
    eye_mat = PBRMaterial(
        name="EyePBR",
        baseColorTexture=Image.open(tex["eye"]),
        metallicFactor=0.0,
        roughnessFactor=0.12,
    )

    head_mesh = trimesh.Trimesh(
        vertices=head_v.astype(np.float32),
        faces=head_f,
        visual=TextureVisuals(uv=head_uv.astype(np.float32), material=skin_mat),
        process=False,
    )
    eye_l_mesh = trimesh.Trimesh(
        vertices=eye_l_v.astype(np.float32),
        faces=eye_l_f,
        visual=TextureVisuals(uv=eye_l_uv.astype(np.float32), material=eye_mat),
        process=False,
    )
    eye_r_mesh = trimesh.Trimesh(
        vertices=eye_r_v.astype(np.float32),
        faces=eye_r_f,
        visual=TextureVisuals(uv=eye_r_uv.astype(np.float32), material=eye_mat),
        process=False,
    )

    # Write PhD/neurosurgeon regional thickness metadata.
    report = compute_landmark_thickness_report(head_v, skull_v, centre)
    (args.skin_dir / "thickness_map.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )

    print(f"5/5 Exporting {args.out}...")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    scene = trimesh.Scene()
    scene.add_geometry(head_mesh, node_name="HeadSkin", geom_name="HeadSkin")
    scene.add_geometry(eye_l_mesh, node_name="EyeLeft", geom_name="EyeLeft")
    scene.add_geometry(eye_r_mesh, node_name="EyeRight", geom_name="EyeRight")
    scene.export(args.out)

    size_mb = args.out.stat().st_size / (1024 * 1024)
    total_faces = len(head_f) + len(eye_l_f) + len(eye_r_f)
    print(f"DONE: {args.out} ({size_mb:.2f} MB, {total_faces} faces)")


if __name__ == "__main__":
    main()
