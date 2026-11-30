/**
 * Lightweight pure-TypeScript 1D EAN-8 & EAN-13 scanline barcode decoder fallback
 * for browsers without native BarcodeDetector (iOS Safari, iPadOS Safari, Firefox).
 * Runs directly on a sampled video frame with GS1 L/G/R parity & check-digit validation.
 */

const L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const EAN13_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

function validateEanCheckDigit(digits: string): boolean {
  if (digits.length !== 8 && digits.length !== 13) return false;
  let sum = 0;
  const len = digits.length;
  for (let i = 0; i < len - 1; i++) {
    const d = digits.charCodeAt(i) - 48;
    const weight = (len - 1 - i) % 2 === 1 ? 3 : 1;
    sum += d * weight;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === digits.charCodeAt(len - 1) - 48;
}

function quantizeFourRuns(r0: number, r1: number, r2: number, r3: number): string {
  const total = r0 + r1 + r2 + r3;
  if (total <= 0) return '';
  const unit = total / 7;
  const w = [r0, r1, r2, r3].map((r) => Math.max(1, Math.min(4, Math.round(r / unit))));
  const sum = w[0] + w[1] + w[2] + w[3];
  if (sum !== 7) {
    // Adjust the run with largest rounding residual
    const residuals = [r0, r1, r2, r3].map((r, i) => r / unit - w[i]);
    if (sum < 7) {
      let best = 0;
      for (let i = 1; i < 4; i++) if (residuals[i] > residuals[best]) best = i;
      w[best] += 7 - sum;
    } else {
      let best = 0;
      for (let i = 1; i < 4; i++) if (residuals[i] < residuals[best]) best = i;
      w[best] = Math.max(1, w[best] - (sum - 7));
    }
  }
  return `${w[0]}${w[1]}${w[2]}${w[3]}`;
}

function patternToRunKey(bits: string): string {
  const runs: number[] = [];
  let cur = bits[0];
  let count = 1;
  for (let i = 1; i < bits.length; i++) {
    if (bits[i] === cur) count++;
    else {
      runs.push(count);
      cur = bits[i];
      count = 1;
    }
  }
  runs.push(count);
  return runs.join('');
}

const L_MAP = new Map<string, number>(L_CODES.map((c, i) => [patternToRunKey(c), i]));
const G_MAP = new Map<string, number>(G_CODES.map((c, i) => [patternToRunKey(c), i]));
const R_MAP = new Map<string, number>(R_CODES.map((c, i) => [patternToRunKey(c), i]));

function decodeRuns(runs: number[], firstIsBlack: boolean): string | null {
  // Find start guard: 3 consecutive runs (B-W-B) with roughly equal width
  const startOffset = firstIsBlack ? 0 : 1;
  for (let i = startOffset; i + 40 < runs.length; i += 2) {
    const g0 = runs[i];
    const g1 = runs[i + 1];
    const g2 = runs[i + 2];
    const avg = (g0 + g1 + g2) / 3;
    if (avg < 1) continue;
    if (Math.abs(g0 - avg) > avg * 0.55 || Math.abs(g1 - avg) > avg * 0.55 || Math.abs(g2 - avg) > avg * 0.55) {
      continue;
    }

    // Try EAN-13 (3 guard + 24 left + 5 center + 24 right + 3 guard = 59 runs)
    if (i + 59 <= runs.length) {
      const leftDigits: number[] = [];
      let parity = '';
      let ok = true;
      for (let d = 0; d < 6; d++) {
        const idx = i + 3 + d * 4;
        const key = quantizeFourRuns(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3]);
        if (L_MAP.has(key)) {
          leftDigits.push(L_MAP.get(key)!);
          parity += 'L';
        } else if (G_MAP.has(key)) {
          leftDigits.push(G_MAP.get(key)!);
          parity += 'G';
        } else {
          ok = false;
          break;
        }
      }
      if (ok) {
        const firstDigit = EAN13_PARITY.indexOf(parity);
        if (firstDigit >= 0) {
          const rightDigits: number[] = [];
          for (let d = 0; d < 6; d++) {
            const idx = i + 32 + d * 4;
            const key = quantizeFourRuns(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3]);
            if (R_MAP.has(key)) {
              rightDigits.push(R_MAP.get(key)!);
            } else {
              ok = false;
              break;
            }
          }
          if (ok) {
            const code = `${firstDigit}${leftDigits.join('')}${rightDigits.join('')}`;
            if (validateEanCheckDigit(code)) return code;
          }
        }
      }
    }

    // Try EAN-8 (3 guard + 16 left + 5 center + 16 right + 3 guard = 43 runs)
    if (i + 43 <= runs.length) {
      const leftDigits: number[] = [];
      const rightDigits: number[] = [];
      let ok = true;
      for (let d = 0; d < 4; d++) {
        const idx = i + 3 + d * 4;
        const key = quantizeFourRuns(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3]);
        if (L_MAP.has(key)) leftDigits.push(L_MAP.get(key)!);
        else {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (let d = 0; d < 4; d++) {
          const idx = i + 24 + d * 4;
          const key = quantizeFourRuns(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3]);
          if (R_MAP.has(key)) rightDigits.push(R_MAP.get(key)!);
          else {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        const code = `${leftDigits.join('')}${rightDigits.join('')}`;
        if (validateEanCheckDigit(code)) return code;
      }
    }
  }
  return null;
}

function scanRow(data: Uint8ClampedArray, width: number, y: number): string | null {
  const rowStart = y * width * 4;
  const lum = new Uint8Array(width);
  let minL = 255;
  let maxL = 0;
  for (let x = 0; x < width; x++) {
    const o = rowStart + x * 4;
    const v = (data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29) >> 8;
    lum[x] = v;
    if (v < minL) minL = v;
    if (v > maxL) maxL = v;
  }
  if (maxL - minL < 38) return null; // Too low contrast
  const threshold = (minL + maxL) >> 1;

  const runs: number[] = [];
  let curBlack = lum[0] < threshold;
  const firstIsBlack = curBlack;
  let len = 1;
  for (let x = 1; x < width; x++) {
    const isBlack = lum[x] < threshold;
    if (isBlack === curBlack) {
      len++;
    } else {
      runs.push(len);
      curBlack = isBlack;
      len = 1;
    }
  }
  runs.push(len);
  if (runs.length < 43) return null;

  const fwd = decodeRuns(runs, firstIsBlack);
  if (fwd) return fwd;

  // Also check reversed orientation (upside-down barcode)
  const revRuns = runs.slice().reverse();
  const revFirstIsBlack = (runs.length % 2 === 1) ? firstIsBlack : !firstIsBlack;
  return decodeRuns(revRuns, revFirstIsBlack);
}

/**
 * Samples 5 horizontal scanlines across the central guide band of a video frame
 * to decode EAN-8 / EAN-13 barcodes on Safari / Firefox devices.
 */
export function decodeEanFromVideo(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const targetW = Math.min(640, vw);
  const targetH = Math.round((vh / vw) * targetW);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, targetW, targetH);

  const bandTop = Math.floor(targetH * 0.3);
  const bandHeight = Math.max(20, Math.floor(targetH * 0.4));
  const img = ctx.getImageData(0, bandTop, targetW, bandHeight);
  const sampleYs = [0.2, 0.35, 0.5, 0.65, 0.8].map((r) => Math.floor(bandHeight * r));

  for (const y of sampleYs) {
    const code = scanRow(img.data, targetW, y);
    if (code) return code;
  }
  return null;
}
