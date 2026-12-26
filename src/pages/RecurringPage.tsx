import { useMemo, useState, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import { accountsTable, categoriesTable, ratesTable, recurringTable, type Recurring } from '../lib/tables';
import type { Row } from '../lib/sheets';
import { BASE_CURRENCY, groupByCategory, money, rateMap, rateOf } from '../lib/finance';
import { config } from '../config';

export default function RecurringPage() {
  const recurringQ = useTable(recurringTable);
  const accountsQ = useTable(accountsTable);
  const categoriesQ = useTable(categoriesTable);
  const ratesQ = useTable(ratesTable);
  const [editing, setEditing] = useState<Row<Recurring> | null>(null);
  const [openCategories, setOpenCategories] = useState<Set<string>>(new Set());
  const toggleCategory = (label: string) =>
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  const del = useDeleteRow(recurringTable);

  const accounts = useMemo(() => accountsQ.data?.map((r) => r.data) ?? [], [accountsQ.data]);
  const categories = useMemo(() => categoriesQ.data?.map((r) => r.data) ?? [], [categoriesQ.data]);
  const templates = useMemo(() => recurringQ.data?.map((r) => r.data) ?? [], [recurringQ.data]);
  const rates = useMemo(() => rateMap(ratesQ.data?.map((r) => r.data) ?? []), [ratesQ.data]);

  const loading = recurringQ.isLoading || accountsQ.isLoading || categoriesQ.isLoading || ratesQ.isLoading;
  const error = recurringQ.error ?? accountsQ.error ?? categoriesQ.error ?? ratesQ.error;
  if (loading) return <p className="muted">Loading…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—';
  const currencyOf = (id: string) => accounts.find((a) => a.id === id)?.currency ?? BASE_CURRENCY;
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? '—';

  return (
    <>
      <h1>Recurring</h1>

      <section className="card">
        <h2>{editing ? 'Edit recurring item' : 'Add recurring item'}</h2>
        <RecurringForm
          key={editing?.data.id ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          accounts={accounts}
          categories={categories}
          onDone={() => setEditing(null)}
        />
      </section>

      <section className="card">
        <h2 style={{ margin: 0 }}>Templates</h2>
        <p className="muted">
          Templates appear on the Pending payments tab each month, where you choose the account and date to mark them paid.
        </p>
        {templates.length === 0 ? (
          <p className="muted">No recurring items yet. Add salary, rent or subscriptions above.</p>
        ) : (
          groupByCategory(
            recurringQ.data ?? [],
            ({ data: r }) => r.categoryId,
            categoryName,
            ({ data: r }) => r.amount * rateOf(rates, currencyOf(r.accountId)),
          ).map((group) => (
            <div className="owner-group" key={group.label}>
              <button
                type="button"
                className="owner-toggle"
                aria-expanded={openCategories.has(group.label)}
                onClick={() => toggleCategory(group.label)}
              >
                <span>
                  <span className="chevron">{openCategories.has(group.label) ? '▾' : '▸'}</span> {group.label}{' '}
                  <span className="muted">({group.items.length})</span>
                </span>
                <span>{money(group.total, BASE_CURRENCY, config.locale)}</span>
              </button>
              {openCategories.has(group.label) && (
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Day</th>
                    <th>Account</th>
                    <th className="num">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {group.items.map(({ rowNumber, data: r }) => (
                    <tr key={rowNumber}>
                      <td data-label="Name">{r.name}</td>
                                            <td data-label="Type">{r.type}</td>
                                            <td data-label="Day">{r.dayOfMonth}</td>
                                            <td data-label="Account">{accountName(r.accountId)}</td>
                                            <td data-label="Amount" className={`num ${r.type === 'income' ? 'income' : 'expense'}`}>{money(r.amount, currencyOf(r.accountId), config.locale)}</td>
                      <td className="actions">
                        <button className="ghost small" onClick={() => setEditing({ rowNumber, data: r })}>Edit</button>
                        <button
                          className="danger small"
                          disabled={del.isPending}
                          onClick={() => {
                            if (confirm(`Delete recurring item "${r.name}"? Transactions already created are kept.`)) {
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
            </div>
          ))
        )}
      </section>
    </>
  );
}

function RecurringForm({
  initial,
  rowNumber,
  accounts,
  categories,
  onDone,
}: {
  initial?: Recurring;
  rowNumber?: number;
  accounts: { id: string; name: string }[];
  categories: { id: string; name: string; type: 'income' | 'expense' }[];
  onDone: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<Recurring['type']>(initial?.type ?? 'expense');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [dayOfMonth, setDayOfMonth] = useState(initial ? String(initial.dayOfMonth) : '1');
  const [note, setNote] = useState(initial?.note ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(recurringTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormError('Name is required.');
    if (!(Number(amount) > 0)) return setFormError('Amount must be greater than zero.');
    const day = Number(dayOfMonth);
    if (!(day >= 1 && day <= 31)) return setFormError('Day of month must be between 1 and 31.');
    if (!accountId) return setFormError('Create an account first.');
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: {
          id: initial?.id ?? crypto.randomUUID(),
          name: name.trim(),
          type,
          amount: Number(amount),
          accountId,
          categoryId,
          note,
          dayOfMonth: day,
        },
      },
      {
        onSuccess: () => {
          if (!initial) {
            setName('');
            setAmount('');
            setNote('');
          }
          onDone();
        },
      },
    );
  };

  const matchingCategories = categories.filter((c) => c.type === type);

  return (
    <form className="form" onSubmit={submit}>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value as Recurring['type'])}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </label>
      <label>
        Amount
        <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </label>
      <label>
        Day of month
        <input type="number" min="1" max="31" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} required />
      </label>
      <label>
        Account
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <label>
        Category
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">—</option>
          {matchingCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
