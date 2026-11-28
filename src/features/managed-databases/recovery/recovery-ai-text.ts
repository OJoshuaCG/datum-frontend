import { buildDiagnosis, type RecoveryDiagnosis } from './recovery-diagnosis'
import {
  ALREADY_EXISTS_TREE,
  AI_ROLE,
  classifyError,
  DDL_NON_TRANSACTIONAL_FACT,
  DO_NOT_PROPOSE,
  PROCEDURE,
  principles,
  RESPONSE_FORMAT,
  THINGS_TO_CATCH,
} from './recovery-ai-playbook'
import type { MigrationRecovery, RecoveryVerify } from '@/lib/contracts'
import { formatVersionLabel } from '@/lib/utils'
import {
  ACTION_GUIDE,
  buildRecoveryStages,
  describeBlockedReason,
  resolveActionStates,
} from './recovery-actions-guide'
import {
  annotateAttempts,
  describeAttemptChange,
  describeAttemptOutcome,
} from './recovery-attempts'
import {
  labelCompared,
  NOT_VERIFIABLE_REASON_TEXT,
  PROGRESS_STATE_SPEC,
  STATEMENT_KIND_LABEL,
  VERIFICATION_SPEC,
} from './recovery-vocab'
import { buildFailureLines, plainTimestamp } from './recovery-summary'

/**
 * «Texto para una IA»: lo que la persona pega en un asistente para que la guíe en la recuperación.
 *
 * Se arma en el cliente, con una función pura, desde el MISMO JSON que pinta la pantalla y desde
 * la MISMA guía de acciones (`recovery-actions-guide`): las etiquetas de botón, el dónde, el qué
 * hace y el qué NO hace salen de ahí, no están copiados. Registro: español de México, tuteo.
 *
 * Es de solo lectura a propósito: la IA no aplica, no hace stamp, no deshace ni edita. Y no lleva
 * credenciales ni el error crudo del motor, solo lo que el contrato ya trae saneado.
 */

/** Herramientas de solo lectura del MCP del gateway con las que la IA puede verificar. */
export const MCP_TOOLS = [
  ['list_blueprint_migrations', 'las versiones del blueprint y su SQL'],
  ['get_schema', 'el esquema actual de la base'],
  ['diff_schemas', 'las diferencias de esquema entre dos bases (p. ej. la afectada y una sana)'],
  ['search_schema', 'dónde aparece un objeto (tabla, columna, índice) en el esquema'],
  ['get_definition', 'la definición exacta de un objeto'],
] as const

/** Hechos verificados en el código del gateway que la guía codifica. No se agregan otros aquí. */
export const GUIDE_FACTS = [
  '«force» solo levanta la cuarentena: aplicar con force sobre una base en cuarentena REINTENTA la sentencia que falló, no la salta.',
  'Con avance guardado (aplicación parcial) NO se puede editar el SQL de la versión (el servidor responde 409). Además, editarlo descarta el manifiesto de sentencias.',
  'Deshacer lo aplicado revierte SOLO lo que el avance guardado registra, con los reversos del manifiesto y en orden inverso. Los objetos que ya existían fuera de ese avance no se tocan. Algunos reversos borran datos. El dry run muestra el plan sin ejecutar nada y la ejecución exige escribir la versión.',
  'Limpiar el estado es un stamp a la versión anterior con force: borra el avance guardado y la cuarentena, pero NO deshace nada.',
  'Dar por hecha la sentencia mueve el avance guardado de la sentencia anterior a la que falló SIN ejecutarla; el servidor vuelve a leer el esquema real y solo avanza si lo comparado coincide. No sirve para la ÚLTIMA sentencia: ahí la salida es dar por aplicada la versión.',
  'Marcar la versión que falló (stamp con force a esa versión) borra el avance guardado y la cuarentena sin ejecutar SQL. El servidor solo lo permite si comprobó que TODAS las sentencias coinciden con el esquema real; si alguna no coincide o no se pudo comprobar, lo rechaza.',
  'Orden con manifiesto: deshacer, corregir el SQL, aplicar. Sin manifiesto o sin avance: limpiar el estado, corregir el SQL de la versión si ese es el defecto, y aplicar. Si el error es «ya existe» (el objeto está en la base), NO es un defecto de la versión: hay que reconciliar la base (comprobar qué existe y dejarla como la versión espera) y reintentar con «Reintentar apply (force)».',
  'Si la corrección también falla: el apply deshace solo lo aplicado cuando todas las sentencias tienen reverso (la base queda limpia, sin cuarentena); si no, queda parcial y, tras editar el SQL, ya no hay manifiesto para deshacer.',
  '«Reintentar apply (force)» retoma en la sentencia siguiente a la última del avance guardado y REINTENTA la que falló; si el objeto que chocó sigue en la base, falla de nuevo en el mismo punto.',
  'Editar el SQL de una versión que otras bases ya aplicaron NO corrige esas bases y las marca como divergentes de forma permanente; para una deriva en una sola base no es la vía.',
  '«IF NOT EXISTS» no es portable: MySQL 8 no lo soporta en ADD COLUMN ni en CREATE INDEX, y el SQL de MySQL y MariaDB es el mismo. No lo recomiendes sin comprobar los motores del blueprint.',
] as const

