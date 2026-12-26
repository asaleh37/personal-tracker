import { useMemo, useState, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import { todosTable, type Todo } from '../lib/tables';
import type { Row } from '../lib/sheets';
import { todayIso } from '../lib/finance';

type Group = { label: string; items: Row<Todo>[] };

// Whole days from today to the due date (negative = overdue).
function daysUntil(dueDate: string): number {
  const [y, m, d] = dueDate.split('-').map(Number);
  const [ty, tm, td] = todayIso().split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

function DueLabel({ dueDate }: { dueDate: string }) {
  const days = daysUntil(dueDate);
  if (days < 0) {
    return <span className="todo-badge overdue"> · {-days} {-days === 1 ? 'day' : 'days'} overdue</span>;
  }
  if (days === 0) return <span className="todo-badge today"> · due today</span>;
  return <span className="todo-badge"> · {days} {days === 1 ? 'day' : 'days'} left</span>;
}

export default function TodosPage() {
  const todosQ = useTable(todosTable);
  const [editing, setEditing] = useState<Row<Todo> | null>(null);
  const save = useSaveRow(todosTable);
  const del = useDeleteRow(todosTable);

  const groups = useMemo(() => groupTodos(todosQ.data ?? []), [todosQ.data]);

  if (todosQ.isLoading) return <p className="muted">Loading…</p>;
  if (todosQ.error) return <p className="error">{todosQ.error.message}</p>;

  const toggle = ({ rowNumber, data: t }: Row<Todo>) =>
    save.mutate({ rowNumber, data: { ...t, done: t.done ? 'FALSE' : 'TRUE' } });

  return (
    <>
      <h1>To-do</h1>

      <section className="card">
        <h2>{editing ? 'Edit to-do' : 'Add to-do'}</h2>
        <TodoForm
          key={editing?.data.id ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          onDone={() => setEditing(null)}
        />
      </section>

      {(todosQ.data?.length ?? 0) === 0 && <p className="muted">No to-dos yet.</p>}

      {groups.map((group) =>
        group.items.length === 0 ? null : (
          <section className="card" key={group.label}>
            <h2>{group.label} <span className="muted">({group.items.length})</span></h2>
            <ul className="todo-list">
              {group.items.map((row) => (
                <li key={row.rowNumber} className={`todo-item${row.data.done ? ' done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={row.data.done}
                    disabled={save.isPending}
                    onChange={() => toggle(row)}
                    aria-label={`Mark "${row.data.title}" as ${row.data.done ? 'not done' : 'done'}`}
                  />
                  <div className="todo-text">
                    <span className="todo-title">{row.data.title}</span>
                    {row.data.dueDate && (
                      <span className="muted todo-due">
                        Due {row.data.dueDate}
                        {!row.data.done && <DueLabel dueDate={row.data.dueDate} />}
                      </span>
                    )}
                    {row.data.note && <span className="muted">{row.data.note}</span>}
                  </div>
                  <div className="actions">
                    <button className="ghost small" onClick={() => setEditing(row)}>Edit</button>
                    <button
                      className="danger small"
                      disabled={del.isPending}
                      onClick={() => {
                        if (confirm(`Delete to-do "${row.data.title}"?`)) del.mutate(row.rowNumber);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </>
  );
}

/** Two groups: Pending (open items, earliest due date first) and Completed (most recently due first). */
function groupTodos(rows: Row<Todo>[]): Group[] {
  const byDue = (a: Row<Todo>, b: Row<Todo>) => {
    if (!a.data.dueDate) return b.data.dueDate ? 1 : 0;
    if (!b.data.dueDate) return -1;
    return a.data.dueDate.localeCompare(b.data.dueDate);
  };
  return [
    { label: 'Pending', items: rows.filter((r) => !r.data.done).sort(byDue) },
    { label: 'Completed', items: rows.filter((r) => r.data.done).sort((a, b) => byDue(b, a)) },
  ];
}

function TodoForm({
  initial,
  rowNumber,
  onDone,
}: {
  initial?: Todo;
  rowNumber?: number;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(todosTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setFormError('Title is required.');
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: {
          id: initial?.id ?? crypto.randomUUID(),
          title: title.trim(),
          dueDate,
          done: initial?.done ? 'TRUE' : 'FALSE',
          note,
        },
      },
      {
        onSuccess: () => {
          if (!initial) {
            setTitle('');
            setDueDate('');
            setNote('');
          }
          onDone();
        },
      },
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
      <label>Due date (optional)<input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label>
      <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
