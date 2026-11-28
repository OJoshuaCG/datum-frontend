import { Badge, Button } from '@/components/ui'
import { toApiError } from '@/lib/api/errors'
import type { RecoveryVerify, RecoveryVerifyStatement } from '@/lib/contracts'
import { labelCompared, NOT_VERIFIABLE_REASON_TEXT, VERIFICATION_SPEC } from './recovery-vocab'

export interface SchemaVerificationBlockProps {
  /** Versión cuyas sentencias se comprueban (la que falló); `null` si no se conoce. */
  version: string | null
  result: RecoveryVerify | undefined
  isLoading: boolean
  error: unknown
  /** `false` deshabilita el botón (sin capacidad, archivada…): la comprobación abre conexión. */
  canExecute: boolean
  executeBlockedId?: string
  onVerify: (version: string) => void
}

/**
 * «Esquema real»: comprueba, objeto por objeto, lo que cada sentencia de la versión crea contra lo
 * que HAY en la base. Es explícito y de solo lectura: el diagnóstico de arriba no abre conexión al
 * motor, esto sí, así que no se dispara solo.
 *
 * «Coincide» es sobre lo COMPARADO, y la pantalla lo dice con las listas del backend
 * (`compared`/`not_compared`): afirmar «idéntico» sería prometer más de lo que se lee.
 */
export function SchemaVerificationBlock({
  version,
  result,
  isLoading,
  error,
  canExecute,
  executeBlockedId,
  onVerify,
}: SchemaVerificationBlockProps) {
  // El resultado de otra versión no describe esta: se descarta en vez de pintarlo.
  const shown = result && result.version === version ? result : undefined
  const comparedUnion = shown ? union(shown.statements.map((s) => s.compared)) : []
  const notComparedUnion = shown ? union(shown.statements.map((s) => s.not_compared)) : []

  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-verify-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id="recovery-verify-title" className="text-sm font-semibold text-foreground">
            Esquema real
          </h3>
          <p className="text-xs text-muted-foreground">
            Lee el esquema de esta base (solo lectura) y lo compara con lo que crea cada sentencia.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          isLoading={isLoading}
          disabled={version === null || !canExecute}
          aria-describedby={!canExecute ? executeBlockedId : undefined}
          onClick={() => version !== null && onVerify(version)}
        >
          Comprobar esquema real
        </Button>
      </div>

      {error != null && (
        <p
          className="rounded-lg border border-error/40 bg-error/5 p-2 text-xs text-error"
          role="alert"
        >
          {toApiError(error).message}
        </p>
      )}

      {shown && (
        <>
          <p className="text-xs text-foreground" role="status">
            {shown.summary.present_same} coinciden · {shown.summary.present_different} difieren ·{' '}
            {shown.summary.missing} no existen · {shown.summary.not_verifiable} sin comprobar ·
            comprobado a las {timeOf(shown.verified_at)}
            {shown.truncated && ' · la versión tiene más sentencias de las que se comprobaron'}
          </p>
          {shown.beyond_checkpoint.length > 0 && (
            <div
              className="rounded-lg border border-warning/40 bg-warning/5 p-2 text-xs text-foreground"
              role="alert"
            >
              <strong>El avance guardado va atrasado.</strong> La sentencia{' '}
              {shown.beyond_checkpoint.length === 1 ? '' : 's '}
              {shown.beyond_checkpoint.join(', ')} ya{' '}
              {shown.beyond_checkpoint.length === 1 ? 'está' : 'están'} en la base aunque el avance
              no la registre: un intento anterior pudo ejecutar más de lo que anotó (el DDL de MySQL
              y MariaDB no es transaccional). No des por pendiente lo que ya existe.
            </div>
          )}
          <ol className="flex flex-col gap-1.5">
            {shown.statements.map((statement) => (
              <VerificationCard key={statement.seq} statement={statement} />
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            «Coincide» es sobre lo comparado
            {comparedUnion.length > 0 && <> ({labelCompared(comparedUnion)})</>}.
            {notComparedUnion.length > 0 && <> No se compara: {labelCompared(notComparedUnion)}.</>}
          </p>
        </>
      )}
    </section>
  )
}

function VerificationCard({ statement }: { statement: RecoveryVerifyStatement }) {
  const spec = VERIFICATION_SPEC[statement.verification]
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground">
          {statement.seq}
        </span>
        {statement.objects.length > 0 && (
          <span className="text-xs font-medium text-foreground">
            {statement.objects.join(', ')}
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {statement.checkpoint_applied === true && (
            <Badge tone="info">en el avance guardado</Badge>
          )}
          <Badge tone={spec.tone}>
            <span aria-hidden="true">{spec.mark}</span> {spec.label}
          </Badge>
        </span>
      </div>
      <code className="block truncate font-mono text-xs text-muted-foreground">
        {statement.sql_preview}
      </code>
      {statement.verification === 'not_verifiable' && statement.reason && (
        <p className="text-xs text-muted-foreground">
          {NOT_VERIFIABLE_REASON_TEXT[statement.reason] ?? statement.reason}
        </p>
      )}
      {statement.differences.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs text-foreground">
          {statement.differences.map((difference) => (
            <li key={`${difference.object}-${difference.field}`}>
              <span className="font-medium">
                {difference.object} · {labelCompared([difference.field])}
              </span>
              : esperado <code className="font-mono">{difference.expected || '—'}</code>, hay{' '}
              <code className="font-mono">{difference.actual || '—'}</code>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function union(lists: string[][]): string[] {
  return [...new Set(lists.flat())]
}

function timeOf(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
}
