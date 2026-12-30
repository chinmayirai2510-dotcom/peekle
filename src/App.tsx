import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  History,
  ScanBarcode,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { ALLERGENS } from './data/allergens';
import {
  AllergenId,
  LookupError,
  OpenFoodFactsProduct,
  RecentCheck,
  VerdictLevel,
} from './types/product';
import { analyzeProductAllergens } from './utils/matchAllergens';
import { fetchProductByBarcode } from './utils/openFoodFacts';
import {
  loadAllergyProfile,
  loadRecentChecks,
  saveAllergyProfile,
  saveRecentChecks,
} from './utils/storage';
import { AllergyProfile } from './components/AllergyProfile';
import { LookupMode, LookupPanel } from './components/LookupPanel';
import { RecentHistory } from './components/RecentHistory';
import { ResultSkeleton } from './components/ResultSkeleton';
import { ResultView } from './components/ResultView';

const Hero = lazy(() => import('./components/hero/Hero'));

type MobileTab = 'check' | 'profile' | 'history';

function shortVerdictLabel(verdict: VerdictLevel, profileEmpty: boolean): string {
  if (profileEmpty) return 'Profile empty';
  if (verdict === 'contains') return 'Contains allergen';
  if (verdict === 'caution') return 'Traces / incomplete';
  return 'Check label';
}

