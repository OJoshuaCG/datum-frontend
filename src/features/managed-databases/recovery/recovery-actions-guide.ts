import {
  isRecoveryActionKey,
  RECOVERY_ACTION_KEYS,
  type MigrationRecovery,
  type RecoveryActionKey,
  type RecoveryBlockedReason,
  type RecoveryVerify,
} from '@/lib/contracts'

/**
 * GUÍA DE ACCIONES: la única fuente de lo que la SPA sabe de cada acción de la recuperación.
 *
 * Las tarjetas de «Qué hacer, en este orden» y el «Texto para una IA» se renderizan DESDE ESTE
 * MÓDULO. Una etiqueta de botón o una regla que se cambie acá cambia en los dos sitios; copiar un
 * texto a otro lado es crear la segunda versión que, tarde o temprano, miente. Por eso la etiqueta
 * `buttonLabel` es literalmente la que pinta el botón, y no una descripción de ella.
 *
 * Registro: los textos son descriptivos (tercera persona o infinitivo), sin imperativos en vos ni
 * en tú, para que sirvan igual en la pantalla (que habla en vos) y en el texto para la IA (que
 * habla en tuteo mexicano). El imperativo propio de cada destino lo pone quien arma ese destino.
 */

export interface ActionGuide {
  key: RecoveryActionKey
  /** Título de la tarjeta de etapa. */
  title: string
  /** Una línea: qué consigue esta etapa. */
  summary: string
  /** Etiqueta EXACTA del botón que la ejecuta en la pantalla. */
  buttonLabel: string
  /** Dónde se hace, con los nombres reales de pestañas y botones. */
  where: string
  /** Qué hace. */
  does: string
  /** Qué NO hace (lo que se suele suponer mal). */
  doesNot: string
  /** Riesgo de ejecutarla. */
  risk: string
}

