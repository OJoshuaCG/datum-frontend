import { Badge } from '@/components/ui'
import type { RecoveryStatement } from '@/lib/contracts'
import { PROGRESS_STATE_SPEC, STATEMENT_KIND_LABEL } from './recovery-vocab'

/**
 * Lista «sentencia por sentencia». El estado de cada una sale de `progress_state`, que el gateway
 * deduce de su propio avance guardado: NO es el esquema real. Por eso no hay columna «Esquema» ni
 * se afirma que se leyó nada; `verification` llega siempre `not_checked` en esta fase y la
 * estructura queda lista para pintarlo el día que exista, sin tocar el resto de la tarjeta.
 */
export function StatementList({
  statements,
  manifestAvailable,
}: {
  statements: RecoveryStatement[]
  /** `false` explica el vacío: sin manifiesto no hay detalle por sentencia. */
  manifestAvailable: boolean | null
}) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-statements-title">
      <h3 id="recovery-statements-title" className="text-sm font-semibold text-foreground">
        Sentencia por sentencia
      </h3>
      {statements.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          {manifestAvailable === false
            ? 'Esta versión no tiene manifiesto de sentencias, así que el gateway no conoce el detalle por sentencia.'
            : 'No hay detalle por sentencia para esta versión.'}
        </p>
      ) : (
        <>
          <ol className="flex flex-col gap-1.5">
            {statements.map((statement) => (
              <StatementCard key={statement.seq} statement={statement} />
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            El estado sale del avance que el gateway guardó, no de una lectura del esquema de la
            base.
          </p>
        </>
      )}
    </section>
  )
}

function StatementCard({ statement }: { statement: RecoveryStatement }) {
  const progress = PROGRESS_STATE_SPEC[statement.progress_state]
  const target = [statement.object_type, statement.object_name].filter(Boolean).join(' ')
  return (
    <li
      className={
        statement.progress_state === 'failed_here'
          ? 'flex flex-col gap-1 rounded-lg border border-error/40 bg-error/5 p-2.5'
          : 'flex flex-col gap-1 rounded-lg border border-border bg-surface p-2.5'
      }
      aria-current={statement.progress_state === 'failed_here' ? 'step' : undefined}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground">
          {statement.seq}
        </span>
        <Badge tone="neutral">{STATEMENT_KIND_LABEL[statement.kind]}</Badge>
        {target && <span className="text-xs font-medium text-foreground">{target}</span>}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {statement.destructive && <Badge tone="error">destructiva</Badge>}
          {statement.op_group && (
            <Badge tone="info">se deshace junto con el grupo {statement.op_group}</Badge>
          )}
          {!statement.reversible && <Badge tone="warning">sin reverso</Badge>}
          <Badge tone={progress.tone}>
            <span aria-hidden="true">{progress.mark}</span> {progress.label}
          </Badge>
        </span>
      </div>
      <code className="block truncate font-mono text-xs text-muted-foreground">
        {statement.sql_preview}
      </code>
    </li>
  )
}
