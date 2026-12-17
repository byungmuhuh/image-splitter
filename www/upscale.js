// Real-ESRGAN (realesr-general-x4v3) ONNX 타일 추론 + 고품질 리샘플링
const Upscaler = (() => {
  let sessionP = null;
  const TILE = 128, PAD = 24;

  function getSession() {
    if (!sessionP) {
      ort.env.wasm.wasmPaths = new URL('lib/', document.baseURI).href;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      ort.env.wasm.proxy = true; // 계산을 워커에서 → UI 멈춤 방지
      sessionP = ort.InferenceSession.create(new URL('models/realesr-general-x4v3.onnx', document.baseURI).href,
        { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    }
    return sessionP;
  }

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // 단계적 축소(앨리어싱 방지) + 고품질 보간
  function resize(src, tw, th) {
    let cur = src;
    while (cur.width > tw * 2 || cur.height > th * 2) {
      const c = mk(Math.max(tw, Math.ceil(cur.width / 2)), Math.max(th, Math.ceil(cur.height / 2)));
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, c.width, c.height); cur = c;
    }
    if (cur.width === tw && cur.height === th) return cur;
    const c = mk(tw, th), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, tw, th);
    return c;
  }

  // 4배 AI 업스케일을 타일 단위로 하고, 각 타일을 바로 목표 크기(dw×dh)로 줄여 최종 캔버스에 그림
  // → 4배 크기의 중간 이미지를 만들지 않아 메모리는 최종 이미지 크기만큼만 사용
  async function x4Into(src, dw, dh, onProgress, signal) {
    const sess = await getSession();
    const w = src.width, h = src.height, sctx = src.getContext('2d', { willReadFrequently: true });
    const dst = mk(dw, dh), dctx = dst.getContext('2d');
    dctx.imageSmoothingQuality = 'high';
    const nx = Math.ceil(w / TILE), ny = Math.ceil(h / TILE), total = nx * ny;
    let done = 0;
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      if (signal && signal.aborted) throw new DOMException('cancel', 'AbortError');
      const x0 = tx * TILE, y0 = ty * TILE, x1 = Math.min(w, x0 + TILE), y1 = Math.min(h, y0 + TILE);
      const px0 = Math.max(0, x0 - PAD), py0 = Math.max(0, y0 - PAD), px1 = Math.min(w, x1 + PAD), py1 = Math.min(h, y1 + PAD);
      const tw = px1 - px0, th = py1 - py0, plane = tw * th, inp = new Float32Array(3 * plane);
      const img = sctx.getImageData(px0, py0, tw, th).data;
      for (let i = 0; i < plane; i++) { inp[i] = img[i * 4] / 255; inp[plane + i] = img[i * 4 + 1] / 255; inp[2 * plane + i] = img[i * 4 + 2] / 255; }
      const res = await sess.run({ input: new ort.Tensor('float32', inp, [1, 3, th, tw]) });
      const o = res.output.data, ow = tw * 4, oplane = ow * th * 4;
      const ox0 = (x0 - px0) * 4, oy0 = (y0 - py0) * 4, cw = (x1 - x0) * 4, ch = (y1 - y0) * 4;
      const tile = new Uint8ClampedArray(cw * ch * 4);
      for (let y = 0; y < ch; y++) {
        let d = y * cw * 4, s = (oy0 + y) * ow + ox0;
        for (let x = 0; x < cw; x++, s++, d += 4) {
          tile[d] = o[s] * 255 + .5; tile[d + 1] = o[oplane + s] * 255 + .5; tile[d + 2] = o[2 * oplane + s] * 255 + .5; tile[d + 3] = 255;
        }
      }
      const tc = mk(cw, ch); tc.getContext('2d').putImageData(new ImageData(tile, cw, ch), 0, 0);
      // 이웃 타일과 경계가 정확히 맞물리도록 정수 좌표로 반올림
      const rx0 = Math.round(x0 * dw / w), rx1 = Math.round(x1 * dw / w), ry0 = Math.round(y0 * dh / h), ry1 = Math.round(y1 * dh / h);
      if (rx1 > rx0 && ry1 > ry0) {
        if (rx1 - rx0 === cw && ry1 - ry0 === ch) dctx.drawImage(tc, rx0, ry0);
        else dctx.drawImage(tc, 0, 0, cw, ch, rx0, ry0, rx1 - rx0, ry1 - ry0);
      }
      if (onProgress) onProgress(++done / total);
    }
    return dst;
  }

  // 셀(canvas)을 목표 해상도로. 목표가 더 크면 AI 업스케일(필요 시 2단계)로 정확한 크기까지
  async function toSize(cell, tw, th, onProgress, signal) {
    const s = Math.max(tw / cell.width, th / cell.height);
    if (s <= 1.0005) return resize(cell, tw, th);
    if (s <= 4.0005) return x4Into(cell, tw, th, onProgress, signal);
    // 4배 초과: 1단계는 중간 크기(목표의 1/4)까지, 2단계에서 목표 크기까지
    const mid = await x4Into(cell, Math.max(1, Math.ceil(tw / 4)), Math.max(1, Math.ceil(th / 4)), p => onProgress && onProgress(p / 2), signal);
    return x4Into(mid, tw, th, p => onProgress && onProgress(.5 + p / 2), signal);
  }

  return { toSize, resize, MAX_SIDE: 32767, MAX_AREA: (navigator.userAgent.includes('Android') ? 64 : 260) * 1e6, needsUpscale: (cw, ch, tw, th) => tw > cw * 1.0005 || th > ch * 1.0005, warmup: getSession };
})();