export const ACTION_GUIDE: Record<RecoveryActionKey, ActionGuide> = {
  reconcile: {
    key: 'reconcile',
    title: 'Deshacer lo aplicado',
    summary: 'Revierte las sentencias que ya corrieron antes del fallo.',
    buttonLabel: 'Deshacer lo aplicado…',
    where:
      'Esta misma pantalla, panel «Recuperar». El botón abre «Reconciliar aplicación parcial»: primero muestra el plan de reversos sin ejecutar nada (dry run) y la ejecución exige escribir la versión.',
    does: 'Ejecuta los reversos del manifiesto, de la última sentencia aplicada a la primera, y limpia el avance guardado.',
    doesNot:
      'Solo revierte lo que el avance guardado registra: los objetos que ya existían fuera de ese avance no se tocan. No corrige el SQL de la versión ni la vuelve a aplicar.',
    risk: 'Algunos reversos borran datos. Las sentencias sin reverso quedan aplicadas y la ejecución exige force para aceptarlo.',
  },
  edit_version: {
    key: 'edit_version',
    title: 'Corregir el SQL de la versión',
    summary: 'Edita la versión en el blueprint para que deje de fallar.',
    buttonLabel: 'Editar la versión en el blueprint →',
    where:
      'Blueprint → pestaña «Versiones» → la versión que falló → botón «Editar». El editor pide el token de confirmación cuando la versión ya se aplicó en otras bases.',
    does: 'Cambia el SQL de la versión en el blueprint; las bases que la apliquen después usan el SQL corregido.',
    doesNot:
      'No toca esta base ni ninguna otra, y no la aplica. Editar el SQL descarta el manifiesto de sentencias, así que después ya no se puede deshacer lo aplicado con «Deshacer lo aplicado…».',
    risk: 'Las bases que ya aplicaron esa versión quedan con el esquema anterior. Con avance guardado el servidor rechaza la edición (409): hay que deshacer o limpiar antes.',
  },
  clear_state: {
    key: 'clear_state',
    title: 'Limpiar el estado',
    summary: 'Quita la cuarentena y el avance guardado sin deshacer nada.',
    buttonLabel: 'Limpiar el estado…',
    where:
      'Esta misma pantalla, panel «Recuperar». El botón abre el diálogo «Marcar versión (stamp)» con la versión anterior y force ya elegidos; el botón final del diálogo es «Marcar versión».',
    does: 'Marca la base en la versión anterior a la que falló (stamp con force): borra el avance guardado y la cuarentena.',
    doesNot:
      'No deshace nada: lo que la migración alcanzó a crear sigue en la base. Tampoco corrige el SQL. La próxima aplicación repite la versión desde la sentencia 1 y choca con lo que ya existe.',
    risk: 'Si la base ya tiene objetos de la versión fallida, repetirla falla por «ya existe» en el mismo punto. Antes de aplicar hay que reconciliar la base (comprobar qué existe y dejarla como la versión espera).',
  },
  skip_statement: {
    key: 'skip_statement',
    title: 'Dar por hecha la sentencia que falló',
    summary: 'Avanza el avance guardado sin ejecutar la sentencia, porque ya está en la base.',
    buttonLabel: 'Dar por hecha la sentencia…',
    where:
      'Esta misma pantalla, panel «Recuperar»: primero «Comprobar esquema real»; el botón abre un diálogo de confirmación.',
    does: 'Mueve el avance guardado de la sentencia anterior a la que falló SIN ejecutarla. El servidor vuelve a leer el esquema real y solo avanza si lo comparado coincide.',
    doesNot:
      'No ejecuta SQL, no quita la cuarentena y no cambia el SQL de la versión. Después hay que usar «Reintentar apply (force)», que retoma en la sentencia siguiente. No sirve si la que falló es la última: ahí se da por aplicada la versión.',
    risk: 'Si lo comparado coincide pero algo no comparado (posición de la columna, índices, claves foráneas) difiere, la base queda con esa diferencia sin avisar.',
  },
  mark_failed_version: {
    key: 'mark_failed_version',
    title: 'Dar la versión que falló por aplicada',
    summary: 'Marca la versión entera como aplicada, porque todo lo que crea ya está en la base.',
    buttonLabel: 'Marcar la versión que falló…',
    where:
      'Esta misma pantalla, panel «Recuperar»: primero «Comprobar esquema real»; el botón abre un diálogo de confirmación.',
    does: 'Hace un stamp con force a la versión que falló: borra el avance guardado y la cuarentena. El servidor vuelve a leer el esquema real y solo lo hace si TODAS las sentencias coinciden.',
    doesNot:
      'No ejecuta SQL. Solo es correcta si la base ya tiene todo lo que la versión crea; por eso el servidor la rechaza si alguna sentencia no coincide o no se pudo comprobar.',
    risk: 'Si lo comparado coincide pero algo no comparado (posición de la columna, índices, claves foráneas) difiere, la base queda marcada como al día con esa diferencia.',
  },
  apply: {
    key: 'apply',
    title: 'Aplicar de nuevo',
    summary: 'Vuelve a aplicar las versiones pendientes, ya con el SQL corregido.',
    buttonLabel: 'Aplicar de nuevo 🔌',
    where:
      'Esta misma pantalla, panel «Recuperar» (equivale a «Actualizar a la última» de la cabecera).',
    does: 'Aplica en orden las versiones pendientes sobre la base real.',
    doesNot:
      'No sirve mientras la base siga en cuarentena. Con force sobre una base en cuarentena reintenta la sentencia que falló; no la salta.',
    risk: 'Ejecuta SQL en el motor real. Si el SQL sigue mal, la base vuelve a quedar en cuarentena (si todas las sentencias tienen reverso, el apply deshace lo aplicado y la deja limpia).',
  },
  apply_force: {
    key: 'apply_force',
    title: 'Reintentar apply (force)',
    summary: 'Retoma la versión que falló y ejecuta las sentencias que faltan.',
    buttonLabel: 'Reintentar apply (force) 🔌',
    where:
      'Esta misma pantalla, panel «Recuperar» (y el aviso «En cuarentena» de arriba, con el mismo botón).',
    does: 'Aplica con force sobre la base en cuarentena: retoma en la sentencia siguiente a la última del avance guardado y REINTENTA la que falló.',
    doesNot:
      'No salta la sentencia que falló. Si el objeto que chocó sigue en la base, falla de nuevo en el mismo punto.',
    risk: 'Ejecuta SQL en el motor real. Usarlo solo después de reconciliar la base (quitar o corregir lo que ya existía); si falla, la base sigue en cuarentena.',
  },
}

/**
 * Razón que solo existe en el cliente: el servidor no informó la acción. Todas las demás razones
 * son códigos del backend (`RecoveryBlockedReason`): la regla vive en un solo lugar, el servidor.
 */
export type ClientBlockedReason = 'not_reported' | 'verify_first' | 'not_same'
export type ActionBlockReason = RecoveryBlockedReason | ClientBlockedReason

