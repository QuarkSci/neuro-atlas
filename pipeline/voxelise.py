"""Solid voxelisation of (not quite watertight) surface meshes: ray parity along x, y and z, majority vote."""
import numpy as np


def _parity(V, F, lo, n, h, ax):
    """Inside mask by counting crossings of the grid lines parallel to `ax`."""
    b, c = [(1, 2), (2, 0), (0, 1)][ax]
    # A tiny shift keeps the lines off vertices and edges that sit exactly on the grid.
    P = (V - lo) / h + np.array([1.3e-4, 2.1e-4, 1.7e-4])
    T = P[F]
    u, v, w = T[:, :, b], T[:, :, c], T[:, :, ax]
    den = (u[:, 1] - u[:, 0]) * (v[:, 2] - v[:, 0]) - (u[:, 2] - u[:, 0]) * (v[:, 1] - v[:, 0])
    ok = np.abs(den) > 1e-12
    u, v, w, den = u[ok], v[ok], w[ok], den[ok]
    i0, i1 = np.ceil(u.min(1)).astype(int).clip(0), np.floor(u.max(1)).astype(int).clip(None, n[b] - 1)
    j0, j1 = np.ceil(v.min(1)).astype(int).clip(0), np.floor(v.max(1)).astype(int).clip(None, n[c] - 1)
    nu, nv = (i1 - i0 + 1).clip(0), (j1 - j0 + 1).clip(0)
    cnt = nu * nv
    t = np.repeat(np.arange(len(cnt)), cnt)
    k = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt)
    i, j = i0[t] + k // nv[t].clip(1), j0[t] + k % nv[t].clip(1)
    a = ((i - u[t, 0]) * (v[t, 2] - v[t, 0]) - (u[t, 2] - u[t, 0]) * (j - v[t, 0])) / den[t]
    e = ((u[t, 1] - u[t, 0]) * (j - v[t, 0]) - (i - u[t, 0]) * (v[t, 1] - v[t, 0])) / den[t]
    hit = (a >= 0) & (e >= 0) & (a + e <= 1)
    t, i, j, a, e = t[hit], i[hit], j[hit], a[hit], e[hit]
    z = w[t, 0] + a * (w[t, 1] - w[t, 0]) + e * (w[t, 2] - w[t, 0])
    # Each crossing flips every voxel beyond it.
    flips = np.zeros((n[b], n[c], n[ax] + 1), np.uint8)
    np.add.at(flips, (i, j, np.ceil(z).astype(int).clip(0, n[ax])), 1)
    m = (np.cumsum(flips, axis=2, dtype=np.uint16) & 1)[:, :, :-1].astype(bool)
    return np.moveaxis(m, (0, 1, 2), (b, c, ax))


def voxelise(mesh, lo, n, h):
    """Boolean grid (n) of the voxel centres lo + h·index that lie inside the mesh; works in the mesh's own window."""
    out = np.zeros(n, bool)
    a = np.floor((mesh.bounds[0] - lo) / h).astype(int).clip(0) - 1
    b = np.ceil((mesh.bounds[1] - lo) / h).astype(int) + 2
    a, b = a.clip(0), np.minimum(b, n)
    if (b <= a).any():
        return out
    k, o = b - a, lo + a * h
    V, F = np.asarray(mesh.vertices), np.asarray(mesh.faces)
    votes = sum(_parity(V, F, o, k, h, ax).astype(np.uint8) for ax in range(3))
    out[tuple(slice(p, q) for p, q in zip(a, b))] = votes >= 2
    return out
