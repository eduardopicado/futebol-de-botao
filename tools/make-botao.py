"""The botão's light and shade (src/assets/botao.webp), made by hand:

    npm run make:botao        (python3, with numpy and Pillow)

A botão modelled in 3D and lit once, baked into one picture laid over any
team's colours (src/game/table.ts draws the colours, then this over them).

Units are the table's: R = 5. The botão is a surface of revolution: a face
sunk a little inside a crowned rim, a rounded top edge, and a straight side
down to the felt. The camera is the table's own oblique one: a point at
height z shows (H - z) * K lower on the screen, so the top stays a circle
centred where the physics has it and the side shows DEPTH below it (DEPTH as
in table.ts; change one, change both, and MODEL there with them).

Lit, a colour becomes colour * m + s (m: how lit, s: the shine), which one
grey picture with alpha gives over any colour: alpha = 1 - m, grey = s / alpha.
"""
import sys
import numpy as np
from PIL import Image

R = 5.0
FACE = R * 0.72
DEPTH = 0.7
H = 1.2                 # thickness of a botão: about an eighth of its width
K = DEPTH / H
RECESS = 0.10           # the face sits this far down inside the rim
EDGE = 0.10             # the rounding of the top outer edge
PX = 40.0               # pixels per unit: sharp on an iPad's screen at the table's size
SS = 3                  # supersampling, each way
OUT = sys.argv[1] if len(sys.argv) > 1 else 'src/assets/botao.webp'

# the profile, z = h(r), sampled finely, and its slope
rs = np.linspace(0, R, 20001)
def profile(r):
    z = np.full_like(r, H - RECESS)
    # the face: a whisper of a dome
    z += 0.012 * (1 - (r / FACE) ** 2).clip(0)
    # the cove up from the face to the rim
    lo, hi = FACE - 0.12, FACE + 0.18
    t = ((r - lo) / (hi - lo)).clip(0, 1)
    t = t * t * (3 - 2 * t)
    # the rim: crowned across its width, highest in its middle
    mid, half = (FACE + R) / 2, (R - FACE) / 2
    crown = H - 0.06 * ((r - mid) / half) ** 2
    z = z * (1 - t) + crown * t
    # the top outer edge rounded off
    e0 = R - EDGE
    u = ((r - e0) / EDGE).clip(0, 1)
    z -= np.where(r > e0, EDGE * (1 - np.sqrt(1 - u ** 2)), 0) * 0.9
    return z
hz = profile(rs)
dh = np.gradient(hz, rs)

W0, W1 = -R - 0.15, R + 0.15
Y0, Y1 = -R - 0.15, R + DEPTH + 0.15
nx, ny = int(round((W1 - W0) * PX)), int(round((Y1 - Y0) * PX))
xs = W0 + (np.arange(nx * SS) + 0.5) / (PX * SS)
ys = Y0 + (np.arange(ny * SS) + 0.5) / (PX * SS)
X, Ys = np.meshgrid(xs, ys)

# march down each ray, from the top of the rim to the felt
hit = np.zeros(X.shape, bool)
side = np.zeros(X.shape, bool)
Zh = np.zeros(X.shape)
Yh = np.zeros(X.shape)
steps = 600
prev_out = np.ones(X.shape, bool)
for i in range(steps + 1):
    z = H + 0.05 - (H + 0.05) * i / steps
    y = Ys - (H - z) * K
    r = np.sqrt(X ** 2 + y ** 2)
    inside = r <= R
    top = np.interp(r.clip(0, R), rs, hz)
    now = (~hit) & inside & (z <= top)
    # came in through the side when it was outside the circle a step before
    side |= now & prev_out
    Zh = np.where(now, z, Zh)
    Yh = np.where(now, y, Yh)
    hit |= now
    prev_out = ~inside

r = np.sqrt(X ** 2 + Yh ** 2).clip(1e-6)
slope = np.interp(r.clip(0, R), rs, dh)
n = np.stack([-slope * X / r, -slope * Yh / r, np.ones_like(r)], -1)
n_side = np.stack([X / r, Yh / r, np.zeros_like(r)], -1)
n = np.where(side[..., None], n_side, n)
n /= np.linalg.norm(n, axis=-1, keepdims=True)

def unit(v):
    v = np.array(v, float)
    return v / np.linalg.norm(v)
L = unit([-0.55, -0.85, 1.25])        # the light, from the top left, as the shadows say
V = unit([0, K, 1])                   # towards the camera
Hv = unit(L + V)

ndl = (n @ L).clip(0)
amb, flat = 0.50, 1.0
kd = (flat - amb) / L[2]
m = amb + kd * ndl
# the side: in its own shade, a little lit towards the light
m = np.where(side, 0.42 + 0.10 * ndl, m)
# a little darker in the cove, where less light gets in
cove = np.exp(-((r - (FACE - 0.02)) / 0.12) ** 2) * (~side)
m *= 1 - 0.25 * cove

# the shine: a soft studio light close above the table, up and to the left,
# so its reflection sits on the top left of the face, as the eye expects
P = np.stack([X, Yh, Zh], -1)
lamp = np.array([-1.6, -9.5, 15.0])
Ll = lamp - P
Ll /= np.linalg.norm(Ll, axis=-1, keepdims=True)
Hl = Ll + V
Hl /= np.linalg.norm(Hl, axis=-1, keepdims=True)
ndh = (n * Hl).sum(-1).clip(0)
s = 0.55 * ndh ** 600 + 0.12 * ndh ** 80
# lacquer catches more light at grazing angles
fres = (1 - (n @ V).clip(0)) ** 4
s += 0.05 * fres * (~side)
s *= (ndl > 0)

m = np.where(hit, m, 1.0)
s = np.where(hit, s, 0.0)
# anything lit past the colour itself goes towards white
over = (m - 1).clip(0)
s = s + over * 0.3
m = m.clip(0, 1)
a = 1 - m
# alpha must hold the shine: where it cannot, the colour is washed further
need = (s > a)
a = np.where(need, s, a)

def down(img):
    return img.reshape(ny, SS, nx, SS).mean(axis=(1, 3))
A = down(a)
P = down(s)            # premultiplied grey
G = np.where(A > 1e-6, P / np.maximum(A, 1e-6), 0).clip(0, 1)
rgba = np.zeros((ny, nx, 4), np.uint8)
rgba[..., 0] = rgba[..., 1] = rgba[..., 2] = (G * 255 + 0.5).astype(np.uint8)
rgba[..., 3] = (A * 255 + 0.5).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save(OUT, lossless=True, quality=100, method=6)
print(OUT, nx, ny, 'origin', (W0, Y0), 'size', (W1 - W0, Y1 - Y0))
