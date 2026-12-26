import { useState, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import { ratesTable, type Rate } from '../lib/tables';
import type { Row } from '../lib/sheets';
import { BASE_CURRENCY } from '../lib/finance';

export default function RatesPage() {
  const ratesQ = useTable(ratesTable);
  const [editing, setEditing] = useState<Row<Rate> | null>(null);
  const del = useDeleteRow(ratesTable);

  if (ratesQ.isLoading) return <p className="muted">Loading…</p>;
  if (ratesQ.error) return <p className="error">{ratesQ.error.message}</p>;

  const rows = ratesQ.data ?? [];

  return (
    <>
      <h1>Currency rates</h1>
      <p className="muted">
        Rates are how many EGP one unit of each currency is worth. Each transaction saves the rate
        used when it was logged, so old totals do not change when you update a rate here. Accounts
        use the current rate for net worth. EGP is always 1.
      </p>

      <section className="card">
        <h2>{editing ? 'Edit rate' : 'Add rate'}</h2>
        <RateForm
          key={editing?.data.currency ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          existing={rows.map((r) => r.data.currency)}
          onDone={() => setEditing(null)}
        />
      </section>

      <section className="card">
        <h2>Current rates</h2>
        {rows.length === 0 && <p className="muted">No rates yet. Add USD and SAR to start.</p>}
        {rows.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Currency</th>
                <th className="num">1 unit = EGP</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ rowNumber, data: r }) => (
                <tr key={rowNumber}>
                  <td data-label="Currency">{r.currency}</td>
                                    <td data-label="1 unit = EGP" className="num">{r.rateToEGP}</td>
                  <td className="actions">
                    <button className="ghost small" onClick={() => setEditing({ rowNumber, data: r })}>Edit</button>
                    <button
                      className="danger small"
                      disabled={del.isPending || r.currency === BASE_CURRENCY}
                      onClick={() => {
                        if (confirm(`Delete the ${r.currency} rate? ${r.currency} will count as 1 EGP until you add it back.`)) {
                          del.mutate(rowNumber);
                        }
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function RateForm({
  initial,
  rowNumber,
  existing,
  onDone,
}: {
  initial?: Rate;
  rowNumber?: number;
  existing: string[];
  onDone: () => void;
}) {
  const [currency, setCurrency] = useState(initial?.currency ?? '');
  const [rate, setRate] = useState(initial ? String(initial.rateToEGP) : '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(ratesTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) return setFormError('Currency must be a 3-letter code, such as USD.');
    if (!initial && existing.includes(code)) return setFormError(`${code} already has a rate. Edit it instead.`);
    const value = Number(rate);
    if (!(value > 0)) return setFormError('Rate must be greater than zero.');
    setFormError(null);
    save.mutate(
      { rowNumber, data: { currency: code, rateToEGP: value } },
      { onSuccess: () => { if (!initial) { setCurrency(''); setRate(''); } onDone(); } },
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>
        Currency code
        <input
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          placeholder="USD"
          maxLength={3}
          disabled={initial?.currency === BASE_CURRENCY}
          required
        />
      </label>
      <label>
        Rate (EGP per 1 unit)
        <input type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} required />
      </label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