export default function App() {
  const [selectedAllergens, setSelectedAllergens] = useState<AllergenId[]>(() =>
    loadAllergyProfile(),
  );
  const [recentChecks, setRecentChecks] = useState<RecentCheck[]>(() => loadRecentChecks());
  const [mobileTab, setMobileTab] = useState<MobileTab>('check');
  const [lookupMode, setLookupMode] = useState<LookupMode>('type');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [lastSubmittedBarcode, setLastSubmittedBarcode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<LookupError | null>(null);
  const [product, setProduct] = useState<OpenFoodFactsProduct | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  // Decided once on mount so users with a saved profile never load the hero/3D bundle,
  // and saving a profile mid-visit never unmounts the hero or causes the page to jump.
  const [showHero, setShowHero] = useState<boolean>(() => loadAllergyProfile().length === 0);
  const [isHeroOnScreen, setIsHeroOnScreen] = useState<boolean>(
    () => loadAllergyProfile().length === 0,
  );
  const abortRef = useRef<AbortController | null>(null);
  const checkerTopRef = useRef<HTMLDivElement | null>(null);
  const resultAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveAllergyProfile(selectedAllergens);
  }, [selectedAllergens]);

  useEffect(() => {
    saveRecentChecks(recentChecks);
  }, [recentChecks]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const url = product?.code.startsWith('photo:') ? product.image_url : undefined;
    if (!url || !url.startsWith('blob:')) return;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [product]);

  const analysis = useMemo(() => {
    if (!product) return null;
    return analyzeProductAllergens(product, selectedAllergens);
  }, [product, selectedAllergens]);

  const handleToggleAllergen = useCallback((id: AllergenId) => {
    setSelectedAllergens((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedAllergens(ALLERGENS.map((a) => a.id));
  }, []);

  const handleClearAll = useCallback(() => {
    setSelectedAllergens([]);
  }, []);

  const handleLookup = useCallback(
    async (rawBarcode: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLastSubmittedBarcode(rawBarcode);
      setError(null);
      setIsLoading(true);
      setMobileTab('check');

      const result = await fetchProductByBarcode(rawBarcode, controller.signal);

      if (controller.signal.aborted) {
        return;
      }

      setIsLoading(false);

      if (!result.ok) {
        setError(result.error);
        setProduct(null);
        return;
      }

      setProduct(result.product);
      setBarcodeInput(result.barcode);

      const evaluated = analyzeProductAllergens(result.product, selectedAllergens);
      const productName =
        result.product.product_name_en?.trim() ||
        result.product.product_name?.trim() ||
        `Product ${result.barcode}`;

      setRecentChecks((prev) => {
        const entry: RecentCheck = {
          code: result.barcode,
          productName,
          brand: result.product.brands?.split(',')[0]?.trim(),
          imageUrl: result.product.image_url,
          checkedAt: Date.now(),
          verdict: evaluated.verdict,
          verdictShortLabel: shortVerdictLabel(evaluated.verdict, evaluated.profileEmpty),
        };
        return [entry, ...prev.filter((item) => item.code !== result.barcode)].slice(0, 8);
      });

      if (window.innerWidth < 1024) {
        window.setTimeout(() => {
          resultAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
    },
    [selectedAllergens],
  );

  const handleRetry = useCallback(() => {
    const target = lastSubmittedBarcode || barcodeInput;
    if (target) {
      void handleLookup(target);
    }
  }, [barcodeInput, handleLookup, lastSubmittedBarcode]);

  const handleSelectRecent = useCallback(
    (code: string) => {
      setBarcodeInput(code);
      setLookupMode('type');
      setMobileTab('check');
      void handleLookup(code);
    },
    [handleLookup],
  );

  const handleClearRecent = useCallback(() => {
    setRecentChecks([]);
  }, []);

  const handleCheckPhotoProduct = useCallback((photoProduct: OpenFoodFactsProduct) => {
    abortRef.current?.abort();
    setError(null);
    setIsLoading(false);
    setProduct(photoProduct);
    setMobileTab('check');
    if (window.innerWidth < 1024) {
      window.setTimeout(() => {
        resultAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, []);

  const handleOpenPhotoMode = useCallback(() => {
    setLookupMode('photo');
    setMobileTab('check');
    document.getElementById('check-section')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const handleWatchIntro = useCallback(() => {
    if (showHero) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setIsHeroOnScreen(true);
      setShowHero(true);
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'auto' });
      });
    }
  }, [showHero]);

  const checkerContent = (
    <div ref={checkerTopRef} className="min-h-dvh flex flex-col bg-lc-bg text-lc-text">
      {/* Compact Sticky Header with Selected-Allergen Chip */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-lc-line bg-lc-bg/92 backdrop-blur-md">
        <div className="mx-auto h-full max-w-6xl px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setMobileTab('check');
              checkerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary rounded-lg"
          >
            <img
              src="/peekle-logo.png"
              alt="Peekle"
              className="h-7 sm:h-8 w-auto block"
            />
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold text-lc-muted"
          >
            <a
              href="#check-section"
              className="hover:text-lc-primary transition-colors whitespace-nowrap shrink-0"
            >
              Check
            </a>
            <a
              href="#profile-section"
              className="hover:text-lc-primary transition-colors whitespace-nowrap shrink-0"
            >
              Profile
            </a>
            <a
              href="#history-section"
              className="hover:text-lc-primary transition-colors whitespace-nowrap shrink-0"
            >
              History
            </a>
            <button
              type="button"
              onClick={handleWatchIntro}
              className="hover:text-lc-primary transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Watch intro
            </button>
            <a
              href="https://world.openfoodfacts.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-lc-primary transition-colors whitespace-nowrap shrink-0"
            >
              Open Food Facts
            </a>
          </nav>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileTab('profile');
              } else {
                document.getElementById('profile-section')?.scrollIntoView({ behavior: 'smooth' });
              }
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-full bg-lc-highlight text-lc-highlight-ink text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#DDD4FF] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {selectedAllergens.length === 0
                ? 'Select allergens'
                : `${selectedAllergens.length} selected`}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="top"
        className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 pb-24 lg:pb-12"
      >
        {isOffline && (
          <div
            role="status"
            className="mb-6 rounded-2xl border border-lc-info/35 bg-lc-info-soft px-4 py-3 text-xs font-semibold text-lc-info-ink"
          >
            You appear to be offline. Connect to the internet to look up barcodes on Open Food Facts.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
          {/* Left Column: Check + Profile + History */}
          <div className="space-y-6">
            <div
              id="check-section"
              className={`${mobileTab === 'check' ? 'block' : 'hidden'} lg:block lc-card p-6`}
            >
              <LookupPanel
                mode={lookupMode}
                onModeChange={setLookupMode}
                barcodeInput={barcodeInput}
                onBarcodeInputChange={setBarcodeInput}
                onSubmitBarcode={(code) => void handleLookup(code)}
                onCheckPhotoProduct={handleCheckPhotoProduct}
                isLoading={isLoading}
                error={error}
                onRetry={handleRetry}
              />
            </div>

            <div
              id="profile-section"
              className={`${mobileTab === 'profile' ? 'block' : 'hidden'} lg:block lc-card p-6`}
            >
              <AllergyProfile
                selected={selectedAllergens}
                onToggle={handleToggleAllergen}
                onSelectAll={handleSelectAll}
                onClear={handleClearAll}
              />
            </div>

            <div
              id="history-section"
              className={`${mobileTab === 'history' ? 'block' : 'hidden'} lg:block`}
            >
              <RecentHistory
                items={recentChecks}
                onSelect={handleSelectRecent}
                onClear={handleClearRecent}
              />
            </div>
          </div>

          {/* Right Column: Result (Verdict renders instantly) / Skeleton / Friendly Empty Guide */}
          <div
            ref={resultAnchorRef}
            className={`${mobileTab === 'check' ? 'block' : 'hidden'} lg:block lg:sticky lg:top-24 scroll-mt-20`}
          >
            <div className="lc-card p-6 lg:p-8">
              {isLoading ? (
                <ResultSkeleton />
              ) : product && analysis ? (
                <ResultView
                  product={product}
                  analysis={analysis}
                  selectedAllergens={selectedAllergens}
                  selectedCount={selectedAllergens.length}
                  onOpenProfile={() => setMobileTab('profile')}
                  onAddPhoto={handleOpenPhotoMode}
                />
              ) : (
                <div className="space-y-6 lc-blur-fade">
                  <div className="space-y-3 max-w-[56ch]">
                    <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-lc-text text-balance leading-[1.12]">
                      Check packaged food for your allergens
                    </h1>
                    <p className="text-sm sm:text-[15px] leading-relaxed text-lc-muted">
                      Pick the allergens you avoid, then scan a barcode, type the digits, or add a
                      photo of the label. Peekle matches product tags and ingredient text
                      directly — with no AI guessing.
                    </p>
                  </div>

                  {selectedAllergens.length === 0 && (
                    <div className="rounded-2xl bg-lc-highlight/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <p className="text-xs sm:text-sm leading-relaxed text-lc-highlight-ink font-medium">
                        Start by selecting at least one allergen in your profile so results can flag
                        matches for you.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.innerWidth < 1024) {
                            setMobileTab('profile');
                          } else {
                            document
                              .getElementById('profile-section')
                              ?.scrollIntoView({ behavior: 'smooth' });
                          }
                        }}
                        className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-lc-primary text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-lc-primary-hover shadow-[0_8px_20px_-10px_rgba(91,63,214,0.65)] transition-all cursor-pointer"
                      >
                        Choose allergens
                      </button>
                    </div>
                  )}

                  <div className="border-t border-lc-line pt-6 space-y-4">
                    <h2 className="text-xs font-bold tracking-wide text-lc-muted">
                      How results are shown
                    </h2>
                    <ul className="divide-y divide-lc-line text-sm">
                      <li className="py-3.5 flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
                          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                        </span>
                        <div>
                          <span className="font-bold text-red-950">Red — Contains allergen</span>
                          <p className="text-xs text-lc-muted mt-0.5 leading-relaxed">
                            A selected allergen appears in Open Food Facts tags, product name, or
                            ingredient text.
                          </p>
                        </div>
                      </li>
                      <li className="py-3.5 flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                        </span>
                        <div>
                          <span className="font-bold text-amber-950">
                            Amber — Traces or incomplete data
                          </span>
                          <p className="text-xs text-lc-muted mt-0.5 leading-relaxed">
                            Possible cross-contact traces are listed, or ingredient/allergen data is
                            missing.
                          </p>
                        </div>
                      </li>
                      <li className="py-3.5 flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                          <Eye className="w-5 h-5" aria-hidden="true" />
                        </span>
                        <div>
                          <span className="font-bold text-slate-900">
                            Grey — None listed, check the label
                          </span>
                          <p className="text-xs text-lc-muted mt-0.5 leading-relaxed">
                            No selected allergen was found in the available listing. Always read the
                            physical package.
                          </p>
                        </div>
                      </li>
                    </ul>
                  </div>

                  <footer className="pt-4 border-t border-lc-line text-xs leading-relaxed text-lc-muted space-y-1">
                    <p>
                      Data from{' '}
                      <a
                        href="https://world.openfoodfacts.org/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-lc-primary underline underline-offset-2 hover:text-lc-primary-hover font-medium"
                      >
                        Open Food Facts
                      </a>
                      . No account, no server storage, no AI.
                    </p>
                    <p className="text-lc-text font-semibold">
                      This is not medical advice. Always read the physical package label before
                      consuming.
                    </p>
                    <p className="pt-1">
                      <button
                        type="button"
                        onClick={handleWatchIntro}
                        className="text-lc-primary underline underline-offset-2 hover:text-lc-primary-hover font-semibold cursor-pointer"
                      >
                        Watch intro
                      </button>
                    </p>
                  </footer>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Tab Navigation (Thumb Zone) — hidden while hero is on screen */}
      <nav
        aria-label="Mobile navigation"
        aria-hidden={showHero && isHeroOnScreen}
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-lc-line bg-white/95 backdrop-blur-md pb-safe transition-transform duration-200 ${
          showHero && isHeroOnScreen ? 'translate-y-full pointer-events-none invisible' : 'translate-y-0 visible'
        }`}
      >
        <div className="grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => setMobileTab('check')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
              mobileTab === 'check' ? 'text-lc-primary font-bold' : 'text-lc-muted font-medium'
            }`}
          >
            <ScanBarcode className="w-[22px] h-[22px]" aria-hidden="true" />
            <span>Check</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('profile')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
              mobileTab === 'profile' ? 'text-lc-primary font-bold' : 'text-lc-muted font-medium'
            }`}
          >
            <SlidersHorizontal className="w-[22px] h-[22px]" aria-hidden="true" />
            <span>
              Profile{selectedAllergens.length > 0 ? ` (${selectedAllergens.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('history')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
              mobileTab === 'history' ? 'text-lc-primary font-bold' : 'text-lc-muted font-medium'
            }`}
          >
            <History className="w-[22px] h-[22px]" aria-hidden="true" />
            <span>History</span>
          </button>
        </div>
      </nav>
    </div>
  );

  if (!showHero) {
    return checkerContent;
  }

  return (
    <Suspense fallback={<div className="min-h-dvh bg-lc-bg" />}>
      <Hero onVisibilityChange={setIsHeroOnScreen}>{checkerContent}</Hero>
    </Suspense>
  );
}
