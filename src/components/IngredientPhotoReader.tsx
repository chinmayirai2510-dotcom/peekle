import {
  ChangeEvent,
  DragEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createWorker } from 'tesseract.js';
import {
  AlertCircle,
  AlertTriangle,
  Crop,
  ImagePlus,
  Loader2,
  RotateCcw,
  ScanText,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { OpenFoodFactsProduct } from '../types/product';
import {
  CropRect,
  FULL_CROP,
  normalizeCropRect,
  preprocessLabelImage,
} from '../utils/imagePreprocess';
import {
  doesTextAppearCutOff,
  evaluateOcrQuality,
  FAILED_SCAN_MESSAGE,
} from '../utils/ocrQuality';

interface IngredientPhotoReaderProps {
  onCheckIngredients: (product: OpenFoodFactsProduct) => void;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MIN_CROP_SIZE = 0.1;

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  startCrop: CropRect;
}

function cleanFileLabel(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return withoutExt || 'Uploaded ingredient label';
}

export function IngredientPhotoReader({ onCheckIngredients }: IngredientPhotoReaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const cropStageRef = useRef<HTMLDivElement | null>(null);
  const runIdRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const handedOffUrlRef = useRef<string | null>(null);
  const workerRef = useRef<Awaited<ReturnType<typeof createWorker>> | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string | null>(null);
  const [showProcessedPreview, setShowProcessedPreview] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [crop, setCrop] = useState<CropRect>(FULL_CROP);
  const [autoStraighten, setAutoStraighten] = useState(true);
  const [boostContrast, setBoostContrast] = useState(true);
  const [sharpen, setSharpen] = useState(true);
  const [manualRotationDeg, setManualRotationDeg] = useState(0);
  const [appliedAngleDeg, setAppliedAngleDeg] = useState<number | null>(null);
  const [showPrepOptions, setShowPrepOptions] = useState(false);

  const [extractedText, setExtractedText] = useState<string>('');
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [hasBeenScanned, setHasBeenScanned] = useState(false);
  const [isManualEdit, setIsManualEdit] = useState(false);
  const [hasCheckedOnce, setHasCheckedOnce] = useState(false);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const revokePreview = (force = false) => {
    if (previewUrlRef.current && (force || previewUrlRef.current !== handedOffUrlRef.current)) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = null;
  };

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      revokePreview();
      if (workerRef.current) {
        const w = workerRef.current;
        workerRef.current = null;
        void w.terminate();
      }
    };
  }, []);

  const quality = useMemo(() => {
    if (!hasBeenScanned && !isManualEdit) {
      return null;
    }
    return evaluateOcrQuality(extractedText, isManualEdit ? null : ocrConfidence);
  }, [extractedText, hasBeenScanned, isManualEdit, ocrConfidence]);

  const textCutOff = useMemo(() => {
    if (!extractedText.trim()) return false;
    return doesTextAppearCutOff(extractedText);
  }, [extractedText]);

  const runOcr = async () => {
    const img = imageRef.current;
    if (!img || !previewUrl) return;

    runIdRef.current += 1;
    const currentRunId = runIdRef.current;

    setIsReading(true);
    setProgress(5);
    setStatusLabel('Straightening, sharpening & boosting contrast…');
    setOcrError(null);
    setIsManualEdit(false);

    try {
      if (workerRef.current) {
        const old = workerRef.current;
        workerRef.current = null;
        await old.terminate();
      }

      const processed = await preprocessLabelImage(img, crop, {
        autoStraighten,
        manualRotationDeg,
        sharpen,
        boostContrast,
      });

      if (runIdRef.current !== currentRunId) return;

      setProcessedPreviewUrl(processed.dataUrl);
      setAppliedAngleDeg(processed.appliedAngleDeg);
      setProgress(15);
      setStatusLabel('Reading text from label on your device…');

      const worker = await createWorker('eng', 1, {
        logger: (message) => {
          if (runIdRef.current !== currentRunId) return;
          if (message.status === 'recognizing text' && typeof message.progress === 'number') {
            setProgress(15 + Math.round(message.progress * 85));
          }
        },
      });

      if (runIdRef.current !== currentRunId) {
        await worker.terminate();
        return;
      }

      workerRef.current = worker;
      const { data } = await worker.recognize(processed.blob);

      if (runIdRef.current !== currentRunId) return;

      const text = (data.text || '').replace(/\r\n/g, '\n').trim();
      const confidence =
        typeof data.confidence === 'number' && Number.isFinite(data.confidence)
          ? Math.round(data.confidence)
          : null;

      setExtractedText(text);
      setOcrConfidence(confidence);
      setHasBeenScanned(true);

      const check = evaluateOcrQuality(text, confidence);
      if (!check.passed) {
        setOcrError(FAILED_SCAN_MESSAGE);
      }

      workerRef.current = null;
      await worker.terminate();
    } catch {
      if (runIdRef.current !== currentRunId) return;
      setHasBeenScanned(true);
      setOcrConfidence(null);
      setOcrError(FAILED_SCAN_MESSAGE);
    } finally {
      if (runIdRef.current === currentRunId) {
        setIsReading(false);
        setProgress(0);
        setStatusLabel('');
      }
    }
  };

  const handleSelectedFile = (file: File | null | undefined) => {
    if (!file) return;
    setFileError(null);
    setOcrError(null);

    if (!file.type.startsWith('image/')) {
      setFileError('Please choose an image file (JPG, PNG, or WebP).');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setFileError('Image is too large (max 15 MB). Choose a smaller photo and try again.');
      return;
    }

    runIdRef.current += 1;
    revokePreview();
    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;

    setPreviewUrl(nextUrl);
    setProcessedPreviewUrl(null);
    setShowProcessedPreview(false);
    setFileName(file.name);
    setCrop({ x: 0.05, y: 0.1, width: 0.9, height: 0.8 });
    setManualRotationDeg(0);
    setAppliedAngleDeg(null);
    setExtractedText('');
    setOcrConfidence(null);
    setHasBeenScanned(false);
    setIsManualEdit(false);
    setHasCheckedOnce(false);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleSelectedFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    handleSelectedFile(e.dataTransfer.files?.[0]);
  };

  const handleClear = () => {
    runIdRef.current += 1;
    revokePreview();
    if (workerRef.current) {
      const w = workerRef.current;
      workerRef.current = null;
      void w.terminate();
    }
    setPreviewUrl(null);
    setProcessedPreviewUrl(null);
    setShowProcessedPreview(false);
    setFileName('');
    setCrop(FULL_CROP);
    setManualRotationDeg(0);
    setAppliedAngleDeg(null);
    setExtractedText('');
    setOcrConfidence(null);
    setHasBeenScanned(false);
    setIsManualEdit(false);
    setHasCheckedOnce(false);
    setOcrError(null);
    setFileError(null);
    setIsReading(false);
    setProgress(0);
    setStatusLabel('');
  };

  const handleCropPointerDown = (mode: DragMode) => (e: ReactPointerEvent<HTMLElement>) => {
    if (isReading) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: crop,
    };
  };

  const handleCropPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const stage = cropStageRef.current;
    if (!drag || !stage) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const s = drag.startCrop;

    if (drag.mode === 'move') {
      const x = Math.max(0, Math.min(1 - s.width, s.x + dx));
      const y = Math.max(0, Math.min(1 - s.height, s.y + dy));
      setCrop({ x, y, width: s.width, height: s.height });
      return;
    }

    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (drag.mode === 'nw' || drag.mode === 'sw') {
      left = Math.max(0, Math.min(right - MIN_CROP_SIZE, s.x + dx));
    }
    if (drag.mode === 'ne' || drag.mode === 'se') {
      right = Math.min(1, Math.max(left + MIN_CROP_SIZE, s.x + s.width + dx));
    }
    if (drag.mode === 'nw' || drag.mode === 'ne') {
      top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, s.y + dy));
    }
    if (drag.mode === 'sw' || drag.mode === 'se') {
      bottom = Math.min(1, Math.max(top + MIN_CROP_SIZE, s.y + s.height + dy));
    }

    setCrop(normalizeCropRect({ x: left, y: top, width: right - left, height: bottom - top }));
  };

  const handleCropPointerUp = () => {
    dragRef.current = null;
  };

  const handleCheck = () => {
    const trimmed = extractedText.trim();
    const check = evaluateOcrQuality(trimmed, isManualEdit ? null : ocrConfidence);
    if (!check.passed) {
      setOcrError(FAILED_SCAN_MESSAGE);
      return;
    }

    setOcrError(null);
    setHasCheckedOnce(true);
    if (previewUrl) {
      handedOffUrlRef.current = previewUrl;
    }
    const photoProduct: OpenFoodFactsProduct = {
      code: `photo:${Date.now()}`,
      product_name: cleanFileLabel(fileName),
      ingredients_text: trimmed,
      allergens_tags: undefined,
      traces_tags: undefined,
      image_url: previewUrl ?? undefined,
    };
    onCheckIngredients(photoProduct);
  };

  const canCheck = Boolean(extractedText.trim()) && (!quality || quality.passed) && !isReading;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose an ingredient photo from files"
      />

      {!previewUrl ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors duration-200 ${
            isDraggingFile
              ? 'border-lc-primary bg-lc-highlight/70'
              : 'border-[#D5CBEB] bg-lc-bg/70 hover:border-lc-primary/60'
          }`}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-lc-highlight text-lc-primary mb-3">
            <ImagePlus className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-lc-text">
            Add a photo of the ingredient list
          </p>
          <p className="text-xs text-lc-muted mt-1 max-w-xs mx-auto leading-relaxed">
            Crop to the ingredients panel, then Peekle straightens, sharpens, and boosts contrast
            before reading the text on your device.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 min-h-[44px] px-5 py-2.5 rounded-2xl bg-lc-primary text-white text-xs font-semibold hover:bg-lc-primary-hover shadow-[0_8px_20px_-10px_rgba(91,63,214,0.65)] transition-all duration-200 cursor-pointer"
          >
            Choose photo from files
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Interactive Crop Stage */}
          <div className="overflow-hidden rounded-2xl border border-lc-line bg-lc-bg">
            <div className="flex items-center justify-between gap-2 border-b border-lc-line bg-white px-3.5 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-lc-text">
                <Crop className="w-3.5 h-3.5 text-lc-primary" aria-hidden="true" />
                Drag box over ingredients panel
              </span>
              <button
                type="button"
                onClick={() => setCrop(FULL_CROP)}
                className="text-[11px] font-semibold text-lc-primary hover:underline cursor-pointer"
              >
                Use full photo
              </button>
            </div>

            <div className="flex items-center justify-center bg-[#F3EDE3] p-2">
              <div
                ref={cropStageRef}
                className="relative inline-block max-w-full select-none touch-none overflow-hidden rounded-lg"
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
              >
                <img
                  ref={imageRef}
                  src={previewUrl}
                  alt="Uploaded ingredient label"
                  draggable={false}
                  className="block max-h-64 w-auto max-w-full object-contain"
                />

                {/* Crop selection overlay */}
                <div
                  role="application"
                  aria-label="Crop area for ingredients panel"
                  onPointerDown={handleCropPointerDown('move')}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.width * 100}%`,
                    height: `${crop.height * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.45)',
                  }}
                  className="absolute border-2 border-white cursor-move"
                >
                  <button
                    type="button"
                    aria-label="Resize crop top left"
                    onPointerDown={handleCropPointerDown('nw')}
                    className="absolute -left-2.5 -top-2.5 h-6 w-6 rounded-full border-2 border-white bg-lc-primary shadow cursor-nwse-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize crop top right"
                    onPointerDown={handleCropPointerDown('ne')}
                    className="absolute -right-2.5 -top-2.5 h-6 w-6 rounded-full border-2 border-white bg-lc-primary shadow cursor-nesw-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize crop bottom left"
                    onPointerDown={handleCropPointerDown('sw')}
                    className="absolute -left-2.5 -bottom-2.5 h-6 w-6 rounded-full border-2 border-white bg-lc-primary shadow cursor-nesw-resize"
                  />
                  <button
                    type="button"
                    aria-label="Resize crop bottom right"
                    onPointerDown={handleCropPointerDown('se')}
                    className="absolute -right-2.5 -bottom-2.5 h-6 w-6 rounded-full border-2 border-white bg-lc-primary shadow cursor-nwse-resize"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-lc-line bg-white px-3.5 py-2">
              <span className="text-xs font-medium text-lc-muted truncate">{fileName}</span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-lc-primary hover:bg-lc-highlight/60 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium text-lc-muted hover:bg-lc-bg hover:text-lc-text inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>

          {/* Image Prep Options */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowPrepOptions((prev) => !prev)}
              aria-expanded={showPrepOptions}
              className="text-xs font-semibold text-lc-muted hover:text-lc-primary inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Image prep ({autoStraighten ? 'auto-straighten' : `${manualRotationDeg}°`}
              {sharpen ? ', sharpen' : ''}
              {boostContrast ? ', contrast' : ''})
            </button>

            {showPrepOptions && (
              <div className="rounded-2xl border border-lc-line bg-[#FCF9F4] p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex items-center gap-1.5 font-medium text-lc-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoStraighten}
                      onChange={(e) => setAutoStraighten(e.target.checked)}
                      className="accent-lc-primary"
                    />
                    Auto-straighten
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-lc-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sharpen}
                      onChange={(e) => setSharpen(e.target.checked)}
                      className="accent-lc-primary"
                    />
                    Sharpen
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-lc-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={boostContrast}
                      onChange={(e) => setBoostContrast(e.target.checked)}
                      className="accent-lc-primary"
                    />
                    Boost contrast
                  </label>
                </div>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-lc-muted">
                    <span>Manual tilt</span>
                    <span className="font-mono tabular-nums">
                      {manualRotationDeg > 0 ? `+${manualRotationDeg}°` : `${manualRotationDeg}°`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.5}
                    value={manualRotationDeg}
                    onChange={(e) => setManualRotationDeg(Number(e.target.value))}
                    className="w-full accent-lc-primary"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Scan Button */}
          <button
            type="button"
            disabled={isReading}
            onClick={() => void runOcr()}
            className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-lc-primary text-white text-sm font-semibold hover:bg-lc-primary-hover shadow-[0_8px_20px_-10px_rgba(91,63,214,0.65)] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer"
          >
            <ScanText className="w-4 h-4" aria-hidden="true" />
            {hasBeenScanned ? 'Re-scan cropped area' : 'Read ingredients'}
          </button>

          {isReading && (
            <div className="rounded-2xl bg-lc-highlight/55 p-4 space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs font-semibold text-lc-highlight-ink">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  {statusLabel || 'Reading text from photo on your device…'}
                </span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/80">
                <div
                  className="h-full rounded-full bg-lc-primary transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Optional Processed Preview Toggle */}
          {processedPreviewUrl && !isReading && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-lc-muted">
                <button
                  type="button"
                  onClick={() => setShowProcessedPreview((prev) => !prev)}
                  className="font-semibold text-lc-primary hover:underline cursor-pointer"
                >
                  {showProcessedPreview ? 'Hide processed image' : 'Preview processed image'}
                </button>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  {appliedAngleDeg !== null && Math.abs(appliedAngleDeg) >= 0.25 && (
                    <span>Straightened {appliedAngleDeg > 0 ? `+${appliedAngleDeg}` : appliedAngleDeg}°</span>
                  )}
                  {ocrConfidence !== null && !isManualEdit && (
                    <span>OCR confidence {ocrConfidence}%</span>
                  )}
                </div>
              </div>
              {showProcessedPreview && (
                <div className="overflow-hidden rounded-xl border border-lc-line bg-white p-1.5">
                  <img
                    src={processedPreviewUrl}
                    alt="Straightened and sharpened image sent to OCR"
                    className="max-h-40 w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {/* Quality Failure Alert */}
          {(ocrError || (quality && !quality.passed)) && (
            <div
              role="alert"
              className="rounded-2xl border border-red-300 bg-red-50 p-3.5 flex items-start gap-2.5 text-xs text-red-950"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold">{FAILED_SCAN_MESSAGE}</p>
                <p className="leading-relaxed text-red-900">
                  {quality?.reason === 'low-confidence'
                    ? 'Text clarity was too low to check safely. Try cropping tighter, moving closer, or improving lighting.'
                    : 'Could not confirm an ingredients list in this photo. Retake it or fix the text manually below.'}
                </p>
              </div>
            </div>
          )}

          {/* Editable Extracted Text */}
          <div className="space-y-1.5">
            <label
              htmlFor="photo-ingredients-text"
              className="block text-xs font-semibold text-lc-muted"
            >
              Extracted ingredient text (editable)
            </label>
            <textarea
              id="photo-ingredients-text"
              rows={4}
              value={extractedText}
              onChange={(e) => {
                setExtractedText(e.target.value);
                setIsManualEdit(true);
                setOcrError(null);
              }}
              placeholder="Ingredients read from your photo will appear here. You can fix misread words or paste the label text manually."
              className="w-full rounded-2xl border border-lc-line bg-[#FCF9F4] p-3.5 text-sm leading-relaxed text-lc-text placeholder:text-lc-muted/70 focus:border-lc-primary focus:bg-white focus:outline-none focus:ring-3 focus:ring-lc-highlight transition-colors"
            />
            {textCutOff && (
              <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                This text looks cut off — some ingredients may be missing. Check the full printed label.
              </p>
            )}
            <p className="text-[11px] leading-snug text-lc-muted">
              OCR can misread small, blurry, or curved print. Check the wording against your photo
              before relying on the result.
            </p>
          </div>

          <button
            type="button"
            disabled={!canCheck}
            onClick={handleCheck}
            className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-lc-primary text-white text-sm font-semibold hover:bg-lc-primary-hover shadow-[0_8px_20px_-10px_rgba(91,63,214,0.65)] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 cursor-pointer"
          >
            {hasCheckedOnce ? 'Re-check allergens' : 'Check allergens'}
          </button>
        </div>
      )}

      {fileError && (
        <div
          role="alert"
          className="rounded-2xl border border-lc-info/35 bg-lc-info-soft p-3.5 flex items-start gap-2.5 text-xs text-lc-info-ink"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-lc-info mt-0.5" aria-hidden="true" />
          <p>{fileError}</p>
        </div>
      )}
    </div>
  );
}
