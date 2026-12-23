import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { money, shortDate, longDate, todayISO, parseAmount, daysUntil } from '../lib/format.js'
import { listAccounts, esDeuda, esLiquida } from '../lib/accounts.js'
import {
  FREQUENCIES, listCircles, createCircle, receiveTurn, deleteCircle,
  validateCircle, turnDate, pot
} from '../lib/circles.js'
import { PayDialog } from './Payments.jsx'
import Icon from '../components/Icon.jsx'
import { useToast } from '../components/Toast.jsx'

export default function Circles() {
  const toast = useToast()
  const [circles, setCircles] = useState([])
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // vista: null | { tipo: 'nuevo' } | { tipo: 'pagar', pago } | { tipo: 'recibir', circle }
  const [vista, setVista] = useState(null)

  async function load() {
    setError('')
    try {
      const [c, a] = await Promise.all([listCircles(), listAccounts()])
      setCircles(c); setAccounts(a)
    } catch (e) { setError(e.message) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const cerrar = () => setVista(null)
  const listo = (msg) => { setVista(null); load(); toast(msg) }

  if (vista?.tipo === 'nuevo') {
    return <CircleForm accounts={accounts} onCancel={cerrar} onDone={() => listo('Cuchumbo creado')} />
  }
  if (vista?.tipo === 'pagar') {
    return <PayDialog payment={vista.pago} accounts={accounts} onCancel={cerrar} onDone={() => listo('Aporte registrado')} />
  }
  if (vista?.tipo === 'recibir') {
    return <ReceiveForm circle={vista.circle} accounts={accounts} onCancel={cerrar} onDone={() => listo('Ingreso registrado')} />
  }

  return (
    <div className="page stack">
      <Link to="/mas" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>‹ Más</Link>

      {error && <div className="error">{error}</div>}

      {loading ? (
        <div className="empty">Cargando…</div>
      ) : circles === null ? (
        <div className="notice small">
          Para usar cuchumbos falta ejecutar una vez en Supabase el archivo{' '}
          <b>supabase/migrations/20261223_cuchumbos.sql</b>.
        </div>
      ) : (
        <>
          <button className="btn btn-primary btn-block" onClick={() => setVista({ tipo: 'nuevo' })}>
            <Icon name="plus" size={18} /> Nuevo cuchumbo
          </button>
          {circles.length === 0 && !error && (
            <div className="list">
              <div className="empty">
                Anota tu cuchumbo y la app programa los aportes de cada turno.<br />
                El día que te toque, registras lo que recibes como ingreso.
              </div>
            </div>
          )}
          {circles.map(c => (
            <CircleCard
              key={c.id} circle={c}
              onPay={(pago) => setVista({ tipo: 'pagar', pago })}
              onReceive={() => setVista({ tipo: 'recibir', circle: c })}
              onDelete={async () => {
                if (!confirm(`¿Borrar "${c.name}"? Se quitan los aportes pendientes. Lo ya pagado o recibido se queda en Movimientos.`)) return
                try { await deleteCircle(c.id); load(); toast('Cuchumbo borrado') }
                catch (e) { setError(e.message) }
              }}
            />
          ))}
        </>
      )}
    </div>
  )
}

function CircleCard({ circle: c, onPay, onReceive, onDelete }) {
  const [verTurnos, setVerTurnos] = useState(false)
  const total = c.members - 1
  const dias = daysUntil(c.miFecha)
  const porTurno = new Map(c.pagos.map(p => [p.circle_turn, p]))

  return (
    <div className="stack">
      <div className="card-hero">
        <div className="between">
          <div style={{ fontWeight: 650, fontSize: 17 }}>🫙 {c.name}</div>
          <span className="badge">Nº {c.my_number} de {c.members}</span>
        </div>

        <div className="figure-label" style={{ marginTop: 16 }}>{c.recibido ? 'Ya recibiste tu turno' : 'Te toca recibir'}</div>
        <div className="figure-xl num pos">{money(c.recibo)}</div>
        {!c.recibido && (
          <div className={'small ' + (dias <= 0 ? 'pos' : 'muted')} style={{ marginTop: 4 }}>
            {longDate(c.miFecha)}
            {dias > 1 ? ` · faltan ${dias} días` : dias === 1 ? ' · es mañana' : dias === 0 ? ' · ¡es hoy!' : ''}
          </div>
        )}

        <div className="divider">
          <div className="between small">
            <span className="muted">Aportes pagados</span>
            <span className="num">{c.pagados} de {total} · {money(c.aportado)}</span>
          </div>
          <div className="progress" style={{ marginTop: 8 }}>
            <div style={{ width: `${(c.pagados / total) * 100}%`, background: 'var(--accent)' }} />
          </div>
        </div>
      </div>

      {!c.recibido && (
        <button className={'btn btn-block' + (dias <= 0 ? ' btn-primary btn-lg' : '')} onClick={onReceive}>
          Ya recibí mi turno
        </button>
      )}

      {c.siguiente && (
        <div className="list">
          <div className="list-item" style={{ cursor: 'default' }}>
            <span className="avatar">🫙</span>
            <span className="grow">
              <span className="line-1">Aporte Nº {c.siguiente.circle_turn}</span>
              <span className={'line-2 ' + (daysUntil(c.siguiente.due_date) < 0 ? 'neg' : '')}>
                {shortDate(c.siguiente.due_date)}{daysUntil(c.siguiente.due_date) < 0 ? ' · atrasado' : ''}
              </span>
            </span>
            <span className="figure-md num">{money(c.siguiente.amount)}</span>
            <button className="btn btn-sm" onClick={() => onPay(c.siguiente)}>Pagar</button>
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 8 }}>
        <button className="btn btn-ghost grow" onClick={() => setVerTurnos(v => !v)}>
          {verTurnos ? 'Ocultar turnos' : 'Ver todos los turnos'}
        </button>
        <button className="btn btn-ghost neg" onClick={onDelete}>Borrar</button>
      </div>

      {verTurnos && (
        <div className="list">
          {Array.from({ length: c.members }, (_, i) => i + 1).map(n => {
            const p = porTurno.get(n)
            const mio = n === c.my_number
            const estado = mio ? (c.recibido ? 'recibido' : 'recibes')
              : p?.status === 'pagado' ? 'pagado'
              : p?.status === 'omitido' ? 'omitido'
              : p ? 'pendiente' : 'borrado'
            return (
              <div key={n} className="list-item" style={{ cursor: 'default' }}>
                <span className="avatar num" style={{ fontSize: 14, fontWeight: 650 }}>{n}</span>
                <span className="grow">
                  <span className="line-1">{mio ? 'Tu turno' : shortDate(p?.due_date ?? turnDate(c, n))}</span>
                  <span className="line-2">{mio ? `${shortDate(c.miFecha)} · ${estado}` : estado}</span>
                </span>
                <span className={'figure-md num ' + (mio ? 'pos' : estado === 'pendiente' ? '' : 'faint')}>
                  {mio ? `+${money(c.recibo)}` : money(p?.amount ?? c.amount)}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Encabezado({ titulo, onCancel }) {
  return (
    <div className="between">
      <button className="btn btn-ghost btn-sm" onClick={onCancel}>
        <Icon name="back" size={18} /> Cancelar
      </button>
      <span className="figure-label">{titulo}</span>
    </div>
  )
}

function CircleForm({ accounts, onDone, onCancel }) {
  const [v, setV] = useState({
    name: 'Cuchumbo', members: '', amount: '', my_number: '',
    start_date: todayISO(), frequency: 'semanal', account_id: ''
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setV(p => ({ ...p, [k]: e.target.value }))

  const datos = { ...v, members: Number(v.members), amount: parseAmount(v.amount) }
  const completo = !validateCircle(v)

  async function save() {
    const msg = validateCircle(v)
    if (msg) { setError(msg); return }
    setBusy(true); setError('')
    try { await createCircle(v); onDone() }
    catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <div className="page stack">
      <Encabezado titulo="Nuevo cuchumbo" onCancel={onCancel} />

      <div className="card stack">
        <div>
          <label htmlFor="cn">Nombre</label>
          <input id="cn" value={v.name} maxLength={60} onChange={set('name')} />
        </div>
        <div className="row" style={{ gap: 12 }}>
          <div className="grow">
            <label htmlFor="cm">Personas</label>
            <input id="cm" type="text" inputMode="numeric" placeholder="25" value={v.members} onChange={set('members')} />
          </div>
          <div className="grow">
            <label htmlFor="cy">Mi número</label>
            <input id="cy" type="text" inputMode="numeric" placeholder="4" value={v.my_number} onChange={set('my_number')} />
          </div>
        </div>
        <div>
          <label htmlFor="ca">Valor por número</label>
          <input id="ca" type="text" inputMode="decimal" className="input-amount" placeholder="1000"
                 autoComplete="off" value={v.amount} onChange={set('amount')} />
        </div>
      </div>

      <div className="card stack">
        <div>
          <label htmlFor="cs">Fecha del turno número 1</label>
          <input id="cs" type="date" value={v.start_date} onChange={set('start_date')} />
        </div>
        <div>
          <label>Se entrega</label>
          <div className="chips wrap">
            {FREQUENCIES.map(f => (
              <button key={f.value} type="button" className={'chip' + (v.frequency === f.value ? ' on' : '')}
                      onClick={() => setV(p => ({ ...p, frequency: f.value }))}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="cc">Pago desde (opcional)</label>
          <select id="cc" value={v.account_id} onChange={set('account_id')}>
            <option value="">Preguntar cada vez</option>
            {accounts.filter(a => !esDeuda(a.type)).map(a => (
              <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>
            ))}
          </select>
        </div>
      </div>

      {completo && (
        <div className="card">
          <div className="between small">
            <span className="muted">Pagas</span>
            <span className="num">{datos.members - 1} aportes de {money(datos.amount)}</span>
          </div>
          <div className="between small" style={{ marginTop: 4 }}>
            <span className="muted">Último turno</span>
            <span>{longDate(turnDate(v, datos.members))}</span>
          </div>
          <div className="between divider">
            <span className="muted">Recibes el {longDate(turnDate(v, Number(v.my_number)))}</span>
            <span className="figure-md num pos">+{money(pot(datos))}</span>
          </div>
        </div>
      )}

      {error && <div className="error">{error}</div>}
      <button className="btn btn-primary btn-block btn-lg" onClick={save} disabled={busy}>
        {busy ? 'Creando…' : 'Crear cuchumbo'}
      </button>
      <p className="hint center">No aparece como deuda. Cada aporte cuenta como gasto y lo que recibes, como ingreso.</p>
    </div>
  )
}

function ReceiveForm({ circle: c, accounts, onDone, onCancel }) {
  const cuentas = accounts.filter(a => !esDeuda(a.type))
  const [accountId, setAccountId] = useState(cuentas.find(a => esLiquida(a.type))?.id ?? cuentas[0]?.id ?? '')
  const [amount, setAmount] = useState(String(c.recibo))
  const [date, setDate] = useState(todayISO())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true); setError('')
    try { await receiveTurn({ circleId: c.id, accountId, amount, date }); onDone() }
    catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <div className="page stack">
      <Encabezado titulo="Recibir mi turno" onCancel={onCancel} />
      <div className="card stack">
        <div>
          <div style={{ fontWeight: 650, fontSize: 17 }}>🫙 {c.name}</div>
          <div className="small faint">Tu turno: {longDate(c.miFecha)}</div>
        </div>
        <div>
          <label htmlFor="ra">Monto recibido</label>
          <input id="ra" type="text" inputMode="decimal" className="input-amount pos" autoComplete="off"
                 value={amount} onChange={e => setAmount(e.target.value)} />
          <p className="hint">{c.members - 1} personas × {money(c.amount)}. Corrígelo si recibiste otra cantidad.</p>
        </div>
        <div>
          <label htmlFor="rc">Entró a</label>
          <select id="rc" value={accountId} onChange={e => setAccountId(e.target.value)}>
            <option value="">Elegir…</option>
            {cuentas.map(a => <option key={a.id} value={a.id}>{a.emoji} {a.name} · {money(a.balance)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rd">Fecha</label>
          <input id="rd" type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <button className="btn btn-primary btn-block btn-lg" onClick={save} disabled={busy}>
        {busy ? 'Registrando…' : 'Sumar a ingresos'}
      </button>
    </div>
  )
}