/** Traducción de cada razón a lenguaje claro: el ÚNICO sitio donde se mapea. */
export const BLOCKED_REASON_TEXT: Record<ActionBlockReason, string> = {
  no_partial_progress: 'No hay avance guardado que deshacer.',
  no_manifest:
    'La versión no tiene manifiesto de sentencias, así que no se sabe qué reversos ejecutar.',
  manifest_mismatch:
    'El SQL de la versión ya no coincide con el que se aplicó, así que no es seguro deshacer con ese manifiesto.',
  no_reverses:
    'Ninguna de las sentencias aplicadas tiene reverso: no hay nada que deshacer automáticamente.',
  partial_progress_blocks_edit:
    'Hay avance guardado incompleto: el servidor no permite editar el SQL hasta deshacerlo o limpiar el estado.',
  not_quarantined: 'La base no está en cuarentena.',
  schema_not_verified:
    'Marcar la versión que falló exige comprobar el esquema real de la base primero.',
  quarantined: 'La base sigue en cuarentena: primero hay que sacarla de ahí.',
  reconcile_first:
    'Primero hay que deshacer lo aplicado: mientras exista esa vía, limpiar el estado queda bloqueado.',
  no_previous_version:
    'No hay una versión anterior a la cual regresar: la base no tiene ninguna versión aplicada.',
  unsupported_engine: 'La comprobación del esquema real solo existe para MySQL y MariaDB.',
  last_statement:
    'La sentencia que falló es la última: no queda nada que retomar. La salida es dar por aplicada la versión.',
  not_reported: 'El gateway no informó esta acción.',
  verify_first:
    'Primero hay que pulsar «Comprobar esquema real»: el servidor solo avanza si lo que hay en la base coincide.',
  not_same:
    'El esquema real no coincide con lo que define la sentencia (o no se pudo comprobar): no se da por hecha.',
}

const KNOWN_REASONS = new Set<string>(Object.keys(BLOCKED_REASON_TEXT))

/** Texto claro de un código de razón; un código desconocido se nombra, no se esconde. */
export function describeBlockedReason(reason: string | null | undefined): string {
  if (reason == null || reason === '') return 'El gateway no permite esta acción ahora.'
  if (KNOWN_REASONS.has(reason)) return BLOCKED_REASON_TEXT[reason as ActionBlockReason]
  return `El gateway no permite esta acción ahora (motivo: ${reason}).`
}

export interface ActionState {
  key: RecoveryActionKey
  available: boolean
  /** Código de la razón de bloqueo; `null` si está disponible. */
  reason: string | null
}

export interface ResolveOptions {
  /** Resultado de «Comprobar esquema real», si la persona ya lo pidió. */
  verification?: RecoveryVerify
}

type ResolveInput = Pick<MigrationRecovery, 'actions' | 'progress' | 'failure'>

/** Versión cuyas sentencias se comprueban: la que falló, o la que tiene avance guardado. */
export function versionUnderRepair(
  data: Pick<MigrationRecovery, 'progress' | 'failure'>,
): string | null {
  return data.failure?.version ?? data.progress?.version ?? null
}

/**
 * Número (1-based) de la sentencia que «Dar por hecha la sentencia…» saltaría: la siguiente a las
 * aplicadas según el avance guardado. `null` sin avance (no hay nada que mover).
 */
export function statementToSkip(data: Pick<MigrationRecovery, 'progress'>): number | null {
  return data.progress ? data.progress.applied_statements + 1 : null
}

/**
 * Estado de las acciones, tal como lo informa el servidor, más UNA compuerta del cliente.
 *
 * Se resuelve una sola vez y lo consumen la pantalla y el texto para la IA: así la IA nunca
 * recomienda un botón que la pantalla tiene bloqueado. Una acción que el servidor no informó se
 * trata como no disponible.
 *
 * La compuerta: `skip_statement` y `mark_failed_version` solo se ofrecen cuando la comprobación del
 * esquema real YA se hizo y esa sentencia (o todas) coincide. No es una regla nueva —el servidor
 * reverifica y rechaza igual—, es no ofrecer un botón que se sabe que va a fallar.
 */
export function resolveActionStates(
  data: ResolveInput,
  options: ResolveOptions = {},
): ActionState[] {
  return serverActionStates(data).map((state) =>
    state.available ? gateByVerification(state, data, options.verification) : state,
  )
}

/** Las acciones EXACTAMENTE como las informa el servidor, sin la compuerta de la verificación. */
export function serverActionStates(data: Pick<MigrationRecovery, 'actions'>): ActionState[] {
  const reported = new Map(
    data.actions.filter((a) => isRecoveryActionKey(a.key)).map((a) => [a.key, a] as const),
  )
  return RECOVERY_ACTION_KEYS.map((key): ActionState => {
    const action = reported.get(key)
    if (!action) return { key, available: false, reason: 'not_reported' }
    return {
      key,
      available: action.available,
      reason: action.available ? null : (action.blocked_reason ?? null),
    }
  })
}

