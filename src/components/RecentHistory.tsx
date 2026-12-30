import { AlertTriangle, ChevronRight, Eye, History, ShieldAlert, Trash2 } from 'lucide-react';
import { RecentCheck, VerdictLevel } from '../types/product';

interface RecentHistoryProps {
  items: RecentCheck[];
  onSelect: (code: string) => void;
  onClear: () => void;
}

const ICON_BY_VERDICT: Record<
  VerdictLevel,
  { Icon: typeof ShieldAlert; textClass: string; bgClass: string }
> = {
  contains: { Icon: ShieldAlert, textClass: 'text-red-800', bgClass: 'bg-red-50' },
  caution: { Icon: AlertTriangle, textClass: 'text-amber-800', bgClass: 'bg-amber-50' },
  'check-label': { Icon: Eye, textClass: 'text-slate-700', bgClass: 'bg-slate-100' },
};

function formatTimeAgo(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function RecentHistory({ items, onSelect, onClear }: RecentHistoryProps) {
  if (items.length === 0) {
    return (
      <div className="lc-card p-6 text-center space-y-2">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-lc-highlight text-lc-primary">
          <History className="w-5 h-5" aria-hidden="true" />
        </span>
        <p className="font-display text-base font-bold text-lc-text">No recent checks yet</p>
        <p className="text-xs leading-relaxed text-lc-muted max-w-xs mx-auto">
          Products you look up are saved on this device so you can re-check them with one tap.
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby="recent-heading" className="lc-card p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="recent-heading"
          className="font-display text-lg font-bold tracking-tight text-lc-text"
        >
          Recent checks
        </h2>
        <button
          type="button"
          onClick={onClear}
          className="min-h-[44px] px-2 text-xs font-semibold text-lc-muted hover:text-lc-text inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          Clear history
        </button>
      </div>

      <ul className="divide-y divide-lc-line -mx-2">
        {items.map((item) => {
          const { Icon, textClass, bgClass } = ICON_BY_VERDICT[item.verdict];
          return (
            <li key={item.code}>
              <button
                type="button"
                onClick={() => onSelect(item.code)}
                className="w-full min-h-[68px] px-2 py-3 rounded-2xl flex items-center gap-3 text-left hover:bg-lc-bg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary"
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${bgClass} ${textClass}`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-lc-text truncate">
                    {item.productName}
                  </div>
                  <div className="text-xs text-lc-muted mt-0.5 truncate">
                    <span className={`font-semibold ${textClass}`}>{item.verdictShortLabel}</span>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">{item.code}</span>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span>{formatTimeAgo(item.checkedAt)}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0 text-lc-muted" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
