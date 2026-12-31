#!/usr/bin/env python3
"""Whole-Map Quality (WMQ): compare predicted land-cover maps with human labels.

Two versions. Their scores must not be compared with each other.

    whole map    WMQ = A * sqrt(I * C) * sqrt(G * P)    the tiles are first put together into the map of a whole region
    tiles        WMQ = A * sqrt(I * C) * sqrt(P)        every tile is scored on its own; no positions are needed

    Pixels   A  correct pixels, weighted by their depth inside the label patch
    Patches  I  are the correct pixels in the core of a patch still connected?
             C  is the centre of the correct pixels still the centre of the patch?
    Layout   G  is the centre of each class still in place? (whole map only)
             P  are the classes present, and next to each other, in the right proportions?

Every term lies between 0 and 1 and equals 1 when the map is identical to the labels. The definitions are Eqs. (1)-(7)
and (A.1) of the LoessScape paper. mIoU and overall accuracy (OA) are calculated from the same pixels. Use the
whole-map version whenever the positions of the tiles are known.

Needs numpy, scipy, scikit-image and Pillow.

From Python (2-D uint8 arrays holding class indices from 0; 255 in the labels = not evaluated):

    from wmq import wmq, wmq_tiles
    result = wmq(label, prediction, tile=512)       # two maps of the whole region, rows run southwards
    result = wmq_tiles([(label1, prediction1), (label2, prediction2)])      # separate tiles
    print(100 * result["WMQ"], 100 * result["mIoU"])

From the command line, for LoessScape. The folder holds one predicted file per tile, named like the label file (.tif or
.png), with class codes as in the label files, or 0-13 with --index. The strip shared by the two regions is left out, as
in the paper, so the labels of both regions are needed.

    python wmq.py --data LoessScape --region B --level 0.95 --pred my_predictions
    python wmq.py --data LoessScape --region B --level 0.95 --pred my_predictions --version tiles

From the command line, for the tiles of any other dataset: two folders with files of the same names, holding class
indices from 0, and 255 where the labels are not to be evaluated.

    python wmq.py --labels my_labels --pred my_predictions --classes 7

Licence: CC BY-NC-SA 4.0, the same as the LoessScape dataset. No commercial use.
https://creativecommons.org/licenses/by-nc-sa/4.0/
"""
import argparse
import json
import os
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import label as connected

CODES = [12, 13, 21, 31, 32, 33, 43, 51, 52, 53, 54, 61, 62, 71]    # class codes in the LoessScape labels, in index order
TILE = {"0.475": 1024, "0.95": 512, "1.9": 256}                     # pixels per tile side
VOID = 255
CAP = 257            # largest depth
MIN_AREA = 16        # smaller patches and cores are not judged
WINDOWS = (1, 2, 4)  # window sides of P in the whole-map version, in tiles; the whole map is added


# ------------------------------------------------------------------------------------------------- shared by both versions
def _parts(values):
    """8-connected parts of equal value, numbered from 1; 0 = VOID."""
    return connected(values, background=VOID, connectivity=2)


def _depth(X, top=False, bottom=False, left=False, right=False):
    """Distance to the nearest edge pixel + 1, truncated and capped. The four flags make a side of X an edge."""
    edge = X == VOID
    dy, dx = X[1:] != X[:-1], X[:, 1:] != X[:, :-1]
    edge[1:] |= dy
    edge[:-1] |= dy
    edge[:, 1:] |= dx
    edge[:, :-1] |= dx
    for flag, line in ((top, edge[0]), (bottom, edge[-1]), (left, edge[:, 0]), (right, edge[:, -1])):
        if flag:
            line[:] = True
    if not edge.any():
        return np.full(X.shape, float(CAP))
    return np.minimum(np.floor(distance_transform_edt(~edge)) + 1, CAP)


def _clean(M, R, K):
    """Prediction with VOID outside the evaluated pixels and K - 1 where the value is not a class."""
    return np.where(R == VOID, VOID, np.where(M < K - 1, M, K - 1)).astype(np.uint8)


