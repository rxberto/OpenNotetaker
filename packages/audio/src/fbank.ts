/**
 * Kaldi-compatible log-mel filterbank features (80 bins, 25 ms frames, 10 ms hop, povey window,
 * pre-emphasis 0.97, no dither) with cepstral mean normalisation: the input that WeSpeaker
 * speaker-embedding models expect. Pure TypeScript, so voice matching needs no native code.
 * Input: 16 kHz mono samples at int16 scale (−32768…32767), as Kaldi/WeSpeaker use.
 */
export const FBANK_BINS = 80;

export function fbank(
  x: Float32Array,
  sr = 16000,
  nMel = FBANK_BINS,
): { feats: Float32Array; frames: number } {
  const win = 400,
    hop = 160,
    nfft = 512;
  const frames = Math.max(0, 1 + Math.floor((x.length - win) / hop));
  const povey = Float32Array.from(
    { length: win },
    (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1))) ** 0.85,
  );
  const mel = (f: number) => 1127 * Math.log(1 + f / 700);
  const lo = mel(20),
    hi = mel(sr / 2),
    bins = nfft / 2;
  const centers = Array.from({ length: nMel + 2 }, (_, i) => lo + ((hi - lo) * i) / (nMel + 1));
  const fb = Array.from({ length: nMel }, (_, m) => {
    const w = new Float32Array(bins + 1);
    for (let k = 0; k <= bins; k++) {
      const f = mel((k * sr) / nfft);
      const l = centers[m] as number;
      const c = centers[m + 1] as number;
      const r = centers[m + 2] as number;
      if (f > l && f < r) w[k] = f <= c ? (f - l) / (c - l) : (r - f) / (r - c);
    }
    return w;
  });
  const out = new Float32Array(frames * nMel);
  const re = new Float64Array(nfft),
    im = new Float64Array(nfft);
  for (let t = 0; t < frames; t++) {
    const frame = new Float64Array(win);
    let mean = 0;
    for (let i = 0; i < win; i++) {
      frame[i] = x[t * hop + i] as number;
      mean += frame[i] as number;
    }
    mean /= win;
    for (let i = 0; i < win; i++) frame[i] = (frame[i] as number) - mean;
    for (let i = win - 1; i > 0; i--)
      frame[i] = (frame[i] as number) - 0.97 * (frame[i - 1] as number);
    frame[0] = (frame[0] as number) * 0.03;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < win; i++) re[i] = (frame[i] as number) * (povey[i] as number);
    fft(re, im);
    const power = new Float64Array(bins + 1);
    for (let k = 0; k <= bins; k++) {
      const a = re[k] as number;
      const b = im[k] as number;
      power[k] = a * a + b * b;
    }
    for (let m = 0; m < nMel; m++) {
      let e = 0;
      const w = fb[m] as Float32Array;
      for (let k = 0; k <= bins; k++) e += (w[k] as number) * (power[k] as number);
      out[t * nMel + m] = Math.log(Math.max(e, 1.1920929e-7));
    }
  }
  // Cepstral mean normalisation over time (WeSpeaker does this before the model).
  for (let m = 0; m < nMel; m++) {
    let s = 0;
    for (let t = 0; t < frames; t++) s += out[t * nMel + m] as number;
    s /= frames;
    for (let t = 0; t < frames; t++) out[t * nMel + m] = (out[t * nMel + m] as number) - s;
  }
  return { feats: out, frames };
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len,
      wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j] as number;
        const ui = im[i + j] as number;
        const xr = re[i + j + len / 2] as number;
        const xi = im[i + j + len / 2] as number;
        const vr = xr * cr - xi * ci;
        const vi = xr * ci + xi * cr;
        re[i + j] = ur + vr;
        im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr;
        im[i + j + len / 2] = ui - vi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

/** Cosine similarity of two embeddings. */
export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
