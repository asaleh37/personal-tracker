// Dev-only: checks that the Google Sheet tabs and headers match src/lib/tables.ts.
// Read-only by default. With --apply it creates missing tabs and writes their header row (never touches existing data).
// Usage: node scripts/sheet-structure.mjs [--apply]
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Must match the column lists in src/lib/tables.ts.
const EXPECTED = {
  Accounts: ['id', 'name', 'type', 'openingBalance', 'goal', 'currency'],
  Categories: ['id', 'name', 'type', 'monthlyBudget'],
  Transactions: ['id', 'date', 'type', 'amount', 'accountId', 'categoryId', 'note', 'month', 'toAccountId', 'recurringId', 'currency', 'rate', 'toAmount'],
  Recurring: ['id', 'name', 'type', 'amount', 'accountId', 'categoryId', 'note', 'dayOfMonth'],
  Rates: ['currency', 'rateToEGP'],
  Settings: ['key', 'value'],
  Todos: ['id', 'title', 'dueDate', 'done', 'note'],
  GoldPrices: ['karat', 'pricePerGram'],
  FamilyMembers: ['id', 'name', 'note'],
  GoldHoldings: ['id', 'karat', 'weightGrams', 'purchasePricePerGram', 'ownerId', 'note'],
};

function readEnv() {
  const env = {};
  for (const line of readFileSync(join(root, '.env.local'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
  return env;
}

async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Token error: ${JSON.stringify(json)}`);
  return json.access_token;
}

async function api(token, path, init = {}) {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Sheets API ${res.status}: ${JSON.stringify(json.error ?? json)}`);
  return json;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const key = JSON.parse(readFileSync(join(root, '.secrets', 'sheets-service-account.json'), 'utf8'));
  const sheetId = readEnv().VITE_SPREADSHEET_ID;
  if (!sheetId) throw new Error('VITE_SPREADSHEET_ID missing in .env.local');
  const token = await accessToken(key);

  const meta = await api(token, `${sheetId}?fields=sheets.properties(sheetId,title)`);
  const tabs = new Map(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  console.log(`Spreadsheet has ${tabs.size} tab(s): ${[...tabs.keys()].join(', ')}`);

  if (apply) {
    // --apply only creates missing tabs and writes their header row. Existing tabs are never changed.
    const missing = Object.keys(EXPECTED).filter((t) => !tabs.has(t));
    if (missing.length) {
      await api(token, `${sheetId}:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
      });
      await api(token, `${sheetId}/values:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: missing.map((t) => ({ range: `'${t}'!A1`, values: [EXPECTED[t]] })),
        }),
      });
      for (const t of missing) console.log(`CREATED tab: ${t} (headers written)`);
      missing.forEach((t) => tabs.set(t, true));
    } else {
      console.log('No missing tabs to create.');
    }
  }

  const ranges = Object.keys(EXPECTED).filter((t) => tabs.has(t)).map((t) => `'${t}'!1:1`);
  const headerRes = ranges.length
    ? await api(token, `${sheetId}/values:batchGet?${ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&')}`)
    : { valueRanges: [] };
  const headers = {};
  for (const vr of headerRes.valueRanges) {
    headers[vr.range.split('!')[0].replace(/'/g, '')] = vr.values?.[0] ?? [];
  }

  let problems = 0;
  for (const [tab, cols] of Object.entries(EXPECTED)) {
    if (!tabs.has(tab)) {
      console.log(`MISSING tab: ${tab}`);
      problems++;
      continue;
    }
    const actual = headers[tab] ?? [];
    const same = actual.length === cols.length && cols.every((c, i) => actual[i] === c);
    if (same) console.log(`OK      ${tab}`);
    else {
      console.log(`DIFFERS ${tab}\n  expected: ${cols.join(', ')}\n  actual:   ${actual.join(', ') || '(empty)'}`);
      problems++;
    }
  }
  console.log(problems ? `${problems} issue(s) found.` : 'Structure matches the app.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
