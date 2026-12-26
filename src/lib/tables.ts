import { z } from 'zod';
import type { TableDef } from './sheets';

// Sheet cells arrive as strings; these helpers coerce them to the right types.
const str = z.preprocess((v) => (v == null ? '' : String(v)), z.string());
const num = z.preprocess((v) => (v === '' || v == null ? 0 : Number(v)), z.number());
const optNum = z.preprocess(
  (v) => (v === '' || v == null ? undefined : Number(v)),
  z.number().optional(),
);
// ISO-style currency code. Blank (rows from before multi-currency) means EGP.
const currency = z.preprocess(
  (v) => (v == null || String(v).trim() === '' ? 'EGP' : String(v).trim().toUpperCase()),
  z.string(),
);
// Exchange rate to EGP. Blank or invalid means 1.
const rate = z.preprocess((v) => {
  const n = Number(v);
  return v === '' || v == null || !(n > 0) ? 1 : n;
}, z.number());

export const accountSchema = z.object({
  id: str,
  name: str,
  type: z.enum(['cash', 'bank', 'savings', 'credit']),
  openingBalance: num, // in the account's currency
  goal: optNum, // in the account's currency
  currency,
});

export const rateSchema = z.object({
  currency,
  rateToEGP: rate, // 1 unit of this currency = rateToEGP EGP
});

export const categorySchema = z.object({
  id: str,
  name: str,
  type: z.enum(['income', 'expense']),
  monthlyBudget: num,
});

export const transactionSchema = z.object({
  id: str,
  date: str, // YYYY-MM-DD
  type: z.enum(['income', 'expense', 'transfer']),
  amount: num,
  accountId: str,
  categoryId: str,
  note: str,
  month: str, // YYYY-MM the transaction is logged under; defaults to the date's month
  toAccountId: str, // destination account for transfers
  recurringId: str, // set when generated from a recurring template
  currency, // currency of the account the transaction is posted to
  rate, // rate to EGP used when the transaction was logged (kept even if rates change later)
  toAmount: optNum, // transfers: amount received in the destination account's currency
});

export const recurringSchema = z.object({
  id: str,
  name: str,
  type: z.enum(['income', 'expense']),
  amount: num,
  accountId: str,
  categoryId: str,
  note: str,
  dayOfMonth: num, // 1-31; clamped to the month's last day
});

export type Account = z.output<typeof accountSchema>;
export type Rate = z.output<typeof rateSchema>;
export type Category = z.output<typeof categorySchema>;
export type Transaction = z.output<typeof transactionSchema>;
export type Recurring = z.output<typeof recurringSchema>;

// Column order here must match the header row of each tab in the spreadsheet.
export const accountsTable: TableDef<typeof accountSchema> = {
  tab: 'Accounts',
  columns: ['id', 'name', 'type', 'openingBalance', 'goal', 'currency'],
  schema: accountSchema,
};

export const ratesTable: TableDef<typeof rateSchema> = {
  tab: 'Rates',
  columns: ['currency', 'rateToEGP'],
  schema: rateSchema,
};

export const categoriesTable: TableDef<typeof categorySchema> = {
  tab: 'Categories',
  columns: ['id', 'name', 'type', 'monthlyBudget'],
  schema: categorySchema,
};

export const transactionsTable: TableDef<typeof transactionSchema> = {
  tab: 'Transactions',
  columns: [
    'id', 'date', 'type', 'amount', 'accountId', 'categoryId', 'note',
    'month', 'toAccountId', 'recurringId', 'currency', 'rate', 'toAmount',
  ],
  schema: transactionSchema,
};

// Key/value app settings shared across devices. Row for key "activeMonth" holds the YYYY-MM month.
export const settingsSchema = z.object({
  key: str,
  value: str,
});
export type Setting = z.output<typeof settingsSchema>;

export const settingsTable: TableDef<typeof settingsSchema> = {
  tab: 'Settings',
  columns: ['key', 'value'],
  schema: settingsSchema,
};

export const recurringTable: TableDef<typeof recurringSchema> = {
  tab: 'Recurring',
  columns: ['id', 'name', 'type', 'amount', 'accountId', 'categoryId', 'note', 'dayOfMonth'],
  schema: recurringSchema,
};

// Stored as TRUE/FALSE text in the sheet; read back as a boolean.
const flag = z.preprocess((v) => String(v ?? '').trim().toUpperCase() === 'TRUE', z.boolean());

export const todoSchema = z.object({
  id: str,
  title: str,
  dueDate: str, // YYYY-MM-DD, blank when there is no due date
  done: flag,
  note: str,
});
export type Todo = z.output<typeof todoSchema>;

export const todosTable: TableDef<typeof todoSchema> = {
  tab: 'Todos',
  columns: ['id', 'title', 'dueDate', 'done', 'note'],
  schema: todoSchema,
};

// One row per karat (24, 21, 22, 18). pricePerGram is in EGP.
export const GOLD_KARATS = ['24', '21', '22', '18'] as const;

export const goldPriceSchema = z.object({
  karat: str,
  pricePerGram: num,
});
export type GoldPrice = z.output<typeof goldPriceSchema>;

export const goldPricesTable: TableDef<typeof goldPriceSchema> = {
  tab: 'GoldPrices',
  columns: ['karat', 'pricePerGram'],
  schema: goldPriceSchema,
};

export const familyMemberSchema = z.object({
  id: str,
  name: str,
  note: str,
});
export type FamilyMember = z.output<typeof familyMemberSchema>;

export const familyMembersTable: TableDef<typeof familyMemberSchema> = {
  tab: 'FamilyMembers',
  columns: ['id', 'name', 'note'],
  schema: familyMemberSchema,
};

export const goldHoldingSchema = z.object({
  id: str,
  karat: str, // "24", "21", "22" or "18"
  weightGrams: num,
  purchasePricePerGram: optNum, // optional, EGP per gram paid
  ownerId: str, // FamilyMembers id
  note: str,
});
export type GoldHolding = z.output<typeof goldHoldingSchema>;

export const goldHoldingsTable: TableDef<typeof goldHoldingSchema> = {
  tab: 'GoldHoldings',
  columns: ['id', 'karat', 'weightGrams', 'purchasePricePerGram', 'ownerId', 'note'],
  schema: goldHoldingSchema,
};
