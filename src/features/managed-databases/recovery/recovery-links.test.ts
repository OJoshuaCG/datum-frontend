import { describe, expect, it } from 'vitest'
import { requiresTypedName } from './recovery-confirm'
import {
  editVersionPath,
  jobReturnPath,
  parseFixParam,
  parseJobParam,
  recoveryPath,
} from './recovery-links'
import type { EnvironmentOut } from '@/lib/contracts'

describe('enlaces de la recuperación', () => {
  it('valida ?fix= contra el patrón de versión', () => {
    expect(parseFixParam('0150')).toBe('0150')
    expect(parseFixParam(' 0150 ')).toBe('0150')
    expect(parseFixParam('abc')).toBeNull()
    expect(parseFixParam(null)).toBeNull()
  })

  it('valida ?job= como entero positivo', () => {
    expect(parseJobParam('12')).toBe(12)
    expect(parseJobParam('0')).toBeNull()
    expect(parseJobParam('x')).toBeNull()
    expect(parseJobParam(null)).toBeNull()
  })

  it('arma la ruta con la ficha unificada y conserva la ejecución', () => {
    expect(
      recoveryPath({
        managedDatabaseId: 7,
        serverId: 3,
        databaseName: 'mi$base',
        version: '0150',
        jobId: 12,
      }),
    ).toBe('/servers/3/databases/mi%24base?tab=migrations&fix=0150&job=12')
  })

  it('cae a la ruta de compatibilidad sin servidor o nombre', () => {
    expect(recoveryPath({ managedDatabaseId: 7 })).toBe('/managed-databases/7/migrations')
    expect(recoveryPath({ managedDatabaseId: 7, version: '0150' })).toBe(
      '/managed-databases/7/migrations?fix=0150',
    )
  })

  it('vuelve al detalle de la ejecución y abre el editor de la versión', () => {
    expect(jobReturnPath(11, 12)).toBe('/database-models/11/migrations?tab=ejecuciones&job=12')
    expect(editVersionPath(11, '0150')).toBe('/database-models/11/migrations?version=0150')
    expect(editVersionPath(11, '')).toBe('/database-models/11/migrations')
  })
})

describe('requiresTypedName', () => {
  const env = (blocks: boolean) =>
    ({ id: 2, blocks_destructive_migrations: blocks }) as unknown as EnvironmentOut
  const catalog = (blocks: boolean, state = { isPending: false, isError: false }) => ({
    byId: new Map([[2, env(blocks)]]),
    ...state,
  })

  it('exige el nombre solo si la política del entorno protege', () => {
    expect(requiresTypedName(2, catalog(true))).toBe(true)
    expect(requiresTypedName(2, catalog(false))).toBe(false)
  })

  it('una base sin entorno no tiene política', () => {
    expect(requiresTypedName(null, catalog(true))).toBe(false)
  })

  it('falla cerrado mientras el catálogo no resuelve', () => {
    const empty = { byId: new Map<number, EnvironmentOut>(), isPending: true, isError: false }
    expect(requiresTypedName(2, empty)).toBe(true)
    expect(requiresTypedName(2, { ...empty, isPending: false, isError: true })).toBe(true)
    expect(requiresTypedName(2, { ...empty, isPending: false })).toBe(false)
  })
})