def _sums(R, M, L, weight, Q, q, K, window, n_windows, h, w, r0=0, c0=0):
    """Everything that is added up over the pixels of a block or tile.

    R, M labels and prediction; L patches; Q cores; q connected correct pixels inside the cores; window: number of the
    window of P that each pixel lies in. Only the first h rows and w columns are counted; r0, c0 is their position.
    """
    core_of_piece = np.zeros(q.max() + 1, np.int64)
    core_of_piece[q.ravel()] = Q.ravel()
    s = (slice(0, h), slice(0, w))
    out = {"core": np.bincount(Q[s].ravel(), minlength=Q.max() + 1)[1:].astype(float),
           "piece": np.bincount(q[s].ravel(), minlength=q.max() + 1)[1:].astype(float),
           "core_of_piece": core_of_piece[1:]}
    rows, cols = np.nonzero(R[s] != VOID)
    rv, mv, lv, wv = R[rows, cols].astype(np.int64), M[rows, cols].astype(np.int64), L[rows, cols], weight[rows, cols]
    y, x = (rows + r0).astype(float), (cols + c0).astype(float)
    ok = rv == mv
    out["confusion"] = np.bincount(rv * K + mv, minlength=K * K).reshape(K, K)
    out["weight"] = np.array([wv[ok].sum(), wv.sum()])
    n = L.max() + 1
    out["patch"] = np.stack([np.bincount(lv, v, n) for v in (None, wv, wv * y, wv * x)] + [
        np.bincount(lv[ok], None if v is None else v[ok], n) for v in (None, wv, wv * y, wv * x)])[:, 1:]
    out["class"] = np.stack([np.bincount(z, v, K) for z in (rv, mv) for v in (None, y, x, y * y + x * x)])

    # neighbouring pixels; a pair belongs to the window of its upper or left pixel
    pairs = np.zeros((2, n_windows * K * K), np.int64)
    for dr, dc in ((0, 1), (1, 0)):
        hh, ww = min(h, R.shape[0] - dr), min(w, R.shape[1] - dc)
        one, two = (slice(0, hh), slice(0, ww)), (slice(dr, dr + hh), slice(dc, dc + ww))
        both = (R[one] != VOID) & (R[two] != VOID)
        for k, Z in enumerate((R, M)):
            code = (window[one][both] * K + Z[one][both]) * K + Z[two][both]
            pairs[k] += np.bincount(code, minlength=pairs.shape[1])
    out["pairs"] = pairs.reshape(2, n_windows, K, K)
    out["pixels"] = np.bincount(window[rows, cols], minlength=n_windows)
    return out


def _intact(core, piece, core_of_piece):
    """I: the chance that two correct pixels of a core are still connected. Sums over the cores: score * area, area."""
    total = np.bincount(core_of_piece, piece, len(core))
    square = np.bincount(core_of_piece, piece ** 2, len(core))
    use = (core >= MIN_AREA) & (total > 0)
    return np.array([np.sum(core[use] * square[use] / total[use] ** 2), core[use].sum()])


def _centre(patch):
    """C: shift of the centre of the correct pixels, in radii of a circle as large as the patch. Sums as in _intact."""
    p = patch[:, (patch[0] >= MIN_AREA) & (patch[4] > 0)]
    shift = np.hypot(p[6] / p[5] - p[2] / p[1], p[7] / p[5] - p[3] / p[1]) / np.sqrt(p[0] / np.pi)
    return np.array([np.sum(p[0] * np.maximum(0, 1 - shift ** 2)), p[0].sum()])


def _js(a, b):
    """Jensen-Shannon distance (base 2) between two tables of neighbouring classes, (c, d) and (d, c) taken as one."""
    upper = np.triu_indices(len(a))
    a, b = ((z + z.T)[upper].astype(float) for z in (a, b))
    if not a.sum() or not b.sum():
        return None
    a, b = a / a.sum(), b / b.sum()
    m = (a + b) / 2
    kl = [np.sum(z[z > 0] * np.log2(z[z > 0] / m[z > 0])) for z in (a, b)]
    return float(np.sqrt(max(sum(kl) / 2, 0)))


