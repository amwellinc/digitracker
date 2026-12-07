import { supabase } from '@/lib/supabase'
import type { BaseAmount } from './payrollShared'

// Base (accounting) currency amounts are Admin-only. The table's RLS returns
// nothing to anyone else, but callers should still only call these for
// Admins/Super-Admins so non-Admin screens never even request them.

interface BaseRow {
  entry_id: string
  base_currency: string
  base_amount: number | string
  // Many-to-one embed: PostgREST returns an object, though the generated types say array.
  entry?: { payroll_run_id: string | null } | { payroll_run_id: string | null }[] | null
}

function toBase(row: BaseRow): BaseAmount {
  return { base_currency: row.base_currency, base_amount: Number(row.base_amount) }
}

/** Base amounts keyed by payroll entry id. */
export async function fetchEntryBaseAmounts(entryIds: string[]): Promise<Record<string, BaseAmount>> {
  if (entryIds.length === 0) return {}
  const { data, error } = await supabase
    .from('payroll_entry_base_amounts')
    .select('entry_id, base_currency, base_amount')
    .in('entry_id', entryIds)
  if (error) throw new Error(`Could not load base currency amounts: ${error.message}`)
  return Object.fromEntries(((data ?? []) as BaseRow[]).map(r => [r.entry_id, toBase(r)]))
}

/** Base amounts keyed by payroll run id, via the payment entry created when the run was marked paid. */
export async function fetchRunBaseAmounts(runIds: string[]): Promise<Record<string, BaseAmount>> {
  if (runIds.length === 0) return {}
  const { data, error } = await supabase
    .from('payroll_entry_base_amounts')
    .select('entry_id, base_currency, base_amount, entry:payroll_entries!inner(payroll_run_id)')
    .in('entry.payroll_run_id', runIds)
  if (error) throw new Error(`Could not load base currency amounts: ${error.message}`)
  const byRun: Record<string, BaseAmount> = {}
  for (const row of (data ?? []) as unknown as BaseRow[]) {
    const entry = Array.isArray(row.entry) ? row.entry[0] : row.entry
    const runId = entry?.payroll_run_id
    if (runId) byRun[runId] = toBase(row)
  }
  return byRun
}
