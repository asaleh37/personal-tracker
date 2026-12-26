import { z } from 'zod';
import type { TableDef } from './sheets';
import { listRows, appendRows, updateRow, deleteRow } from './sheets';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';

export function useTable<S extends z.ZodType>(def: TableDef<S>) {
  const { token } = useAuth();
  return useQuery({
    queryKey: [def.tab],
    queryFn: () => listRows(token!, def),
    enabled: !!token,
  });
}

export function useSaveRow(def: TableDef) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { rowNumber?: number; data: Record<string, unknown> }) =>
      args.rowNumber
        ? updateRow(token!, def, args.rowNumber, args.data)
        : appendRows(token!, def, [args.data]),
    onSuccess: () => qc.invalidateQueries({ queryKey: [def.tab] }),
  });
}

export function useDeleteRow(def: TableDef) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rowNumber: number) => deleteRow(token!, def, rowNumber),
    onSuccess: () => qc.invalidateQueries({ queryKey: [def.tab] }),
  });
}

export function useAppendRows(def: TableDef) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: Record<string, unknown>[]) => appendRows(token!, def, items),
    onSuccess: () => qc.invalidateQueries({ queryKey: [def.tab] }),
  });
}