def _result(confusion, weight, intact, centre, P, G=None):
    if not confusion.any():
        raise ValueError("no pixel to evaluate: every label is 255")
    A = weight[0] / weight[1]
    I, C = (z[0] / z[1] if z[1] else 0.0 for z in (intact, centre))
    layout = np.sqrt(P if G is None else G * P)
    tp, both = np.diag(confusion), confusion.sum(0) + confusion.sum(1)
    with np.errstate(invalid="ignore", divide="ignore"):
        iou = (tp / (both - tp))[:-1]               # nan for a class that is in neither map
    out = {"WMQ": A * np.sqrt(I * C) * layout, "Pixels": A, "Patches": np.sqrt(I * C), "Layout": layout,
           "A": A, "I": I, "C": C, "G": G, "P": P, "mIoU": np.nanmean(iou), "OA": tp.sum() / confusion.sum()}
    out = {k: float(v) for k, v in out.items() if v is not None}
    out["IoU"] = [float(v) for v in iou]
    out["evaluated_pixels"] = int(confusion.sum())
    return out


# ------------------------------------------------------------------------------------------------- tile version
def wmq_tiles(tiles, classes=14, workers=None):
    """Score separate tiles; all sums run over all tiles before the terms are calculated.

    tiles     list of (label, prediction), 2-D uint8 arrays with class indices from 0; 255 in the labels = not evaluated.
              An entry may also be a function without arguments that returns such a pair, so that files are read only
              when they are needed. Tiles may differ in size.
    classes   number of classes. A predicted value that is not a class counts as wrong.

    A patch that runs out of the tile is cut by the tile edge, but the tile edge itself is not an edge of the patch.
    """
    K = classes + 1

    def score(pair):
        R, M = (np.asarray(z) for z in (pair() if callable(pair) else pair))
        if R.ndim != 2 or R.shape != M.shape:
            raise ValueError(f"label and prediction must be 2-D arrays of equal shape, not {R.shape} and {M.shape}")
        _check(R, classes)
        if (R == VOID).all():
            return None
        M, d, L = _clean(M, R, K), _depth(R), _parts(R)
        deepest = np.zeros(L.max() + 1)
        np.maximum.at(deepest, L.ravel(), d.ravel())
        weight = d / deepest[L]
        core = (R != VOID) & (weight >= 0.5)
        Q, q = (_parts(np.where(m, R, VOID).astype(np.uint8)) for m in (core, core & (R == M)))
        o = _sums(R, M, L, weight, Q, q, K, np.zeros(R.shape, np.int64), 1, *R.shape)
        pairs, n = o["pairs"][:, 0], int(o["pixels"][0])
        js = _js(*pairs) if n >= 0.5 * R.size else None
        return (o["confusion"], o["weight"], _intact(o["core"], o["piece"], o["core_of_piece"] - 1), _centre(o["patch"]),
                pairs, np.array([n * js, n]) if js is not None else np.zeros(2))

    total = [np.zeros((K, K), np.int64), np.zeros(2), np.zeros(2), np.zeros(2), np.zeros((2, K, K), np.int64), np.zeros(2)]
    with ThreadPoolExecutor(workers or os.cpu_count()) as pool:
        for o in pool.map(score, tiles):
            if o is not None:
                for t, v in zip(total, o):
                    t += v
    confusion, weight, intact, centre, pairs, local = total
    overall = _js(*pairs)
    Ps = ([1 - local[0] / local[1]] if local[1] else []) + ([1 - overall] if overall is not None else [])
    return _result(confusion, weight, intact, centre, float(np.mean(Ps)) if Ps else 0.0)


def _check(R, classes):
    top = R[R != VOID].max(initial=0)
    if top >= classes:
        raise ValueError(f"the labels hold the value {top}, but only 0-{classes - 1} and 255 are expected")


# ------------------------------------------------------------------------------------------------- whole-map version
class _Joined:
    """8-connected parts of a large map, found block by block and joined across the blocks.

    Each block is taken together with one extra row and column. A pixel there also belongs to the next block, so the two
    parts it lies in are one and the same.
    """

    def __init__(self, blocks):
        self.blocks, self.n, self.edge = blocks, {}, {}

    def find(self, b, values):
        L = _parts(values)
        r0, r1, c0, c1 = self.blocks[b]
        h, w = r1 - r0, c1 - c0
        self.n[b] = int(L.max())
        self.edge[b] = (L[0].copy(), L[:, 0].copy(), L[h].copy() if L.shape[0] > h else None,
                        L[:, w].copy() if L.shape[1] > w else None)
        return L

    def join(self):
        """Number of parts, and for every block the map-wide number (from 0) of its parts 1, 2, ..."""
        start, total = {}, 0
        for b in self.blocks:
            start[b] = total - 1            # part k of block b -> start + k
            total += self.n[b]
        pairs = [np.zeros((2, 0), np.int64)]
        for (i, j), (_, _, below, right) in self.edge.items():
            for mine, other, side in ((below, (i + 1, j), 0), (right, (i, j + 1), 1)):
                if mine is not None:
                    theirs = self.edge[other][side]
                    m = min(len(mine), len(theirs))
                    x, y = mine[:m].astype(np.int64), theirs[:m].astype(np.int64)
                    ok = x > 0
                    pairs.append(np.unique(np.stack([x[ok] + start[i, j], y[ok] + start[other]]), axis=1))
        a, b = np.concatenate(pairs, axis=1)
        n, number = connected_components(coo_matrix((np.ones(len(a), bool), (a, b)), shape=(total, total)), False)
        return n, {k: number[start[k] + 1:start[k] + 1 + self.n[k]] for k in self.blocks}


