import type { z } from 'zod';
import { config } from '../config';
import { notifyUnauthorized } from '../auth/sessionEvents';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface TableDef<S extends z.ZodType = z.ZodType> {
  tab: string;
  columns: readonly string[];
  schema: S;
}

export interface Row<T> {
  rowNumber: number; // 1-based sheet row; row 1 is the header
  data: T;
}

const sheetIdCache = new Map<string, number>();

const columnLetter = (index: number) => String.fromCharCode(65 + index);

const toCells = (columns: readonly string[], item: Record<string, unknown>) =>
  columns.map((c) => {
    const v = item[c];
    return v == null ? '' : (v as string | number);
  });

async function api<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}/${config.spreadsheetId}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      continue;
    }
    if (res.status === 401) notifyUnauthorized();
    if (!res.ok) throw new Error(`Google Sheets error ${res.status}: ${await res.text()}`);
    return res.json() as Promise<T>;
  }
}

export async function listRows<S extends z.ZodType>(
  token: string,
  def: TableDef<S>,
): Promise<Row<z.output<S>>[]> {
  const res = await api<{ values?: string[][] }>(token, `/values/${encodeURIComponent(def.tab)}`);
  const rows: Row<z.output<S>>[] = [];
  (res.values ?? []).slice(1).forEach((cells, i) => {
    if (!cells.some((c) => c !== '')) return;
    const obj = Object.fromEntries(def.columns.map((c, idx) => [c, cells[idx] ?? '']));
    const parsed = def.schema.safeParse(obj);
    if (parsed.success) {
      rows.push({ rowNumber: i + 2, data: parsed.data });
    } else {
      console.warn(`Skipping invalid row ${i + 2} in ${def.tab}`, parsed.error.issues);
    }
  });
  return rows;
}

export async function appendRows(token: string, def: TableDef, items: Record<string, unknown>[]) {
  await api(
    token,
    `/values/${encodeURIComponent(def.tab)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({ values: items.map((i) => toCells(def.columns, i)) }),
    },
  );
}

export async function updateRow(
  token: string,
  def: TableDef,
  rowNumber: number,
  item: Record<string, unknown>,
) {
  const range = `${def.tab}!A${rowNumber}:${columnLetter(def.columns.length - 1)}${rowNumber}`;
  await api(token, `/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [toCells(def.columns, item)] }),
  });
}

export async function clearRows(token: string, def: TableDef) {
  // Clears data rows only (from row 2 down); the header row is kept.
  const range = `${def.tab}!A2:${columnLetter(def.columns.length - 1)}`;
  await api(token, `/values/${encodeURIComponent(range)}:clear`, { method: 'POST', body: '{}' });
}

async function getSheetId(token: string, tab: string): Promise<number> {
  const cached = sheetIdCache.get(tab);
  if (cached !== undefined) return cached;
  const meta = await api<{ sheets: { properties: { title: string; sheetId: number } }[] }>(
    token,
    '?fields=sheets.properties(title,sheetId)',
  );
  for (const s of meta.sheets) sheetIdCache.set(s.properties.title, s.properties.sheetId);
  const id = sheetIdCache.get(tab);
  if (id === undefined) throw new Error(`Tab "${tab}" not found in spreadsheet`);
  return id;
}

export async function deleteRow(token: string, def: TableDef, rowNumber: number) {
  const sheetId = await getSheetId(token, def.tab);
  await api(token, ':batchUpdate', {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: { sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber },
          },
        },
      ],
    }),
  });
}
