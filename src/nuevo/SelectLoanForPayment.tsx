import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Banknote } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { money0, initials, avatarColor, relDayEs, dayMonthEs } from './lib'

// Pantalla propia de "Registrar pago": elige el préstamo y entra a su registro de
// pago. Antes, la acción rápida llevaba a /prestamos y no había pantalla para elegir.
type Balance = { loan_id: string; client_id: string; loan_number: number; status: string }
type Client = { id: string; full_name: string }
type Installment = { loan_id: string; number: number; due_date: string; effective_status: string; total_due: number }

export function SelectLoanForPayment() {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' })

  const balancesQuery = useQuery({
    queryKey: ['nuevo_rp_pick_balances'],
    queryFn: async () => {
      const { data, error } = await supabase.from('loan_balances').select('loan_id, client_id, loan_number, status').eq('status', 'active')
      if (error) throw error
      return data as Balance[]
    }
  })
  const clientsQuery = useQuery({
    queryKey: ['nuevo_rp_pick_clients'],
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('id, full_name').is('deleted_at', null)
      if (error) throw error
      return data as Client[]
    }
  })
  const installmentsQuery = useQuery({
    queryKey: ['nuevo_rp_pick_installments'],
    queryFn: async () => {
      const { data, error } = await supabase.from('installment_details').select('loan_id, number, due_date, effective_status, total_due')
      if (error) throw error
      return data as Installment[]
    }
  })

  const clientById = new Map((clientsQuery.data ?? []).map((c) => [c.id, c]))
  const instByLoan = new Map<string, Installment[]>()
  ;(installmentsQuery.data ?? []).forEach((r) => {
    const arr = instByLoan.get(r.loan_id) ?? []
    arr.push(r)
    instByLoan.set(r.loan_id, arr)
  })

  const rows = (balancesQuery.data ?? [])
    .map((l) => {
      const inst = (instByLoan.get(l.loan_id) ?? []).sort((a, b) => a.number - b.number)
      const next = inst.find((i) => i.effective_status !== 'paid')
      return { ...l, next }
    })
    .filter((r) => r.next)
    .sort((a, b) => b.loan_number - a.loan_number)

  const filtered = rows.filter((r) => {
    if (!needle) return true
    const name = (clientById.get(r.client_id)?.full_name ?? '').toLowerCase()
    const num = String(r.loan_number)
    const code = 'pr-' + num.padStart(4, '0')
    return name.includes(needle) || num.includes(needle) || code.includes(needle)
  })

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[28px] font-bold leading-tight text-[var(--nc-text)]">Registrar pago</h1>
        <p className="text-sm text-[var(--nc-muted)]">Elige el préstamo para registrar su pago.</p>
      </div>

      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por cliente o número de préstamo…" className="w-full rounded-xl bg-[var(--nc-card)] px-4 py-3 text-sm text-[var(--nc-text)] outline-none placeholder:text-[var(--nc-faint)] focus:ring-2 focus:ring-[#2563EB]" />

      {balancesQuery.isLoading && <p className="text-sm text-[var(--nc-muted)]">Cargando…</p>}
      {balancesQuery.error && <p className="text-sm text-red-400">No se pudieron cargar los préstamos.</p>}
      {!balancesQuery.isLoading && !balancesQuery.error && filtered.length === 0 && (
        <div className="rounded-2xl bg-[var(--nc-card)] px-4 py-6 text-center text-sm text-[var(--nc-muted)]">{needle ? 'Sin préstamos con ese criterio.' : 'Sin préstamos activos con cuotas pendientes.'}</div>
      )}

      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        {filtered.map((r) => {
          const c = clientById.get(r.client_id)
          const name = c?.full_name ?? '—'
          const next = r.next!
          const overdue = next.due_date < todayIso
          return (
            <div key={r.loan_id} className="rounded-[22px] bg-[var(--nc-card)] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ backgroundColor: avatarColor(r.client_id) }}>
                  {initials(name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[var(--nc-text)]">{name}</span>
                  <span className="block text-xs text-[var(--nc-muted)]">PR-{String(r.loan_number).padStart(4, '0')}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${overdue ? 'bg-red-400/10 text-red-400' : 'bg-[#60A5FA]/10 text-[#60A5FA]'}`}>
                  {overdue ? `Vencida ${relDayEs(next.due_date)}` : 'Al día'}
                </span>
              </div>
              <p className="mt-3 text-sm text-[var(--nc-muted)]">
                Cuota {next.number} · RD$ {money0(Number(next.total_due))} · vence el {dayMonthEs(next.due_date)}
              </p>
              <Link to={`/registrar-pago/${r.loan_id}`} className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-[#60A5FA] py-2.5 text-center text-sm font-semibold text-[#0B1120]">
                <Banknote size={15} /> Registrar pago
              </Link>
            </div>
          )
        })}
      </div>
    </div>
  )
}
