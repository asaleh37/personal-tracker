import type { Account, Rate, Transaction } from './tables';

export const BASE_CURRENCY = 'EGP';
/** Settings tab key holding the next zakat due date (YYYY-MM-DD). */
export const ZAKAT_DUE_KEY = 'zakatDueDate';

export const money = (n: number, currency: string, locale: string) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(n);

/** Currency code -> rate to EGP. EGP is always 1. */
export function rateMap(rates: Rate[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rates) if (r.currency !== BASE_CURRENCY) map.set(r.currency, r.rateToEGP);
  map.set(BASE_CURRENCY, 1);
  return map;
}

/** Current rate to EGP. An unknown currency falls back to 1, so add its row on the Rates page. */
export const rateOf = (rates: Map<string, number>, currency: string) => rates.get(currency) ?? 1;

/** Converts an amount from one currency to another through EGP at the given rates. */
export function convert(
  amount: number,
  from: string,
  to: string,
  rates: Map<string, number>,
): number {
  return (amount * rateOf(rates, from)) / rateOf(rates, to);
}

/** Value of a transaction in EGP, using the rate logged with it. */
const egpValue = (t: Transaction) => t.amount * (t.rate || 1);

// Local-time "YYYY-MM" so the month boundary matches what the user sees.
export const monthKey = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const todayIso = () => {
  const d = new Date();
  return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "YYYY-MM" a transaction is logged under. Falls back to the date for rows without one. */
export const txMonth = (t: Transaction) => t.month || t.date.slice(0, 7);

/** Shifts a "YYYY-MM" key by whole months. */
export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

/** Balance in the account's own currency. */
export function accountBalance(account: Account, transactions: Transaction[]): number {
  return transactions.reduce((bal, t) => {
    if (t.type === 'transfer') {
      if (t.accountId === account.id) return bal - t.amount;
      if (t.toAccountId === account.id) return bal + (t.toAmount || t.amount);
      return bal;
    }
    if (t.accountId !== account.id) return bal;
    return bal + (t.type === 'income' ? t.amount : -t.amount);
  }, account.openingBalance);
}

/** Total income or expense in EGP, optionally for one month. Transfers are excluded. */
export function sumByType(transactions: Transaction[], type: 'income' | 'expense', month?: string) {
  return transactions
    .filter((t) => t.type === type && (!month || txMonth(t) === month))
    .reduce((s, t) => s + egpValue(t), 0);
}

/** Expense per category in EGP for one month. */
export function spentByCategory(transactions: Transaction[], month: string) {
  const map = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense' || txMonth(t) !== month) continue;
    map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + egpValue(t));
  }
  return map;
}

/** Groups items by category (sorted by name) with the EGP total of each group. Blank categories go under "Uncategorized". */
export function groupByCategory<T>(
  items: T[],
  categoryIdOf: (item: T) => string,
  categoryName: (id: string) => string,
  egpOf: (item: T) => number,
) {
  const map = new Map<string, { label: string; items: T[]; total: number }>();
  for (const item of items) {
    const key = categoryIdOf(item);
    const g = map.get(key) ?? {
      label: key ? categoryName(key) : 'Uncategorized',
      items: [],
      total: 0,
    };
    g.items.push(item);
    g.total += egpOf(item);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Parses CSV text (RFC 4180-style quoting) into rows of cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function toCsv(rows: string[][]): string {
  const escape = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(escape).join(',')).join('\r\n');
}

export type CsvRecord = {
  date: string;
  type: 'income' | 'expense' | 'transfer';
  amount: number;
  account: string;
  toAccount: string;
  category: string;
  note: string;
  month: string;
};

/**
 * Parses CSV rows with headers date,type,amount,account,category,note[,month][,toAccount].
 * Account and category are kept as names so the importer can create missing ones.
 * Rows without a month are logged under the active month.
 */
export function parseTransactionCsv(
  rows: string[][],
  activeMonth: string,
): { records: CsvRecord[]; errors: string[] } {
  const [header = [], ...body] = rows;
  const idx = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const required = ['date', 'type', 'amount', 'account'];
  const missing = required.filter((name) => idx(name) === -1);
  if (missing.length) return { records: [], errors: [`Missing columns: ${missing.join(', ')}`] };

  const records: CsvRecord[] = [];
  const errors: string[] = [];
  body.forEach((r, i) => {
    const line = i + 2;
    const get = (name: string) => {
      const col = idx(name);
      return col === -1 ? '' : (r[col] ?? '').trim();
    };
    const type = get('type').toLowerCase();
    const amount = Number(get('amount'));
    const month = get('month') || activeMonth;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(get('date'))) errors.push(`Line ${line}: date must be YYYY-MM-DD`);
    else if (!['income', 'expense', 'transfer'].includes(type)) {
      errors.push(`Line ${line}: type must be income, expense or transfer`);
    } else if (!(amount > 0)) errors.push(`Line ${line}: amount must be a positive number`);
    else if (!/^\d{4}-\d{2}$/.test(month)) errors.push(`Line ${line}: month must be YYYY-MM`);
    else if (type === 'transfer' && !get('toaccount')) errors.push(`Line ${line}: transfer needs toAccount`);
    else {
      records.push({
        date: get('date'),
        type: type as CsvRecord['type'],
        amount,
        account: get('account'),
        toAccount: get('toaccount'),
        category: get('category'),
        note: get('note'),
        month,
      });
    }
  });
  return { records, errors };
}
