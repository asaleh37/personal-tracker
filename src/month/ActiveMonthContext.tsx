import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { monthKey } from '../lib/finance';
import { useSaveRow, useTable } from '../lib/hooks';
import { settingsTable } from '../lib/tables';

const ACTIVE_MONTH_KEY = 'activeMonth';

const isMonth = (m: string) => /^\d{4}-\d{2}$/.test(m);

type ActiveMonth = { month: string; setMonth: (m: string) => void; error: string | null };

const ActiveMonthContext = createContext<ActiveMonth | null>(null);

/** Keeps the active month in the Settings tab so it follows the user across devices. */
export function ActiveMonthProvider({ children }: { children: ReactNode }) {
  const settingsQ = useTable(settingsTable);
  const save = useSaveRow(settingsTable);
  const row = settingsQ.data?.find((r) => r.data.key === ACTIVE_MONTH_KEY);
  const remote = row && isMonth(row.data.value) ? row.data.value : null;

  // Value shown while a save is in flight, so the picker responds immediately. It only applies
  // while the sheet value it was based on is unchanged, so a later sheet update takes over.
  const [pending, setPending] = useState<{ value: string; base: string | null } | null>(null);
  const shownMonth = pending && pending.base === remote ? pending.value : (remote ?? monthKey());

  const value = useMemo<ActiveMonth>(
    () => ({
      month: shownMonth,
      error: settingsQ.error?.message ?? save.error?.message ?? null,
      setMonth: (m: string) => {
        if (!isMonth(m)) return;
        // Saving before the settings load could append a duplicate row, so wait for it.
        if (!settingsQ.data) return;
        setPending({ value: m, base: remote });
        save.mutate(
          { rowNumber: row?.rowNumber, data: { key: ACTIVE_MONTH_KEY, value: m } },
          { onError: () => setPending(null) },
        );
      },
    }),
    [shownMonth, remote, row?.rowNumber, settingsQ.data, settingsQ.error, save],
  );

  return <ActiveMonthContext.Provider value={value}>{children}</ActiveMonthContext.Provider>;
}

/** The month new transactions are logged under and the dashboard/filters show. */
export function useActiveMonth() {
  const ctx = useContext(ActiveMonthContext);
  if (!ctx) throw new Error('useActiveMonth must be used inside ActiveMonthProvider');
  return ctx;
}
