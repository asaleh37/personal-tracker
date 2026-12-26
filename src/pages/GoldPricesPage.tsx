import { useState, type FormEvent } from 'react';
import { useSaveRow, useTable } from '../lib/hooks';
import { GOLD_KARATS, goldPricesTable, type GoldPrice } from '../lib/tables';
import type { Row } from '../lib/sheets';

export default function GoldPricesPage() {
  const pricesQ = useTable(goldPricesTable);

  if (pricesQ.isLoading) return <p className="muted">Loading…</p>;
  if (pricesQ.error) return <p className="error">{pricesQ.error.message}</p>;

  const rows = pricesQ.data ?? [];

  return (
    <>
      <h1>Gold prices</h1>
      <p className="muted">
        Current price of one gram for each karat, in EGP. Gold holdings use these prices to calculate
        their current value.
      </p>

      <section className="card">
        <table>
          <thead>
            <tr>
              <th>Karat</th>
              <th className="num">Price per gram (EGP)</th>
            </tr>
          </thead>
          <tbody>
            {GOLD_KARATS.map((karat) => (
              <PriceRow key={karat} karat={karat} row={rows.find((r) => r.data.karat === karat)} />
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function PriceRow({ karat, row }: { karat: string; row?: Row<GoldPrice> }) {
  const [value, setValue] = useState(row?.data.pricePerGram ? String(row.data.pricePerGram) : '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(goldPricesTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const price = Number(value);
    if (!(price > 0)) return setFormError('Enter a price greater than zero.');
    setFormError(null);
    save.mutate({ rowNumber: row?.rowNumber, data: { karat, pricePerGram: price } });
  };

  return (
    <tr>
      <td data-label="Karat">{karat}K</td>
            <td data-label="Price per gram (EGP)">
        <form onSubmit={submit} style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <input
            type="number"
            min="0"
            step="any"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={`${karat}K price per gram`}
            required
          />
          <button type="submit" className="small" disabled={save.isPending}>Save</button>
        </form>
        {(formError || save.error) && <p className="error">{formError ?? save.error?.message}</p>}
      </td>
    </tr>
  );
}
