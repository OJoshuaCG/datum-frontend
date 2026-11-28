import type { MigrationRecovery, RecoveryActionKey } from '@/lib/contracts'
import {
  buildReadOnlyQueries,
  MANUAL_RECONCILE_STEPS,
  parseDuplicateObject,
} from './recovery-manual-steps'

/** Código del catálogo de errores del motor: «el objeto a crear ya existe». */
export const ENGINE_DUPLICATE_OBJECT = 'engine.duplicate_object'

export interface RecoveryDiagnosis {
  title: string
  /** Líneas cortas que explican qué significa el error y qué salidas hay. */
  lines: string[]
  /** Aviso extra por etapa: se pinta en su tarjeta y viaja al texto para la IA. */
  stageNotes: Partial<Record<RecoveryActionKey, string>>
  /**
   * `true` cuando hay que reconciliar la base ANTES de cualquier etapa de la pantalla: ninguna
   * tarjeta puede salir como «siguiente paso», porque el siguiente paso real es manual.
   */
  manualReconcileFirst: boolean
  /** Consultas de solo lectura a la medida del objeto que chocó (vacío si no se reconoce). */
  readOnlyQueries: string[]
  /** Receta manual, en infinitivo (la usan la pantalla y el texto para la IA). */
  manualSteps: readonly string[]
}

/**
 * Cuántas OTRAS bases del blueprint ya tienen aplicada (o superada) la versión que falló.
 *
 * Es el dato que decide cuánto pesa editar el SQL: esas bases no se reescriben. Las versiones son
 * numéricas con ceros a la izquierda; si alguna no lo es, no se afirma nada (`0`).
 */
export function countOtherDbsWithVersion(data: MigrationRecovery): number {
  const failed = Number(data.failure?.version)
  if (!data.failure?.version || !Number.isInteger(failed)) return 0
  return data.blueprint_databases.items.filter((item) => {
    if (item.managed_database_id === data.managed_database_id || !item.version) return false
    const current = Number(item.version)
    return Number.isInteger(current) && current >= failed
  }).length
}

/**
 * Lectura guiada del error cuando hay una salida que NO es obvia. Hoy cubre «ya existe»: el caso
 * en que el orden estándar (limpiar → corregir → aplicar) engaña, porque limpiar el estado deja el
 * objeto creado y repetir el mismo SQL falla en el mismo punto.
 *
 * La salida NO es editar el SQL compartido (la deriva es de una base; la versión puede estar en
 * decenas de otras y editarla las marca divergentes de forma permanente) ni volverlo «repetible»
 * con trucos de sesión (rompen el checkpoint y esconden la deriva): es reconciliar ESA base.
 *
 * Registro descriptivo (infinitivo), como la guía de acciones: lo consumen la pantalla y el texto
 * para la IA. Devuelve `null` si el error no tiene una lectura especial.
 */
export function buildDiagnosis(data: MigrationRecovery): RecoveryDiagnosis | null {
  if (data.failure?.error_code !== ENGINE_DUPLICATE_OBJECT) return null

  const others = countOtherDbsWithVersion(data)
  const lines = [
    'La sentencia intentó crear algo que ya existe en la base (creado a mano o en un intento anterior). Repetir el mismo SQL falla en el mismo punto.',
    'Es un problema de ESTA base, no de la versión: lo que corresponde es reconciliarla (comprobar que lo que ya existe coincide con lo que la versión define y, si no, quitarlo o corregirlo a mano) y reaplicar, sin cambiar el SQL compartido del blueprint.',
  ]
  const stageNotes: RecoveryDiagnosis['stageNotes'] = {
    clear_state:
      'Con este error, limpiar el estado y aplicar sin reconciliar antes vuelve a fallar en el mismo punto, y el avance guardado deja de reflejar lo que ya existe.',
  }
  if (others > 0) {
    const noun = others === 1 ? 'base más ya tiene' : 'bases más ya tienen'
    lines.push(
      `${others} ${noun} esta versión aplicada: editar su SQL no las cambia y las marca como divergentes de forma permanente.`,
    )
    stageNotes.edit_version = `${others} ${others === 1 ? 'base ya la aplicó' : 'bases ya la aplicaron'}: editar el SQL las marca divergentes para siempre y no corrige ninguna. El editor pide confirmación explícita.`
  }
  const object = parseDuplicateObject(data.failure?.error)
  return {
    title: 'Lo que falló ya existe en la base',
    lines,
    stageNotes,
    manualReconcileFirst: true,
    readOnlyQueries: object ? buildReadOnlyQueries(object) : [],
    manualSteps: MANUAL_RECONCILE_STEPS,
  }
}