function gateByVerification(
  state: ActionState,
  data: ResolveInput,
  verification: RecoveryVerify | undefined,
): ActionState {
  if (state.key !== 'skip_statement' && state.key !== 'mark_failed_version') return state
  const current = verification?.version === versionUnderRepair(data) ? verification : undefined
  if (!current) return { ...state, available: false, reason: 'verify_first' }
  if (state.key === 'mark_failed_version') {
    return current.all_present_same ? state : { ...state, available: false, reason: 'not_same' }
  }
  const statement = statementToSkip(data)
  const verdict = current.statements.find((s) => s.seq === statement)?.verification
  return verdict === 'present_same' ? state : { ...state, available: false, reason: 'not_same' }
}

export interface RecoveryStage {
  /** Posición 1-based; `null` en las acciones que no forman parte del camino (la deshabilitada). */
  step: number | null
  guide: ActionGuide
  state: ActionState
  /** La primera etapa disponible del camino: la que se recomienda hacer ahora. */
  isNext: boolean
}

export interface BuildStagesOptions extends ResolveOptions {
  /**
   * La base hay que reconciliarla A MANO antes de cualquier etapa (el error es «ya existe»): el
   * camino pone «Reintentar apply (force)» primero —es lo que se hace tras reconciliar— y NINGUNA
   * tarjeta sale como «siguiente paso», porque el siguiente paso real no está en esta lista.
   */
  manualReconcileFirst?: boolean
}

/**
 * Etapas en el orden que dicta el contrato.
 *
 * - Con vía de deshacer: deshacer → corregir SQL → aplicar. Deshacer deja la base en la versión
 *   anterior, así que no hace falta limpiar el estado.
 * - Sin ella: limpiar el estado → corregir SQL → aplicar. Si hay avance guardado pero sin vía
 *   (sin manifiesto), la etapa de deshacer se muestra bloqueada con su razón: es lo que explica
 *   por qué se cae al camino de limpiar.
 * - `apply_force` se agrega cuando el servidor lo informa disponible (la base está en
 *   cuarentena): al final del camino normal, o primero si hay que reconciliar a mano.
 *
 * `mark_failed_version` va al final y sin número: no forma parte del camino y en esta fase siempre
 * está bloqueada, pero la tarjeta explica por qué no se ofrece el atajo.
 */
export function buildRecoveryStages(
  data: Pick<MigrationRecovery, 'actions' | 'current_version' | 'progress' | 'failure'>,
  options: BuildStagesOptions = {},
): RecoveryStage[] {
  const states = new Map(
    resolveActionStates(data, { verification: options.verification }).map(
      (s) => [s.key, s] as const,
    ),
  )
  const reconcileAvailable = states.get('reconcile')?.available === true
  const base: RecoveryActionKey[] = reconcileAvailable
    ? ['reconcile', 'edit_version', 'apply']
    : data.progress
      ? ['reconcile', 'clear_state', 'edit_version', 'apply']
      : ['clear_state', 'edit_version', 'apply']
  const forceAvailable = states.get('apply_force')?.available === true
  // «Dar por hecha…» se LISTA cuando el servidor la informa disponible, aunque la compuerta de la
  // verificación todavía la bloquee: la tarjeta bloqueada es la que explica que falta comprobar el
  // esquema real. Solo cuenta como «siguiente paso» cuando la compuerta también la deja pasar.
  const serverSkipAvailable =
    serverActionStates(data).find((s) => s.key === 'skip_statement')?.available === true
  const skipAvailable = states.get('skip_statement')?.available === true
  const manualPath: RecoveryActionKey[] = [
    ...(serverSkipAvailable ? (['skip_statement'] as const) : []),
    ...(forceAvailable ? (['apply_force'] as const) : []),
    ...base,
  ]
  const path: RecoveryActionKey[] = options.manualReconcileFirst
    ? manualPath
    : forceAvailable
      ? [...base, 'apply_force']
      : base

  // En modo manual NINGUNA tarjeta es «siguiente paso» salvo `skip_statement` ya comprobada.
  let nextAssigned = options.manualReconcileFirst === true && !skipAvailable
  const stages = path.map((key, index): RecoveryStage => {
    const state = states.get(key) as ActionState
    const isNext = !nextAssigned && state.available
    if (isNext) nextAssigned = true
    return { step: index + 1, guide: ACTION_GUIDE[key], state, isNext }
  })
  stages.push({
    step: null,
    guide: ACTION_GUIDE.mark_failed_version,
    state: states.get('mark_failed_version') as ActionState,
    isNext: false,
  })
  return stages
}
