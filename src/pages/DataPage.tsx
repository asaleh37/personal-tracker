import { useState, type ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { todayIso } from '../lib/finance';
import {
  ALL_TABLES,
  buildWorkbook,
  downloadBlob,
  exportAll,
  parseWorkbook,
  replaceTable,
  resetAll,
  type ParsedImport,
} from '../lib/dataTransfer';

const RESET_PHRASE = 'RESET';

export default function DataPage() {
  const { token } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ fileName: string; parsed: ParsedImport } | null>(null);
  const [resetText, setResetText] = useState('');

  // Runs one action at a time, shows its result, and refreshes all cached sheet data afterwards.
  const run = async (label: string, action: () => Promise<string>) => {
    setBusy(label);
    setError(null);
    setMessage(null);
    try {
      setMessage(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      qc.invalidateQueries();
      setBusy(null);
    }
  };

  const exportData = () =>
    run('export', async () => {
      const blob = await buildWorkbook(await exportAll(token!));
      downloadBlob(blob, `personal-tracker-${todayIso()}.xlsx`);
      return 'Exported all data.';
    });

  const downloadTemplate = () =>
    run('template', async () => {
      const blob = await buildWorkbook(ALL_TABLES.map((def) => ({ def, items: [] })));
      downloadBlob(blob, 'personal-tracker-template.xlsx');
      return 'Template downloaded.';
    });

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setMessage(null);
    try {
      setPreview({ fileName: file.name, parsed: await parseWorkbook(file) });
    } catch {
      setPreview(null);
      setError('Could not read that file. Upload an .xlsx file created from the template.');
    }
  };

  const importFile = () => {
    if (!preview) return;
    const { tables } = preview.parsed;
    const count = tables.reduce((sum, t) => sum + t.items.length, 0);
    const ok = window.confirm(
      `Replace the current data in ${tables.length} tab(s) with ${count} row(s) from ${preview.fileName}? ` +
        'Existing rows in those tabs will be deleted.',
    );
    if (!ok) return;
    run('import', async () => {
      for (const { def, items } of tables) await replaceTable(token!, def, items);
      setPreview(null);
      return `Imported ${count} row(s) into ${tables.length} tab(s).`;
    });
  };

  const resetData = () =>
    run('reset', async () => {
      await resetAll(token!);
      setPreview(null);
      setResetText('');
      return 'All data has been reset. Every table is now empty.';
    });

  const importBlocked = !preview || preview.parsed.errors.length > 0 || preview.parsed.tables.length === 0;

  return (
    <>
      <h1>Import / Export</h1>
      {message && <p className="muted" role="status">{message}</p>}
      {error && <p className="error">{error}</p>}

      <section className="card">
        <h2>Export</h2>
        <p className="muted">Download all current data as one Excel file with a tab per table.</p>
        <button onClick={exportData} disabled={!!busy}>
          {busy === 'export' ? 'Exporting…' : 'Export all data (.xlsx)'}
        </button>
      </section>

      <section className="card">
        <h2>Empty template</h2>
        <p className="muted">
          Download a blank Excel file with the same tabs and column headers. Fill it in and import it below.
        </p>
        <button className="ghost" onClick={downloadTemplate} disabled={!!busy}>
          Download empty template
        </button>
      </section>

      <section className="card">
        <h2>Import</h2>
        <p className="muted">
          Each tab in the file replaces that table's current data. Tabs missing from the file are left unchanged.
          Dates must be YYYY-MM-DD. Nothing is written if any row is invalid.
        </p>
        <input
          type="file"
          accept=".xlsx"
          onChange={onFile}
          disabled={!!busy}
          aria-label="Choose Excel file to import"
        />
        {preview && (
          <div style={{ marginTop: '1rem' }}>
            <p>
              <strong>{preview.fileName}</strong>
            </p>
            <ul>
              {preview.parsed.tables.map(({ def, items }) => (
                <li key={def.tab}>
                  {def.tab}: {items.length} row(s)
                </li>
              ))}
            </ul>
            {preview.parsed.missing.length > 0 && (
              <p className="muted">Not in file (unchanged): {preview.parsed.missing.join(', ')}</p>
            )}
            {preview.parsed.errors.length > 0 && (
              <div className="error">
                <p>Fix these rows and upload again ({preview.parsed.errors.length} problem(s)):</p>
                <ul>
                  {preview.parsed.errors.slice(0, 20).map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
            <button className="danger" onClick={importFile} disabled={!!busy || importBlocked}>
              {busy === 'import' ? 'Importing…' : 'Replace data with this file'}
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Reset all data</h2>
        <p className="muted">
          Deletes every row in every tab, including settings and the active month. Column headers are kept.
          This cannot be undone, so export first if you need a backup.
        </p>
        <label>
          Type {RESET_PHRASE} to confirm
          <input
            value={resetText}
            onChange={(e) => setResetText(e.target.value)}
            aria-label={`Type ${RESET_PHRASE} to confirm reset`}
          />
        </label>
        <button
          className="danger"
          onClick={resetData}
          disabled={!!busy || resetText !== RESET_PHRASE}
          style={{ marginTop: '0.75rem' }}
        >
          {busy === 'reset' ? 'Resetting…' : 'Reset all data'}
        </button>
      </section>
    </>
  );
}
