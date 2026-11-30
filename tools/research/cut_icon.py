"""
Turn research icons drawn on a flat background (a light / grey checkerboard baked into the picture, or black)
into 96 x 96 transparent PNGs for art/research (then run tools/atlas/pack_atlas.py assets/resources research).

    One icon:      python tools/research/cut_icon.py <source.png> art/research/<name>.png
    Icon sheet:    python tools/research/cut_icon.py <sheet.png> art/research --grid COLSxROWS --names a,b,-,c
                   (cells left to right, top to bottom; "-" skips a cell)

The background reachable from the border is removed. Its edge (the soft glow) gets an alpha from how far each
pixel is from the nearest background colour and is un-mixed from it; whatever the glow encloses (dark outlines)
stays opaque. Each icon is cropped to its content, centred on a square and scaled down (premultiplied).
"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

SIZE = 96
MARGIN = 0.03   # empty border around the content, share of the square

def border_pixels(im):
    return np.concatenate([im[:3].reshape(-1, 3), im[-3:].reshape(-1, 3), im[:, :3].reshape(-1, 3), im[:, -3:].reshape(-1, 3)])

def matte(im, border=None):
    """RGB float array -> (rgb, alpha) with the border background removed (border: background samples)."""
    h, w, _ = im.shape
    if border is None: border = border_pixels(im)
    dark = np.median(border.max(axis=1)) < 40
    chroma = im.max(axis=2) - im.min(axis=2)
    bright = im.mean(axis=2)
    if dark:
        bg_like = im.max(axis=2) < 28
    else:
        b = border.mean(axis=1)
        lo, hi = np.percentile(b, 10), np.percentile(b, 90)   # the two checker greys (or one white)
        bg_like = (chroma < 24) & (bright > lo - 20) & (bright < hi + 15)   # the greys and the blur between them
    lab, _ = ndimage.label(bg_like)
    edge_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge_labels))
    # Nearest background colour of every pixel (the checker square next to it).
    dist, (iy, ix) = ndimage.distance_transform_edt(~bg, return_indices=True)
    B = im[iy, ix]
    span = np.maximum(B, 255 - B)
    a = np.clip((np.abs(im - B) / np.maximum(span, 1)).max(axis=2) * (1.6 if not dark else 1.0), 0, 1)
    band = max(4, int(min(h, w) / (14 if dark else 40)))
    alpha = np.where(bg, 0.0, np.where(dist <= band, a, 1.0)).astype(np.float32)
    # Everything the glow encloses is opaque (dark outlines inside the icon).
    core = alpha > 0.5
    solid = ndimage.binary_fill_holes(core)
    # ...except big background-coloured gaps (between a shape and its glow ring).
    holes, nh = ndimage.label(solid & ~core)
    if nh:
        area = ndimage.sum(np.ones_like(alpha), holes, range(1, nh + 1))
        flat = ndimage.mean(bg_like.astype(np.float32), holes, range(1, nh + 1))
        for k in range(nh):
            if area[k] > h * w * 0.0004 and flat[k] > 0.8:
                solid[holes == k + 1] = False
    # ...and background-coloured blobs (thicker than an outline) that the fill closed.
    darkpix = solid & ~core & bg_like
    if darkpix.any():
        thick = ndimage.distance_transform_edt(darkpix) > 4
        blobs, nb = ndimage.label(darkpix)
        for k in set(np.unique(blobs[thick])) - {0}:
            solid[blobs == k] = False
    alpha[solid] = 1.0
    rgb = im.copy()
    m = (~solid) & (alpha > 0.02)
    rgb[m] = np.clip((im[m] - (1 - alpha[m])[:, None] * B[m]) / alpha[m][:, None], 0, 255)
    alpha[alpha < 0.04] = 0
    # Bits of a neighbouring icon of the sheet: small groups touching the cell border.
    parts, n = ndimage.label(alpha > 0.1)
    if n > 1:
        mass = ndimage.sum(alpha, parts, range(1, n + 1))
        edge = set(np.unique(np.concatenate([parts[0], parts[-1], parts[:, 0], parts[:, -1]]))) - {0}
        for k in edge:
            if mass[k - 1] < 0.05 * mass.sum(): alpha[parts == k] = 0
    # Keep the icon only: the biggest group of pixels (with what lies close to it: sparks), not the edge of a
    # neighbouring icon of the sheet.
    groups, n = ndimage.label(ndimage.binary_dilation(alpha > 0.1, iterations=max(3, int(min(h, w) / 60))))
    if n > 1:
        mass = ndimage.sum(alpha, groups, range(1, n + 1))
        alpha[groups != 1 + int(np.argmax(mass))] = 0
    return rgb, alpha

def save_icon(rgb, alpha, dst, size=SIZE):
    ys, xs = np.where(alpha > 0.08)
    if len(xs) == 0: raise SystemExit('empty icon: ' + dst)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    side = int(max(x1 - x0, y1 - y0) * (1 + 2 * MARGIN))
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    canvas = np.zeros((side, side, 4), np.float32)
    sx, sy = cx - side // 2, cy - side // 2
    h, w = alpha.shape
    ax0, ay0, ax1, ay1 = max(0, sx), max(0, sy), min(w, sx + side), min(h, sy + side)
    canvas[ay0 - sy:ay1 - sy, ax0 - sx:ax1 - sx, :3] = rgb[ay0:ay1, ax0:ax1] * alpha[ay0:ay1, ax0:ax1, None]
    canvas[ay0 - sy:ay1 - sy, ax0 - sx:ax1 - sx, 3] = alpha[ay0:ay1, ax0:ax1] * 255
    small = np.asarray(Image.fromarray(canvas.astype(np.uint8), 'RGBA').resize((size, size), Image.LANCZOS)).astype(np.float32)
    al = small[..., 3:4]
    small[..., :3] = np.where(al > 0, np.clip(small[..., :3] * 255 / np.maximum(al, 1), 0, 255), 0)
    Image.fromarray(small.astype(np.uint8), 'RGBA').save(dst)

def main(argv):
    src, dst = argv[0], argv[1]
    im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
    if '--grid' not in argv:
        rgb, alpha = matte(im)
        save_icon(rgb, alpha, dst)
        return
    cols, rows = map(int, argv[argv.index('--grid') + 1].lower().split('x'))
    names = argv[argv.index('--names') + 1].split(',')
    h, w, _ = im.shape
    border = border_pixels(im)   # background colours of the whole sheet
    for i, name in enumerate(names):
        if name == '-' or i >= cols * rows: continue
        c, r = i % cols, i // cols
        cell = im[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols]
        rgb, alpha = matte(cell, border)
        save_icon(rgb, alpha, os.path.join(dst, name + '.png'))
        print('wrote', name)

if __name__ == '__main__':
    main(sys.argv[1:])
