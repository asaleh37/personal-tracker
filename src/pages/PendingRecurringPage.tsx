import { useMemo, useState } from 'react';
import { useAppendRows, useTable } from '../lib/hooks';
import {
  accountsTable,
  categoriesTable,
  ratesTable,
  recurringTable,
  transactionsTable,
  type Account,
  type Recurring,
  type Transaction,
} from '../lib/tables';
import { BASE_CURRENCY, convert, groupByCategory, money, rateMap, rateOf, txMonth } from '../lib/finance';
import { config } from '../config';
import { useActiveMonth } from '../month/ActiveMonthContext';

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function PendingRecurringPage() {
  const { month } = useActiveMonth();
  const [openCategories, setOpenCategories] = useState<Set<string>>(new Set());
  const toggleCategory = (label: string) =>
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  const recurringQ = useTable(recurringTable);
  const accountsQ = useTable(accountsTable);
  const categoriesQ = useTable(categoriesTable);
  const txQ = useTable(transactionsTable);
  const ratesQ = useTable(ratesTable);

  const templates = useMemo(() => recurringQ.data?.map((r) => r.data) ?? [], [recurringQ.data]);
  const accounts = useMemo(() => accountsQ.data?.map((r) => r.data) ?? [], [accountsQ.data]);
  const categories = useMemo(() => categoriesQ.data?.map((r) => r.data) ?? [], [categoriesQ.data]);
  const txs = useMemo(() => txQ.data?.map((r) => r.data) ?? [], [txQ.data]);
  const rates = useMemo(() => rateMap(ratesQ.data?.map((r) => r.data) ?? []), [ratesQ.data]);

  const loading = recurringQ.isLoading || accountsQ.isLoading || categoriesQ.isLoading || txQ.isLoading || ratesQ.isLoading;
  const error = recurringQ.error ?? accountsQ.error ?? categoriesQ.error ?? txQ.error ?? ratesQ.error;
  if (loading) return <p className="muted">Loading your data…</p>;
  if (error) return <p className="error">{error.message}</p>;

  // A template counts as paid when a transaction with its id is logged under the active month.
  const paidBy = new Map<string, Transaction>();
  for (const t of txs) if (t.recurringId && txMonth(t) === month) paidBy.set(t.recurringId, t);
  const pending = templates.filter((r) => !paidBy.has(r.id));
  const paid = templates.filter((r) => paidBy.has(r.id));

  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—';
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? '—';
  const pendingGroups = groupByCategory(
    pending,
    (r) => r.categoryId,
    categoryName,
    (r) => r.amount * rateOf(rates, accounts.find((a) => a.id === r.accountId)?.currency ?? BASE_CURRENCY),
  );
  const pendingTotal = pendingGroups.reduce((sum, g) => sum + g.total, 0);

  return (
    <>
      <h1>Recurring pending payment</h1>
      <p className="muted">
        Items for {month}. Choose the account and date, then mark as paid to log it as a transaction.
      </p>

      <section className="card">
        <h2>
          Pending ({pending.length}){' '}
          <span className="muted">· Remaining {money(pendingTotal, BASE_CURRENCY, config.locale)}</span>
        </h2>
        {accounts.length === 0 && <p className="error">Create an account first.</p>}
        {pending.length === 0 && <p className="muted">Nothing pending for {month}.</p>}
        {pendingGroups.map((group) => (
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
              <span>Remaining {money(group.total, BASE_CURRENCY, config.locale)}</span>
            </button>
            {openCategories.has(group.label) && (
              <div className="nested">
                {group.items.map((r) => (
                  <PendingItem
                    key={r.id}
                    template={r}
                    month={month}
                    accounts={accounts}
                    rates={rates}
                    categoryName={categoryName(r.categoryId)}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Paid ({paid.length})</h2>
        {paid.length === 0 ? (
          <p className="muted">Nothing paid yet for {month}.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Date</th>
                <th>Account</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {paid.map((r) => {
                const t = paidBy.get(r.id)!;
                return (
                  <tr key={r.id}>
                    <td data-label="Name">{r.name}</td>
                                        <td data-label="Date">{t.date}</td>
                                        <td data-label="Account">{accountName(t.accountId)}</td>
                                        <td data-label="Amount" className="num">{money(t.amount, t.currency || BASE_CURRENCY, config.locale)}</td>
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

function PendingItem({
  template,
  month,
  accounts,
  rates,
  categoryName,
}: {
  template: Recurring;
  month: string;
  accounts: Account[];
  rates: Map<string, number>;
  categoryName: string;
}) {
  const templateCurrency = accounts.find((a) => a.id === template.accountId)?.currency ?? BASE_CURRENCY;
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const defaultDay = Math.min(Math.max(1, Math.round(template.dayOfMonth) || 1), lastDay);

  const [accountId, setAccountId] = useState(template.accountId);
  const [date, setDate] = useState(`${month}-${String(defaultDay).padStart(2, '0')}`);
  const [amount, setAmount] = useState(String(template.amount));
  const [formError, setFormError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const append = useAppendRows(transactionsTable);

  const chosen = accounts.find((a) => a.id === accountId);
  const currency = chosen?.currency ?? BASE_CURRENCY;

  // Changing the account re-expresses the template amount in that account's currency.
  const chooseAccount = (id: string) => {
    const to = accounts.find((a) => a.id === id)?.currency ?? BASE_CURRENCY;
    setAccountId(id);
    setAmount(String(round2(convert(template.amount, templateCurrency, to, rates))));
  };

  const markPaid = () => {
    const value = Number(amount);
    if (!chosen) return setFormError('Choose an account.');
    if (!(value > 0)) return setFormError('Amount must be greater than zero.');
    if (!date.startsWith(`${month}-`)) return setFormError(`Date must be within ${month}.`);
    setFormError(null);
    append.mutate(
      [
        {
          id: crypto.randomUUID(),
          date,
          type: template.type,
          amount: value,
          accountId,
          categoryId: template.categoryId,
          note: template.note,
          month,
          toAccountId: '',
          recurringId: template.id,
          currency: chosen.currency,
          rate: rateOf(rates, chosen.currency),
          toAmount: undefined,
        },
      ],
      { onError: (err) => setFormError(err.message) },
    );
  };

  return (
    <div style={{ padding: '0.75rem 0', borderTop: '1px solid var(--border)' }}>
      <button
        type="button"
        className="owner-toggle level-2"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>
          <span className="chevron">{open ? '▾' : '▸'}</span> <strong>{template.name}</strong>{' '}
          <span className="muted">· due day {template.dayOfMonth}</span>
        </span>
        <span>{money(template.amount, templateCurrency, config.locale)}</span>
      </button>
      {open && (
        <>
          <div className="muted">
            {template.type} · {categoryName} · template {money(template.amount, templateCurrency, config.locale)}
          </div>
          <div className="form" style={{ marginTop: '0.5rem' }}>
            <label>
              Account
              <select value={accountId} onChange={(e) => chooseAccount(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input
                type="date"
                min={`${month}-01`}
                max={`${month}-${String(lastDay).padStart(2, '0')}`}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Amount ({currency})
              <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <button onClick={markPaid} disabled={append.isPending}>Mark as paid</button>
          </div>
          {formError && <p className="error">{formError}</p>}
        </>
      )}
    </div>
  );
}
