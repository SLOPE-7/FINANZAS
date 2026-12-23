import { supabase } from './supabase.js'
import { ensureCategory } from './categories.js'
import { addDaysISO, addMonthsISO, parseAmount, todayISO } from './format.js'

// Cuchumbos (ahorro rotativo). Cada turno se aporta `amount` y un número
// distinto recibe la bolsa. En mi turno no aporto: recibo.
// - Aportes: pagos programados normales (gasto al pagarlos).
// - Mi turno: un ingreso.
// Nunca se crea una cuenta de deuda.

export const FREQUENCIES = [
  { value: 'semanal',   label: 'Cada semana' },
  { value: 'quincenal', label: 'Cada 15 días' },
  { value: 'mensual',   label: 'Cada mes' }
]

const CATEGORIA = { name: 'Cuchumbo', emoji: '🫙', color: '#1baf7a' }

// Misma regla que circle_turn_date() en la base de datos.
export function turnDate({ start_date, frequency }, turno) {
  if (frequency === 'mensual') return addMonthsISO(start_date, turno - 1)
  return addDaysISO(start_date, (frequency === 'quincenal' ? 15 : 7) * (turno - 1))
}

// Lo que recibo en mi turno: el aporte de todos menos el mío.
export function pot({ members, amount }) {
  return Math.round((Number(members) - 1) * Number(amount) * 100) / 100
}

export function validateCircle(v) {
  const members = Number(v.members)
  const myNumber = Number(v.my_number)
  if (!v.name.trim()) return 'Ponle un nombre al cuchumbo'
  if (!Number.isInteger(members) || members < 2 || members > 200) return 'La cantidad de personas debe estar entre 2 y 200'
  if (!(parseAmount(v.amount) > 0)) return 'El valor por número tiene que ser mayor que cero'
  if (!Number.isInteger(myNumber) || myNumber < 1 || myNumber > members) return `Tu número debe estar entre 1 y ${members}`
  if (!v.start_date) return 'Elige la fecha del primer turno'
  return ''
}

// Lista los cuchumbos con sus aportes. Devuelve null si la base de datos
// todavía no tiene la tabla (falta la migración).
export async function listCircles() {
  const { data, error } = await supabase
    .from('savings_circles').select('*').order('created_at')
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code)) return null
    throw error
  }
  if (!data?.length) return []

  const { data: pagos, error: e2 } = await supabase
    .from('scheduled_payments').select('*')
    .in('circle_id', data.map(c => c.id))
    .order('circle_turn')
  if (e2) throw e2
  return data.map(c => summarize(c, (pagos ?? []).filter(p => p.circle_id === c.id)))
}

export function summarize(c, pagos) {
  const pagados = pagos.filter(p => p.status === 'pagado')
  return {
    ...c,
    pagos,
    pagados: pagados.length,
    aportado: pagados.reduce((s, p) => s + Number(p.amount), 0),
    siguiente: pagos.find(p => p.status === 'pendiente') ?? null,
    miFecha: turnDate(c, c.my_number),
    recibo: pot(c),
    recibido: !!c.received_transaction_id
  }
}

export async function createCircle(v) {
  const msg = validateCircle(v)
  if (msg) throw new Error(msg)
  const cat = await ensureCategory({ ...CATEGORIA, kind: 'egreso' })
  const { error } = await supabase.rpc('create_savings_circle', {
    p_name: v.name.trim(),
    p_members: Number(v.members),
    p_amount: parseAmount(v.amount),
    p_my_number: Number(v.my_number),
    p_start: v.start_date,
    p_frequency: v.frequency,
    p_account_id: v.account_id || null,
    p_category_id: cat.id
  })
  if (error) throw error
}

// Registra lo recibido en mi turno como ingreso.
export async function receiveTurn({ circleId, accountId, amount, date = todayISO() }) {
  const monto = parseAmount(amount)
  if (!accountId) throw new Error('Elige la cuenta donde recibiste el dinero')
  if (!(monto > 0)) throw new Error('El monto tiene que ser un número mayor que cero')
  const cat = await ensureCategory({ ...CATEGORIA, kind: 'ingreso' })
  const { error } = await supabase.rpc('receive_savings_circle', {
    p_circle_id: circleId, p_account_id: accountId, p_category_id: cat.id,
    p_amount: monto, p_received_on: date
  })
  if (error) throw error
}

export async function deleteCircle(id) {
  const { error } = await supabase.rpc('delete_savings_circle', { p_circle_id: id })
  if (error) throw error
}

// En la lista de Pagos solo se muestra lo cercano de cada cuchumbo: lo
// vencido, lo de los próximos 7 días y, si no hay nada, el siguiente
// aporte. Sin esto, 24 filas taparían los demás pagos.
export function collapseCircles(pendientes, hoy = todayISO()) {
  const limite = addDaysISO(hoy, 7)
  const vistos = new Set()
  return pendientes.filter(p => {
    if (!p.circle_id) return true
    const primero = !vistos.has(p.circle_id)
    vistos.add(p.circle_id)
    return primero || p.due_date <= limite
  })
}
