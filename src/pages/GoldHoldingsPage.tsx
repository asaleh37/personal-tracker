import { useMemo, useState, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import {
  familyMembersTable,
  GOLD_KARATS,
  goldHoldingsTable,
  goldPricesTable,
  type FamilyMember,
  type GoldHolding,
} from '../lib/tables';
import type { Row } from '../lib/sheets';
import { BASE_CURRENCY, money } from '../lib/finance';
import { config } from '../config';

const fmt = (n: number) => money(n, BASE_CURRENCY, config.locale);

export default function GoldHoldingsPage() {
  const holdingsQ = useTable(goldHoldingsTable);
  const pricesQ = useTable(goldPricesTable);
  const membersQ = useTable(familyMembersTable);
  const [editing, setEditing] = useState<Row<GoldHolding> | null>(null);
  const [openOwners, setOpenOwners] = useState<Set<string>>(new Set());
  const del = useDeleteRow(goldHoldingsTable);

  const pricePerGram = useMemo(
    () => new Map((pricesQ.data ?? []).map((r) => [r.data.karat, r.data.pricePerGram])),
    [pricesQ.data],
  );
  const ownerGroups = useMemo(() => {
    const groups = (membersQ.data ?? []).map((m) => ({
      key: m.data.id,
      label: m.data.name,
      items: [] as Row<GoldHolding>[],
    }));
    const unassigned = { key: '', label: 'Unassigned', items: [] as Row<GoldHolding>[] };
    for (const row of holdingsQ.data ?? []) {
      (groups.find((g) => g.key === row.data.ownerId) ?? unassigned).items.push(row);
    }
    return [...groups, unassigned].filter((g) => g.items.length > 0);
  }, [holdingsQ.data, membersQ.data]);

  const firstError = holdingsQ.error ?? pricesQ.error ?? membersQ.error;
  if (holdingsQ.isLoading || pricesQ.isLoading || membersQ.isLoading) return <p className="muted">Loading…</p>;
  if (firstError) return <p className="error">{firstError.message}</p>;

  const rows = holdingsQ.data ?? [];
  const valueOf = (h: GoldHolding) => (pricePerGram.get(h.karat) ?? 0) * h.weightGrams;
  const total = rows.reduce((sum, r) => sum + valueOf(r.data), 0);
  const members = membersQ.data ?? [];

  return (
    <>
      <h1>Gold holdings</h1>
      <p className="muted">
        Current value = weight (grams) × current price per gram for the karat (from Gold prices).
        Prices are in EGP.
      </p>

      <section className="card">
        <h2>Total current value (EGP)</h2>
        <p className="big-number">{fmt(total)}</p>
      </section>

      <section className="card">
        <h2>{editing ? 'Edit holding' : 'Add holding'}</h2>
        {members.length === 0 ? (
          <p className="muted">Add a family member first, then record gold holdings for them.</p>
        ) : (
          <HoldingForm
            key={editing?.data.id ?? 'new'}
            initial={editing?.data}
            rowNumber={editing?.rowNumber}
            members={members}
            onDone={() => setEditing(null)}
          />
        )}
      </section>

      <section className="card">
        <h2>Holdings</h2>
        {rows.length === 0 && <p className="muted">No gold holdings yet.</p>}
        {ownerGroups.map((group) => {
          const groupTotal = group.items.reduce((sum, r) => sum + valueOf(r.data), 0);
          const isOpen = openOwners.has(group.key);
          return (
            <div className="owner-group" key={group.key || 'unassigned'}>
              <button
                type="button"
                className="owner-toggle"
                aria-expanded={isOpen}
                onClick={() =>
                  setOpenOwners((prev) => {
                    const next = new Set(prev);
                    if (next.has(group.key)) next.delete(group.key);
                    else next.add(group.key);
                    return next;
                  })
                }
              >
                <span>
                  <span className="chevron">{isOpen ? '▾' : '▸'}</span> {group.label}{' '}
                  <span className="muted">({group.items.length})</span>
                </span>
                <span>{fmt(groupTotal)}</span>
              </button>
              {isOpen && <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Karat</th>
                      <th className="num">Weight (g)</th>
                      <th className="num">Paid / g</th>
                      <th className="num">Current / g</th>
                      <th className="num">Current value (EGP)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((row) => {
                      const h = row.data;
                      const current = pricePerGram.get(h.karat);
                      return (
                        <tr key={row.rowNumber}>
                          <td data-label="Karat">{h.karat}K</td>
                                                    <td data-label="Weight (g)" className="num">{h.weightGrams}</td>
                                                    <td data-label="Paid / g" className="num">{h.purchasePricePerGram ? fmt(h.purchasePricePerGram) : '—'}</td>
                                                    <td data-label="Current / g" className="num">{current ? fmt(current) : <span className="muted">not set</span>}</td>
                                                    <td data-label="Current value (EGP)" className="num">{current ? fmt(valueOf(h)) : '—'}</td>
                          <td className="actions">
                            <button className="ghost small" onClick={() => setEditing(row)}>Edit</button>
                            <button
                              className="danger small"
                              disabled={del.isPending}
                              onClick={() => {
                                if (confirm(`Delete this ${h.karat}K holding (${h.weightGrams} g)?`)) del.mutate(row.rowNumber);
                              }}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>}
            </div>
          );
        })}
      </section>
    </>
  );
}

function HoldingForm({
  initial,
  rowNumber,
  members,
  onDone,
}: {
  initial?: GoldHolding;
  rowNumber?: number;
  members: Row<FamilyMember>[];
  onDone: () => void;
}) {
  const [karat, setKarat] = useState<string>(initial?.karat ?? GOLD_KARATS[0]);
  const [weight, setWeight] = useState(initial ? String(initial.weightGrams) : '');
  const [paid, setPaid] = useState(initial?.purchasePricePerGram ? String(initial.purchasePricePerGram) : '');
  const [ownerId, setOwnerId] = useState(initial?.ownerId ?? members[0]?.data.id ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(goldHoldingsTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const grams = Number(weight);
    if (!(grams > 0)) return setFormError('Weight must be greater than zero.');
    if (!ownerId) return setFormError('Choose an owner.');
    const paidPerGram = paid.trim() === '' ? undefined : Number(paid);
    if (paidPerGram !== undefined && !(paidPerGram > 0)) return setFormError('Paid price must be greater than zero.');
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: {
          id: initial?.id ?? crypto.randomUUID(),
          karat,
          weightGrams: grams,
          purchasePricePerGram: paidPerGram,
          ownerId,
          note,
        },
      },
      {
        onSuccess: () => {
          if (!initial) {
            setWeight('');
            setPaid('');
            setNote('');
          }
          onDone();
        },
      },
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>
        Owner
        <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} required>
          {members.map((m) => (
            <option key={m.data.id} value={m.data.id}>{m.data.name}</option>
          ))}
        </select>
      </label>
      <label>
        Karat
        <select value={karat} onChange={(e) => setKarat(e.target.value)}>
          {GOLD_KARATS.map((k) => (
            <option key={k} value={k}>{k}K</option>
          ))}
        </select>
      </label>
      <label>
        Weight (grams)
        <input type="number" min="0" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} required />
      </label>
      <label>
        Paid per gram, EGP (optional)
        <input type="number" min="0" step="any" value={paid} onChange={(e) => setPaid(e.target.value)} />
      </label>
      <label style={{ gridColumn: '1 / -1' }}>
        Note (optional)
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. bracelet, coin" />
      </label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
