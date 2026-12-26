import { useMemo, useState, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import { categoriesTable, transactionsTable, type Category } from '../lib/tables';
import type { Row } from '../lib/sheets';
import { money, monthKey, spentByCategory } from '../lib/finance';
import { config } from '../config';

const fmt = (n: number) => money(n, config.currency, config.locale);

export default function CategoriesPage() {
  const categoriesQ = useTable(categoriesTable);
  const txQ = useTable(transactionsTable);
  const [editing, setEditing] = useState<Row<Category> | null>(null);
  const del = useDeleteRow(categoriesTable);

  const spent = useMemo(
    () => spentByCategory(txQ.data?.map((r) => r.data) ?? [], monthKey()),
    [txQ.data],
  );

  if (categoriesQ.isLoading || txQ.isLoading) return <p className="muted">Loading…</p>;
  const error = categoriesQ.error ?? txQ.error;
  if (error) return <p className="error">{error.message}</p>;

  return (
    <>
      <h1>Categories & budgets</h1>

      <section className="card">
        <h2>{editing ? 'Edit category' : 'Add category'}</h2>
        <CategoryForm
          key={editing?.data.id ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          onDone={() => setEditing(null)}
        />
      </section>

      <section className="card">
        <h2>Your categories</h2>
        {categoriesQ.data?.length === 0 && <p className="muted">No categories yet.</p>}
        {categoriesQ.data && categoriesQ.data.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th className="num">Monthly budget</th>
                <th className="num">Spent this month</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {categoriesQ.data.map(({ rowNumber, data: c }) => (
                <tr key={rowNumber}>
                  <td data-label="Name">{c.name}</td>
                  <td data-label="Type">{c.type === 'income' ? 'Income' : 'Expense'}</td>
                                    <td data-label="Monthly budget" className="num">{c.monthlyBudget > 0 ? fmt(c.monthlyBudget) : '—'}</td>
                                    <td data-label="Spent this month" className="num">{c.type === 'expense' ? fmt(spent.get(c.id) ?? 0) : '—'}</td>
                  <td className="actions">
                    <button className="ghost small" onClick={() => setEditing({ rowNumber, data: c })}>Edit</button>
                    <button
                      className="danger small"
                      disabled={del.isPending}
                      onClick={() => {
                        if (confirm(`Delete category "${c.name}"?`)) del.mutate(rowNumber);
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
      </section>
    </>
  );
}

function CategoryForm({
  initial,
  rowNumber,
  onDone,
}: {
  initial?: Category;
  rowNumber?: number;
  onDone: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<Category['type']>(initial?.type ?? 'expense');
  const [budget, setBudget] = useState(initial?.monthlyBudget ? String(initial.monthlyBudget) : '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(categoriesTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormError('Name is required.');
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: {
          id: initial?.id ?? crypto.randomUUID(),
          name: name.trim(),
          type,
          monthlyBudget: Number(budget) || 0,
        },
      },
      { onSuccess: () => { if (!initial) { setName(''); setBudget(''); } onDone(); } },
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value as Category['type'])}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </label>
      <label>
        Monthly budget (optional)
        <input type="number" min="0" step="0.01" value={budget} onChange={(e) => setBudget(e.target.value)} />
      </label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
