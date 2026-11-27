import type { MigrationRecovery } from '@/lib/contracts'
import { engineLabel, formatVersionLabel } from '@/lib/utils'

/**
 * Texto lineal «Qué pasó y dónde falló», armado en el cliente a partir del JSON del contrato (no
 * hay `ai_context` en el servidor). Es el mismo bloque que se muestra en pantalla —para copiarlo
 * de un clic— y el que abre el «Texto para una IA»: una sola función, un solo texto.
 *
 * Solo dice lo que el contrato trae. No incluye credenciales (el contrato no las lleva) ni
 * inventa nada del esquema real: el gateway no lo ha leído en esta fase.
 */

/**
 * Marca de tiempo estable para texto plano: `2026-10-14 10:32:11`. No pasa por `Intl`: dependería
 * de la zona del navegador y el mismo texto copiado en dos máquinas diría horas distintas.
 */
export function plainTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—'
  return iso.replace('T', ' ').replace(/(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/, '')
}

export function buildFailureLines(data: MigrationRecovery): string[] {
  const { failure, server, blueprint, environment, progress } = data
  const lines: string[] = []

  lines.push(`Base: ${data.database_name} (${environment?.slug ?? 'sin entorno'})`)

  const engineVersion = failure?.engine_version ?? server.engine_version
  lines.push(
    `Servidor: ${server.name} · ${engineLabel(server.engine)} ${engineVersion ?? '(versión del motor no registrada)'}`,
  )
  // Sin repetir cuando el nombre ya es el slug.
  lines.push(
    blueprint.name === blueprint.slug
      ? `Blueprint: ${blueprint.slug}`
      : `Blueprint: ${blueprint.name} (${blueprint.slug})`,
  )

  if (failure) {
    lines.push(`Versión: ${formatVersionLabel(failure.version, failure.version_name)}`)

    const where =
      failure.failed_statement_index != null
        ? failure.total_statements != null
          ? `sentencia ${failure.failed_statement_index} de ${failure.total_statements}`
          : `sentencia ${failure.failed_statement_index}`
        : 'sentencia no registrada'
    const parts = [
      where,
      plainTimestamp(failure.failed_at),
      failure.actor_username ?? 'usuario no registrado',
    ]
    if (failure.execution_ms != null) parts.push(`${failure.execution_ms} ms`)
    lines.push(`Falló: ${parts.join(' · ')}`)

    lines.push(`Error: ${failure.error ?? 'sin mensaje registrado'}`)

    const failed = data.statements.find((s) => s.progress_state === 'failed_here')
    if (failed) lines.push(`SQL (${failed.seq}): ${failed.sql_preview}`)
  } else {
    lines.push('Versión: no hay un fallo registrado en el historial')
  }

  lines.push(
    `Última aplicada bien: ${
      data.current_version
        ? formatVersionLabel(data.current_version.version, data.current_version.name)
        : 'ninguna'
    }`,
  )

  if (progress) {
    lines.push(
      `Avance guardado: ${progress.applied_statements} de ${progress.total_statements} sentencias · ${
        progress.manifest_available
          ? 'con manifiesto de sentencias'
          : 'sin manifiesto de sentencias'
      }`,
    )
  } else {
    lines.push('Avance guardado: ninguno')
  }

  lines.push(`Estado: ${STATE_TEXT[data.state]}`)
  if (failure?.request_id) lines.push(`ID de solicitud: ${failure.request_id}`)
  return lines
}

const STATE_TEXT: Record<MigrationRecovery['state'], string> = {
  quarantined_by_migration: 'en cuarentena por una migración fallida',
  quarantined_other: 'en cuarentena por una causa que no es una migración',
  healthy: 'sin cuarentena',
}

export function buildFailureText(data: MigrationRecovery): string {
  return buildFailureLines(data).join('\n')
}
