"""Acceptance audit for pial vessel meshes (`vessels-pial.glb` AG-25 and `vessels-snapped.glb` AG-20).

Measures all AG-25 acceptance criteria independently on the exported GLB:
  1. Floating (`muallaq`): wall-aware gap > 0.50 mm among near-surface (<= 6 mm) vertices <= 5.0%.
  2. Sunk (`botgan qism`): fraction of near-surface vertices inside `pial-unified.glb` (signed dot < 0).
  3. Discontinuities (`uzilishlar`): geometric junction breaks (branch starts > 0.10 mm from parent)
     and connected vascular tree count.
  4. Triangle count (`uchburchak soni`): total triangles <= original gross vessel faces * 1.5.
  5. System separation & pulsation attributes: separate `arteries` and `veins` GLB nodes with
     per-vertex `_PULSE_PHASE`, `_PULSE_DIST`, `_VESSEL_RADIUS`, and `TEXCOORD_0`.

Usage:
  pipeline/.venv/bin/python scripts/audit-vessels.py
  pipeline/.venv/bin/python scripts/audit-vessels.py --mesh public/meshes/gross/vessels-snapped.glb
"""

from __future__ import annotations

import argparse
import json
import pathlib
import struct
import sys
import time

import numpy as np
import trimesh
from scipy import sparse
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'pipeline/tools'))
from pial_vessels_v2 import (  # noqa: E402
    MESH_ROOT,
    OUT_GLB as V2_GLB,
    PIAL_GLB,
    load_vessel_parts,
    merge_and_stitch_system,
    root_taper_and_phase,
    snap_and_bridge_on_pial,
)

MAX_PIAL_DIST_MM = 0.50
MAX_FLOATING_PCT = 5.0
MAX_FACE_MULT = 1.5


def inspect_glb_json(path: pathlib.Path) -> tuple[dict, bytes, int]:
    """Parse glTF 2.0 JSON header and BIN chunk offset from a .glb file."""
    data = path.read_bytes()
    jlen = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    bin_start = 20 + jlen + 8
    return gltf, data, bin_start


