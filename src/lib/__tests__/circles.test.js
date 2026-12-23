import { describe, it, expect, vi } from 'vitest'

vi.mock('../supabase.js', () => ({ supabase: null }))
const { turnDate, pot, validateCircle, collapseCircles, summarize } = await import('../circles.js')

const c = { name: 'Cuchumbo', members: 25, amount: 1000, my_number: 4, start_date: '2026-12-24', frequency: 'semanal' }

describe('cuchumbo', () => {
  it('calcula lo que recibo sin contar mi propio aporte', () => {
    expect(pot(c)).toBe(24000)
  })
  it('calcula la fecha de cada turno', () => {
    expect(turnDate(c, 1)).toBe('2026-12-24')
    expect(turnDate(c, 4)).toBe('2027-01-14')
    expect(turnDate(c, 25)).toBe('2027-06-10')
    expect(turnDate({ start_date: '2026-01-31', frequency: 'mensual' }, 3)).toBe('2026-03-31')
  })
  it('valida los datos', () => {
    expect(validateCircle(c)).toBe('')
    expect(validateCircle({ ...c, my_number: 26 })).toMatch(/entre 1 y 25/)
    expect(validateCircle({ ...c, my_number: '' })).toMatch(/número/)
    expect(validateCircle({ ...c, members: '2.5' })).toMatch(/personas/)
    expect(validateCircle({ ...c, amount: 'abc' })).toMatch(/valor/)
  })
  it('resume aportes y siguiente turno', () => {
    const r = summarize(c, [
      { circle_turn: 1, status: 'pagado', amount: 1000 },
      { circle_turn: 2, status: 'pendiente', amount: 1000 }
    ])
    expect(r).toMatchObject({ pagados: 1, aportado: 1000, recibido: false, miFecha: '2027-01-14' })
    expect(r.siguiente.circle_turn).toBe(2)
  })
  it('en Pagos muestra solo lo cercano', () => {
    const p = (circle_id, due_date) => ({ circle_id, due_date })
    const lista = [p('x', '2026-12-17'), p('x', '2026-12-24'), p(null, '2027-05-01'), p('x', '2027-01-07'), p('y', '2027-02-01'), p('y', '2027-02-08')]
    expect(collapseCircles(lista, '2026-12-23').map(x => x.due_date))
      .toEqual(['2026-12-17', '2026-12-24', '2027-05-01', '2027-02-01'])
  })
})
