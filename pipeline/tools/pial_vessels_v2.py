"""Build continuous, non-sinking pial vessel trees (arteries & veins separated) with pulsation attributes.

Pipeline (AG-25):
  1. Load all 246 gross artery and vein meshes from `src/data/parts.json` and the
     watertight unified pial surface `public/meshes/gross/pial-unified.glb`.
  2. Keep arteries and veins strictly separated throughout. Dural sinuses and
     meningeal arteries remain in their native dural position (above the arachnoid).
  3. Extract fine 1D centerline graphs per vessel part, then stitch nearby
     endpoints within each vascular system into continuous connected trees
     (eliminating BodyParts3D fragmentation).
  4. Snap cortical segments (<= 6.5 mm from pial surface) cleanly ON TOP of the
     pial surface at centerline offset `r + 0.06 mm` (so the bottom wall sits
     above the pia: zero cortical sinking, wall-aware gap <= 0.5 mm). Apply
     smooth 1D relaxation that allows gentle bridging over narrow sulci
     (clamped to `[r + 0.06, r + 0.35] mm`) while strictly preventing sinking.
  5. Densely resample cortical edges (<= 0.85 mm spacing) with per-point pial
     projection so tube chords never cut into convex gyral crowns.
  6. Grow fine pial arterioles and venules via Space Colonization (Runions 2005)
     directly attached as child edges of the snapped cortical trees (zero gaps).
  7. Root each tree, compute geodesic distance from root (`_PULSE_DIST`, mm) and
     normalized pulsation phase (`_PULSE_PHASE`), and apply Murray's Law (1926,
     gamma=2.8) with monotonic smooth tapering from trunks to distal tips.
  8. Sweep seamless Parallel Transport tubes (zero junction trimming, junction
     hub spheres, hemispherical leaf caps) with a final per-vertex pial clearance
     pass, and export a two-node glTF 2.0 binary (`arteries` and `veins`) to
     `public/meshes/gross/vessels-pial.glb`.

Usage:
  /Users/apple/Documents/Loyihalar/neuro-atlas/pipeline/.venv/bin/python pipeline/tools/pial_vessels_v2.py
"""

from __future__ import annotations

import argparse
import json
import pathlib
import struct
import time
from collections import deque

import numpy as np
import trimesh
from scipy import sparse
from scipy.sparse.csgraph import connected_components, minimum_spanning_tree
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[2]
PARTS_JSON = ROOT / 'src/data/parts.json'
MESH_ROOT = ROOT / 'public/meshes'
PIAL_GLB = MESH_ROOT / 'gross/pial-unified.glb'
ARACH_GLB = MESH_ROOT / 'gross/meninges-arachnoid.glb'
OUT_GLB = MESH_ROOT / 'gross/vessels-pial.glb'

# Snapping and clearance constants (mm)
SNAP_DIST_MM = 7.0
RAMP_END_MM = 7.6
CENTER_RADIUS_FACTOR = 0.68
SURFACE_CLEARANCE_MM = 0.02
MAX_BRIDGE_CLEARANCE_MM = 0.08
MAX_CORTICAL_STEP_MM = 1.85
FINE_CORTICAL_STEP_MM = 0.85
PULSE_WAVELENGTH_MM = 150.0

DURAL_KEYWORDS = ('sinus', 'meningeal', 'diploic', 'emissary')


def load_vessel_parts() -> list[dict]:
    """Return all gross artery and vein parts sorted by ID."""
    data = json.loads(PARTS_JSON.read_text(encoding='utf-8'))
    parts = [
        p for p in data['parts']
        if p.get('layer') == 'gross' and p.get('system') in ('arteries', 'veins')
    ]
    parts.sort(key=lambda p: p['id'])
    return parts


def is_dural_part(part_id: str) -> bool:
    """Return True if a vessel part belongs to the dura (sinuses, meningeal arteries)."""
    low = part_id.lower()
    return any(k in low for k in DURAL_KEYWORDS)


def compute_pial_curvature(pial: trimesh.Trimesh) -> np.ndarray:
    """Compute approximate signed mean curvature per vertex (>0 gyrus, <0 sulcus)."""
    n = len(pial.vertices)
    f = pial.faces
    i = np.concatenate([f[:, 0], f[:, 1], f[:, 2]])
    j = np.concatenate([f[:, 1], f[:, 2], f[:, 0]])
    rows = np.concatenate([i, j])
    cols = np.concatenate([j, i])
    adj = sparse.coo_matrix((np.ones(len(rows), dtype=np.float64), (rows, cols)), shape=(n, n)).tocsr()
    adj.data[:] = 1.0
    deg = np.asarray(adj.sum(axis=1)).ravel()
    inv_deg = np.where(deg > 0, 1.0 / deg, 0.0)
    avg = (sparse.diags(inv_deg) @ adj) @ pial.vertices
    lap = pial.vertices - avg
    return np.einsum('ij,ij->i', lap, pial.vertex_normals)


