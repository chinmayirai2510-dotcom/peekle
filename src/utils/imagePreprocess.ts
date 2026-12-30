export interface CropRect {
  /** Normalized left offset (0..1) */
  x: number;
  /** Normalized top offset (0..1) */
  y: number;
  /** Normalized width (0..1) */
  width: number;
  /** Normalized height (0..1) */
  height: number;
}

export const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };

export interface PreprocessOptions {
  autoStraighten?: boolean;
  manualRotationDeg?: number;
  sharpen?: boolean;
  boostContrast?: boolean;
}

export interface PreprocessResult {
  blob: Blob;
  dataUrl: string;
  appliedAngleDeg: number;
  width: number;
  height: number;
}

const MAX_OCR_DIMENSION = 1800;
const MIN_OCR_WIDTH = 900;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeCropRect(crop: CropRect): CropRect {
  const x = clamp(crop.x, 0, 0.95);
  const y = clamp(crop.y, 0, 0.95);
  const width = clamp(crop.width, 0.05, 1 - x);
  const height = clamp(crop.height, 0.05, 1 - y);
  return { x, y, width, height };
}

/**
 * Estimates skew angle (degrees) using horizontal projection-profile variance.
 * Text lines aligned horizontally maximize the variance of row ink sums.
 */
function estimateSkewAngle(gray: Uint8Array, width: number, height: number): number {
  // Downsample for fast angle sweeping
  const scale = Math.min(1, 320 / Math.max(width, height));
  const sw = Math.max(32, Math.round(width * scale));
  const sh = Math.max(32, Math.round(height * scale));
  const sample = new Uint8Array(sw * sh);

  let sum = 0;
  for (let y = 0; y < sh; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const v = gray[sy * width + sx];
      sample[y * sw + x] = v;
      sum += v;
    }
  }
  const mean = sum / (sw * sh);
  const threshold = mean * 0.85;

  // Binary ink mask: 1 for dark pixels (text), 0 for light background
  const ink = new Uint8Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) {
    ink[i] = sample[i] < threshold ? 1 : 0;
  }

  const cx = sw / 2;
  const cy = sh / 2;

  const scoreAngle = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rowSums = new Float64Array(sh);

    for (let y = 0; y < sh; y += 2) {
      const dy = y - cy;
      for (let x = 0; x < sw; x += 2) {
        if (!ink[y * sw + x]) continue;
        const dx = x - cx;
        const ry = Math.round(-dx * sin + dy * cos + cy);
        if (ry >= 0 && ry < sh) {
          rowSums[ry] += 1;
        }
      }
    }

    let total = 0;
    let totalSq = 0;
    let count = 0;
    for (let y = 0; y < sh; y++) {
      const val = rowSums[y];
      total += val;
      totalSq += val * val;
      count += 1;
    }
    const avg = total / count;
    return totalSq / count - avg * avg;
  };

  let bestAngle = 0;
  let bestScore = scoreAngle(0);

  // Coarse sweep: -10° to +10° in 1° steps
  for (let angle = -10; angle <= 10; angle += 1) {
    if (angle === 0) continue;
    const s = scoreAngle(angle);
    if (s > bestScore * 1.01) {
      bestScore = s;
      bestAngle = angle;
    }
  }

  // Skip tiny noisy adjustments if 0° is already nearly optimal
  if (Math.abs(bestAngle) < 0.5) {
    return 0;
  }

  // Fine sweep around best angle
  let refinedAngle = bestAngle;
  for (let offset = -0.75; offset <= 0.75; offset += 0.25) {
    if (offset === 0) continue;
    const candidate = bestAngle + offset;
    const s = scoreAngle(candidate);
    if (s > bestScore) {
      bestScore = s;
      refinedAngle = candidate;
    }
  }

  return Math.round(refinedAngle * 100) / 100;
}

/**
 * Computes luminance grayscale buffer from RGBA ImageData.
 */
function toGrayscaleBuffer(imageData: ImageData): Uint8Array {
  const { data, width, height } = imageData;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
  }
  return gray;
}

/**
 * Percentile contrast stretch (2nd to 98th percentile) so faint print becomes dark
 * and uneven backgrounds become clean light gray/white.
 */
function applyContrastStretch(gray: Uint8Array): void {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) {
    hist[gray[i]] += 1;
  }

  const total = gray.length;
  const lowTarget = Math.floor(total * 0.02);
  const highTarget = Math.floor(total * 0.98);

  let cumulative = 0;
  let low = 0;
  for (let i = 0; i < 256; i++) {
    cumulative += hist[i];
    if (cumulative >= lowTarget) {
      low = i;
      break;
    }
  }

  cumulative = 0;
  let high = 255;
  for (let i = 0; i < 256; i++) {
    cumulative += hist[i];
    if (cumulative >= highTarget) {
      high = i;
      break;
    }
  }

  if (high <= low + 10) return;

  const span = high - low;
  for (let i = 0; i < gray.length; i++) {
    const normalized = (gray[i] - low) / span;
    // Slight gamma curve boosts legibility of grey/small ink on white packaging
    const curved = Math.pow(clamp(normalized, 0, 1), 0.92);
    gray[i] = Math.round(curved * 255);
  }
}

