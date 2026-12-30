"""Small, supersampled triangle renderer. Coordinates in camera pixels, depth in metres."""

from studio import gauss, norm, np, real


def triangles(nrows, ncols, wrap=True):
    i, j = np.mgrid[: nrows - 1, : ncols - (0 if wrap else 1)]
    k = i * ncols + j
    h = i * ncols + (j + 1) % ncols
    return np.stack((k, h, h + ncols, k, h + ncols, k + ncols), -1).reshape(-1, 3)


def vertex_normals(v, f):
    tri = v[f]
    face = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    N = np.zeros_like(v)
    for index in f.T:
        np.add.at(N, index, face)
    return norm(N)


def raster(xyz, tri, rgba, bounds, sub=3):
    """Depth-test the fragments. RGB is premultiplied before reconstruction."""
    x, y, r, b = bounds
    w, h = (r - x) * sub, (b - y) * sub
    uv = (xyz[:, :2] - (x - 0.5, y - 0.5)) * sub - 0.5
    q = uv[tri]
    mn = np.ceil(q.min(1)).astype(np.int32)
    mx = np.floor(q.max(1)).astype(np.int32)
    x0, y0 = np.maximum(mn, 0).T
    x1, y1 = np.minimum(mx, (w - 1, h - 1)).T
    a, b0, c = q.transpose(1, 0, 2)
    ux, uy = (b0 - a).T
    vx, vy = (c - a).T
    det = ux * vy - uy * vx
    count = (x1 - x0 + 1) * (y1 - y0 + 1)
    ok = (x1 >= x0) & (y1 >= y0) & (np.abs(det) > 1e-10)
    count = np.where(ok, count, 0)
    ids = np.repeat(np.arange(len(tri)), count)
    k = np.arange(len(ids)) - (np.cumsum(count) - count)[ids]
    j, i = np.divmod(k, (x1 - x0 + 1)[ids])
    j += y0[ids]
    i += x0[ids]
    dx = i - a[ids, 0]
    dy = j - a[ids, 1]
    u = (dx * vy[ids] - dy * vx[ids]) / det[ids]
    v = (dy * ux[ids] - dx * uy[ids]) / det[ids]
    hit = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1.000001)
    pixel = j[hit] * w + i[hit]
    corners = tri[ids[hit]]
    z = xyz[:, 2][corners]
    weight = np.stack((1.0 - u[hit] - v[hit], u[hit], v[hit]), axis=-1) / z
    invdepth = weight.sum(1)
    front = np.zeros(w * h, dtype=invdepth.dtype)
    np.maximum.at(front, pixel, invdepth)
    visible = invdepth == front[pixel]
    weight = weight[visible] / invdepth[visible, None]
    a = np.einsum("ijk,ij->ik", rgba[corners[visible]], weight)
    data = np.zeros((h * w, 4), "f4")
    data[pixel[visible], :3] = a[:, :3] * a[:, 3, None]
    data[pixel[visible], 3] = a[:, 3]
    q = data.reshape(h // sub, sub, w // sub, sub, 4).mean((1, 3))
    return q


def silhouette_mix(view, samples, amount, soft=0.45):
    a = gauss(samples, soft)
    view[:] += real(amount) * (a[..., :3] - view * a[..., 3, None])
