import { describe, expect, it } from 'vitest'
import {
  buildDiagnosis,
  countOtherDbsWithVersion,
  ENGINE_DUPLICATE_OBJECT,
} from './recovery-diagnosis'
import { makeRecovery } from './recovery-fixtures'

function withFailureCode(code: string | null) {
  const base = makeRecovery()
  return makeRecovery({ failure: { ...base.failure!, error_code: code } })
}

describe('buildDiagnosis', () => {
  it('no inventa lectura para errores sin salida especial', () => {
    expect(buildDiagnosis(withFailureCode('engine.syntax_error'))).toBeNull()
    expect(buildDiagnosis(withFailureCode(null))).toBeNull()
    expect(buildDiagnosis(makeRecovery({ failure: null }))).toBeNull()
  })

  it('«ya existe»: avisa que repetir el SQL falla y avisa en «Limpiar el estado»', () => {
    const diagnosis = buildDiagnosis(withFailureCode(ENGINE_DUPLICATE_OBJECT))
    expect(diagnosis?.title).toBe('Lo que falló ya existe en la base')
    expect(diagnosis?.lines.join(' ')).toMatch(/Repetir el mismo SQL falla/)
    expect(diagnosis?.stageNotes.clear_state).toMatch(/vuelve a fallar/)
  })

  it('manda a reconciliar la base y NO propone volver repetible el SQL compartido', () => {
    const text = buildDiagnosis(withFailureCode(ENGINE_DUPLICATE_OBJECT))?.lines.join(' ') ?? ''
    expect(text).toMatch(/reconciliarla/)
    expect(text).toMatch(/sin cambiar el SQL compartido/)
    expect(text).not.toMatch(/repetible/i)
  })

  it('cuenta las otras bases que ya tienen la versión y lo dice en «Editar»', () => {
    // En la fixture, pedidos_stg está en 0150 y la base fallida es la 7 (en 0149).
    const data = withFailureCode(ENGINE_DUPLICATE_OBJECT)
    expect(countOtherDbsWithVersion(data)).toBe(1)
    const diagnosis = buildDiagnosis(data)
    expect(diagnosis?.stageNotes.edit_version).toMatch(
      /1 base ya la aplicó: editar el SQL las marca divergentes/,
    )
    expect(diagnosis?.lines.join(' ')).toMatch(
      /1 base más ya tiene esta versión aplicada: editar su SQL/,
    )
  })

  it('sin otras bases en esa versión no menciona la edición', () => {
    const data = withFailureCode(ENGINE_DUPLICATE_OBJECT)
    data.blueprint_databases.items = data.blueprint_databases.items.filter(
      (item) => item.managed_database_id === data.managed_database_id,
    )
    expect(buildDiagnosis(data)?.stageNotes.edit_version).toBeUndefined()
  })

  it('no afirma nada si la versión no es numérica', () => {
    const base = makeRecovery()
    const data = makeRecovery({ failure: { ...base.failure!, version: 'v-alfa' } })
    expect(countOtherDbsWithVersion(data)).toBe(0)
  })
})
