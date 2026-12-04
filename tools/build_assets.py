# Build-time asset prep: source photo -> portrait.png (R=luminance, A=mask) + depth.png
# Run: python3 tools/build_assets.py <photo>   (source photo is NOT committed)
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
src = Image.open(sys.argv[1]).convert("RGB")
W = 900; H = round(src.height * W / src.width)
im = np.asarray(src.resize((W, H), Image.LANCZOS)).astype(np.float32)
# --- background: flood-fill the light wall from the borders
border = np.concatenate([im[0], im[-1], im[:, 0], im[:, -1]])
wall = np.median(border[border.mean(1) > 150], axis=0)
dist = np.sqrt(((im - wall) ** 2).sum(2))
cand = dist < 38
lab, n = nd.label(cand)
edge_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
bg = np.isin(lab, list(edge_labels))
fg = ~bg
fg = nd.binary_opening(fg, iterations=1)
lab2, n2 = nd.label(fg); sizes = nd.sum(fg, lab2, range(1, n2 + 1))
fg = lab2 == (np.argmax(sizes) + 1)
fg = nd.binary_fill_holes(fg)
fg_core = nd.binary_erosion(fg, iterations=3)   # drop the bright wall fringe around hair
mask = Image.fromarray((fg_core * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))
# --- luminance with tuned levels (skin mid, highlights bright, hair dark but with sheen)
lum = (0.299 * im[..., 0] + 0.587 * im[..., 1] + 0.114 * im[..., 2]) / 255
g = Image.fromarray((lum * 255).astype(np.uint8))
# local contrast (unsharp) so freckles/eyes/strands read in glyphs
g = g.filter(ImageFilter.UnsharpMask(radius=6, percent=160, threshold=2))
l = np.asarray(g).astype(np.float32) / 255
# histogram-equalise inside the subject so skin, hair sheen and earrings separate cleanly
vals = np.sort(l[fg_core]); ranks = np.searchsorted(vals, l) / len(vals)
l = np.clip(ranks, 0, 1) ** 1.15
m = np.asarray(mask).astype(np.float32) / 255
rgba = np.zeros((H, W, 4), np.uint8)
rgba[..., 0] = (l * 255); rgba[..., 1] = (l * 255); rgba[..., 2] = (l * 255); rgba[..., 3] = (m * 255)
Image.fromarray(rgba, "RGBA").save("assets/portrait.png", optimize=True)
# --- depth: head ellipsoid + body falloff, only inside the mask (white = near)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
fx, fy = 0.525 * W, 0.55 * H   # face centre in normalised photo coords
rx, ry = 0.12 * W, 0.29 * H
e = ((xx - fx) / rx) ** 2 + ((yy - fy) / ry) ** 2
head = np.sqrt(np.clip(1 - e, 0, 1))
nose = np.exp(-(((xx - fx) / (0.03 * W)) ** 2 + ((yy - 0.59 * H) / (0.06 * H)) ** 2)) * 0.25
d = np.clip(0.35 * m + 0.6 * head + nose, 0, 1) * m
d = nd.gaussian_filter(d, 6)
# --- hair: dark, unsaturated, inside the subject, outside the face/neck and the pink top.
#     G = hair weight, B = hair weight x "tip" factor (strands move more the further they are from the crown)
f01 = im / 255
mx, mn = f01.max(2), f01.min(2); sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-3), 0)
pink = (f01[..., 0] > 0.45) & (f01[..., 2] > 0.25) & (f01[..., 1] < 0.35) & (sat > 0.45)
ny, nx = yy / H, xx / W
face = (((nx - 0.535) / 0.115) ** 2 + ((ny - 0.56) / 0.27) ** 2) < 1
neck = (np.abs(nx - 0.52) < 0.07) & (ny > 0.75)
hair = (mx < 0.42) & ~pink & (m > 0.5) & ~face & ~neck
hair = nd.binary_closing(nd.binary_opening(hair, iterations=1), iterations=3)
lab, n = nd.label(hair); sz = nd.sum(hair, lab, range(1, n + 1))
hair = np.isin(lab, 1 + np.where(sz > 400)[0])
hb = nd.gaussian_filter(hair.astype(np.float32), 3)
tip = np.clip((ny - 0.18) / 0.6, 0, 1) ** 1.2
rgb = np.stack([d, hb, hb * tip], -1)
Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8), "RGB").save("assets/depth.png", optimize=True)
print("hair %.1f%%" % (hair.mean() * 100))
print("portrait", W, H, "fg %.1f%%" % (fg.mean() * 100))
