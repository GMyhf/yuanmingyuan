"""Reuse the motion pass to locate cloth and silhouettes. One plate per active shot."""

from studio import grid
from media import Plate
from reproject import HallPass, blendfields


def registration(source, n):
    return HallPass(Plate(n, source)) if n in (13, 21) else None


def mapped(hall, t):
    layers = hall.resolve(t)
    box, field, D, U = blendfields(layers)
    x, y, r, b = box
    inv = grid((x + hall.p.x, y + hall.p.y, r + hall.p.x, b + hall.p.y))
    return (
        (x + hall.p.x, y + hall.p.y, r + hall.p.x, b + hall.p.y),
        inv[0] + field[0],
        inv[1] + field[1],
        D,
        U,
    )