/** Hecho que depende de si la persona ya pidió «Comprobar esquema real». */
export const SCHEMA_NOT_READ_FACT =
  'El gateway no ha leído el esquema real de la base en este diagnóstico: todo lo anterior sale de su propio registro. Lo que la migración alcanzó a crear hay que verificarlo con las consultas de solo lectura o con el botón «Comprobar esquema real».'
export const SCHEMA_READ_FACT =
  'La persona ya pidió «Comprobar esquema real»: el resultado está en su sección. Úsalo como evidencia, recordando que «Coincide» es solo sobre lo comparado.'

function section(title: string, body: string[]): string {
  return [`## ${title}`, ...body].join('\n')
}

function statementsBlock(data: MigrationRecovery): string[] {
  if (data.statements.length === 0) {
    return [
      data.progress?.manifest_available === false
        ? 'No hay manifiesto de sentencias para esta versión, así que no se conoce el detalle por sentencia.'
        : 'No hay detalle por sentencia.',
    ]
  }
  return data.statements.map((s) => {
    const target = [s.object_type, s.object_name].filter(Boolean).join(' ')
    const flags = [
      s.destructive ? 'destructiva' : null,
      s.op_group ? `se deshace junto con el grupo ${s.op_group}` : null,
      s.reversible ? null : 'sin reverso',
    ].filter(Boolean)
    return `- ${s.seq}. ${PROGRESS_STATE_SPEC[s.progress_state].label} · ${STATEMENT_KIND_LABEL[s.kind]}${
      target ? ` · ${target}` : ''
    }${flags.length > 0 ? ` · ${flags.join(', ')}` : ''}`
  })
}

function attemptsBlock(data: MigrationRecovery): string[] {
  if (data.attempts.length === 0) return ['Sin intentos registrados.']
  return annotateAttempts(data.attempts).map((annotated) => {
    const { attempt } = annotated
    return `- ${plainTimestamp(attempt.at)} · ${attempt.actor_username ?? 'usuario no registrado'} · ${formatVersionLabel(
      attempt.version,
      attempt.version_name,
    )} · ${describeAttemptOutcome(attempt)} · ${describeAttemptChange(annotated)}`
  })
}

function otherDatabasesBlock(data: MigrationRecovery): string[] {
  const { summary, items } = data.blueprint_databases
  const lines = [
    `Resumen: ${summary.total} base(s) · ${summary.up_to_date} al día · ${summary.behind} atrasada(s) · ${summary.never_applied} sin aplicar · ${summary.error} con error`,
  ]
  const failing = items.filter(
    (i) => i.state === 'error' && i.managed_database_id !== data.managed_database_id,
  )
  if (failing.length > 0) {
    lines.push(
      `Otras bases con error: ${failing
        .slice(0, 10)
        .map((i) => `${i.name} (${i.environment_slug ?? 'sin entorno'})`)
        .join(', ')}${failing.length > 10 ? ` y ${failing.length - 10} más` : ''}`,
    )
  }
  return lines
}

function actionsBlock(data: MigrationRecovery, verification?: RecoveryVerify): string[] {
  const states = resolveActionStates(data, { verification })
  const lines: string[] = []
  for (const state of states) {
    const guide = ACTION_GUIDE[state.key]
    lines.push(
      `### ${guide.buttonLabel}`,
      state.available
        ? 'Estado: DISPONIBLE ahora'
        : `Estado: NO DISPONIBLE ahora: ${describeBlockedReason(state.reason)}`,
      `- Dónde: ${guide.where}`,
      `- Qué hace: ${guide.does}`,
      `- Qué NO hace: ${guide.doesNot}`,
      `- Riesgo: ${guide.risk}`,
      '',
    )
  }
  lines.pop()
  return lines
}

function orderBlock(
  data: MigrationRecovery,
  diagnosis: RecoveryDiagnosis | null,
  verification?: RecoveryVerify,
): string[] {
  const manualFirst = diagnosis?.manualReconcileFirst === true
  const lines = buildRecoveryStages(data, { manualReconcileFirst: manualFirst, verification })
    .filter((stage) => stage.step !== null)
    .map((stage) => {
      const status = stage.state.available
        ? stage.isNext
          ? 'DISPONIBLE ahora (siguiente paso)'
          : 'DISPONIBLE ahora'
        : `NO DISPONIBLE ahora: ${describeBlockedReason(stage.state.reason)}`
      const note = diagnosis?.stageNotes[stage.guide.key]
      // Con reconciliación manual primero, los pasos de la interfaz van DESPUÉS del paso a mano.
      const step = manualFirst ? (stage.step ?? 0) + 1 : stage.step
      return `${step}. ${stage.guide.buttonLabel} — ${status}${note ? ` · Ojo: ${note}` : ''}`
    })
  return manualFirst
    ? [
        '1. Reconciliar la base A MANO (fuera de los botones): ver «Reconciliación manual» — es el siguiente paso; ninguna etapa de la interfaz lo sustituye.',
        ...lines,
      ]
    : lines
}

