import { useCallback, useMemo, useState } from 'react';

export type NavHeatLevel = 0 | 1 | 2 | 3;

const STORAGE_PREFIX = 'absenta:nav-heatmap:v1:';

function readCounts(storageKey: string): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, number>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function writeCounts(storageKey: string, data: Record<string, number>) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

/**
 * SSOT Adaptive Sidebar Usage Heatmap
 * Melacak frekuensi klik menu per scope dashboard di localStorage, lalu
 * memberikan kelas warna adaptif bertingkat (Level 0 -> 3) semakin sering diakses.
 */
export function useAdaptiveNavHeatmap(scope: string) {
  const storageKey = `${STORAGE_PREFIX}${scope}`;
  const [counts, setCounts] = useState<Record<string, number>>(() => readCounts(storageKey));

  const trackClick = useCallback(
    (tabId: string) => {
      if (!tabId) return;
      setCounts((prev) => {
        const next = { ...prev, [tabId]: (prev[tabId] || 0) + 1 };
        writeCounts(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const resetHeatmap = useCallback(() => {
    setCounts({});
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore storage errors
    }
  }, [storageKey]);

  const maxCount = useMemo(() => {
    const vals = Object.values(counts);
    return vals.length > 0 ? Math.max(...vals) : 0;
  }, [counts]);

  const totalClicks = useMemo(
    () => Object.values(counts).reduce((acc, v) => acc + v, 0),
    [counts]
  );

  const getHeatLevel = useCallback(
    (tabId: string): NavHeatLevel => {
      const c = counts[tabId] || 0;
      if (c < 3) return 0;
      if (c >= 20 || (c >= 12 && maxCount > 0 && c >= maxCount * 0.85)) return 3;
      if (c >= 8 || (c >= 6 && maxCount > 0 && c >= maxCount * 0.6)) return 2;
      return 1;
    },
    [counts, maxCount]
  );

  const getHeatClassName = useCallback(
    (tabId: string): string => {
      const level = getHeatLevel(tabId);
      switch (level) {
        case 3:
          return 'bg-gradient-to-r from-amber-50 to-rose-50 dark:from-amber-950/40 dark:to-rose-950/40 text-rose-700 dark:text-rose-300 border-l-[3px] border-rose-500 font-bold hover:from-amber-100 hover:to-rose-100 dark:hover:from-amber-950/60 dark:hover:to-rose-950/60';
        case 2:
          return 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-l-2 border-amber-500 font-semibold hover:bg-amber-100/80 dark:hover:bg-amber-950/50';
        case 1:
          return 'bg-sky-50/75 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border-l-2 border-sky-400 hover:bg-sky-100/75 dark:hover:bg-sky-950/50';
        default:
          return 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800';
      }
    },
    [getHeatLevel]
  );

  const getHeatDotClassName = useCallback(
    (tabId: string): string | null => {
      const level = getHeatLevel(tabId);
      if (level === 3) return 'bg-rose-500';
      if (level === 2) return 'bg-amber-500';
      if (level === 1) return 'bg-sky-400';
      return null;
    },
    [getHeatLevel]
  );

  const getHeatTitle = useCallback(
    (tabId: string, label: string): string => {
      const c = counts[tabId] || 0;
      if (c === 0) return label;
      const level = getHeatLevel(tabId);
      const tag =
        level === 3
          ? 'Sangat sering diakses'
          : level === 2
            ? 'Sering diakses'
            : level === 1
              ? 'Mulai sering diakses'
              : 'Baru diakses';
      return `${label} • Dibuka ${c}x (${tag})`;
    },
    [counts, getHeatLevel]
  );

  return {
    counts,
    totalClicks,
    trackClick,
    resetHeatmap,
    getHeatLevel,
    getHeatClassName,
    getHeatDotClassName,
    getHeatTitle,
  };
}