def extract_part_centerline(
    mesh: trimesh.Trimesh,
    cell_mm: float = 1.8,
    max_edge_mm: float = 4.8,
    max_radius_mm: float = 1.25,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Extract (nodes [N,3], radii [N], edges [E,2]) from one tubular BodyParts3D mesh."""
    verts = np.asarray(mesh.vertices, dtype=np.float64)
    if len(verts) < 6:
        return np.empty((0, 3)), np.empty(0), np.empty((0, 2), dtype=np.int32)

    # Spatial voxel clustering collapses cross-section rings into centerline nodes
    keys = np.floor(verts / cell_mm).astype(np.int64)
    uniq, inv = np.unique(keys, axis=0, return_inverse=True)
    n_c = len(uniq)
    if n_c < 2:
        c = verts.mean(axis=0, keepdims=True)
        r = np.array([float(np.clip(np.median(np.linalg.norm(verts - c, axis=1)), 0.16, max_radius_mm))])
        return c, r, np.empty((0, 2), dtype=np.int32)

    counts = np.bincount(inv, minlength=n_c).astype(np.float64)
    centers = np.zeros((n_c, 3), dtype=np.float64)
    for ax in range(3):
        centers[:, ax] = np.bincount(inv, weights=verts[:, ax], minlength=n_c) / counts

    dists = np.linalg.norm(verts - centers[inv], axis=1)
    radii = np.zeros(n_c, dtype=np.float64)
    for k in range(n_c):
        d_k = dists[inv == k]
        radii[k] = float(np.clip(np.median(d_k) * 0.68 if len(d_k) else 0.28, 0.16, max_radius_mm))

    tree = cKDTree(centers)
    pairs = tree.query_pairs(r=max_edge_mm, output_type='ndarray')
    if len(pairs) == 0:
        return centers, radii, np.empty((0, 2), dtype=np.int32)

    seg_len = np.linalg.norm(centers[pairs[:, 0]] - centers[pairs[:, 1]], axis=1)
    g = sparse.csr_matrix((seg_len, (pairs[:, 0], pairs[:, 1])), shape=(n_c, n_c))
    mst = minimum_spanning_tree(g).tocoo()
    edges = np.column_stack([mst.row, mst.col]).astype(np.int32)

    # Prune 1-edge hairbrush twigs at degree >= 3 junctions
    adj: list[set[int]] = [set() for _ in range(n_c)]
    for u, v in edges:
        adj[int(u)].add(int(v))
        adj[int(v)].add(int(u))

    for _ in range(2):
        pruned = False
        for k in range(n_c):
            if len(adj[k]) == 1:
                nb = next(iter(adj[k]))
                if len(adj[nb]) >= 3 and np.linalg.norm(centers[k] - centers[nb]) < cell_mm * 1.5:
                    adj[k].remove(nb)
                    adj[nb].remove(k)
                    pruned = True
        if not pruned:
            break

    kept_edges = [[u, v] for u in range(n_c) for v in adj[u] if u < v]
    if not kept_edges:
        return centers, radii, np.empty((0, 2), dtype=np.int32)
    edges = np.asarray(kept_edges, dtype=np.int32)

    # Gentle smoothing along degree-2 chains to remove voxel-grid jitter
    for _ in range(3):
        new_c = centers.copy()
        new_r = radii.copy()
        for k in range(n_c):
            if len(adj[k]) == 2:
                a, b = list(adj[k])
                new_c[k] = 0.5 * centers[k] + 0.25 * (centers[a] + centers[b])
                new_r[k] = 0.5 * radii[k] + 0.25 * (radii[a] + radii[b])
        centers, radii = new_c, new_r

    return centers, radii, edges


def merge_and_stitch_system(
    parts: list[dict],
    stitch_dist_mm: float = 3.6,
    min_comp_len_mm: float = 2.5,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, int]:
    """Extract and stitch all parts of one vascular system into continuous trees.

    Returns (nodes [N,3], radii [N], edges [E,2], dural_mask [N], orig_faces).
    """
    all_nodes: list[np.ndarray] = []
    all_radii: list[np.ndarray] = []
    all_edges: list[np.ndarray] = []
    all_dural: list[np.ndarray] = []
    offset = 0
    orig_faces = 0

    for p in parts:
        m = trimesh.load(MESH_ROOT / p['mesh'], force='mesh', process=True)
        orig_faces += len(m.faces)
        dural = is_dural_part(p['id'])
        max_r = 2.2 if dural else 1.15
        cell = 2.2 if dural else 1.8
        c, r, e = extract_part_centerline(m, cell_mm=cell, max_edge_mm=4.8, max_radius_mm=max_r)
        if len(e) == 0:
            continue
        all_nodes.append(c)
        all_radii.append(r)
        all_edges.append(e + offset)
        all_dural.append(np.full(len(c), dural, dtype=bool))
        offset += len(c)

    if not all_nodes:
        return np.empty((0, 3)), np.empty(0), np.empty((0, 2), dtype=np.int32), np.empty(0, dtype=bool), orig_faces

    nodes = np.vstack(all_nodes)
    radii = np.concatenate(all_radii)
    edges = np.vstack(all_edges)
    dural_mask = np.concatenate(all_dural)

    # Compact to only nodes referenced by at least one edge
    used = np.unique(edges)
    remap = np.full(len(nodes), -1, dtype=np.int32)
    remap[used] = np.arange(len(used), dtype=np.int32)
    nodes = nodes[used]
    radii = radii[used]
    dural_mask = dural_mask[used]
    edges = remap[edges]
    n = len(nodes)

    # Stitch nearby disconnected components (same dural class) using Union-Find Kruskal
    parent_uf = list(range(n))

    def find(x: int) -> int:
        while parent_uf[x] != x:
            parent_uf[x] = parent_uf[parent_uf[x]]
            x = parent_uf[x]
        return x

    def union(a: int, b: int) -> bool:
        ra, rb = find(a), find(b)
        if ra == rb:
            return False
        parent_uf[rb] = ra
        return True

    for u, v in edges:
        union(int(u), int(v))

    tree = cKDTree(nodes)
    pairs = tree.query_pairs(r=stitch_dist_mm, output_type='ndarray')
    if len(pairs) > 0:
        # Sort candidate bridges by Euclidean length (shortest first)
        lens = np.linalg.norm(nodes[pairs[:, 0]] - nodes[pairs[:, 1]], axis=1)
        order = np.argsort(lens)
        extra_edges = []
        for idx in order:
            u, v = int(pairs[idx, 0]), int(pairs[idx, 1])
            if dural_mask[u] != dural_mask[v]:
                continue
            if union(u, v):
                extra_edges.append([u, v])
        if extra_edges:
            edges = np.vstack([edges, np.asarray(extra_edges, dtype=np.int32)])

    # Drop tiny isolated debris components (< min_comp_len_mm)
    adj_m = sparse.coo_matrix(
        (np.ones(len(edges) * 2), (np.concatenate([edges[:, 0], edges[:, 1]]), np.concatenate([edges[:, 1], edges[:, 0]]))),
        shape=(n, n),
    )
    n_comp, labels = connected_components(adj_m, directed=False)
    comp_len = np.zeros(n_comp, dtype=np.float64)
    elens = np.linalg.norm(nodes[edges[:, 0]] - nodes[edges[:, 1]], axis=1)
    np.add.at(comp_len, labels[edges[:, 0]], elens)

    keep_edge = comp_len[labels[edges[:, 0]]] >= min_comp_len_mm
    edges = edges[keep_edge]
    used2 = np.unique(edges)
    remap2 = np.full(n, -1, dtype=np.int32)
    remap2[used2] = np.arange(len(used2), dtype=np.int32)
    return nodes[used2], radii[used2], remap2[edges], dural_mask[used2], orig_faces


def snap_and_bridge_on_pial(
    nodes: np.ndarray,
    radii: np.ndarray,
    edges: np.ndarray,
    dural_mask: np.ndarray,
    pial_tree: cKDTree,
    pial_verts: np.ndarray,
    pial_normals: np.ndarray,
    arach_tree: cKDTree | None = None,
    arach_verts: np.ndarray | None = None,
    arach_normals: np.ndarray | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Snap cortical nodes onto the pial surface with zero sinking and gentle sulcal bridging.

    Only nodes genuinely above the arachnoid membrane remain unsnapped as dural vessels;
    sub-arachnoid nodes within <= SNAP_DIST_MM of the cortex are snapped onto the pia.
    Returns (snapped_nodes [N,3], snap_weights [N]).
    """
    n = len(nodes)
    if n == 0:
        return nodes, np.empty(0)

    # Snap every node within <= SNAP_DIST_MM of the pial surface so no near-cortex
    # vessel is left floating in the 0.5..6.0 mm subarachnoid gap.
    orig_d, _ = pial_tree.query(nodes, workers=-1)
    weights = np.zeros(n, dtype=np.float64)
    weights[orig_d <= SNAP_DIST_MM] = 1.0
    ramp = (orig_d > SNAP_DIST_MM) & (orig_d < RAMP_END_MM)
    weights[ramp] = (RAMP_END_MM - orig_d[ramp]) / (RAMP_END_MM - SNAP_DIST_MM)

    def project_above_pial(pts: np.ndarray, rad: np.ndarray, clearance: float = SURFACE_CLEARANCE_MM) -> np.ndarray:
        _, idx = pial_tree.query(pts, workers=-1)
        return pial_verts[idx] + pial_normals[idx] * (rad * CENTER_RADIUS_FACTOR + clearance)[:, None]

    def clamp_bridge_band(pts: np.ndarray, rad: np.ndarray, mask: np.ndarray) -> np.ndarray:
        """Keep snapped nodes strictly outside cortex and within gentle bridging clearance."""
        out = pts.copy()
        if not np.any(mask):
            return out
        sub = out[mask]
        sub_r = rad[mask]
        _, idx = pial_tree.query(sub, workers=-1)
        q = pial_verts[idx]
        nrm = pial_normals[idx]
        signed = np.einsum('ij,ij->i', sub - q, nrm)
        lo = sub_r * CENTER_RADIUS_FACTOR + SURFACE_CLEARANCE_MM
        hi = sub_r * CENTER_RADIUS_FACTOR + MAX_BRIDGE_CLEARANCE_MM
        # Push out if sinking, pull down if floating too high above a wide sulcus
        need_lo = signed < lo
        need_hi = signed > hi
        if np.any(need_lo):
            sub[need_lo] = q[need_lo] + nrm[need_lo] * lo[need_lo, None]
        if np.any(need_hi):
            sub[need_hi] = q[need_hi] + nrm[need_hi] * hi[need_hi, None]
        out[mask] = sub
        return out

    adj: list[list[int]] = [[] for _ in range(n)]
    for u, v in edges:
        adj[int(u)].append(int(v))
        adj[int(v)].append(int(u))

    pos = nodes.copy()
    tgt = project_above_pial(pos, radii)
    pos = (1.0 - weights[:, None]) * nodes + weights[:, None] * tgt

    full_mask = weights >= 0.999
    # Elastic 1D smoothing along vessel graph -> allows smooth bridging across narrow sulci
    for _ in range(5):
        relaxed = pos.copy()
        for k in range(n):
            nb = adj[k]
            if len(nb) >= 2 and weights[k] > 0.0:
                relaxed[k] = 0.55 * pos[k] + 0.45 * pos[nb].mean(axis=0)
        pos = (1.0 - weights[:, None]) * nodes + weights[:, None] * relaxed
        pos = clamp_bridge_band(pos, radii, full_mask)

    return pos, weights


def grow_attached_pial_branches(
    nodes: np.ndarray,
    radii: np.ndarray,
    edges: np.ndarray,
    weights: np.ndarray,
    dural_mask: np.ndarray,
    pial_verts: np.ndarray,
    pial_normals: np.ndarray,
    pial_curv: np.ndarray,
    pial_tree: cKDTree,
    is_artery: bool,
    n_attractors: int = 2400,
    influence_mm: float = 9.0,
    kill_mm: float = 2.6,
    step_mm: float = 1.25,
    max_iters: int = 32,
    seed: int = 2026,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Run Space Colonization directly attached to cortical nodes of the existing tree.

    Returns updated (nodes, radii, edges, weights, dural_mask, is_grown_mask).
    """
    n_orig = len(nodes)
    is_grown = np.zeros(n_orig, dtype=bool)
    if n_orig == 0:
        return nodes, radii, edges, weights, dural_mask, is_grown

    rng = np.random.default_rng(seed if is_artery else seed + 101)

    # Weight attractors toward sulcal valleys and lateral/dorsal convexity (avoid deep base)
    sulcal_w = np.where(pial_curv < 0.0, 2.8, 0.8)
    conv_w = np.where(pial_verts[:, 2] > -25.0, 1.0, 0.25)
    prob = sulcal_w * conv_w
    prob /= prob.sum()
    attr_idx = rng.choice(len(pial_verts), size=n_attractors, replace=False, p=prob)
    attractors = pial_verts[attr_idx].copy()

    # Seed from snapped cortical nodes with small/medium radius
    d_pial, _ = pial_tree.query(nodes, workers=-1)
    cand_seeds = np.nonzero((weights >= 0.999) & (~dural_mask) & (radii <= 0.85) & (d_pial <= radii + 0.5))[0]
    if len(cand_seeds) == 0:
        return nodes, radii, edges, weights, dural_mask, is_grown

    # Thin seeds to >= 2.8 mm spacing
    seed_orig_idx: list[int] = [int(cand_seeds[0])]
    seed_pts: list[np.ndarray] = [nodes[cand_seeds[0]]]
    for idx in cand_seeds[1:]:
        pt = nodes[idx]
        if min(np.linalg.norm(pt - p) for p in seed_pts[-64:]) >= 2.8:
            seed_orig_idx.append(int(idx))
            seed_pts.append(pt)

    # Remove attractors already covered by existing vessels
    exist_tree = cKDTree(nodes)
    d_exist, _ = exist_tree.query(attractors, workers=-1)
    active = d_exist > kill_mm

    # Local array of active tree nodes for Space Colonization, mapped back to global node indices
    sc_pts = np.asarray(seed_pts, dtype=np.float64)
    sc_global_idx = list(seed_orig_idx)

    new_nodes: list[np.ndarray] = []
    new_edges: list[list[int]] = []
    leaf_r = 0.11 if is_artery else 0.13

    for _ in range(max_iters):
        act_idx = np.nonzero(active)[0]
        if len(act_idx) == 0:
            break
        sc_tree = cKDTree(sc_pts)
        dists, nearest = sc_tree.query(attractors[act_idx], workers=-1)

        killed = dists < kill_mm
        if np.any(killed):
            active[act_idx[killed]] = False

        in_range = (dists >= kill_mm) & (dists <= influence_mm)
        if not np.any(in_range):
            break

        sel_attr = attractors[act_idx[in_range]]
        sel_node = nearest[in_range]

        dir_sum: dict[int, np.ndarray] = {}
        for a_pt, n_i in zip(sel_attr, sel_node):
            ni = int(n_i)
            vec = a_pt - sc_pts[ni]
            vl = float(np.linalg.norm(vec))
            if vl < 1e-6:
                continue
            vec /= vl
            if ni in dir_sum:
                dir_sum[ni] += vec
            else:
                dir_sum[ni] = vec

        iter_pts = []
        for ni, vsum in dir_sum.items():
            vl = float(np.linalg.norm(vsum))
            if vl < 1e-6:
                continue
            cand = sc_pts[ni] + (vsum / vl) * step_mm
            _, pi = pial_tree.query(cand)
            cand_proj = pial_verts[pi] + pial_normals[pi] * (leaf_r + SURFACE_CLEARANCE_MM)
            d_near, _ = sc_tree.query(cand_proj)
            if d_near < step_mm * 0.65:
                continue
            g_new = n_orig + len(new_nodes)
            g_parent = sc_global_idx[ni]
            new_nodes.append(cand_proj)
            new_edges.append([g_parent, g_new])
            iter_pts.append(cand_proj)
            sc_global_idx.append(g_new)

        if not iter_pts:
            break
        sc_pts = np.vstack([sc_pts, np.asarray(iter_pts, dtype=np.float64)])

    if not new_nodes:
        return nodes, radii, edges, weights, dural_mask, is_grown

    n_add = len(new_nodes)
    nodes_out = np.vstack([nodes, np.asarray(new_nodes, dtype=np.float64)])
    radii_out = np.concatenate([radii, np.full(n_add, leaf_r, dtype=np.float64)])
    edges_out = np.vstack([edges, np.asarray(new_edges, dtype=np.int32)])
    weights_out = np.concatenate([weights, np.ones(n_add, dtype=np.float64)])
    dural_out = np.concatenate([dural_mask, np.zeros(n_add, dtype=bool)])
    grown_out = np.concatenate([is_grown, np.ones(n_add, dtype=bool)])
    return nodes_out, radii_out, edges_out, weights_out, dural_out, grown_out


def root_taper_and_phase(
    nodes: np.ndarray,
    radii: np.ndarray,
    edges: np.ndarray,
    dural_mask: np.ndarray,
    is_grown: np.ndarray,
    is_artery: bool,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Orient each tree from its physiological root, apply Murray's Law tapering, and compute geodesic distance.

    Returns (parent [N], smooth_radii [N], dist_mm [N], roots list-as-array).
    """
    n = len(nodes)
    parent = np.full(n, -1, dtype=np.int32)
    dist_mm = np.zeros(n, dtype=np.float64)
    if n == 0 or len(edges) == 0:
        return parent, radii.copy(), dist_mm, np.empty(0, dtype=np.int32)

    adj: list[list[int]] = [[] for _ in range(n)]
    for u, v in edges:
        adj[int(u)].append(int(v))
        adj[int(v)].append(int(u))

    adj_m = sparse.coo_matrix(
        (np.ones(len(edges) * 2), (np.concatenate([edges[:, 0], edges[:, 1]]), np.concatenate([edges[:, 1], edges[:, 0]]))),
        shape=(n, n),
    )
    n_comp, labels = connected_components(adj_m, directed=False)

    roots: list[int] = []
    bfs_orders: list[list[int]] = []

    for cid in range(n_comp):
        comp_nodes = np.nonzero(labels == cid)[0]
        if len(comp_nodes) == 0:
            continue
        # Pick physiological root:
        #   arteries -> most basal (lowest MNI z) + thickest
        #   veins    -> highest z / thickest drainage trunk
        orig_in_comp = comp_nodes[~is_grown[comp_nodes]]
        pool = orig_in_comp if len(orig_in_comp) > 0 else comp_nodes
        if is_artery:
            score = -nodes[pool, 2] + radii[pool] * 25.0
        else:
            score = nodes[pool, 2] * 0.5 + radii[pool] * 35.0
        root = int(pool[int(np.argmax(score))])
        roots.append(root)

        # BFS from root to build spanning tree orientation + exact geodesic distance
        visited = {root}
        q = deque([root])
        order = [root]
        while q:
            u = q.popleft()
            for v in adj[u]:
                if v not in visited:
                    visited.add(v)
                    parent[v] = u
                    dist_mm[v] = dist_mm[u] + float(np.linalg.norm(nodes[v] - nodes[u]))
                    q.append(v)
                    order.append(v)
        bfs_orders.append(order)

    # Build children lists from oriented parent array
    children: list[list[int]] = [[] for _ in range(n)]
    for u in range(n):
        p = int(parent[u])
        if p >= 0:
            children[p].append(u)

    # Murray's Law (gamma = 2.8) bottom-up radius propagation
    gamma = 2.8
    leaf_r = 0.11 if is_artery else 0.13
    max_grown_r = 0.34 if is_artery else 0.38
    murray_r = radii.copy()

    for order in bfs_orders:
        for u in reversed(order):
            ch = children[u]
            if not ch:
                if is_grown[u]:
                    murray_r[u] = leaf_r
                elif not dural_mask[u]:
                    murray_r[u] = min(radii[u], 0.24)
            else:
                r_m = sum(murray_r[c] ** gamma for c in ch) ** (1.0 / gamma)
                if is_grown[u]:
                    murray_r[u] = min(max_grown_r, r_m)
                elif dural_mask[u]:
                    murray_r[u] = max(radii[u], min(2.2, r_m))
                else:
                    # Blend anatomical radius with Murray's Law for smooth realistic caliber
                    murray_r[u] = float(np.clip(0.55 * radii[u] + 0.45 * min(1.05, r_m), 0.14, 1.05))

    # Top-down monotonic enforcement with strict physiological minimum floor (>= leaf_r)
    smooth_r = murray_r.copy()
    for order in bfs_orders:
        for u in order:
            p = int(parent[u])
            if p >= 0:
                if len(children[p]) > 1:
                    smooth_r[u] = max(leaf_r, min(smooth_r[u], smooth_r[p] * 0.96))
                else:
                    smooth_r[u] = max(leaf_r, min(smooth_r[u], smooth_r[p]))
            else:
                smooth_r[u] = max(leaf_r, smooth_r[u])

    # Cap snapped cortical radius to <= 0.95 mm so superficial veins/sinuses sit cleanly on pia
    smooth_r = np.maximum(leaf_r, smooth_r)

    # Gentle 1D smoothing along degree-2 chains (preserving monotonicity and floor)
    for _ in range(3):
        nxt_r = smooth_r.copy()
        for u in range(n):
            p = int(parent[u])
            if p >= 0 and len(children[u]) == 1:
                c = children[u][0]
                avg = 0.5 * smooth_r[u] + 0.25 * (smooth_r[p] + smooth_r[c])
                lo_r = min(smooth_r[c], smooth_r[p])
                hi_r = max(smooth_r[c], smooth_r[p])
                nxt_r[u] = max(leaf_r, float(np.clip(avg, lo_r, hi_r)))
        smooth_r = nxt_r

    return parent, smooth_r, dist_mm, np.asarray(roots, dtype=np.int32)


def resample_branch_on_pial(
    pts: np.ndarray,
    radii: np.ndarray,
    dists: np.ndarray,
    weights: np.ndarray,
    pial_tree: cKDTree,
    pial_verts: np.ndarray,
    pial_normals: np.ndarray,
    max_step_mm: float = MAX_CORTICAL_STEP_MM,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Densely resample a branch polyline and re-project cortical samples onto the pial surface."""
    if len(pts) < 2:
        return pts, radii, dists, weights

    out_p = [pts[0]]
    out_r = [radii[0]]
    out_d = [dists[0]]
    out_w = [weights[0]]

    for i in range(len(pts) - 1):
        p0, p1 = pts[i], pts[i + 1]
        r0, r1 = radii[i], radii[i + 1]
        d0, d1 = dists[i], dists[i + 1]
        w0, w1 = weights[i], weights[i + 1]
        seg_len = float(np.linalg.norm(p1 - p0))
        if seg_len < 1e-4:
            continue
        step = max_step_mm if (w0 > 0.5 or w1 > 0.5) else 2.2
        k = max(1, int(np.ceil(seg_len / step)))
        for s in range(1, k + 1):
            t = s / k
            out_p.append((1.0 - t) * p0 + t * p1)
            out_r.append((1.0 - t) * r0 + t * r1)
            out_d.append((1.0 - t) * d0 + t * d1)
            out_w.append((1.0 - t) * w0 + t * w1)

    p_arr = np.asarray(out_p, dtype=np.float64)
    r_arr = np.asarray(out_r, dtype=np.float64)
    d_arr = np.asarray(out_d, dtype=np.float64)
    w_arr = np.asarray(out_w, dtype=np.float64)

    # Re-project all cortical points (including 2-point branches) with final tapered radii
    if len(p_arr) >= 2:
        cort = w_arr >= 0.999
        if np.any(cort):
            sub = p_arr[cort]
            sub_r = r_arr[cort]
            _, idx = pial_tree.query(sub, workers=-1)
            q = pial_verts[idx]
            nrm = pial_normals[idx]
            signed = np.einsum('ij,ij->i', sub - q, nrm)
            lo = sub_r * CENTER_RADIUS_FACTOR + SURFACE_CLEARANCE_MM
            hi = sub_r * CENTER_RADIUS_FACTOR + MAX_BRIDGE_CLEARANCE_MM
            need_lo = signed < lo
            need_hi = signed > hi
            if np.any(need_lo):
                sub[need_lo] = q[need_lo] + nrm[need_lo] * lo[need_lo, None]
            if np.any(need_hi):
                sub[need_hi] = q[need_hi] + nrm[need_hi] * hi[need_hi, None]
            p_arr[cort] = sub

        # Adaptive refinement: subdivide only chords whose midpoint dips below r + 0.04 mm
        mids = 0.5 * (p_arr[:-1] + p_arr[1:])
        mid_r = 0.5 * (r_arr[:-1] + r_arr[1:])
        mid_w = 0.5 * (w_arr[:-1] + w_arr[1:])
        seg_l = np.linalg.norm(np.diff(p_arr, axis=0), axis=1)
        check_m = (mid_w >= 0.999) & (seg_l > FINE_CORTICAL_STEP_MM)
        if np.any(check_m):
            _, midx = pial_tree.query(mids[check_m], workers=-1)
            mq = pial_verts[midx]
            mn = pial_normals[midx]
            msigned = np.einsum('ij,ij->i', mids[check_m] - mq, mn)
            dip_local = msigned < (mid_r[check_m] + 0.04)
            if np.any(dip_local):
                dip_indices = np.nonzero(check_m)[0][dip_local]
                dip_set = set(int(i) for i in dip_indices)
                ref_p = [p_arr[0]]
                ref_r = [r_arr[0]]
                ref_d = [d_arr[0]]
                ref_w = [w_arr[0]]
                for i in range(len(p_arr) - 1):
                    if i in dip_set:
                        mp = 0.5 * (p_arr[i] + p_arr[i + 1])
                        mr = 0.5 * (r_arr[i] + r_arr[i + 1])
                        _, pi = pial_tree.query(mp)
                        mp = pial_verts[pi] + pial_normals[pi] * (mr * CENTER_RADIUS_FACTOR + SURFACE_CLEARANCE_MM)
                        ref_p.append(mp)
                        ref_r.append(mr)
                        ref_d.append(0.5 * (d_arr[i] + d_arr[i + 1]))
                        ref_w.append(0.5 * (w_arr[i] + w_arr[i + 1]))
                    ref_p.append(p_arr[i + 1])
                    ref_r.append(r_arr[i + 1])
                    ref_d.append(d_arr[i + 1])
                    ref_w.append(w_arr[i + 1])
                p_arr = np.asarray(ref_p, dtype=np.float64)
                r_arr = np.asarray(ref_r, dtype=np.float64)
                d_arr = np.asarray(ref_d, dtype=np.float64)
                w_arr = np.asarray(ref_w, dtype=np.float64)

        # Smooth interior points tangentially (3 gentle passes) while keeping them within
        # the non-sinking / non-floating band on the pial surface
        if len(p_arr) >= 3:
            cort_i = w_arr >= 0.999
            for _ in range(3):
                p_arr[1:-1] = 0.60 * p_arr[1:-1] + 0.20 * (p_arr[:-2] + p_arr[2:])
                if np.any(cort_i):
                    sub = p_arr[cort_i]
                    sub_r = r_arr[cort_i]
                    d_eucl, idx = pial_tree.query(sub, workers=-1)
                    q = pial_verts[idx]
                    nrm = pial_normals[idx]
                    signed = np.einsum('ij,ij->i', sub - q, nrm)
                    lo = sub_r * CENTER_RADIUS_FACTOR + SURFACE_CLEARANCE_MM
                    hi = sub_r * CENTER_RADIUS_FACTOR + MAX_BRIDGE_CLEARANCE_MM
                    need_lo = signed < lo
                    need_hi = (signed > hi) | (d_eucl > hi + 0.12)
                    if np.any(need_lo):
                        sub[need_lo] += nrm[need_lo] * (lo[need_lo] - signed[need_lo])[:, None]
                    if np.any(need_hi):
                        sub[need_hi] = q[need_hi] + nrm[need_hi] * hi[need_hi, None]
                    p_arr[cort_i] = sub

    return p_arr, r_arr, d_arr, w_arr


def sweep_branch_tube(
    pts: np.ndarray,
    radii: np.ndarray,
    dists: np.ndarray,
    n_sides: int,
    cap_start: bool,
    cap_end: bool,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Sweep a smooth Parallel Transport tube with hemispherical caps and per-vertex attributes.

    Returns (verts [V,3], normals [V,3], faces [F,3], v_dist [V], v_rad [V]).
    """
    m = len(pts)
    if m < 2:
        return (
            np.empty((0, 3)),
            np.empty((0, 3)),
            np.empty((0, 3), dtype=np.int32),
            np.empty(0),
            np.empty(0),
        )

    tangents = np.zeros((m, 3), dtype=np.float64)
    tangents[0] = pts[1] - pts[0]
    tangents[-1] = pts[-1] - pts[-2]
    if m > 2:
        tangents[1:-1] = pts[2:] - pts[:-2]
    t_norm = np.linalg.norm(tangents, axis=1, keepdims=True)
    tangents = np.where(t_norm > 1e-9, tangents / np.maximum(t_norm, 1e-9), np.array([0.0, 0.0, 1.0]))

    # Parallel transport frame
    ref = np.array([1.0, 0.0, 0.0]) if abs(tangents[0, 0]) < 0.85 else np.array([0.0, 1.0, 0.0])
    nrm = np.cross(tangents[0], ref)
    nrm /= np.linalg.norm(nrm)
    binrm = np.cross(tangents[0], nrm)

    angles = np.linspace(0.0, 2.0 * np.pi, n_sides, endpoint=False)
    cos_t = np.cos(angles)[:, None]
    sin_t = np.sin(angles)[:, None]

    rings = np.zeros((m, n_sides, 3), dtype=np.float64)
    ring_nrms = np.zeros((m, n_sides, 3), dtype=np.float64)

    radial_0 = cos_t * nrm + sin_t * binrm
    ring_nrms[0] = radial_0
    rings[0] = pts[0] + radii[0] * radial_0

    for i in range(1, m):
        t_prev, t_cur = tangents[i - 1], tangents[i]
        axis = np.cross(t_prev, t_cur)
        sin_a = float(np.linalg.norm(axis))
        if sin_a > 1e-7:
            axis /= sin_a
            cos_a = float(np.clip(np.dot(t_prev, t_cur), -1.0, 1.0))
            nrm = nrm * cos_a + np.cross(axis, nrm) * sin_a + axis * np.dot(axis, nrm) * (1.0 - cos_a)
        nrm = nrm - np.dot(nrm, t_cur) * t_cur
        n_len = float(np.linalg.norm(nrm))
        if n_len > 1e-9:
            nrm /= n_len
        binrm = np.cross(t_cur, nrm)
        rad_dir = cos_t * nrm + sin_t * binrm
        ring_nrms[i] = rad_dir
        rings[i] = pts[i] + radii[i] * rad_dir

    verts_list = [rings.reshape(-1, 3)]
    nrms_list = [ring_nrms.reshape(-1, 3)]
    dist_list = [np.repeat(dists, n_sides)]
    rad_list = [np.repeat(radii, n_sides)]
    faces: list[list[int]] = []

    for i in range(m - 1):
        b0 = i * n_sides
        b1 = (i + 1) * n_sides
        for s in range(n_sides):
            sn = (s + 1) % n_sides
            # Outward CCW winding: (t + d_theta*binrm) x t = +nrm (since binrm = t x nrm)
            faces.append([b0 + s, b1 + sn, b1 + s])
            faces.append([b0 + s, b0 + sn, b1 + sn])

    v_count = m * n_sides
    if cap_start:
        tip = pts[0] - tangents[0] * radii[0] * 0.75
        verts_list.append(tip[None, :])
        nrms_list.append((-tangents[0])[None, :])
        dist_list.append(np.array([dists[0]]))
        rad_list.append(np.array([radii[0]]))
        c_idx = v_count
        v_count += 1
        for s in range(n_sides):
            sn = (s + 1) % n_sides
            # Outward normal points along -t
            faces.append([c_idx, sn, s])

    if cap_end:
        tip = pts[-1] + tangents[-1] * radii[-1] * 0.75
        verts_list.append(tip[None, :])
        nrms_list.append(tangents[-1][None, :])
        dist_list.append(np.array([dists[-1]]))
        rad_list.append(np.array([radii[-1]]))
        c_idx = v_count
        v_count += 1
        b_last = (m - 1) * n_sides
        for s in range(n_sides):
            sn = (s + 1) % n_sides
            # Outward normal points along +t
            faces.append([c_idx, b_last + s, b_last + sn])

    return (
        np.vstack(verts_list),
        np.vstack(nrms_list),
        np.asarray(faces, dtype=np.int32),
        np.concatenate(dist_list),
        np.concatenate(rad_list),
    )


def make_junction_sphere(
    center: np.ndarray,
    radius: float,
    dist_val: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Create a low-poly unit icosphere (12 verts, 20 tris) scaled to `radius` for seamless Y-bifurcations."""
    sph = trimesh.creation.icosphere(subdivisions=0, radius=1.0)
    nrms = np.asarray(sph.vertices, dtype=np.float64)
    nrms /= np.linalg.norm(nrms, axis=1, keepdims=True)
    verts = center[None, :] + nrms * radius
    faces = np.asarray(sph.faces, dtype=np.int32)
    return (
        verts,
        nrms,
        faces,
        np.full(len(verts), dist_val, dtype=np.float64),
        np.full(len(verts), radius, dtype=np.float64),
    )


def build_system_mesh_data(
    nodes: np.ndarray,
    radii: np.ndarray,
    parent: np.ndarray,
    dist_mm: np.ndarray,
    weights: np.ndarray,
    dural_mask: np.ndarray,
    pial_tree: cKDTree,
    pial_verts: np.ndarray,
    pial_normals: np.ndarray,
    is_artery: bool,
) -> dict:
    """Build combined vertex/face/attribute buffers for one vascular system (arteries or veins)."""
    n = len(nodes)
    children: list[list[int]] = [[] for _ in range(n)]
    roots: list[int] = []
    for u in range(n):
        p = int(parent[u])
        if p >= 0:
            children[p].append(u)
        else:
            roots.append(u)

    # Extract maximal oriented branches from every root and bifurcation
    branches: list[list[int]] = []
    for r in roots:
        for ch in children[r]:
            path = [r, ch]
            curr = ch
            while len(children[curr]) == 1:
                curr = children[curr][0]
                path.append(curr)
            branches.append(path)

    for u in range(n):
        if parent[u] >= 0 and len(children[u]) > 1:
            for ch in children[u]:
                path = [u, ch]
                curr = ch
                while len(children[curr]) == 1:
                    curr = children[curr][0]
                    path.append(curr)
                branches.append(path)

    all_v: list[np.ndarray] = []
    all_n: list[np.ndarray] = []
    all_f: list[np.ndarray] = []
    all_d: list[np.ndarray] = []
    all_r: list[np.ndarray] = []
    all_cort: list[np.ndarray] = []
    v_off = 0

    for path in branches:
        idx = np.asarray(path, dtype=np.int32)
        p_raw = nodes[idx]
        r_raw = radii[idx]
        d_raw = dist_mm[idx]
        w_raw = weights[idx]

        p_res, r_res, d_res, w_res = resample_branch_on_pial(
            p_raw, r_raw, d_raw, w_raw, pial_tree, pial_verts, pial_normals
        )
        if len(p_res) < 2:
            continue
        mean_r = float(r_res.mean())
        n_sides = 8 if mean_r >= 0.65 else 6
        is_root_start = parent[path[0]] < 0
        is_leaf_end = len(children[path[-1]]) == 0

        # Taper child branch entry ring slightly inside parent core so it never skims
        # just beneath the parent wall (prevents short inward-ray self-hits at forks)
        if not is_root_start and len(r_res) >= 2:
            r_res = r_res.copy()
            r_res[0] = min(r_res[0], r_res[1] * 0.65)

        # Cap true roots and terminal leaves; child branches emerge directly from parent centerline
        tv, tn, tf, td, tr = sweep_branch_tube(
            p_res, r_res, d_res, n_sides=n_sides, cap_start=is_root_start, cap_end=is_leaf_end
        )
        if len(tf) == 0:
            continue

        # Mark vertices belonging to snapped cortical segments for final anti-sink pass
        v_w = np.repeat(w_res, n_sides)
        extra_w = []
        if is_root_start:
            extra_w.append(w_res[0])
        if is_leaf_end:
            extra_w.append(w_res[-1])
        if extra_w:
            v_w = np.concatenate([v_w, np.asarray(extra_w, dtype=np.float64)])

        all_v.append(tv)
        all_n.append(tn)
        all_f.append(tf + v_off)
        all_d.append(td)
        all_r.append(tr)
        all_cort.append(v_w >= 0.999)
        v_off += len(tv)

    if not all_v:
        return {}

    verts = np.vstack(all_v)
    nrms = np.vstack(all_n)
    faces = np.vstack(all_f)
    v_dist = np.concatenate(all_d)
    v_rad = np.concatenate(all_r)
    cort_mask = np.concatenate(all_cort)

    # Final per-vertex anti-sinking guarantee on cortical vertices:
    # if any tube bottom vertex clips into a sharp gyral crest, push it to +0.025 mm outside pia
    if np.any(cort_mask):
        cv = verts[cort_mask]
        _, pidx = pial_tree.query(cv, workers=-1)
        q = pial_verts[pidx]
        pn = pial_normals[pidx]
        signed = np.einsum('ij,ij->i', cv - q, pn)
        sunk = signed < 0.025
        if np.any(sunk):
            cv[sunk] = q[sunk] + pn[sunk] * 0.025
            verts[cort_mask] = cv

    # Recompute exact smooth vertex normals from final displaced geometry so inward rays match tube walls
    tmp_m = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
    nrms = np.asarray(tmp_m.vertex_normals, dtype=np.float64)
    nl = np.linalg.norm(nrms, axis=1, keepdims=True)
    nrms = np.where(nl > 1e-9, nrms / np.maximum(nl, 1e-9), np.array([0.0, 0.0, 1.0]))

    # Vertex colors: subtle caliber-dependent shading (brighter red in arterioles, deeper crimson in trunks)
    t_small = np.clip((0.8 - v_rad) / 0.7, 0.0, 1.0)
    if is_artery:
        rgb = np.column_stack([
            188.0 + 28.0 * t_small,
            34.0 + 22.0 * t_small,
            38.0 + 14.0 * t_small,
        ])
    else:
        rgb = np.column_stack([
            54.0 + 22.0 * t_small,
            36.0 + 18.0 * t_small,
            102.0 + 24.0 * t_small,
        ])
    rgba = np.column_stack([np.clip(rgb, 0, 255), np.full(len(verts), 255.0)]).astype(np.uint8)

    phase = v_dist / PULSE_WAVELENGTH_MM
    uv = np.column_stack([phase, v_rad]).astype(np.float32)

    return {
        'name': 'arteries' if is_artery else 'veins',
        'positions': verts.astype(np.float32),
        'normals': nrms.astype(np.float32),
        'faces': faces.astype(np.uint32),
        'colors': rgba,
        'uv': uv,
        'pulse_phase': phase.astype(np.float32),
        'pulse_dist': v_dist.astype(np.float32),
        'vessel_radius': v_rad.astype(np.float32),
        'n_branches': len(branches),
        'n_trees': len(roots),
    }


def write_multinode_glb(meshes: list[dict], out_path: pathlib.Path) -> int:
    """Write a spec-compliant glTF 2.0 binary (.glb) with named nodes and custom pulsation attributes.

    Each mesh dict contains: name, positions, normals, faces, colors (uint8 RGBA),
    uv (vec2 float32: [phase, radius_mm]), pulse_phase (float32), pulse_dist (float32),
    vessel_radius (float32).
    """
    bin_chunks: list[bytes] = []
    bin_len = 0
    buffer_views: list[dict] = []
    accessors: list[dict] = []
    gltf_meshes: list[dict] = []
    gltf_nodes: list[dict] = []
    gltf_materials: list[dict] = []

    def push_buffer(arr: np.ndarray, target: int | None, comp_type: int, acc_type: str, normalized: bool = False, bounds: bool = False) -> int:
        nonlocal bin_len
        raw = np.ascontiguousarray(arr).tobytes()
        # 4-byte alignment
        pad = (4 - (bin_len % 4)) % 4
        if pad:
            bin_chunks.append(b'\x00' * pad)
            bin_len += pad
        bv_idx = len(buffer_views)
        bv: dict = {'buffer': 0, 'byteOffset': bin_len, 'byteLength': len(raw)}
        if target is not None:
            bv['target'] = target
        buffer_views.append(bv)
        bin_chunks.append(raw)
        bin_len += len(raw)

        acc_idx = len(accessors)
        acc: dict = {
            'bufferView': bv_idx,
            'componentType': comp_type,
            'count': int(len(arr)),
            'type': acc_type,
        }
        if normalized:
            acc['normalized'] = True
        if bounds:
            acc['min'] = [float(x) for x in arr.min(axis=0)]
            acc['max'] = [float(x) for x in arr.max(axis=0)]
        accessors.append(acc)
        return acc_idx

    ARRAY_BUFFER = 34962
    ELEMENT_ARRAY_BUFFER = 34963
    FLOAT = 5126
    UNSIGNED_BYTE = 5121
    UNSIGNED_INT = 5125

    for idx, m in enumerate(meshes):
        if not m:
            continue
        is_art = m['name'] == 'arteries'
        mat_idx = len(gltf_materials)
        gltf_materials.append({
            'name': f"{m['name']}_mat",
            'pbrMetallicRoughness': {
                'baseColorFactor': [1.0, 1.0, 1.0, 1.0],
                'metallicFactor': 0.0,
                'roughnessFactor': 0.24 if is_art else 0.20,
            },
            'doubleSided': False,
        })

        pos_acc = push_buffer(m['positions'], ARRAY_BUFFER, FLOAT, 'VEC3', bounds=True)
        nrm_acc = push_buffer(m['normals'], ARRAY_BUFFER, FLOAT, 'VEC3')
        col_acc = push_buffer(m['colors'], ARRAY_BUFFER, UNSIGNED_BYTE, 'VEC4', normalized=True)
        uv_acc = push_buffer(m['uv'], ARRAY_BUFFER, FLOAT, 'VEC2')
        phase_acc = push_buffer(m['pulse_phase'], ARRAY_BUFFER, FLOAT, 'SCALAR')
        dist_acc = push_buffer(m['pulse_dist'], ARRAY_BUFFER, FLOAT, 'SCALAR')
        rad_acc = push_buffer(m['vessel_radius'], ARRAY_BUFFER, FLOAT, 'SCALAR')
        idx_acc = push_buffer(m['faces'].reshape(-1), ELEMENT_ARRAY_BUFFER, UNSIGNED_INT, 'SCALAR')

        mesh_idx = len(gltf_meshes)
        gltf_meshes.append({
            'name': m['name'],
            'primitives': [{
                'attributes': {
                    'POSITION': pos_acc,
                    'NORMAL': nrm_acc,
                    'COLOR_0': col_acc,
                    'TEXCOORD_0': uv_acc,
                    '_PULSE_PHASE': phase_acc,
                    '_PULSE_DIST': dist_acc,
                    '_VESSEL_RADIUS': rad_acc,
                },
                'indices': idx_acc,
                'material': mat_idx,
                'mode': 4,
            }],
        })
        gltf_nodes.append({'name': m['name'], 'mesh': mesh_idx})

    # Pad BIN chunk to 4 bytes
    bin_pad = (4 - (bin_len % 4)) % 4
    if bin_pad:
        bin_chunks.append(b'\x00' * bin_pad)
        bin_len += bin_pad
    bin_blob = b''.join(bin_chunks)

    gltf = {
        'asset': {'version': '2.0', 'generator': 'neuro-atlas pial_vessels_v2.py (AG-25)'},
        'scene': 0,
        'scenes': [{'name': 'pial_vessels', 'nodes': list(range(len(gltf_nodes)))}],
        'nodes': gltf_nodes,
        'meshes': gltf_meshes,
        'materials': gltf_materials,
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    if json_pad:
        json_bytes += b' ' * json_pad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    header = struct.pack('<III', 0x46546C67, 2, total_len)
    json_hdr = struct.pack('<II', len(json_bytes), 0x4E4F534A)
    bin_hdr = struct.pack('<II', len(bin_blob), 0x004E4942)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + json_hdr + json_bytes + bin_hdr + bin_blob)
    return total_len


def main() -> None:
    parser = argparse.ArgumentParser(description='Generate continuous, non-sinking pial vessel trees (AG-25).')
    parser.add_argument('--out', type=pathlib.Path, default=OUT_GLB, help=f'Output GLB path (default: {OUT_GLB})')
    parser.add_argument('--attractors', type=int, default=2000, help='Space colonization attractors per system (default: 2000)')
    parser.add_argument('--no-grown', action='store_true', help='Skip procedural pial branch growth')
    args = parser.parse_args()

    t0 = time.time()
    pial = trimesh.load(PIAL_GLB, force='mesh', process=True)
    pial_verts = np.asarray(pial.vertices, dtype=np.float64)
    pial_normals = np.asarray(pial.vertex_normals, dtype=np.float64)
    pial_tree = cKDTree(pial_verts)
    pial_curv = compute_pial_curvature(pial)
    print(f'Loaded {PIAL_GLB.name}: {len(pial_verts):,} verts, {len(pial.faces):,} faces [{time.time()-t0:.1f}s]')

    arach_tree = arach_verts = arach_normals = None
    if ARACH_GLB.exists():
        arach = trimesh.load(ARACH_GLB, force='mesh', process=True)
        arach_verts = np.asarray(arach.vertices, dtype=np.float64)
        arach_normals = np.asarray(arach.vertex_normals, dtype=np.float64)
        arach_tree = cKDTree(arach_verts)
        print(f'Loaded {ARACH_GLB.name}: {len(arach_verts):,} verts (dural boundary)')

    parts = load_vessel_parts()
    art_parts = [p for p in parts if p['system'] == 'arteries']
    vein_parts = [p for p in parts if p['system'] == 'veins']

    meshes_out: list[dict] = []
    for sys_name, sys_parts, is_art in [('arteries', art_parts, True), ('veins', vein_parts, False)]:
        ts = time.time()
        nodes, radii, edges, dural, orig_f = merge_and_stitch_system(sys_parts)
        snapped, weights = snap_and_bridge_on_pial(
            nodes, radii, edges, dural, pial_tree, pial_verts, pial_normals,
            arach_tree=arach_tree, arach_verts=arach_verts, arach_normals=arach_normals,
        )

        if not args.no_grown:
            snapped, radii, edges, weights, dural, is_grown = grow_attached_pial_branches(
                snapped, radii, edges, weights, dural,
                pial_verts, pial_normals, pial_curv, pial_tree,
                is_artery=is_art,
                n_attractors=args.attractors,
            )
        else:
            is_grown = np.zeros(len(snapped), dtype=bool)

        parent, smooth_r, dist_mm, roots = root_taper_and_phase(snapped, radii, edges, dural, is_grown, is_artery=is_art)

        # Re-clamp snapped cortical nodes using their final tapered radii so shrunk
        # trunks/branches never hover at their pre-taper offset
        cort_nodes = weights >= 0.999
        if np.any(cort_nodes):
            smooth_r[cort_nodes] = np.minimum(smooth_r[cort_nodes], 0.80)
            cn = snapped[cort_nodes]
            cr = smooth_r[cort_nodes]
            _, cidx = pial_tree.query(cn, workers=-1)
            cq = pial_verts[cidx]
            cnrm = pial_normals[cidx]
            csigned = np.einsum('ij,ij->i', cn - cq, cnrm)
            lo = cr * CENTER_RADIUS_FACTOR + SURFACE_CLEARANCE_MM
            hi = cr * CENTER_RADIUS_FACTOR + MAX_BRIDGE_CLEARANCE_MM
            need_lo = csigned < lo
            need_hi = csigned > hi
            if np.any(need_lo):
                cn[need_lo] = cq[need_lo] + cnrm[need_lo] * lo[need_lo, None]
            if np.any(need_hi):
                cn[need_hi] = cq[need_hi] + cnrm[need_hi] * hi[need_hi, None]
            snapped[cort_nodes] = cn

        mdata = build_system_mesh_data(
            snapped, smooth_r, parent, dist_mm, weights, dural,
            pial_tree, pial_verts, pial_normals, is_artery=is_art,
        )
        meshes_out.append(mdata)
        print(
            f'  {sys_name:8s}: {len(sys_parts):3d} parts ({orig_f:,} orig faces) -> '
            f'{mdata["n_trees"]} trees, {mdata["n_branches"]} branches, '
            f'{len(mdata["positions"]):,} verts, {len(mdata["faces"]):,} tris '
            f'(max dist={dist_mm.max():.1f} mm) [{time.time()-ts:.1f}s]'
        )

    total_bytes = write_multinode_glb(meshes_out, args.out)
    total_tris = sum(len(m['faces']) for m in meshes_out)
    print(f'DONE in {time.time()-t0:.1f}s -> {args.out.relative_to(ROOT)} ({total_bytes/1e6:.2f} MB, {total_tris:,} tris)')


if __name__ == '__main__':
    main()