def wmq(label, prediction, tile, origin=None, classes=14, workers=None):
    """Score the map of a whole region.

    label, prediction  2-D uint8 arrays (or numpy.memmap) of equal shape with class indices from 0. Pixels whose label is
                       255 are not evaluated. A predicted value that is not a class counts as wrong.
    tile               pixels per tile side; the shape must be a multiple of it.
    origin             (ix of the first column of tiles, iy of the first row of tiles) from the tile table; iy counts
                       northwards. It only decides which tiles share a window of P, and changes WMQ very little.
    """
    K = classes + 1
    H, W = label.shape
    if prediction.shape != (H, W) or H % tile or W % tile:
        raise ValueError("the two maps must have the same shape, a multiple of the tile size")
    ny, nx = H // tile, W // tile
    ix0, iy0 = origin if origin else (0, ny - 1)
    step = max(1, 2048 // tile) * tile
    blocks = {(i, j): (r, min(H, r + step), c, min(W, c + step))
              for i, r in enumerate(range(0, H, step)) for j, c in enumerate(range(0, W, step))}
    patches, cores, pieces = _Joined(blocks), _Joined(blocks), _Joined(blocks)

    def read(b):
        """Labels, depths and patches of a block and its extra row and column."""
        r0, r1, c0, c1 = blocks[b]
        r2, c2 = min(H, r1 + 1), min(W, c1 + 1)
        R = np.asarray(label[r0:r2, c0:c2])
        _check(R, classes)
        if (R == VOID).all():
            return R, np.ones(R.shape), patches.find(b, R)
        a0, a1, b0, b1 = max(0, r0 - CAP), min(H, r2 + CAP), max(0, c0 - CAP), min(W, c2 + CAP)
        d = _depth(np.asarray(label[a0:a1, b0:b1]), a0 == 0, a1 == H, b0 == 0, b1 == W)
        return R, d[r0 - a0:r2 - a0, c0 - b0:c2 - b0], patches.find(b, R)

    def first(b):
        """Largest depth of every patch part."""
        _, d, L = read(b)
        deep = np.zeros(L.max() + 1)
        np.maximum.at(deep, L.ravel(), d.ravel())
        return deep[1:]

    def second(b):
        r0, r1, c0, c1 = blocks[b]
        h, w = r1 - r0, c1 - c0
        R, d, L = read(b)
        M = _clean(np.asarray(prediction[r0:r0 + R.shape[0], c0:c0 + R.shape[1]]), R, K)
        weight = d / np.concatenate([[1.0], depth[number[b]]])[L]
        core = (R != VOID) & (weight >= 0.5)
        Q = cores.find(b, np.where(core, R, VOID).astype(np.uint8))
        q = pieces.find(b, np.where(core & (R == M), R, VOID).astype(np.uint8))
        window = (np.arange(h) // tile)[:, None] * (w // tile) + np.arange(w) // tile
        return _sums(R, M, L, weight, Q, q, K, window, (h // tile) * (w // tile), h, w, r0, c0)

    confusion, weight, by_class = np.zeros((K, K), np.int64), np.zeros(2), np.zeros((8, K))
    pairs, pixels = np.zeros((2, ny, nx, K, K), np.int64), np.zeros((ny, nx), np.int64)
    small = {}
    with ThreadPoolExecutor(workers or os.cpu_count()) as pool:
        deep = dict(zip(blocks, pool.map(first, blocks)))
        n_patches, number = patches.join()
        depth, patch = np.zeros(n_patches), np.zeros((8, n_patches))
        for b in blocks:
            np.maximum.at(depth, number[b], deep[b])
        for b, o in zip(blocks, pool.map(second, blocks)):
            confusion += o["confusion"]
            weight += o["weight"]
            by_class += o["class"]
            for k in range(8):
                np.add.at(patch[k], number[b], o["patch"][k])
            r0, r1, c0, c1 = (v // tile for v in blocks[b])
            pairs[:, r0:r1, c0:c1] = o["pairs"].reshape(2, r1 - r0, c1 - c0, K, K)
            pixels[r0:r1, c0:c1] = o["pixels"].reshape(r1 - r0, c1 - c0)
            small[b] = o["core"], o["piece"], o["core_of_piece"]

    n_cores, core_no = cores.join()
    n_pieces, piece_no = pieces.join()
    core_size, piece_size, piece_core = np.zeros(n_cores), np.zeros(n_pieces), np.zeros(n_pieces, np.int64)
    for b, (cs, ps, cp) in small.items():
        np.add.at(core_size, core_no[b], cs)
        np.add.at(piece_size, piece_no[b], ps)
        piece_core[piece_no[b]] = core_no[b][cp - 1]

    # G: shift of the centre of each class, in standard distances
    place = np.zeros(K)
    for c in np.flatnonzero(by_class[0]):
        n, sy, sx, sq = by_class[:4, c]
        m, ty, tx = by_class[4:7, c]
        if m:
            spread = np.sqrt(max(sq / n - (sy / n) ** 2 - (sx / n) ** 2, 0))
            moved = np.hypot(ty / m - sy / n, tx / m - sx / n)
            place[c] = max(0, 1 - moved / spread) if spread else float(moved == 0)
    G = np.sum(by_class[0] * place) / max(by_class[0].sum(), 1)

    # P: distance between the class pairs of the two maps, in windows of 1, 2 and 4 tiles and overall
    row, col = np.indices((ny, nx))
    flat, Ps = pairs.reshape(2, ny * nx, K, K), []
    for s in WINDOWS:
        key = np.unique(((iy0 - row) // s) * 100003 + (ix0 + col) // s, return_inverse=True)[1].ravel()
        groups = np.split(np.argsort(key, kind="stable"), np.cumsum(np.bincount(key))[:-1])
        num = den = 0.0
        for g in groups:
            n = pixels.ravel()[g].sum()
            if n >= 0.5 * (s * tile) ** 2:
                js = _js(flat[0, g].sum(0), flat[1, g].sum(0))
                if js is not None:
                    num, den = num + n * js, den + n
        if den:
            Ps.append(1 - num / den)
    overall = _js(pairs[0].sum((0, 1)), pairs[1].sum((0, 1)))
    P = float(np.mean(Ps + [1 - overall])) if overall is not None else 0.0
    return _result(confusion, weight, _intact(core_size, piece_size, piece_core), _centre(patch), P, G)


# ------------------------------------------------------------------------------------------------- files
class LoessScapeMaps:
    """Labels and predictions of one region and level, without the strip shared with the other region."""

    def __init__(self, data, region, level, pred, index=False):
        self.data, self.pred, self.region, self.level, self.index = Path(data), Path(pred), region, level, index
        self.other, self.tile = "B" if region == "A" else "A", TILE[level]
        if not (self.data / f"region{self.other}/{level}/labels").is_dir():
            raise SystemExit(f"the labels of Region {self.other} are needed to leave out the shared strip")
        with open(self.data / f"metadata/region{region}_tiles.csv") as f:
            head = f.readline().strip().split(",")
            rows = [dict(zip(head, line.strip().split(","))) for line in f]
        self.tiles = [(t["tile"], int(t["ix"]), int(t["iy"])) for t in rows if t["level"] == level]
        self.to_index = np.full(256, VOID, np.uint8)
        self.to_index[CODES] = np.arange(len(CODES))

    def read(self, name):
        """Label and prediction of one tile as class indices."""
        def path(region):
            return self.data / f"region{region}/{self.level}/labels/region{region}_{self.level}_{name}.tif"
        R = self.to_index[np.array(Image.open(path(self.region)))]
        if path(self.other).exists():
            R[np.array(Image.open(path(self.other))) != VOID] = VOID
        if (R == VOID).all():                       # nothing to evaluate, so the prediction is not needed
            return R, R
        M = _prediction(self.pred, f"region{self.region}_{self.level}_{name}", R.shape)
        return R, M if self.index else self.to_index[M]

    def separate(self):
        return [lambda name=t[0]: self.read(name) for t in self.tiles]

    def whole(self, folder=None):
        """The two maps of the region, the tile size and the origin, as wmq() takes them. folder: keep the maps there."""
        n, ix, iy = self.tile, [t[1] for t in self.tiles], [t[2] for t in self.tiles]
        shape = ((max(iy) - min(iy) + 1) * n, (max(ix) - min(ix) + 1) * n)
        maps = [np.memmap(Path(folder) / f"{k}.map", np.uint8, "w+", shape=shape) if folder else np.empty(shape, np.uint8)
                for k in ("label", "prediction")]
        for m in maps:
            m[:] = VOID

        def put(t):
            r, c = (max(iy) - t[2]) * n, (t[1] - min(ix)) * n
            maps[0][r:r + n, c:c + n], maps[1][r:r + n, c:c + n] = self.read(t[0])
        with ThreadPoolExecutor() as pool:
            list(pool.map(put, self.tiles))
        return maps[0], maps[1], n, (min(ix), max(iy))


def _prediction(folder, stem, shape):
    for end in (".tif", ".png", ".tiff"):
        f = Path(folder) / (stem + end)
        if f.exists():
            M = np.array(Image.open(f))
            if M.shape != shape:
                raise SystemExit(f"{f}: shape {M.shape}, but the label is {shape}")
            return M
    raise SystemExit(f"no predicted file {stem}.tif or .png in {folder}")


def main():
    ap = argparse.ArgumentParser(description="Whole-Map Quality (WMQ), mIoU and overall accuracy of predicted maps.")
    ap.add_argument("--pred", required=True, help="folder with one predicted file per tile, named like the label files")
    ap.add_argument("--data", help="the LoessScape folder")
    ap.add_argument("--region", choices=["A", "B"], help="the LoessScape region that was predicted")
    ap.add_argument("--level", choices=list(TILE), help="LoessScape resolution level in metres")
    ap.add_argument("--version", choices=["whole", "tiles", "both"], default="whole", help="version of WMQ (default: whole)")
    ap.add_argument("--index", action="store_true", help="LoessScape: the predicted files hold 0-13 instead of class codes")
    ap.add_argument("--labels", help="another dataset: folder with label files; only the tile version is calculated")
    ap.add_argument("--classes", type=int, help="another dataset: number of classes")
    ap.add_argument("--workers", type=int, help="number of threads (default: all cores)")
    ap.add_argument("--disk", action="store_true", help="keep the two whole maps in temporary files, not in memory")
    ap.add_argument("--out", help="write the results to this JSON file")
    a = ap.parse_args()
    results = {}
    if a.labels:
        if a.data or not a.classes:
            ap.error("--labels needs --classes and cannot be used together with --data")
        files = sorted(f for f in Path(a.labels).iterdir() if f.suffix in (".tif", ".tiff", ".png"))
        if not files:
            ap.error(f"no .tif or .png file in {a.labels}")

        def read(f):
            R = np.array(Image.open(f))
            return R, _prediction(a.pred, f.stem, R.shape)
        results["tiles"] = wmq_tiles([lambda f=f: read(f) for f in files], a.classes, a.workers)
    else:
        if not (a.data and a.region and a.level):
            ap.error("--data, --region and --level are needed, or --labels and --classes for another dataset")
        maps = LoessScapeMaps(a.data, a.region, a.level, a.pred, a.index)
        if a.version != "tiles":
            with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
                results["whole"] = wmq(*maps.whole(folder if a.disk else None), workers=a.workers)
        if a.version != "whole":
            results["tiles"] = wmq_tiles(maps.separate(), workers=a.workers)
    for version, r in results.items():
        print({"whole": "Whole-map version", "tiles": "Tile version (not comparable with the whole-map version)"}[version])
        for k in ("WMQ", "Pixels", "Patches", "Layout", "A", "I", "C", "G", "P", "mIoU", "OA"):
            if k in r:
                print(f"  {k:8s}{100 * r[k]:7.2f}")
    if a.out:
        Path(a.out).write_text(json.dumps(results, indent=1))


if __name__ == "__main__":
    main()
