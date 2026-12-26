import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import { accountsTable, ratesTable, transactionsTable, type Account } from '../lib/tables';
import type { Row } from '../lib/sheets';
import { accountBalance, BASE_CURRENCY, money } from '../lib/finance';

const ACCOUNT_TYPES: { value: Account['type']; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'savings', label: 'Savings' },
  { value: 'credit', label: 'Credit card' },
];

export default function AccountsPage() {
  const accountsQ = useTable(accountsTable);
  const txQ = useTable(transactionsTable);
  const ratesQ = useTable(ratesTable);
  const [editing, setEditing] = useState<Row<Account> | null>(null);
  const del = useDeleteRow(accountsTable);

  const txs = useMemo(() => txQ.data?.map((r) => r.data) ?? [], [txQ.data]);
  const currencies = useMemo(
    () => [...new Set([BASE_CURRENCY, ...(ratesQ.data ?? []).map((r) => r.data.currency)])],
    [ratesQ.data],
  );

  if (accountsQ.isLoading || txQ.isLoading || ratesQ.isLoading) return <p className="muted">Loading…</p>;
  const error = accountsQ.error ?? txQ.error ?? ratesQ.error;
  if (error) return <p className="error">{error.message}</p>;

  return (
    <>
      <h1>Accounts & savings</h1>

      <section className="card">
        <h2>{editing ? 'Edit account' : 'Add account'}</h2>
        <AccountForm
          key={editing?.data.id ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          currencies={currencies}
          onDone={() => setEditing(null)}
        />
      </section>

      <section className="card">
        <h2>Your accounts</h2>
        {accountsQ.data?.length === 0 && <p className="muted">No accounts yet. Add one above to start.</p>}
        {accountsQ.data && accountsQ.data.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Currency</th>
                <th className="num">Balance</th>
                <th>Savings goal</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {accountsQ.data.map(({ rowNumber, data: a }) => {
                const balance = accountBalance(a, txs);
                const pct = a.goal ? Math.min(100, Math.max(0, (balance / a.goal) * 100)) : null;
                const fmt = (n: number) => money(n, a.currency, 'en-EG');
                return (
                  <tr key={rowNumber}>
                    <td data-label="Name">{a.name}</td>
                                        <td data-label="Type">{ACCOUNT_TYPES.find((t) => t.value === a.type)?.label}</td>
                                        <td data-label="Currency">{a.currency}</td>
                                        <td data-label="Balance" className="num">{fmt(balance)}</td>
                                        <td data-label="Savings goal" style={{ minWidth: 140 }}>
                      {pct === null ? <span className="muted">—</span> : (
                        <>
                          <div className="muted">{fmt(balance)} / {fmt(a.goal ?? 0)}</div>
                          <div className="progress"><div style={{ width: `${pct}%` }} /></div>
                        </>
                      )}
                    </td>
                    <td className="actions">
                      <button className="ghost small" onClick={() => setEditing({ rowNumber, data: a })}>Edit</button>
                      <button
                        className="danger small"
                        disabled={del.isPending}
                        onClick={() => {
                          if (confirm(`Delete account "${a.name}"? Its transactions will remain but show no account.`)) {
                            del.mutate(rowNumber);
                          }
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
        )}
      </section>
    </>
  );
}

function AccountForm({
  initial,
  rowNumber,
  currencies,
  onDone,
}: {
  initial?: Account;
  rowNumber?: number;
  currencies: string[];
  onDone: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<Account['type']>(initial?.type ?? 'bank');
  const [currency, setCurrency] = useState(initial?.currency ?? BASE_CURRENCY);
  const [openingBalance, setOpeningBalance] = useState(initial ? String(initial.openingBalance) : '0');
  const [goal, setGoal] = useState(initial?.goal ? String(initial.goal) : '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(accountsTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormError('Name is required.');
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: {
          id: initial?.id ?? crypto.randomUUID(),
          name: name.trim(),
          type,
          currency,
          openingBalance: Number(openingBalance) || 0,
          goal: goal ? Number(goal) : '',
        },
      },
      { onSuccess: () => { if (!initial) { setName(''); setGoal(''); setOpeningBalance('0'); } onDone(); } },
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>Name<input value={name} onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.target.value)} required /></label>
      <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value as Account['type'])}>
          {ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </label>
      <label>
        Currency
        <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          {!currencies.includes(currency) && <option value={currency}>{currency}</option>}
        </select>
      </label>
      <label>
        Opening balance
        <input type="number" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
      </label>
      <label>
        Savings goal (optional)
        <input type="number" min="0" step="0.01" value={goal} onChange={(e) => setGoal(e.target.value)} />
      </label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
