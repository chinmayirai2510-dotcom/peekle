import { FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Clock,
  ImagePlus,
  Keyboard,
  Loader2,
  RefreshCw,
  Search,
  WifiOff,
} from 'lucide-react';
import { SAMPLE_BARCODES } from '../data/allergens';
import { LookupError, OpenFoodFactsProduct } from '../types/product';
import { BarcodeScanner } from './BarcodeScanner';
import { IngredientPhotoReader } from './IngredientPhotoReader';

export type LookupMode = 'type' | 'scan' | 'photo';

interface LookupPanelProps {
  mode: LookupMode;
  onModeChange: (mode: LookupMode) => void;
  barcodeInput: string;
  onBarcodeInputChange: (value: string) => void;
  onSubmitBarcode: (barcode: string) => void;
  onCheckPhotoProduct: (product: OpenFoodFactsProduct) => void;
  isLoading: boolean;
  error: LookupError | null;
  onRetry: () => void;
}

const MODES: Array<{ id: LookupMode; label: string; Icon: typeof Keyboard }> = [
  { id: 'type', label: 'Type', Icon: Keyboard },
  { id: 'scan', label: 'Scan', Icon: Camera },
  { id: 'photo', label: 'Photo', Icon: ImagePlus },
];

function getErrorIcon(kind: LookupError['kind']) {
  if (kind === 'offline') return WifiOff;
  if (kind === 'rate-limited' || kind === 'timeout') return Clock;
  return AlertCircle;
}

export function LookupPanel({
  mode,
  onModeChange,
  barcodeInput,
  onBarcodeInputChange,
  onSubmitBarcode,
  onCheckPhotoProduct,
  isLoading,
  error,
  onRetry,
}: LookupPanelProps) {
  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmitBarcode(barcodeInput);
  };

  const activeIndex = Math.max(
    0,
    MODES.findIndex((item) => item.id === mode),
  );
  const ErrorIcon = error ? getErrorIcon(error.kind) : AlertCircle;
  const canRetry =
    error && ['offline', 'rate-limited', 'timeout', 'server-error'].includes(error.kind);

  return (
    <section aria-labelledby="lookup-heading" className="space-y-5">
      <div className="space-y-3">
        <h2
          id="lookup-heading"
          className="text-lg font-bold tracking-tight text-lc-text font-display"
        >
          Check a product
        </h2>

        {/* Segmented control with smooth sliding indicator (SmoothUI style) */}
        <div
          role="tablist"
          aria-label="Entry mode"
          className="relative grid grid-cols-3 rounded-2xl bg-lc-bg p-1 border border-lc-line"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-xl bg-lc-primary shadow-[0_6px_16px_-8px_rgba(91,63,214,0.65)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
          />
          {MODES.map(({ id, label, Icon }) => {
            const isActive = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onModeChange(id)}
                className={`relative z-10 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary focus-visible:ring-offset-1 ${
                  isActive ? 'text-white' : 'text-lc-muted hover:text-lc-text'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'type' ? (
        <div className="space-y-4">
          <form onSubmit={handleFormSubmit} className="space-y-2.5" noValidate>
            <label htmlFor="barcode-input" className="block text-xs font-semibold text-lc-muted">
              Barcode number (EAN-8, UPC, or EAN-13)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-lc-muted"
                  aria-hidden="true"
                />
                <input
                  id="barcode-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 3017620422003"
                  value={barcodeInput}
                  onChange={(e) => onBarcodeInputChange(e.target.value)}
                  className="h-12 w-full rounded-2xl border border-lc-line bg-[#FCF9F4] pl-10 pr-4 font-mono text-base tabular-nums text-lc-text placeholder:font-sans placeholder:text-sm placeholder:text-lc-muted/70 focus:border-lc-primary focus:bg-white focus:outline-none focus:ring-3 focus:ring-lc-highlight transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="h-12 px-6 rounded-2xl bg-lc-primary text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 hover:bg-lc-primary-hover active:scale-[0.98] disabled:opacity-60 shadow-[0_8px_20px_-10px_rgba(91,63,214,0.65)] transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary focus-visible:ring-offset-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Checking…
                  </>
                ) : (
                  'Check label'
                )}
              </button>
            </div>
          </form>

          <div className="space-y-2 pt-1">
            <p className="text-xs font-medium text-lc-muted">Try a real Open Food Facts barcode:</p>
            <div className="flex flex-col gap-2">
              {SAMPLE_BARCODES.map((sample) => (
                <button
                  key={sample.code}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    onBarcodeInputChange(sample.code);
                    onSubmitBarcode(sample.code);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl border border-lc-line bg-lc-bg/60 text-left flex items-center justify-between gap-3 hover:border-lc-primary/40 hover:bg-lc-highlight/45 disabled:opacity-50 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-lc-text leading-tight truncate">
                      {sample.label}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-lc-muted mt-0.5 truncate">
                      {sample.code} · {sample.hint}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-lc-primary shrink-0">Check</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : mode === 'scan' ? (
        <BarcodeScanner
          onDetected={(code) => {
            onBarcodeInputChange(code);
            onModeChange('type');
            onSubmitBarcode(code);
          }}
          onSwitchToManual={() => onModeChange('type')}
        />
      ) : (
        <IngredientPhotoReader onCheckIngredients={onCheckPhotoProduct} />
      )}

      {/* Non-verdict error card styled with info token so red/amber/grey stay strictly for verdicts */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-lc-info/35 bg-lc-info-soft p-4 text-lc-text lc-blur-fade"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lc-info text-white">
              <ErrorIcon className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-bold text-lc-text">{error.title}</p>
              <p className="text-xs leading-relaxed text-lc-info-ink">{error.message}</p>
              {canRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={isLoading}
                  className="mt-2 min-h-[44px] px-4 py-2 rounded-xl bg-white border border-lc-info/40 text-xs font-semibold text-lc-info-ink inline-flex items-center gap-1.5 hover:bg-white/80 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Try again
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
