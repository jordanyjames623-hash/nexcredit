import { useQuery } from '@tanstack/react-query'
import { Check, X as XIcon, MessageCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Modal } from '@/components/ui/Modal'
import { upgradeWhatsappLink, PLAN_NAME_ES } from '@/components/UpgradeToProModal'
import { useAuth } from '@/contexts/AuthContext'

type Plan = 'basic' | 'pro' | 'business'
const PLANS: Exclude<Plan, 'business'>[] = ['basic', 'pro']
const PLAN_LABEL: Record<Exclude<Plan, 'business'>, string> = { basic: 'Básico', pro: 'Pro' }
type PlanLimitRow = {
  plan: Plan; price_label: string
  max_clients: number | null; max_loans: number | null; max_collaborators: number | null
  one_loan_per_client: boolean
}
const countOrUnlimited = (n: number | null) => n === null ? 'Ilimitados' : `Hasta ${n}`

// Un ejemplo concreto de qué significa cada función en la práctica — no solo el nombre. El orden es
// el mismo en que aparecen en el panel de administración, para que ambos se lean igual.
const FEATURE_INFO: Record<string, { label: string; example: string }> = {
  cobranza: { label: 'Cobranza', example: 'Ej.: lista diaria de quién está atrasado o por cobrar hoy, lista para que tu cobrador la trabaje.' },
  rutas: { label: 'Rutas', example: 'Ej.: organiza a tus cobradores por zona, con mapa y la lista de clientes de cada uno.' },
  ruteo: { label: 'Ruteo', example: 'Ej.: cobra por rutas con el panel de ruteo, con la lista de clientes de cada ruta.' },
  calendario: { label: 'Calendario de cobros', example: 'Ej.: ve en un calendario todas las cuotas que vencen esta semana.' },
  colaboradores: { label: 'Colaboradores', example: 'Ej.: dale acceso a un cobrador con su propio usuario, sin compartir el tuyo.' },
  gastos: { label: 'Gastos', example: 'Ej.: registra la gasolina o la papelería del mes junto a tus ingresos.' },
  renovaciones: { label: 'Renovaciones', example: 'Ej.: un cliente que ya pagó pide un préstamo nuevo — lo renuevas sin crear todo de cero.' },
  comisiones: { label: 'Comisiones', example: 'Ej.: calcula cuánto le toca a cada cobrador según lo que cobró en el mes.' },
  solicitudes: { label: 'Solicitudes', example: 'Ej.: un cliente nuevo pasa por revisión y aprobación antes de desembolsarle.' },
  garantias: { label: 'Garantías', example: 'Ej.: guarda la foto y los datos de la garantía de un préstamo (un celular, una moto).' },
  actividad: { label: 'Registro de actividad', example: 'Ej.: ver quién anuló un pago o cambió una tasa, y cuándo.' },
  reportes_completos: { label: 'Reportes completos', example: 'Ej.: todas las pestañas de Reportes y exportar a PDF (Básico solo ve el financiero).' },
  sucursales: { label: 'Sucursales', example: 'Ej.: compara el desempeño de dos o más sucursales por separado.' },
  api_publica: { label: 'API pública', example: 'Ej.: conecta NEXCREDIT con otra herramienta tuya usando una llave de acceso.' }
}
const FEATURE_ORDER = Object.keys(FEATURE_INFO)

