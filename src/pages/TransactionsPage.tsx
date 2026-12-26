import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useAppendRows, useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import {
  accountsTable,
  categoriesTable,
  ratesTable,
  transactionsTable,
  type Account,
  type Category,
  type Transaction,
} from '../lib/tables';
import type { Row } from '../lib/sheets';
import {
  BASE_CURRENCY,
  convert,
  money,
  parseCsv,
  parseTransactionCsv,
  rateMap,
  rateOf,
  toCsv,
  todayIso,
  txMonth,
} from '../lib/finance';
import { useActiveMonth } from '../month/ActiveMonthContext';

const TYPE_ORDER: Transaction['type'][] = ['income', 'expense', 'transfer'];
const TYPE_LABEL: Record<Transaction['type'], string> = {
  income: 'Income',
  expense: 'Expense',
  transfer: 'Transfers',
};

// Amount of a transaction in EGP, using the rate it was logged with.
const egpOf = (t: Transaction) => t.amount * (t.rate || 1);
const sumEgp = (items: Row<Transaction>[]) => items.reduce((sum, r) => sum + egpOf(r.data), 0);

// Returns a copy of the set with the key added or removed.
const toggled = (set: Set<string>, key: string) => {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

type Form = {
  date: string;
  month: string;
  type: Transaction['type'];
  amount: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  rate: string;
  toAmount: string;
  note: string;
};

export default function TransactionsPage() {
  const txQ = useTable(transactionsTable);
  const accountsQ = useTable(accountsTable);
  const categoriesQ = useTable(categoriesTable);
  const ratesQ = useTable(ratesTable);
  const { month: activeMonth } = useActiveMonth();
  const [editing, setEditing] = useState<Row<Transaction> | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [openMonths, setOpenMonths] = useState<Set<string>>(new Set());
  const [openTypes, setOpenTypes] = useState<Set<string>>(new Set());

  const accounts = useMemo(() => accountsQ.data?.map((r) => r.data) ?? [], [accountsQ.data]);
  const categories = useMemo(() => categoriesQ.data?.map((r) => r.data) ?? [], [categoriesQ.data]);
  const rates = useMemo(() => rateMap(ratesQ.data?.map((r) => r.data) ?? []), [ratesQ.data]);
  const rows = useMemo(
    () =>
      [...(txQ.data ?? [])]
        .filter((r) => showAll || txMonth(r.data) === activeMonth)
        .sort((a, b) => b.data.date.localeCompare(a.data.date)),
    [txQ.data, activeMonth, showAll],
  );
  // Month → type → rows, months newest first and types in income/expense/transfer order.
  const monthGroups = useMemo(() => {
    const byMonth = new Map<string, Map<Transaction['type'], Row<Transaction>[]>>();
    for (const row of rows) {
      const month = txMonth(row.data);
      if (!byMonth.has(month)) byMonth.set(month, new Map());
      const byType = byMonth.get(month)!;
      byType.set(row.data.type, [...(byType.get(row.data.type) ?? []), row]);
    }
    return [...byMonth.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, byType]) => ({
        month,
        types: TYPE_ORDER.filter((type) => byType.has(type)).map((type) => ({
          type,
          items: byType.get(type)!,
          total: sumEgp(byType.get(type)!),
        })),
      }));
  }, [rows]);

  const del = useDeleteRow(transactionsTable);
  const error = txQ.error ?? accountsQ.error ?? categoriesQ.error ?? ratesQ.error;
  if (txQ.isLoading || accountsQ.isLoading || categoriesQ.isLoading || ratesQ.isLoading) {
    return <p className="muted">Loading…</p>;
  }

  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—';
  const accountCurrency = (id: string) => accounts.find((a) => a.id === id)?.currency ?? BASE_CURRENCY;
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? '—';

  const exportCsv = () => {
    const header = [
      'date', 'type', 'amount', 'account', 'toAccount', 'category', 'note', 'month',
      'currency', 'rate', 'toAmount',
    ];
    const body = (txQ.data ?? []).map(({ data: t }) => [
      t.date,
      t.type,
      String(t.amount),
      accountName(t.accountId),
      t.type === 'transfer' ? accountName(t.toAccountId) : '',
      t.type === 'transfer' ? '' : categoryName(t.categoryId),
      t.note,
      txMonth(t),
      t.currency,
      String(t.rate),
      t.toAmount ? String(t.toAmount) : '',
    ]);
    const blob = new Blob([toCsv([header, ...body])], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions-${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <h1>Transactions</h1>

      <section className="card">
        <h2>{editing ? 'Edit transaction' : 'Add transaction'}</h2>
        <TransactionForm
          key={editing?.data.id ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          accounts={accounts}
          categories={categories}
          rates={rates}
          activeMonth={activeMonth}
          onDone={() => setEditing(null)}
        />
      </section>

      <section className="card">
        <div className="toolbar">
          <h2 style={{ margin: 0 }}>History</h2>
          <span className="spacer" />
          <label className="inline">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            Show all months
          </label>
          <span className="muted">{showAll ? 'All months' : `Month: ${activeMonth}`}</span>
          <button className="ghost small" onClick={exportCsv}>Export CSV</button>
          <CsvImport accounts={accounts} categories={categories} rates={rates} activeMonth={activeMonth} />
        </div>
        {error && <p className="error">{error.message}</p>}
        {monthGroups.length === 0 ? (
          <p className="muted">No transactions for {showAll ? 'any month' : activeMonth} yet.</p>
        ) : (
          monthGroups.map(({ month, types }) => {
            const monthOpen = openMonths.has(month);
            const sumOf = (type: Transaction['type']) =>
              types.find((g) => g.type === type)?.total ?? 0;
            return (
              <div className="owner-group" key={month}>
                <button
                  type="button"
                  className="owner-toggle"
                  aria-expanded={monthOpen}
                  onClick={() => setOpenMonths((prev) => toggled(prev, month))}
                >
                  <span>
                    <span className="chevron">{monthOpen ? '▾' : '▸'}</span> {month}
                  </span>
                  <span className="muted">
                    Income {money(sumOf('income'), BASE_CURRENCY, 'en-EG')} · Expense{' '}
                    {money(sumOf('expense'), BASE_CURRENCY, 'en-EG')}
                  </span>
                </button>
                {monthOpen &&
                  types.map(({ type, items, total }) => {
                    const key = `${month}|${type}`;
                    const typeOpen = openTypes.has(key);
                    return (
                      <div key={key} className="nested">
                        <button
                          type="button"
                          className="owner-toggle level-2"
                          aria-expanded={typeOpen}
                          onClick={() => setOpenTypes((prev) => toggled(prev, key))}
                        >
                          <span>
                            <span className="chevron">{typeOpen ? '▾' : '▸'}</span> {TYPE_LABEL[type]}{' '}
                            <span className="muted">({items.length})</span>
                          </span>
                          <span>{money(total, BASE_CURRENCY, 'en-EG')}</span>
                        </button>
                        {typeOpen && (
                          <div className="table-scroll">
                            <table>
                              <thead>
                                <tr>
                                  <th>Date</th>
                                  <th>Account</th>
                                  <th>Category</th>
                                  <th>Note</th>
                                  <th className="num">Amount</th>
                                  <th className="num">≈ EGP</th>
                                  <th />
                                </tr>
                              </thead>
                              <tbody>
                                {items.map(({ rowNumber, data: t }) => {
                                  const currency = t.currency || BASE_CURRENCY;
                                  return (
                                    <tr key={rowNumber}>
                                      <td data-label="Date">{t.date}</td>
                                                                            <td data-label="Account">
                                        {t.type === 'transfer'
                                          ? `${accountName(t.accountId)} → ${accountName(t.toAccountId)}`
                                          : accountName(t.accountId)}
                                      </td>
                                                                            <td data-label="Category">{t.type === 'transfer' ? 'Transfer' : categoryName(t.categoryId)}</td>
                                                                            <td data-label="Note" className="muted">{t.note}</td>
                                                                            <td data-label="Amount" className={`num ${t.type === 'income' ? 'income' : t.type === 'expense' ? 'expense' : ''}`}>
                                        {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '⇄ '}
                                        {money(t.amount, currency, 'en-EG')}
                                        {t.type === 'transfer' && t.toAmount && accountCurrency(t.toAccountId) !== currency
                                          ? ` → ${money(t.toAmount, accountCurrency(t.toAccountId), 'en-EG')}`
                                          : ''}
                                      </td>
                                      <td data-label="≈ EGP" className="num muted">
                                        {currency === BASE_CURRENCY ? '—' : money(egpOf(t), BASE_CURRENCY, 'en-EG')}
                                      </td>
                                      <td className="actions">
                                        <button className="ghost small" onClick={() => setEditing({ rowNumber, data: t })}>Edit</button>
                                        <button
                                          className="danger small"
                                          disabled={del.isPending}
                                          onClick={() => {
                                            if (confirm('Delete this transaction?')) del.mutate(rowNumber);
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
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            );
          })
        )}
      </section>
    </>
  );
}


function TransactionForm({
  initial,
  rowNumber,
  accounts,
  categories,
  rates,
  activeMonth,
  onDone,
}: {
  initial?: Transaction;
  rowNumber?: number;
  accounts: Account[];
  categories: Category[];
  rates: Map<string, number>;
  activeMonth: string;
  onDone: () => void;
}) {
  const [form, setForm] = useState<Form>({
    date: initial?.date ?? todayIso(),
    month: initial ? txMonth(initial) : activeMonth,
    type: initial?.type ?? 'expense',
    amount: initial ? String(initial.amount) : '',
    accountId: initial?.accountId ?? accounts[0]?.id ?? '',
    toAccountId: initial?.toAccountId ?? accounts[1]?.id ?? '',
    categoryId: initial?.categoryId ?? '',
    rate: initial ? String(initial.rate) : String(rateOf(rates, accounts[0]?.currency ?? BASE_CURRENCY)),
    toAmount: initial?.toAmount ? String(initial.toAmount) : '',
    note: initial?.note ?? '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(transactionsTable);

  const currencyOf = (id: string) => accounts.find((a) => a.id === id)?.currency ?? BASE_CURRENCY;
  const srcCurrency = currencyOf(form.accountId);
  const dstCurrency = currencyOf(form.toAccountId);
  const isTransfer = form.type === 'transfer';
  const crossCurrency = isTransfer && dstCurrency !== srcCurrency;
  const rateNum = Number(form.rate);
  const rateEditable = srcCurrency !== BASE_CURRENCY;
  // Amount received in the destination currency, suggested from current rates when left blank.
  const suggestedToAmount = crossCurrency
    ? convert(Number(form.amount) || 0, srcCurrency, dstCurrency, rates)
    : 0;

  const set = (k: keyof Form) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // Switching accounts resets the rate to the new account's current rate.
  const setAccount = (e: ChangeEvent<HTMLSelectElement>) => {
    const accountId = e.target.value;
    const currency = currencyOf(accountId);
    setForm((f) => ({ ...f, accountId, rate: String(rateOf(rates, currency)) }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!(amount > 0)) return setFormError('Amount must be greater than zero.');
    if (!form.accountId) return setFormError('Create an account first.');
    if (!/^\d{4}-\d{2}$/.test(form.month)) return setFormError('Pick a month.');
    if (isTransfer && !form.toAccountId) return setFormError('Pick a destination account.');
    if (isTransfer && form.toAccountId === form.accountId) return setFormError('Transfer accounts must differ.');
    if (rateEditable && !(rateNum > 0)) return setFormError('Rate must be greater than zero.');
    let toAmount: number | undefined;
    if (crossCurrency) {
      toAmount = Number(form.toAmount) || suggestedToAmount;
      if (!(toAmount > 0)) return setFormError('Received amount must be greater than zero.');
    }
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: {
          id: initial?.id ?? crypto.randomUUID(),
          date: form.date,
          type: form.type,
          amount,
          accountId: form.accountId,
          categoryId: isTransfer ? '' : form.categoryId,
          note: form.note,
          month: form.month,
          toAccountId: isTransfer ? form.toAccountId : '',
          recurringId: initial?.recurringId ?? '',
          currency: srcCurrency,
          rate: rateEditable ? rateNum : 1,
          toAmount,
        },
      },
      { onSuccess: () => { if (!initial) setForm((f) => ({ ...f, amount: '', toAmount: '', note: '' })); onDone(); } },
    );
  };

  const matchingCategories = categories.filter((c) => c.type === form.type);

  return (
    <form className="form" onSubmit={submit}>
      <label>Date<input type="date" value={form.date} onChange={set('date')} required /></label>
      <label>
        Month logged under
        <input type="month" value={form.month} onChange={set('month')} required />
      </label>
      <label>
        Type
        <select value={form.type} onChange={set('type')}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="transfer">Transfer</option>
        </select>
      </label>
      <label>
        Amount
        <input type="number" min="0" step="0.01" value={form.amount} onChange={set('amount')} required />
      </label>
      <label>
        {isTransfer ? 'From account' : 'Account'}
        <select value={form.accountId} onChange={setAccount}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </select>
      </label>
      {isTransfer ? (
        <label>
          To account
          <select value={form.toAccountId} onChange={set('toAccountId')}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label>
      ) : (
        <label>
          Category
          <select value={form.categoryId} onChange={set('categoryId')}>
            <option value="">—</option>
            {matchingCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      {rateEditable && (
        <label>
          Rate to EGP ({srcCurrency})
          <input type="number" min="0" step="any" value={form.rate} onChange={set('rate')} required />
          <span className="muted">
            ≈ {money((Number(form.amount) || 0) * (rateNum || 0), BASE_CURRENCY, 'en-EG')}
          </span>
        </label>
      )}
      {crossCurrency && (
        <label>
          Received ({dstCurrency})
          <input
            type="number"
            min="0"
            step="any"
            value={form.toAmount}
            placeholder={suggestedToAmount ? suggestedToAmount.toFixed(2) : ''}
            onChange={set('toAmount')}
          />
          <span className="muted">Leave blank to use the suggested amount from current rates.</span>
        </label>
      )}
      <label>Note<input value={form.note} onChange={set('note')} /></label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}

function CsvImport({
  accounts,
  categories,
  rates,
  activeMonth,
}: {
  accounts: Account[];
  categories: Category[];
  rates: Map<string, number>;
  activeMonth: string;
}) {
  const appendAccounts = useAppendRows(accountsTable);
  const appendCategories = useAppendRows(categoriesTable);
  const appendTx = useAppendRows(transactionsTable);
  const [message, setMessage] = useState<string | null>(null);
  const busy = appendAccounts.isPending || appendCategories.isPending || appendTx.isPending;

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { records, errors } = parseTransactionCsv(parseCsv(await file.text()), activeMonth);
    if (errors.length) {
      setMessage(`Import stopped: ${errors.slice(0, 3).join('; ')}${errors.length > 3 ? '…' : ''}`);
      return;
    }
    if (records.length === 0) return setMessage('No rows found in file.');

    try {
      // Resolve accounts and categories by name, creating any that are missing.
      // New accounts default to the base currency (EGP). Edit them afterwards to change it.
      const accountIds = new Map(accounts.map((a) => [a.name.toLowerCase(), a.id]));
      const accountCurrency = new Map(accounts.map((a) => [a.id, a.currency]));
      const categoryIds = new Map(categories.map((c) => [`${c.type}|${c.name.toLowerCase()}`, c.id]));
      const newAccounts: Record<string, unknown>[] = [];
      const newCategories: Record<string, unknown>[] = [];

      const ensureAccount = (name: string) => {
        const key = name.toLowerCase();
        if (!accountIds.has(key)) {
          const id = crypto.randomUUID();
          accountIds.set(key, id);
          accountCurrency.set(id, BASE_CURRENCY);
          newAccounts.push({ id, name, type: 'bank', currency: BASE_CURRENCY, openingBalance: 0, goal: '' });
        }
        return accountIds.get(key)!;
      };
      const ensureCategory = (name: string, type: 'income' | 'expense') => {
        const key = `${type}|${name.toLowerCase()}`;
        if (!categoryIds.has(key)) {
          const id = crypto.randomUUID();
          categoryIds.set(key, id);
          newCategories.push({ id, name, type, monthlyBudget: 0 });
        }
        return categoryIds.get(key)!;
      };

      const items = records.map((r) => {
        const accountId = ensureAccount(r.account);
        const toAccountId = r.type === 'transfer' ? ensureAccount(r.toAccount) : '';
        const categoryId =
          r.type === 'transfer' || !r.category ? '' : ensureCategory(r.category, r.type);
        const currency = accountCurrency.get(accountId) ?? BASE_CURRENCY;
        const toCurrency = toAccountId ? accountCurrency.get(toAccountId) ?? BASE_CURRENCY : currency;
        const crossCurrency = r.type === 'transfer' && toCurrency !== currency;
        return {
          id: crypto.randomUUID(),
          date: r.date,
          type: r.type,
          amount: r.amount,
          accountId,
          categoryId,
          note: r.note,
          month: r.month,
          toAccountId,
          recurringId: '',
          currency,
          rate: rateOf(rates, currency),
          toAmount: crossCurrency ? convert(r.amount, currency, toCurrency, rates) : undefined,
        };
      });

      if (newAccounts.length) await appendAccounts.mutateAsync(newAccounts);
      if (newCategories.length) await appendCategories.mutateAsync(newCategories);
      await appendTx.mutateAsync(items);
      setMessage(
        `Imported ${items.length} transactions` +
          (newAccounts.length ? `, created ${newAccounts.length} account(s)` : '') +
          (newCategories.length ? `, created ${newCategories.length} categor(ies)` : '') +
          '.',
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  return (
    <label className="ghost small" style={{ cursor: 'pointer', padding: '0.25rem 0.6rem', border: '1px solid var(--border)', borderRadius: 8 }}>
      {busy ? 'Importing…' : 'Import CSV'}
      <input type="file" accept=".csv,text/csv" onChange={onFile} disabled={busy} style={{ display: 'none' }} />
      {message && <span className="muted" style={{ marginLeft: 8 }}>{message}</span>}
    </label>
  );
}

