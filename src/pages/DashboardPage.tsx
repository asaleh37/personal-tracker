import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTable } from '../lib/hooks';
import {
  accountsTable,
  familyMembersTable,
  goldHoldingsTable,
  goldPricesTable,
  ratesTable,
  settingsTable,
  transactionsTable,
} from '../lib/tables';
import {
  accountBalance,
  BASE_CURRENCY,
  money,
  rateMap,
  rateOf,
  shiftMonth,
  todayIso,
  txMonth,
  ZAKAT_DUE_KEY,
} from '../lib/finance';
import { config } from '../config';

/** Total wealth is always shown in EGP. */
const fmt = (n: number) => money(n, BASE_CURRENCY, config.locale);
const fmtIn = (n: number, currency: string) => money(n, currency, config.locale);

/** Family members whose gold is excluded from net wealth and the zakat base (exact names). */
const EXCLUDED_FROM_NET = ['Samar Ahmed Meslhy'];

export default function DashboardPage() {
  const accountsQ = useTable(accountsTable);
  const transactionsQ = useTable(transactionsTable);
  const ratesQ = useTable(ratesTable);
  const goldHoldingsQ = useTable(goldHoldingsTable);
  const goldPricesQ = useTable(goldPricesTable);
  const familyQ = useTable(familyMembersTable);
  const settingsQ = useTable(settingsTable);
  const [openSections, setOpenSections] = useState<Set<string>>(new Set());
  const toggleSection = (key: string) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const accounts = useMemo(() => accountsQ.data?.map((r) => r.data) ?? [], [accountsQ.data]);
  const txs = useMemo(() => transactionsQ.data?.map((r) => r.data) ?? [], [transactionsQ.data]);
  const rates = useMemo(() => rateMap(ratesQ.data?.map((r) => r.data) ?? []), [ratesQ.data]);
  // Last 12 months ending with the current month. Only logged income/expense transactions count,
  // each valued in EGP at the rate it was logged with. Transfers are excluded.
  const monthlySeries = useMemo(() => {
    const totals = new Map<string, { income: number; expense: number }>();
    for (const t of txs) {
      if (t.type !== 'income' && t.type !== 'expense') continue;
      const month = txMonth(t);
      const entry = totals.get(month) ?? { income: 0, expense: 0 };
      entry[t.type] += t.amount * (t.rate || 1);
      totals.set(month, entry);
    }
    const current = todayIso().slice(0, 7);
    const series: { month: string; income: number; expense: number; savings: number }[] = [];
    for (let m = shiftMonth(current, -11); m <= current; m = shiftMonth(m, 1)) {
      const { income = 0, expense = 0 } = totals.get(m) ?? {};
      series.push({ month: m, income, expense, savings: income - expense });
    }
    return series;
  }, [txs]);

  if (
    accountsQ.isLoading ||
    transactionsQ.isLoading ||
    ratesQ.isLoading ||
    goldHoldingsQ.isLoading ||
    goldPricesQ.isLoading ||
    familyQ.isLoading ||
    settingsQ.isLoading
  ) {
    return <p className="muted">Loading your data…</p>;
  }
  const error =
    accountsQ.error ??
    transactionsQ.error ??
    ratesQ.error ??
    goldHoldingsQ.error ??
    goldPricesQ.error ??
    familyQ.error ??
    settingsQ.error;
  if (error) return <p className="error">{error.message}</p>;

  const balances = accounts.map((account) => ({
    account,
    balance: accountBalance(account, txs),
    rate: rateOf(rates, account.currency),
  }));
  // Credit accounts owe money when their balance is negative. Positive balances don't offset debt.
  const totalCreditEgp = balances
    .filter((b) => b.account.type === 'credit')
    .reduce((s, b) => s + Math.max(0, -b.balance) * b.rate, 0);

  // Credit accounts are shown in their own group; everything else is grouped separately.
  const groupByCurrency = (list: typeof balances) => {
    const groups = new Map<string, { currency: string; total: number; egp: number; items: typeof balances }>();
    for (const b of list) {
      const cur = b.account.currency;
      const g = groups.get(cur) ?? { currency: cur, total: 0, egp: 0, items: [] };
      g.total += b.balance;
      g.egp += b.balance * b.rate;
      g.items.push(b);
      groups.set(cur, g);
    }
    return [...groups.values()];
  };
  const creditGroups = groupByCurrency(balances.filter((b) => b.account.type === 'credit'));
  const otherGroups = groupByCurrency(balances.filter((b) => b.account.type !== 'credit'));

  const renderGroups = (groups: ReturnType<typeof groupByCurrency>) =>
    groups.map((g) => (
      <div key={g.currency} style={{ marginTop: '1rem' }}>
        <h3>
          {g.currency} <span className="muted">— {fmtIn(g.total, g.currency)} = {fmt(g.egp)}</span>
        </h3>
        <table>
          <tbody>
            {g.items.map(({ account, balance }) => (
              <tr key={account.id}>
                <td data-label="Account">{account.name}<div className="muted">{account.type}</div></td>
                                <td data-label="Balance" className="num">{fmtIn(balance, g.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ));

  // Wealth per currency, excluding credit accounts. EGP is always listed.
  const currencyTotals = new Map<string, { currency: string; total: number; egp: number }>([
    [BASE_CURRENCY, { currency: BASE_CURRENCY, total: 0, egp: 0 }],
  ]);
  for (const b of balances.filter((x) => x.account.type !== 'credit')) {
    const cur = b.account.currency;
    const entry = currencyTotals.get(cur) ?? { currency: cur, total: 0, egp: 0 };
    entry.total += b.balance;
    entry.egp += b.balance * b.rate;
    currencyTotals.set(cur, entry);
  }
  const currencyCards = [...currencyTotals.values()].sort((a, b) =>
    a.currency === BASE_CURRENCY ? -1 : b.currency === BASE_CURRENCY ? 1 : a.currency.localeCompare(b.currency),
  );

  // Gold is priced in EGP, so gold holdings are summarised by owner under the EGP card.
  const goldPriceMap = new Map((goldPricesQ.data ?? []).map((r) => [r.data.karat, r.data.pricePerGram]));
  const goldByOwner = new Map<string, number>();
  for (const r of goldHoldingsQ.data ?? []) {
    const h = r.data;
    goldByOwner.set(h.ownerId, (goldByOwner.get(h.ownerId) ?? 0) + (goldPriceMap.get(h.karat) ?? 0) * h.weightGrams);
  }
  const goldRows = [
    ...(familyQ.data ?? [])
      .filter((m) => goldByOwner.has(m.data.id))
      .map((m) => ({ key: m.data.id, label: m.data.name, value: goldByOwner.get(m.data.id) ?? 0 })),
    ...(goldByOwner.has('')
      ? [{ key: '', label: 'Unassigned', value: goldByOwner.get('') ?? 0 }]
      : []),
  ];
  const goldTotal = goldRows.reduce((s, g) => s + g.value, 0);
  const grossWealthEgp =
    balances.filter((b) => b.account.type !== 'credit').reduce((s, b) => s + b.balance * b.rate, 0) + goldTotal;
  // Gold held by these family members is excluded from net wealth and from the zakat base.
  const excludedOwnerIds = new Set(
    (familyQ.data ?? []).filter((m) => EXCLUDED_FROM_NET.includes(m.data.name)).map((m) => m.data.id),
  );
  const excludedGoldEgp = [...excludedOwnerIds].reduce((s, id) => s + (goldByOwner.get(id) ?? 0), 0);
  const netWealthEgp = grossWealthEgp - totalCreditEgp - excludedGoldEgp;
  const zakatDue = settingsQ.data?.find((r) => r.data.key === ZAKAT_DUE_KEY)?.data.value ?? '';
  const dueInDays = zakatDue
    ? Math.round((new Date(`${zakatDue}T00:00:00`).getTime() - new Date(`${todayIso()}T00:00:00`).getTime()) / 86_400_000)
    : 0;
  // Nisab is 85 g of 24k gold. Zakat is 2.5% of net wealth once it reaches nisab.
  const nisabEgp = (goldPriceMap.get('24') ?? 0) * 85;
  const zakatEgp = nisabEgp > 0 && netWealthEgp >= nisabEgp ? netWealthEgp * 0.025 : 0;

  return (
    <div className="dashboard">
      <h1>Dashboard</h1>

      <div className="grid-cards">
        <section className="card stat">
          <div className="label">Total gross wealth (EGP)</div>
          <div className="value">{fmt(grossWealthEgp)}</div>
          <div className="muted">Includes gold, excludes credit</div>
        </section>
        <section className="card stat">
          <div className="label">Net wealth (EGP)</div>
          <div className="value">{fmt(netWealthEgp)}</div>
          <div className="muted">Gross minus total credit and Samar/wife gold</div>
        </section>
        <section className="card stat">
          <div className="label">Amount for zakat (EGP)</div>
          <div className="value">{fmt(zakatEgp)}</div>
          <div className="muted">
            2.5% of net wealth · nisab {fmt(nisabEgp)}
            {zakatEgp === 0 && nisabEgp > 0 ? ' (not reached)' : ''}
          </div>
          <div className="muted">
            Next due:{' '}
            {zakatDue
              ? `${new Date(`${zakatDue}T00:00:00`).toLocaleDateString(config.locale)} (${dueInDays} days)`
              : 'not set in Settings'}
          </div>
        </section>
      </div>
      <div className="owner-group">
        <button
          type="button"
          className="owner-toggle"
          aria-expanded={openSections.has('family')}
          onClick={() => toggleSection('family')}
        >
          <span>
            <span className="chevron">{openSections.has('family') ? '▾' : '▸'}</span> Family wealth
          </span>
        </button>
      </div>
      {openSections.has('family') && (
      <div className="grid-cards">
        <section className="card stat">
          <div className="label">Gold wealth (EGP)</div>
          <div className="value">{fmt(goldTotal)}</div>
          {goldRows.length === 0 ? (
            <p className="muted">No gold holdings yet.</p>
          ) : (
            <table style={{ marginTop: '0.5rem' }}>
              <tbody>
                {goldRows.map((g) => (
                  <tr key={g.key || 'unassigned'}>
                    <td data-label="Gold">{g.label}</td>
                                        <td data-label="Value" className="num">{fmt(g.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {currencyCards.map((c) => (
          <section className="card stat" key={c.currency}>
            <div className="label">Total wealth ({c.currency})</div>
            <div className="value">{fmtIn(c.total, c.currency)}</div>
            {c.currency !== BASE_CURRENCY && <div className="muted">≈ {fmt(c.egp)}</div>}
          </section>
        ))}
        <section className="card stat">
          <div className="label">Total credit (EGP)</div>
          <div className="value expense">{fmt(totalCreditEgp)}</div>
        </section>
      </div>
      )}

      <section className="card">
        <h2>By currency</h2>
        {balances.length === 0 && <p className="muted">No accounts yet.</p>}
        {creditGroups.length > 0 && (
          <div className="owner-group">
            <button
              type="button"
              className="owner-toggle"
              aria-expanded={openSections.has('credit')}
              onClick={() => toggleSection('credit')}
            >
              <span>
                <span className="chevron">{openSections.has('credit') ? '▾' : '▸'}</span> Credit{' '}
                <span className="muted">({creditGroups.reduce((n, g) => n + g.items.length, 0)})</span>
              </span>
              <span>{fmt(creditGroups.reduce((s, g) => s + g.egp, 0))}</span>
            </button>
            {openSections.has('credit') && renderGroups(creditGroups)}
          </div>
        )}
        {otherGroups.length > 0 && (
          <div className="owner-group">
            <button
              type="button"
              className="owner-toggle"
              aria-expanded={openSections.has('other')}
              onClick={() => toggleSection('other')}
            >
              <span>
                <span className="chevron">{openSections.has('other') ? '▾' : '▸'}</span> Other accounts{' '}
                <span className="muted">({otherGroups.reduce((n, g) => n + g.items.length, 0)})</span>
              </span>
              <span>{fmt(otherGroups.reduce((s, g) => s + g.egp, 0))}</span>
            </button>
            {openSections.has('other') && renderGroups(otherGroups)}
          </div>
        )}
      </section>

      <section className="card">
        <h2>Monthly income, expenses and savings (EGP)</h2>
        {monthlySeries.every((m) => m.income === 0 && m.expense === 0) ? (
          <p className="muted">No income or expense transactions in the last 12 months.</p>
        ) : (
          <div style={{ width: '100%', height: 320 }}>
            <ResponsiveContainer>
              <LineChart data={monthlySeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.4} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis
                  fontSize={12}
                  width={70}
                  tickFormatter={(v) => Number(v).toLocaleString(config.locale, { notation: 'compact' })}
                />
                <Tooltip formatter={(v) => fmt(Number(v))} />
                <Legend />
                <Line type="monotone" dataKey="income" name="Income" stroke="#15803d" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="expense" name="Expenses" stroke="#b91c1c" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="savings" name="Savings" stroke="#0f766e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
