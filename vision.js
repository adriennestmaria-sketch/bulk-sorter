// Card detection and fingerprinting, a port of cardvision.py.
// Works in the browser (window.Vision) and in Node (module.exports) for tests.
(function (root) {
  const CARD_W = 250, CARD_H = 350, CARD_RATIO = 63 / 88;
  const REGIONS = {
    inner: [0.04, 0.03, 0.96, 0.97],
    art: [0.08, 0.10, 0.92, 0.48],
  };

  // Orthonormal DCT-II basis (same scaling as cv2.dct), first 16 rows of 64.
  const N = 64, K = 16;
  const BASIS = new Float64Array(K * N);
  for (let k = 0; k < K; k++) {
    const s = k === 0 ? Math.sqrt(1 / N) : Math.sqrt(2 / N);
    for (let n = 0; n < N; n++) BASIS[k * N + n] = s * Math.cos(Math.PI * (2 * n + 1) * k / (2 * N));
  }

  function dct16(px) { // px: 64x64 values (row-major) -> 16x16 low-frequency coefficients
    const tmp = new Float64Array(K * N); // rows transformed: tmp[k][x] = sum_y B[k][y] * px[y][x]
    for (let k = 0; k < K; k++) {
      for (let y = 0; y < N; y++) {
        const b = BASIS[k * N + y];
        const row = y * N;
        for (let x = 0; x < N; x++) tmp[k * N + x] += b * px[row + x];
      }
    }
    const out = new Float64Array(K * K);
    for (let k = 0; k < K; k++) {
      for (let l = 0; l < K; l++) {
        let s = 0;
        for (let x = 0; x < N; x++) s += tmp[k * N + x] * BASIS[l * N + x];
        out[k * K + l] = s;
      }
    }
    return out;
  }

  function phash(cv, grayRoi) {
    const small = new cv.Mat();
    cv.resize(grayRoi, small, new cv.Size(64, 64), 0, 0, cv.INTER_AREA);
    const d = dct16(small.data);
    small.delete();
    const rest = Array.from(d.slice(1)).sort((a, b) => a - b);
    const m = rest.length; // 255 values: median is the middle one
    const median = m % 2 ? rest[(m - 1) / 2] : (rest[m / 2 - 1] + rest[m / 2]) / 2;
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 256; i++) if (d[i] > median) bytes[i >> 3] |= 0x80 >> (i & 7);
    return bytes;
  }

  let clahe = null;
  function fingerprint(cv, cardRgba) { // straightened card, CARD_W x CARD_H, RGBA
    const gray = new cv.Mat();
    cv.cvtColor(cardRgba, gray, cv.COLOR_RGBA2GRAY);
    if (!clahe) clahe = new cv.CLAHE(2.0, new cv.Size(4, 4));
    const eq = new cv.Mat();
    clahe.apply(gray, eq);
    gray.delete();
    const out = {};
    for (const name in REGIONS) {
      const [x0, y0, x1, y1] = REGIONS[name];
      const rx = Math.floor(x0 * CARD_W), ry = Math.floor(y0 * CARD_H);
      const rect = new cv.Rect(rx, ry, Math.floor(x1 * CARD_W) - rx, Math.floor(y1 * CARD_H) - ry);
      const roi = eq.roi(rect);
      out[name] = phash(cv, roi);
      roi.delete();
    }
    eq.delete();
    return out;
  }

  // ---- matching ---------------------------------------------------------
  const POP = new Uint8Array(256);
  for (let i = 0; i < 256; i++) { let c = 0, v = i; while (v) { c += v & 1; v >>= 1; } POP[i] = c; }

  // inner/art: Uint8Array(N*32). Returns Int32Array of combined distances.
  function distances(fp, inner, art) {
    const n = inner.length / 32;
    const out = new Int32Array(n);
    const a = fp.inner, b = fp.art;
    for (let i = 0; i < n; i++) {
      let s = 0, o = i * 32;
      for (let j = 0; j < 32; j++) s += POP[inner[o + j] ^ a[j]] + POP[art[o + j] ^ b[j]];
      out[i] = s;
    }
    return out;
  }

  // ---- detection ----------------------------------------------------------
  function orderCorners(pts) { // pts: [[x,y] x4]
    const s = pts.map(p => p[0] + p[1]), d = pts.map(p => p[1] - p[0]);
    const tl = pts[s.indexOf(Math.min(...s))], br = pts[s.indexOf(Math.max(...s))];
    const tr = pts[d.indexOf(Math.min(...d))], bl = pts[d.indexOf(Math.max(...d))];
    let quad = [tl, tr, br, bl];
    const w = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]), h = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
    if (w > h) quad = [quad[1], quad[2], quad[3], quad[0]];
    return quad;
  }

  function quadsFromMask(cv, mask, frameArea, out) {
    const contours = new cv.MatVector(), hier = new cv.Mat();
    cv.findContours(mask, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i);
      const area = cv.contourArea(c);
      if (area > 0.01 * frameArea && area < 0.9 * frameArea) {
        const rect = cv.minAreaRect(c);
        const rw = rect.size.width, rh = rect.size.height;
        if (rw > 0 && rh > 0) {
          const solidity = area / (rw * rh);
          const ratio = Math.min(rw, rh) / Math.max(rw, rh);
          if (solidity >= 0.85 && Math.abs(ratio - CARD_RATIO) <= 0.09) {
            const approx = new cv.Mat();
            cv.approxPolyDP(c, approx, 0.02 * cv.arcLength(c, true), true);
            let pts;
            if (approx.rows === 4 && cv.isContourConvex(approx)) {
              pts = [];
              for (let k = 0; k < 4; k++) pts.push([approx.data32S[2 * k], approx.data32S[2 * k + 1]]);
            } else {
              pts = cv.RotatedRect.points(rect).map(p => [p.x, p.y]);
            }
            approx.delete();
            out.push({ quad: orderCorners(pts), area, solidity });
          }
        }
      }
      c.delete();
    }
    contours.delete(); hier.delete();
  }

  function findCards(cv, rgba) {
    const w = rgba.cols, h = rgba.rows, frameArea = w * h;
    const gray = new cv.Mat();
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    const edges = new cv.Mat(), soft = new cv.Mat(), m = new cv.Mat();
    cv.Canny(gray, edges, 40, 120);
    cv.Canny(gray, soft, 15, 45);
    const k3 = cv.Mat.ones(3, 3, cv.CV_8U);
    const cands = [];
    const anchor = new cv.Point(-1, -1);
    cv.dilate(edges, m, k3, anchor, 1); quadsFromMask(cv, m, frameArea, cands);
    cv.dilate(edges, m, k3, anchor, 2); quadsFromMask(cv, m, frameArea, cands);
    cv.dilate(soft, m, k3, anchor, 1); quadsFromMask(cv, m, frameArea, cands);
    cv.threshold(gray, m, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    const ks = Math.max(3, Math.floor(w / 140)) | 1;
    const kb = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(ks, ks));
    cv.morphologyEx(m, m, cv.MORPH_OPEN, kb);
    quadsFromMask(cv, m, frameArea, cands);
    [gray, edges, soft, m, k3, kb].forEach(x => x.delete());

    cands.sort((a, b) => b.solidity - a.solidity);
    const kept = [];
    for (const c of cands) {
      const cx = c.quad.reduce((s, p) => s + p[0], 0) / 4, cy = c.quad.reduce((s, p) => s + p[1], 0) / 4;
      const dup = kept.some(k => Math.hypot(cx - k.cx, cy - k.cy) < 0.3 * Math.sqrt(k.area) &&
                                 c.area / k.area > 0.6 && c.area / k.area < 1.6);
      if (!dup) kept.push({ quad: c.quad, area: c.area, cx, cy });
    }
    // Drop a block of several touching cards that happens to have a card's shape
    // (e.g. a 2 x 2 group): it contains the centres of two or more smaller cards.
    const inside = (pt, q) => {
      let sign = 0;
      for (let i = 0; i < 4; i++) {
        const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
        const cr = (x2 - x1) * (pt[1] - y1) - (y2 - y1) * (pt[0] - x1);
        if (cr !== 0) { if (sign && Math.sign(cr) !== sign) return false; sign = Math.sign(cr); }
      }
      return true;
    };
    return kept.filter(k => kept.filter(o => o !== k && o.area * 1.4 < k.area && inside([o.cx, o.cy], k.quad)).length < 2)
      .map(k => k.quad);
  }

  function warpCard(cv, rgba, quad) {
    const src = cv.matFromArray(4, 1, cv.CV_32FC2, quad.flat());
    const dst = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, CARD_W - 1, 0, CARD_W - 1, CARD_H - 1, 0, CARD_H - 1]);
    const M = cv.getPerspectiveTransform(src, dst);
    const out = new cv.Mat();
    cv.warpPerspective(rgba, out, M, new cv.Size(CARD_W, CARD_H));
    src.delete(); dst.delete(); M.delete();
    return out;
  }

  const api = { CARD_W, CARD_H, fingerprint, distances, findCards, warpCard, dct16 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Vision = api;
})(typeof window !== 'undefined' ? window : globalThis);
