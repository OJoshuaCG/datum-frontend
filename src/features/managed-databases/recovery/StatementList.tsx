import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button } from '@/components/ui'
import type { RecoveryStatement } from '@/lib/contracts'
import { PROGRESS_STATE_SPEC, STATEMENT_KIND_LABEL } from './recovery-vocab'

interface StatementListProps {
  statements: RecoveryStatement[]
  /** El diagnóstico recortó la lista (tope de sentencias). */
  truncated?: boolean
  /** Ruta a la versión en el blueprint, donde está el SQL completo y se edita. */
  versionHref?: string | null
}

/**
 * «Sentencia por sentencia»: el SQL de la versión numerado como el avance guardado.
 *
 * El estado de cada una sale de `progress_state`, que el gateway deduce de su propio avance
 * guardado: NO es el esquema real (para eso está «Esquema real»). Sin manifiesto las sentencias
 * salen del SQL (`source: 'sql'`): no se conoce el reverso de ninguna y se dice UNA vez, en vez de
 * una insignia «sin reverso» en cada tarjeta que no aportaría nada.
 *
 * La que falló viene abierta, con su SQL completo seleccionable de un clic: es lo que antes había
 * que ir a buscar al blueprint. «Abrir todas» y «Plegar» remontan las tarjetas con otra apertura
 * inicial; así cada `<details>` sigue siendo del navegador y no hay estado duplicado.
 */
export function StatementList({ statements, truncated = false, versionHref }: StatementListProps) {
  const [allOpen, setAllOpen] = useState<boolean | null>(null)
  const withoutManifest = statements.some((s) => s.source === 'sql')
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-statements-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id="recovery-statements-title" className="text-sm font-semibold text-foreground">
            Sentencia por sentencia
          </h3>
          <p className="text-xs text-muted-foreground">
            El SQL de la versión, numerado igual que el avance guardado. La que falló viene abierta.
          </p>
        </div>
        {statements.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAllOpen((current) => (current === true ? false : true))}
            >
              {allOpen === true ? 'Plegar' : 'Abrir todas'}
            </Button>
            {versionHref && (
              <Link to={versionHref} className="text-xs text-primary hover:underline">
                Ver la versión en el blueprint →
              </Link>
            )}
          </div>
        )}
      </div>
      {statements.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          No hay sentencias que mostrar para esta versión.
        </p>
      ) : (
        <>
          <ol className="flex flex-col gap-1.5">
            {statements.map((statement) => (
              <StatementCard
                key={`${statement.seq}-${String(allOpen)}`}
                statement={statement}
                defaultOpen={allOpen ?? statement.progress_state === 'failed_here'}
              />
            ))}
          </ol>
          {truncated && (
            <p className="text-xs text-muted-foreground">
              La versión tiene más sentencias de las que se listan aquí: el resto está en el
              blueprint.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            El estado sale del avance que el gateway guardó, no de una lectura del esquema de la
            base.
            {withoutManifest &&
              ' Esta versión no tiene manifiesto: las sentencias salen del SQL y no se conoce el reverso de ninguna.'}
          </p>
        </>
      )}
    </section>
  )
}

function StatementCard({
  statement,
  defaultOpen,
}: {
  statement: RecoveryStatement
  defaultOpen: boolean
}) {
  const progress = PROGRESS_STATE_SPEC[statement.progress_state]
  const target = [statement.object_type, statement.object_name].filter(Boolean).join(' ')
  const failed = statement.progress_state === 'failed_here'
  return (
    <li
      className={
        failed
          ? 'rounded-lg border border-error/40 bg-error/5'
          : 'rounded-lg border border-border bg-surface'
      }
      aria-current={failed ? 'step' : undefined}
    >
      <details open={defaultOpen}>
        <summary className="flex cursor-pointer flex-wrap items-center gap-1.5 p-2.5 focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
            {statement.source === 'manifest' && !statement.reversible && (
              <Badge tone="warning">sin reverso</Badge>
            )}
            <Badge tone={progress.tone}>
              <span aria-hidden="true">{progress.mark}</span> {progress.label}
            </Badge>
          </span>
        </summary>
        <pre
          tabIndex={0}
          aria-label={`SQL de la sentencia ${statement.seq}`}
          className="max-h-64 select-all overflow-auto whitespace-pre-wrap break-words border-t border-border bg-surface-muted p-2.5 font-mono text-xs leading-5 text-foreground"
        >
          {statement.sql ?? statement.sql_preview}
        </pre>
        {statement.sql_truncated && (
          <p className="border-t border-border px-2.5 py-1.5 text-xs text-muted-foreground">
            El SQL se recortó aquí: la sentencia completa está en el blueprint.
          </p>
        )}
      </details>
    </li>
  )
}