export function PlanComparisonModal({ onClose }: { onClose: () => void }) {
  const { business, session } = useAuth()
  const { data, isLoading } = useQuery({
    queryKey: ['plan_features_public'],
    queryFn: async () => {
      const { data, error } = await supabase.from('plan_features').select('plan, feature_key, enabled')
      if (error) throw error
      return data as { plan: Plan; feature_key: string; enabled: boolean }[]
    }
  })
  const { data: limits, isLoading: limitsLoading } = useQuery({
    queryKey: ['plan_limits_public'],
    queryFn: async () => {
      const { data, error } = await supabase.from('plan_limits').select('*')
      if (error) throw error
      return data as PlanLimitRow[]
    }
  })

  const has = (plan: Plan, key: string) => data?.find((r) => r.plan === plan && r.feature_key === key)?.enabled
  const limitOf = (plan: Plan) => limits?.find((l) => l.plan === plan)
  const LIMITS = [
    { label: 'Clientes', get: (p: Plan) => countOrUnlimited(limitOf(p)?.max_clients ?? null) },
    { label: 'Préstamos', get: (p: Plan) => countOrUnlimited(limitOf(p)?.max_loans ?? null) },
    { label: 'Préstamos activos por cliente', get: (p: Plan) => limitOf(p)?.one_loan_per_client ? '1 a la vez' : 'Sin límite' },
    { label: 'Colaboradores', get: (p: Plan) => countOrUnlimited(limitOf(p)?.max_collaborators ?? null) }
  ]

  // La matriz que se muestra se deriva de los planes a la venta y de FEATURE_INFO,
  // para no listar funciones que ningún plan en venta tiene.
  const featureKeys = FEATURE_ORDER.filter((k) => PLANS.some((p) => has(p, k)))

  if (isLoading || limitsLoading) return <Modal onClose={onClose} title="Comparar planes"><p className="text-sm text-slate-500">Cargando planes…</p></Modal>

  return (
    <Modal onClose={onClose} title="Comparar planes" wide>
      <div className="max-h-[80vh] overflow-y-auto pr-1">
        <p className="text-sm text-slate-600 mb-4">Precios y funciones según tu plan actual y lo que ofrece cada plan.</p>
        {/* Tarjetas superiores */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          {PLANS.map((p) => {
            const isCurrent = business?.plan === p
            const limit = limitOf(p)
            return (
              <div key={p} className={`rounded-2xl border p-4 ${isCurrent ? 'border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50/50' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{PLAN_LABEL[p]}</h3>
                  {isCurrent && <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">Tu plan</span>}
                </div>
                <p className="text-2xl font-bold mt-2">{limit?.price_label ?? '—'}</p>
                <p className="text-xs text-slate-500">por mes</p>
              </div>
            )
          })}
        </div>
        {/* Matriz de límites */}
        <h3 className="font-semibold text-sm mb-2">Límites</h3>
        <table className="w-full text-sm mb-5">
          <colgroup><col style={{ width: '46%' }} /><col style={{ width: '27%' }} /><col style={{ width: '27%' }} /></colgroup>
          <thead><tr className="text-left text-slate-500"><th className="py-1.5 pr-2 font-medium"></th>{PLANS.map((p) => <th key={p} className="py-1.5 pr-2 font-medium">{PLAN_LABEL[p]}</th>)}</tr></thead>
          <tbody>
            {LIMITS.map((l) => (
              <tr key={l.label} className="border-t border-slate-100">
                <td className="py-1.5 pr-2 text-slate-600">{l.label}</td>
                {PLANS.map((p) => <td key={p} className="py-1.5 pr-2 font-medium">{l.get(p)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {/* Matriz de funciones */}
        <h3 className="font-semibold text-sm mb-2">Funciones</h3>
        <table className="w-full text-sm">
          <colgroup><col style={{ width: '46%' }} /><col style={{ width: '27%' }} /><col style={{ width: '27%' }} /></colgroup>
          <thead><tr className="text-left text-slate-500"><th className="py-1.5 pr-2 font-medium"></th>{PLANS.map((p) => <th key={p} className="py-1.5 pr-2 font-medium">{PLAN_LABEL[p]}</th>)}</tr></thead>
          <tbody>
            {featureKeys.map((k) => {
              const info = FEATURE_INFO[k]
              if (!info) return null
              return (
                <tr key={k} className="border-t border-slate-100">
                  <td className="py-2 pr-2 align-top">
                    <div className="font-medium text-slate-800">{info.label}</div>
                    <div className="text-xs text-slate-500">{info.example}</div>
                  </td>
                  {PLANS.map((p) => (
                    <td key={p} className="py-2 pr-2 align-top">
                      {has(p, k) ? <span className="inline-flex items-center gap-1 text-emerald-700 font-medium"><Check className="w-4 h-4" /> Sí</span> : <span className="inline-flex items-center gap-1 text-slate-400"><XIcon className="w-4 h-4" /> No</span>}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="flex flex-col sm:flex-row gap-2 mt-6">
          <a href={upgradeWhatsappLink('pro')} target="_blank" rel="noreferrer" className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
            <MessageCircle className="w-4 h-4" /> Pasar a Pro
          </a>
          <button onClick={onClose} className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cerrar</button>
        </div>
        <p className="text-xs text-slate-400 mt-3">Tu plan actual: {business ? PLAN_NAME_ES[business.plan] : '—'}</p>
      </div>
    </Modal>
  )
}
