import { useState, type FormEvent } from 'react';
import { useSaveRow, useTable } from '../lib/hooks';
import { ZAKAT_DUE_KEY } from '../lib/finance';
import { settingsTable } from '../lib/tables';

export default function SettingsPage() {
  const settingsQ = useTable(settingsTable);
  const save = useSaveRow(settingsTable);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (settingsQ.isLoading) return <p className="muted">Loading…</p>;
  if (settingsQ.error) return <p className="error">{settingsQ.error.message}</p>;

  const row = settingsQ.data?.find((r) => r.data.key === ZAKAT_DUE_KEY);

  // Keyed by the saved value so the input resets to the sheet value after each save.
  return (
    <>
      <h1>Settings</h1>
      <section className="card">
        <h2>Zakat</h2>
        <ZakatDueForm
          key={row?.data.value ?? 'none'}
          initial={row?.data.value}
          onSubmit={(value) => {
            setFormError(null);
            setSaved(false);
            if (!value) return setFormError('Choose a date.');
            save.mutate(
              { rowNumber: row?.rowNumber, data: { key: ZAKAT_DUE_KEY, value } },
              { onSuccess: () => setSaved(true) },
            );
          }}
          pending={save.isPending}
          error={formError ?? save.error?.message ?? null}
          saved={saved}
        />
      </section>
    </>
  );
}

function ZakatDueForm({
  initial,
  onSubmit,
  pending,
  error,
  saved,
}: {
  initial?: string;
  onSubmit: (value: string) => void;
  pending: boolean;
  error: string | null;
  saved: boolean;
}) {
  const [date, setDate] = useState(initial ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(date);
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>
        Next zakat due date
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
      {error && <p className="error" style={{ gridColumn: '1 / -1' }}>{error}</p>}
      {saved && !error && <p className="muted" style={{ gridColumn: '1 / -1' }}>Saved.</p>}
    </form>
  );
}