/** Resultado de «Comprobar esquema real» para la IA: lo que la persona ya midió, sin credenciales. */
function verificationBlock(result: RecoveryVerify): string[] {
  const lines = [
    `Comprobado a las ${plainTimestamp(result.verified_at)} sobre «${result.database_name}», versión ${result.version}: ${result.summary.present_same} coinciden · ${result.summary.present_different} difieren · ${result.summary.missing} no existen · ${result.summary.not_verifiable} sin comprobar.`,
  ]
  for (const statement of result.statements) {
    const spec = VERIFICATION_SPEC[statement.verification]
    const parts = [
      `- Sentencia ${statement.seq}: ${spec.label}`,
      statement.objects.length > 0 ? statement.objects.join(', ') : null,
      statement.checkpoint_applied === true ? 'ya está en el avance guardado' : null,
      statement.reason ? (NOT_VERIFIABLE_REASON_TEXT[statement.reason] ?? statement.reason) : null,
      ...statement.differences.map(
        (d) =>
          `${d.object} · ${labelCompared([d.field])}: esperado ${d.expected || '—'}, hay ${d.actual || '—'}`,
      ),
    ].filter(Boolean)
    lines.push(parts.join(' · '))
  }
  const compared = [...new Set(result.statements.flatMap((s) => s.compared))]
  const notCompared = [...new Set(result.statements.flatMap((s) => s.not_compared))]
  lines.push(
    `«Coincide» es solo sobre lo comparado${compared.length ? ` (${labelCompared(compared)})` : ''}.${notCompared.length ? ` No se comparó: ${labelCompared(notCompared)}.` : ''}`,
  )
  return lines
}

export interface BuildAiPromptOptions {
  /** Si la IA puede leer esta base por el MCP (`closed`: no puede; el texto lo dice). */
  agentAccess?: 'open' | 'closed' | 'blocked'
  /** Resultado de la comprobación contra el esquema real, si la persona ya la hizo. */
  verification?: RecoveryVerify
}

export function buildAiPrompt(data: MigrationRecovery, options: BuildAiPromptOptions = {}): string {
  const diagnosis = buildDiagnosis(data)
  const errorClass = classifyError(data.failure?.error)
  return [
    section('Rol', [AI_ROLE]),
    section(
      'Principios',
      principles(options.agentAccess).map((line, index) => `${index + 1}. ${line}`),
    ),
    section('Hecho clave: DDL no transaccional', [DDL_NON_TRANSACTIONAL_FACT]),
    section(
      'Procedimiento al recibir un fallo',
      PROCEDURE.map((line, index) => `${index + 1}. ${line}`),
    ),
    section('Qué pasó y dónde falló', buildFailureLines(data)),
    ...(errorClass
      ? [section('Clasificación de este error', [`${errorClass.title}. ${errorClass.text}`])]
      : []),
    ...(diagnosis ? [section(diagnosis.title, diagnosis.lines)] : []),
    ...(diagnosis ? [section('Árbol de decisión para «ya existe»', ALREADY_EXISTS_TREE)] : []),
    section('Sentencias de la versión', statementsBlock(data)),
    ...(options.verification
      ? [
          section(
            'Esquema real (comprobado por la persona)',
            verificationBlock(options.verification),
          ),
        ]
      : []),
    section('Intentos recientes (el más reciente primero)', attemptsBlock(data)),
    section('Otras bases del mismo blueprint', otherDatabasesBlock(data)),
    section('Acciones de la interfaz y su estado actual', actionsBlock(data, options.verification)),
    section('Orden recomendado', orderBlock(data, diagnosis, options.verification)),
    section(
      'Qué NO proponer',
      DO_NOT_PROPOSE.map((line) => `- ${line}`),
    ),
    section(
      'Cosas que debes cazar',
      THINGS_TO_CATCH.map((line) => `- ${line}`),
    ),
    section('Qué puedes consultar tú', [
      'Con el MCP del gateway puedes verificar antes de recomendar (solo lectura):',
      ...MCP_TOOLS.map(([tool, what]) => `- ${tool}: ${what}`),
      'Nunca uses run_select sobre tablas de negocio.',
    ]),
    ...(diagnosis && diagnosis.readOnlyQueries.length > 0
      ? [
          section('Consultas de solo lectura para la persona', [
            'Se ejecutan en la Consola SQL sobre esta base; no modifican nada:',
            ...diagnosis.readOnlyQueries,
          ]),
        ]
      : []),
    ...(diagnosis
      ? [
          section(
            'Reconciliación manual (la ejecuta la persona; tú solo guías)',
            diagnosis.manualSteps.map((step, index) => `${index + 1}. ${step}`),
          ),
        ]
      : []),
    section(
      'Hechos que debes respetar',
      [...GUIDE_FACTS, options.verification ? SCHEMA_READ_FACT : SCHEMA_NOT_READ_FACT].map(
        (line) => `- ${line}`,
      ),
    ),
    section('Formato de respuesta', RESPONSE_FORMAT),
  ].join('\n\n')
}