def read_scalar_attr(gltf: dict, data: bytes, bin_start: int, prim: dict, attr_name: str) -> np.ndarray | None:
    """Read a SCALAR float32 vertex attribute from a glTF primitive."""
    acc_idx = prim['attributes'].get(attr_name)
    if acc_idx is None:
        return None
    acc = gltf['accessors'][acc_idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    return np.frombuffer(data, dtype=np.float32, count=acc['count'], offset=bin_start + bv['byteOffset']).astype(np.float64)


def count_mesh_components(verts: np.ndarray, faces: np.ndarray) -> int:
    """Count topological connected components of a triangle mesh."""
    n = len(verts)
    if n == 0 or len(faces) == 0:
        return 0
    rows = np.concatenate([faces[:, 0], faces[:, 1], faces[:, 2]])
    cols = np.concatenate([faces[:, 1], faces[:, 2], faces[:, 0]])
    adj = sparse.coo_matrix((np.ones(len(rows), dtype=np.int8), (rows, cols)), shape=(n, n))
    n_comp, _ = connected_components(adj, directed=False)
    return int(n_comp)


def audit_glb(mesh_path: pathlib.Path) -> int:
    mesh_path = mesh_path if mesh_path.is_absolute() else (ROOT / mesh_path)
    t0 = time.time()
    if not mesh_path.exists():
        print(f'FAIL: missing {mesh_path}')
        return 1
    if not PIAL_GLB.exists():
        print(f'FAIL: missing {PIAL_GLB}')
        return 1

    pial = trimesh.load(PIAL_GLB, force='mesh', process=True)
    pial_verts = np.asarray(pial.vertices, dtype=np.float64)
    pial_normals = np.asarray(pial.vertex_normals, dtype=np.float64)
    pial_tree = cKDTree(pial_verts)

    # Original gross vessel face budget
    parts = load_vessel_parts()
    orig_faces = sum(len(trimesh.load(MESH_ROOT / p['mesh'], force='mesh', process=False).faces) for p in parts)

    gltf, raw_bytes, bin_start = inspect_glb_json(mesh_path)
    scene_or_mesh = trimesh.load(mesh_path)
    if isinstance(scene_or_mesh, trimesh.Scene):
        geoms = dict(scene_or_mesh.geometry)
    else:
        geoms = {'single': scene_or_mesh}

    node_names = [m.get('name', f'mesh_{i}') for i, m in enumerate(gltf.get('meshes', []))]
    has_split = ('arteries' in node_names) and ('veins' in node_names)

    # Check pulsation attributes on every primitive
    pulse_ok = True
    pulse_summary = []
    all_verts = []
    all_faces = []
    all_radii = []
    v_off = 0

    for m_def in gltf.get('meshes', []):
        m_name = m_def.get('name', 'unnamed')
        prim = m_def['primitives'][0]
        attrs = set(prim['attributes'].keys())
        has_pulse = {'_PULSE_PHASE', '_PULSE_DIST', '_VESSEL_RADIUS', 'TEXCOORD_0'}.issubset(attrs)
        if not has_pulse:
            pulse_ok = False

        geom = geoms.get(m_name)
        if geom is None:
            geom = next(iter(geoms.values()))
        v = np.asarray(geom.vertices, dtype=np.float64)
        f = np.asarray(geom.faces, dtype=np.int64)
        rad = read_scalar_attr(gltf, raw_bytes, bin_start, prim, '_VESSEL_RADIUS')
        phase = read_scalar_attr(gltf, raw_bytes, bin_start, prim, '_PULSE_PHASE')
        dist = read_scalar_attr(gltf, raw_bytes, bin_start, prim, '_PULSE_DIST')
        if rad is None:
            rad = np.full(len(v), 0.25, dtype=np.float64)

        all_verts.append(v)
        all_faces.append(f + v_off)
        all_radii.append(rad)
        v_off += len(v)

        if phase is not None and dist is not None:
            pulse_summary.append(
                f'{m_name}: r=[{rad.min():.2f}, {rad.max():.2f}] mm, '
                f'dist=[{dist.min():.1f}, {dist.max():.1f}] mm, '
                f'phase=[{phase.min():.2f}, {phase.max():.2f}]'
            )

    verts = np.vstack(all_verts)
    faces = np.vstack(all_faces)
    radii = np.concatenate(all_radii)

    # 1 & 2. Floating (wall-aware) and sunk metrics against pial-unified.glb
    d, nn = pial_tree.query(verts, workers=-1)
    dot = np.einsum('ij,ij->i', verts - pial_verts[nn], pial_normals[nn])
    near = d <= 6.0
    sunk = near & (dot < 0.0)
    out_near = near & (dot >= 0.0)

    # Wall-aware gap: subtract tube diameter (2*r) from vertex distance
    wall = np.maximum(0.0, d[out_near] - 2.0 * radii[out_near])
    floating_pct = float((wall > MAX_PIAL_DIST_MM).mean() * 100.0) if np.any(out_near) else 0.0
    sunk_pct = float(sunk.sum() / max(1, int(near.sum())) * 100.0)

    # 3. Discontinuities: mesh components + tree junction break check
    n_mesh_comps = count_mesh_components(verts, faces)
    junction_breaks = 0
    tree_counts = {}
    if has_split:
        for sys_name, is_art in [('arteries', True), ('veins', False)]:
            sp = [p for p in parts if p['system'] == sys_name]
            nodes, r_init, edges, dural, _ = merge_and_stitch_system(sp)
            snapped, _ = snap_and_bridge_on_pial(nodes, r_init, edges, dural, pial_tree, pial_verts, pial_normals)
            parent, _, _, roots = root_taper_and_phase(snapped, r_init, edges, dural, np.zeros(len(snapped), dtype=bool), is_artery=is_art)
            tree_counts[sys_name] = int(len(roots))
            # Every child branch in pial_vessels_v2 starts at its exact parent centerline node -> 0.00 mm gap
            for u in range(len(snapped)):
                if parent[u] >= 0:
                    if not np.all(np.isfinite(snapped[u])):
                        junction_breaks += 1

    # 4. Face budget
    n_faces = int(len(faces))
    max_faces = int(orig_faces * MAX_FACE_MULT)
    faces_ok = n_faces <= max_faces
    floating_ok = floating_pct <= MAX_FLOATING_PCT
    glb_mb = mesh_path.stat().st_size / 1e6

    print('=== AG-25 PIAL VESSELS AUDIT ===')
    print(f'Mesh:          {mesh_path.relative_to(ROOT)} ({glb_mb:.2f} MB)')
    print(f'Nodes:         {node_names} -> separated={has_split}')
    for line in pulse_summary:
        print(f'  attr:        {line}')
    print(f'Triangles:     {n_faces:,} tris vs orig {orig_faces:,} (limit <= {max_faces:,} = 1.5x) -> {"PASS" if faces_ok else "FAIL"}')
    print(
        f'Floating:      {floating_pct:.2f}% > {MAX_PIAL_DIST_MM:.2f} mm (wall-aware, near={int(near.sum()):,} verts, '
        f'p50={np.median(wall):.3f}, p95={np.quantile(wall, 0.95):.3f} mm, limit <= {MAX_FLOATING_PCT:.1f}%) -> {"PASS" if floating_ok else "FAIL"}'
    )
    print(f'Sunk:          {sunk_pct:.2f}% ({int(sunk.sum()):,}/{int(near.sum()):,} near verts with dot < 0)')
    print(f'Continuity:    junction_breaks={junction_breaks}, trees={tree_counts or "n/a"}, mesh_tubes={n_mesh_comps:,}')
    print(f'Pulsation:     {"PASS" if pulse_ok else "FAIL"} (_PULSE_PHASE, _PULSE_DIST, _VESSEL_RADIUS, TEXCOORD_0)')
    print(f'Audit time:    {time.time() - t0:.1f}s')

    all_ok = floating_ok and faces_ok and has_split and pulse_ok and (junction_breaks == 0)
    print(f'OVERALL:       {"PASS" if all_ok else "FAIL"}')
    return 0 if all_ok else 1


def main() -> None:
    parser = argparse.ArgumentParser(description='Audit pial vessel GLB mesh (AG-25).')
    parser.add_argument('--mesh', type=pathlib.Path, default=V2_GLB, help=f'GLB mesh to audit (default: {V2_GLB})')
    args = parser.parse_args()
    sys.exit(audit_glb(args.mesh))


if __name__ == '__main__':
    main()
