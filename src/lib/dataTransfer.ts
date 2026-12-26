import ExcelJS from 'exceljs';
import type { TableDef } from './sheets';
import { appendRows, clearRows, listRows } from './sheets';
import {
  accountsTable,
  categoriesTable,
  familyMembersTable,
  goldHoldingsTable,
  goldPricesTable,
  ratesTable,
  recurringTable,
  settingsTable,
  todosTable,
  transactionsTable,
} from './tables';

export type TableData = { def: TableDef; items: Record<string, unknown>[] };

// Every table in the spreadsheet, in the order they appear in the Excel file.
export const ALL_TABLES: TableDef[] = [
  settingsTable,
  accountsTable,
  ratesTable,
  categoriesTable,
  recurringTable,
  transactionsTable,
  todosTable,
  goldPricesTable,
  familyMembersTable,
  goldHoldingsTable,
];

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Booleans are stored as TRUE/FALSE text, matching how the app writes them to the sheet.
const toCell = (v: unknown): string | number => {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return v as string | number;
};

/** Builds an .xlsx file with one tab per table: a bold header row, then the given items. */
export async function buildWorkbook(tables: TableData[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  for (const { def, items } of tables) {
    const ws = wb.addWorksheet(def.tab);
    ws.addRow([...def.columns]).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.columns = def.columns.map(() => ({ width: 18 }));
    for (const item of items) ws.addRow(def.columns.map((c) => toCell(item[c])));
  }
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_TYPE });
}

/** Reads the current data of every table from the sheet. */
export async function exportAll(token: string): Promise<TableData[]> {
  const result: TableData[] = [];
  for (const def of ALL_TABLES) {
    const rows = await listRows(token, def);
    result.push({ def, items: rows.map((r) => r.data as Record<string, unknown>) });
  }
  return result;
}

// Excel hands back richer values than plain text (dates, formulas, rich text, links). Flatten them.
function cellValue(v: unknown): unknown {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const obj = v as { result?: unknown; richText?: { text: string }[]; text?: string };
    if ('result' in obj) return cellValue(obj.result);
    if (obj.richText) return obj.richText.map((t) => t.text).join('');
    if (typeof obj.text === 'string') return obj.text;
  }
  return v;
}

export type ParsedImport = {
  tables: TableData[]; // tables found in the file
  missing: string[]; // tables not in the file; they are left unchanged
  errors: string[]; // validation problems; import is blocked while any exist
};

/** Reads an uploaded .xlsx file and validates each known tab against its table schema. */
export async function parseWorkbook(file: File): Promise<ParsedImport> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());

  const tables: TableData[] = [];
  const missing: string[] = [];
  const errors: string[] = [];

  for (const def of ALL_TABLES) {
    const ws = wb.getWorksheet(def.tab);
    if (!ws) {
      missing.push(def.tab);
      continue;
    }

    const columnIndex = new Map<string, number>();
    ws.getRow(1).eachCell((cell, colNumber) => {
      columnIndex.set(String(cellValue(cell.value)).trim(), colNumber);
    });
    const absent = def.columns.filter((c) => !columnIndex.has(c));
    if (absent.length) {
      errors.push(`${def.tab}: missing column(s) ${absent.join(', ')}`);
      continue;
    }

    const items: Record<string, unknown>[] = [];
    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const obj = Object.fromEntries(
        def.columns.map((c) => [c, cellValue(row.getCell(columnIndex.get(c)!).value)]),
      );
      if (Object.values(obj).every((v) => v === '')) return;
      const parsed = def.schema.safeParse(obj);
      if (parsed.success) {
        items.push(parsed.data as Record<string, unknown>);
      } else {
        const issue = parsed.error.issues[0];
        errors.push(`${def.tab} row ${rowNumber}: ${issue.path.join('.')} ${issue.message}`);
      }
    });
    tables.push({ def, items });
  }

  return { tables, missing, errors };
}

/** Replaces the data rows of a table (the header row stays). */
export async function replaceTable(token: string, def: TableDef, items: Record<string, unknown>[]) {
  await clearRows(token, def);
  if (items.length) await appendRows(token, def, items);
}

/** Clears the data rows of every table, including the Settings tab, so the app starts empty. */
export async function resetAll(token: string) {
  for (const def of ALL_TABLES) await clearRows(token, def);
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
