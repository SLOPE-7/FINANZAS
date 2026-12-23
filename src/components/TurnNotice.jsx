import { Link } from 'react-router-dom'
import { money, shortDate, daysUntil } from '../lib/format.js'

// Aviso de los turnos de cuchumbo por recibir en los próximos 30 días.
export default function TurnNotice({ circles }) {
  const proximos = (circles ?? []).filter(c => !c.recibido && daysUntil(c.miFecha) <= 30)
  return proximos.map(c => {
    const dias = daysUntil(c.miFecha)
    return (
      <div className="list" key={c.id}>
        <Link to="/cuchumbo" className="list-item">
          <span className="avatar">🫙</span>
          <span className="grow">
            <span className="line-1">{dias <= 0 ? 'Registra tu cuchumbo' : 'Te toca el cuchumbo'}</span>
            <span className={'line-2 ' + (dias <= 0 ? 'pos' : '')}>
              {shortDate(c.miFecha)}{dias === 0 ? ' · ¡es hoy!' : dias > 0 ? ` · en ${dias} d` : ' · toca para sumarlo'}
            </span>
          </span>
          <span className="figure-md num pos">+{money(c.recibo)}</span>
        </Link>
      </div>
    )
  })
}