/**
 * 3x3 sharpen convolution blended gently with the original image to keep edges crisp
 * without amplifying background grain into OCR artifacts.
 */
function applySharpen(gray: Uint8Array, width: number, height: number, strength = 0.55): Uint8Array {
  const out = new Uint8Array(gray.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[idx] = gray[idx];
        continue;
      }
      const center = gray[idx];
      const sharpened =
        5 * center -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - width] -
        gray[idx + width];
      const blended = center + (sharpened - center) * strength;
      out[idx] = clamp(Math.round(blended), 0, 255);
    }
  }
  return out;
}

function writeGrayToImageData(gray: Uint8Array, imageData: ImageData): void {
  const { data } = imageData;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const v = gray[i];
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not encode processed image.'));
        }
      },
      'image/png',
      1,
    );
  });
}

/**
 * Crops the uploaded image to the selected ingredients panel, optionally auto-straightens
 * (deskews), boosts contrast, and sharpens text for cleaner client-side OCR.
 */
export async function preprocessLabelImage(
  source: HTMLImageElement,
  crop: CropRect,
  options: PreprocessOptions = {},
): Promise<PreprocessResult> {
  const {
    autoStraighten = true,
    manualRotationDeg = 0,
    sharpen = true,
    boostContrast = true,
  } = options;

  const normalized = normalizeCropRect(crop);
  const srcW = source.naturalWidth || source.width;
  const srcH = source.naturalHeight || source.height;

  const sx = Math.floor(normalized.x * srcW);
  const sy = Math.floor(normalized.y * srcH);
  const sw = Math.max(1, Math.floor(normalized.width * srcW));
  const sh = Math.max(1, Math.floor(normalized.height * srcH));

  // Scale crop so OCR gets crisp, high-contrast characters without blowing up memory.
  let scale = 1;
  if (sw < MIN_OCR_WIDTH) {
    scale = Math.min(2.5, MIN_OCR_WIDTH / sw);
  }
  const maxSide = Math.max(sw * scale, sh * scale);
  if (maxSide > MAX_OCR_DIMENSION) {
    scale *= MAX_OCR_DIMENSION / maxSide;
  }

  const targetW = Math.max(1, Math.round(sw * scale));
  const targetH = Math.max(1, Math.round(sh * scale));

  // Step 1: Draw cropped region
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = targetW;
  cropCanvas.height = targetH;
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) {
    throw new Error('Canvas 2D context is not available.');
  }
  cropCtx.fillStyle = '#FFFFFF';
  cropCtx.fillRect(0, 0, targetW, targetH);
  cropCtx.imageSmoothingEnabled = true;
  cropCtx.imageSmoothingQuality = 'high';
  cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);

  // Step 2: Detect skew if enabled
  let appliedAngleDeg = manualRotationDeg;
  if (autoStraighten && manualRotationDeg === 0) {
    const rawData = cropCtx.getImageData(0, 0, targetW, targetH);
    const gray = toGrayscaleBuffer(rawData);
    appliedAngleDeg = estimateSkewAngle(gray, targetW, targetH);
  }

  // Step 3: Rotate to straighten (if angle is non-zero)
  let workCanvas = cropCanvas;
  if (Math.abs(appliedAngleDeg) >= 0.25) {
    const rad = (appliedAngleDeg * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const rotW = Math.round(targetW * cos + targetH * sin);
    const rotH = Math.round(targetW * sin + targetH * cos);

    const rotCanvas = document.createElement('canvas');
    rotCanvas.width = rotW;
    rotCanvas.height = rotH;
    const rotCtx = rotCanvas.getContext('2d');
    if (rotCtx) {
      rotCtx.fillStyle = '#FFFFFF';
      rotCtx.fillRect(0, 0, rotW, rotH);
      rotCtx.translate(rotW / 2, rotH / 2);
      rotCtx.rotate(rad);
      rotCtx.drawImage(cropCanvas, -targetW / 2, -targetH / 2);
      workCanvas = rotCanvas;
    }
  }

  // Step 4: Contrast boost + Sharpen on grayscale pixels
  if (boostContrast || sharpen) {
    const workCtx = workCanvas.getContext('2d');
    if (workCtx) {
      const imgData = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);
      let gray = toGrayscaleBuffer(imgData);
      if (boostContrast) {
        applyContrastStretch(gray);
      }
      if (sharpen) {
        gray = applySharpen(gray, workCanvas.width, workCanvas.height, 0.55);
      }
      writeGrayToImageData(gray, imgData);
      workCtx.putImageData(imgData, 0, 0);
    }
  }

  const blob = await canvasToBlob(workCanvas);
  const dataUrl = workCanvas.toDataURL('image/png');

  return {
    blob,
    dataUrl,
    appliedAngleDeg,
    width: workCanvas.width,
    height: workCanvas.height,
  };
}
