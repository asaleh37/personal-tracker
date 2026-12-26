import { useState, type FormEvent } from 'react';
import { useDeleteRow, useSaveRow, useTable } from '../lib/hooks';
import { familyMembersTable, type FamilyMember } from '../lib/tables';
import type { Row } from '../lib/sheets';

export default function FamilyMembersPage() {
  const membersQ = useTable(familyMembersTable);
  const [editing, setEditing] = useState<Row<FamilyMember> | null>(null);
  const del = useDeleteRow(familyMembersTable);

  if (membersQ.isLoading) return <p className="muted">Loading…</p>;
  if (membersQ.error) return <p className="error">{membersQ.error.message}</p>;

  const rows = membersQ.data ?? [];

  return (
    <>
      <h1>Family members</h1>
      <p className="muted">People who can own gold holdings.</p>

      <section className="card">
        <h2>{editing ? 'Edit member' : 'Add member'}</h2>
        <MemberForm
          key={editing?.data.id ?? 'new'}
          initial={editing?.data}
          rowNumber={editing?.rowNumber}
          onDone={() => setEditing(null)}
        />
      </section>

      <section className="card">
        <h2>Members</h2>
        {rows.length === 0 && <p className="muted">No family members yet.</p>}
        {rows.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.rowNumber}>
                  <td data-label="Name">{row.data.name}</td>
                                    <td data-label="Note" className="muted">{row.data.note}</td>
                  <td className="actions">
                    <button className="ghost small" onClick={() => setEditing(row)}>Edit</button>
                    <button
                      className="danger small"
                      disabled={del.isPending}
                      onClick={() => {
                        if (confirm(`Delete ${row.data.name}? Their gold holdings will show as unassigned.`)) {
                          del.mutate(row.rowNumber);
                        }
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

function MemberForm({
  initial,
  rowNumber,
  onDone,
}: {
  initial?: FamilyMember;
  rowNumber?: number;
  onDone: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSaveRow(familyMembersTable);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormError('Name is required.');
    setFormError(null);
    save.mutate(
      {
        rowNumber,
        data: { id: initial?.id ?? crypto.randomUUID(), name: name.trim(), note },
      },
      {
        onSuccess: () => {
          if (!initial) {
            setName('');
            setNote('');
          }
          onDone();
        },
      },
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <label>Note (optional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Relation, e.g. mother" /></label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={save.isPending}>{initial ? 'Save' : 'Add'}</button>
        {initial && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
      {(formError || save.error) && <p className="error" style={{ gridColumn: '1 / -1' }}>{formError ?? save.error?.message}</p>}
    </form>
  );
}
