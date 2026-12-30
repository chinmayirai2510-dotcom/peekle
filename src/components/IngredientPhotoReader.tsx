import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';
import { AlertCircle, ImagePlus, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { OpenFoodFactsProduct } from '../types/product';

interface IngredientPhotoReaderProps {
  onCheckIngredients: (product: OpenFoodFactsProduct) => void;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024;

function cleanFileLabel(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return withoutExt || 'Uploaded ingredient label';
}

export function IngredientPhotoReader({ onCheckIngredients }: IngredientPhotoReaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const runIdRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const handedOffUrlRef = useRef<string | null>(null);
  const workerRef = useRef<Awaited<ReturnType<typeof createWorker>> | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [extractedText, setExtractedText] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [progress, setProgress] = useState(0);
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

  const runOcrOnFile = async (file: File, currentRunId: number) => {
    setIsReading(true);
    setProgress(0);
    setOcrError(null);

    try {
      if (workerRef.current) {
        const old = workerRef.current;
        workerRef.current = null;
        await old.terminate();
      }

      const worker = await createWorker('eng', 1, {
        logger: (message) => {
          if (runIdRef.current !== currentRunId) return;
          if (message.status === 'recognizing text' && typeof message.progress === 'number') {
            setProgress(Math.round(message.progress * 100));
          }
        },
      });

      if (runIdRef.current !== currentRunId) {
        await worker.terminate();
        return;
      }

      workerRef.current = worker;
      const { data } = await worker.recognize(file);

      if (runIdRef.current !== currentRunId) return;

      const text = (data.text || '').replace(/\r\n/g, '\n').trim();
      setExtractedText(text);
      if (!text) {
        setOcrError(
          'No text could be read from this photo. Try a sharper, closer image or type the ingredients below.',
        );
      }

      workerRef.current = null;
      await worker.terminate();
    } catch {
      if (runIdRef.current !== currentRunId) return;
      setOcrError(
        'Could not read text automatically from this photo (OCR requires language data to load). You can still view the photo and type or paste the ingredients below.',
      );
    } finally {
      if (runIdRef.current === currentRunId) {
        setIsReading(false);
        setProgress(0);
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
    const currentRunId = runIdRef.current;

    revokePreview();
    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;

    setPreviewUrl(nextUrl);
    setFileName(file.name);
    setExtractedText('');

    void runOcrOnFile(file, currentRunId);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleSelectedFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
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
    setFileName('');
    setExtractedText('');
    setOcrError(null);
    setFileError(null);
    setIsReading(false);
    setProgress(0);
  };

  const handleCheck = () => {
    const trimmed = extractedText.trim();
    if (previewUrl) {
      handedOffUrlRef.current = previewUrl;
    }
    const photoProduct: OpenFoodFactsProduct = {
      code: `photo:${Date.now()}`,
      product_name: cleanFileLabel(fileName),
      ingredients_text: trimmed || undefined,
      allergens_tags: undefined,
      traces_tags: undefined,
      image_url: previewUrl ?? undefined,
    };
    onCheckIngredients(photoProduct);
  };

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
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors duration-200 ${
            isDragging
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
            Choose an image from your device. Text is read on-device with no AI and you can edit it
            before checking.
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
          <div className="overflow-hidden rounded-2xl border border-lc-line bg-lc-bg">
            <img
              src={previewUrl}
              alt="Uploaded ingredient label"
              className="max-h-56 w-full object-contain bg-[#F3EDE3]"
            />
            <div className="flex items-center justify-between gap-2 border-t border-lc-line bg-white px-3.5 py-2">
              <span className="text-xs font-medium text-lc-muted truncate">{fileName}</span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-2.5 rounded-xl text-xs font-semibold text-lc-primary hover:bg-lc-highlight/60 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Replace
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-[44px] px-2.5 rounded-xl text-xs font-medium text-lc-muted hover:bg-lc-bg hover:text-lc-text inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>

          {isReading && (
            <div className="rounded-2xl bg-lc-highlight/55 p-4 space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs font-semibold text-lc-highlight-ink">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Reading text from photo on your device…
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

          {ocrError && (
            <div
              role="alert"
              className="rounded-2xl border border-lc-info/35 bg-lc-info-soft p-3.5 flex items-start gap-2.5 text-xs text-lc-info-ink"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-lc-info mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{ocrError}</p>
            </div>
          )}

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
              onChange={(e) => setExtractedText(e.target.value)}
              placeholder="Ingredients read from your photo will appear here. You can also type or fix words manually."
              className="w-full rounded-2xl border border-lc-line bg-[#FCF9F4] p-3.5 text-sm leading-relaxed text-lc-text placeholder:text-lc-muted/70 focus:border-lc-primary focus:bg-white focus:outline-none focus:ring-3 focus:ring-lc-highlight transition-colors"
            />
            <p className="text-[11px] leading-snug text-lc-muted">
              OCR can misread small, blurry, or curved print. Check the wording against your photo
              before relying on the result.
            </p>
          </div>

          <button
            type="button"
            disabled={isReading}
            onClick={handleCheck}
            className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-lc-primary text-white text-sm font-semibold hover:bg-lc-primary-hover shadow-[0_8px_20px_-10px_rgba(91,63,214,0.65)] disabled:opacity-60 transition-all duration-200 cursor-pointer"
          >
            Check ingredients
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
