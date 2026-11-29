import { describe, expect, it } from "vitest";
import { cosineSimilarity, FBANK_BINS, fbank } from "./fbank";

const tone = (seconds: number, hz: number) =>
  Float32Array.from(
    { length: seconds * 16000 },
    (_, i) => 8000 * Math.sin((2 * Math.PI * hz * i) / 16000),
  );

describe("fbank (Kaldi-compatible)", () => {
  it("produces one 80-bin frame every 10 ms (25 ms windows)", () => {
    const { feats, frames } = fbank(tone(2, 440));
    expect(frames).toBe(1 + Math.floor((32000 - 400) / 160));
    expect(feats.length).toBe(frames * FBANK_BINS);
    expect(feats.every(Number.isFinite)).toBe(true);
  });

  it("applies cepstral mean normalisation (each bin averages zero over time)", () => {
    const { feats, frames } = fbank(tone(1, 300));
    for (const bin of [0, 20, 79]) {
      let sum = 0;
      for (let t = 0; t < frames; t++) sum += feats[t * FBANK_BINS + bin] as number;
      expect(Math.abs(sum / frames)).toBeLessThan(1e-3);
    }
  });

  it("puts a tone's energy in the right mel bins (low tone → low bins)", () => {
    // Without normalisation the shape is lost, so compare raw frame energies via two tones.
    const low = fbank(Float32Array.from([...tone(1, 200), ...tone(1, 3000)])).feats;
    const firstFrame = low.subarray(0, FBANK_BINS);
    const lastFrame = low.subarray(low.length - FBANK_BINS);
    const argmax = (v: Float32Array) => v.indexOf(Math.max(...v));
    expect(argmax(firstFrame)).toBeLessThan(argmax(lastFrame));
  });
});

describe("cosineSimilarity", () => {
  it("is 1 for the same direction, 0 for orthogonal, and safe for zeros", () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 9);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});
