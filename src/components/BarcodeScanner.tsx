import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CameraOff, Keyboard, RefreshCw, ShieldAlert } from 'lucide-react';
import { normalizeBarcode } from '../utils/openFoodFacts';

interface BarcodeScannerProps {
  onDetected: (barcode: string) => void;
  onSwitchToManual: () => void;
}

type ScannerErrorKind = 'denied' | 'no-camera' | 'in-use' | 'unsupported' | 'unknown';

interface ScannerErrorState {
  kind: ScannerErrorKind;
  title: string;
  message: string;
}

const READER_ELEMENT_ID = 'labelcheck-qr-reader';

function classifyCameraError(err: unknown): ScannerErrorState {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('notallowed') ||
    lower.includes('permission') ||
    lower.includes('denied') ||
    lower.includes('dismissed')
  ) {
    return {
      kind: 'denied',
      title: 'Camera permission denied',
      message:
        'Allow camera access in your browser settings to scan barcodes. You can also type the barcode digits below.',
    };
  }

  if (
    lower.includes('notfound') ||
    lower.includes('requested device not found') ||
    lower.includes('no video input') ||
    lower.includes('no camera')
  ) {
    return {
      kind: 'no-camera',
      title: 'No camera found',
      message:
        'This device does not appear to have an available camera. Switch to typed entry to look up a barcode.',
    };
  }

  if (lower.includes('notreadable') || lower.includes('trackstart') || lower.includes('could not start')) {
    return {
      kind: 'in-use',
      title: 'Camera is busy',
      message:
        'Another app or browser tab may be using the camera. Close it and try again, or type the barcode.',
    };
  }

  if (lower.includes('secure context') || lower.includes('mediadevices') || lower.includes('https')) {
    return {
      kind: 'unsupported',
      title: 'Camera unavailable in this browser',
      message:
        'Camera scanning requires HTTPS and browser camera support. Type the barcode digits instead.',
    };
  }

  return {
    kind: 'unknown',
    title: 'Could not start camera',
    message:
      'We could not open the camera preview. Retry in a moment or type the barcode digits directly.',
  };
}

export function BarcodeScanner({ onDetected, onSwitchToManual }: BarcodeScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);
  const activeRef = useRef(false);

  const [status, setStatus] = useState<'starting' | 'scanning' | 'stopped' | 'error'>('starting');
  const [error, setError] = useState<ScannerErrorState | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    handledRef.current = false;

    const startScanner = async () => {
      setStatus('starting');
      setError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setStatus('error');
          setError({
            kind: 'unsupported',
            title: 'Camera unavailable in this browser',
            message:
              'Camera scanning requires HTTPS and browser camera support. Type the barcode digits instead.',
          });
        }
        return;
      }

      const instance = new Html5Qrcode(READER_ELEMENT_ID, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.ITF,
        ],
      });
      scannerRef.current = instance;

      try {
        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const width = Math.max(200, Math.min(Math.floor(viewfinderWidth * 0.82), 340));
              const height = Math.max(110, Math.min(Math.floor(viewfinderHeight * 0.5), 180));
              return { width, height };
            },
            aspectRatio: 1.333,
          },
          (decodedText) => {
            if (handledRef.current || cancelled) return;
            const cleaned = normalizeBarcode(decodedText);
            if (!cleaned) return;
            handledRef.current = true;

            const stopAndReturn = async () => {
              try {
                if (activeRef.current) {
                  activeRef.current = false;
                  await instance.stop();
                }
                instance.clear();
              } catch {
                // Ignore cleanup errors after successful read
              }
              if (!cancelled) {
                setStatus('stopped');
                onDetected(cleaned);
              }
            };
            void stopAndReturn();
          },
          () => {
            // Normal frame with no barcode detected
          },
        );

        activeRef.current = true;
        if (!cancelled) {
          setStatus('scanning');
        } else {
          activeRef.current = false;
          await instance.stop();
          instance.clear();
        }
      } catch (err) {
        activeRef.current = false;
        try {
          instance.clear();
        } catch {
          // Ignore clear errors on failed start
        }
        if (!cancelled) {
          setStatus('error');
          setError(classifyCameraError(err));
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance && activeRef.current) {
        activeRef.current = false;
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {
            try {
              instance.clear();
            } catch {
              // Ignore
            }
          });
      }
    };
  }, [attempt, onDetected]);

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-[#1C1633] shadow-[0_12px_28px_-14px_rgba(28,22,51,0.45)]">
        <div
          id={READER_ELEMENT_ID}
          className="w-full min-h-[260px] flex items-center justify-center"
        />

        {/* Corner brackets + subtle vertical scan line when actively scanning */}
        {status === 'scanning' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
          >
            <div className="relative w-full max-w-[260px] h-[128px]">
              <span className="absolute top-0 left-0 h-7 w-7 rounded-tl-xl border-t-[3px] border-l-[3px] border-white" />
              <span className="absolute top-0 right-0 h-7 w-7 rounded-tr-xl border-t-[3px] border-r-[3px] border-white" />
              <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-[3px] border-l-[3px] border-white" />
              <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-[3px] border-r-[3px] border-white" />
              <div className="absolute inset-x-3 top-1/2 -translate-y-1/2">
                <div className="lc-scan-line h-0.5 w-full rounded-full bg-lc-highlight shadow-[0_0_12px_#E9E3FF]" />
              </div>
            </div>
          </div>
        )}

        {status === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#1C1633]/92 text-white p-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lc-primary/30 text-lc-highlight">
              <Camera className="w-6 h-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold">Opening camera…</p>
            <p className="text-xs text-[#D3CBE8] max-w-xs">
              Approve the camera prompt if your browser asks.
            </p>
          </div>
        )}

        {status === 'error' && error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#1C1633] p-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lc-info/25 text-[#9AD0FF]">
              {error.kind === 'denied' ? (
                <ShieldAlert className="w-6 h-6" aria-hidden="true" />
              ) : (
                <CameraOff className="w-6 h-6" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1 max-w-xs">
              <p className="text-sm font-bold text-white">{error.title}</p>
              <p className="text-xs leading-relaxed text-[#D8D2E8]">{error.message}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-lc-primary text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-lc-primary-hover transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry camera
              </button>
              <button
                type="button"
                onClick={onSwitchToManual}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-white/25 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                Type barcode
              </button>
            </div>
          </div>
        )}
      </div>

      {status === 'scanning' && (
        <div className="flex items-center justify-between gap-3 text-xs text-lc-muted">
          <p>Point the rear camera steadily at the barcode on the package.</p>
          <button
            type="button"
            onClick={onSwitchToManual}
            className="shrink-0 whitespace-nowrap font-semibold text-lc-primary underline underline-offset-4 hover:text-lc-primary-hover min-h-[44px] px-1 cursor-pointer"
          >
            Type instead
          </button>
        </div>
      )}
    </div>
  );
}
