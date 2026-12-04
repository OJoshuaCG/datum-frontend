import { Callout, CodeBlock, ErrorState, Spinner } from '@/components/ui'
import { ForbiddenState } from '@/features/auth'
import type { DestructiveMigrationDetail } from '@/lib/contracts'
import { isPendingForbidden } from '../messages'

interface DestructiveMigrationSectionProps {
  detail: DestructiveMigrationDetail | undefined
  isLoading: boolean
  error: unknown
  onRetry: () => void
}

/**
 * El SQL exacto que se va a aprobar, los motivos por los que se considera destructivo y las bases
 * que hoy lo tienen bloqueado. Todo sale del detalle del backend: no se muestra nada que no haya
 * devuelto. La huella (`sql_hash`) no se pinta; viaja sola al aprobar y ata la aprobación a este SQL.
 */
export function DestructiveMigrationSection({
  detail,
  isLoading,
  error,
  onRetry,
}: DestructiveMigrationSectionProps) {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner className="h-4 w-4" label="Cargando el SQL" /> Cargando el SQL…
      </div>
    )
  }
  if (error) {
    // Sin el SQL a la vista no se puede aprobar: el error ocupa el lugar del detalle.
    if (isPendingForbidden(error)) return <ForbiddenState title="No podés ver este SQL" />
    return <ErrorState error={error} onRetry={onRetry} title="No se pudo cargar el SQL" />
  }
  if (!detail) return null

  const reasonsByEngine = Object.entries(detail.reasons_by_engine)
  const shownDatabases = detail.affected_databases
  const hiddenDatabasesCount = detail.affected_databases_total - shownDatabases.length

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Versión <strong className="text-foreground">{detail.version}</strong> «{detail.name}» del
        blueprint <strong className="text-foreground">{detail.model_name}</strong>. Creada por{' '}
        <strong className="text-foreground">
          {detail.author.username ?? 'alguien desconocido'}
        </strong>
        , último editor del SQL{' '}
        <strong className="text-foreground">
          {detail.last_sql_editor.username ?? 'alguien desconocido'}
        </strong>
        .
      </p>

      {reasonsByEngine.length > 0 && (
        <Callout tone="warning" title="Por qué es destructiva">
          <ul className="list-disc pl-5">
            {reasonsByEngine.map(([engine, reasons]) => (
              <li key={engine}>
                <strong>{engine}</strong>: {reasons.join(', ')}
              </li>
            ))}
          </ul>
        </Callout>
      )}

      <div className="flex flex-col gap-3">
        <CodeBlock title={`SQL (${detail.direction})`} code={detail.sql} />
        {detail.sql_mysql && <CodeBlock title="Override MySQL / MariaDB" code={detail.sql_mysql} />}
        {detail.sql_postgresql && (
          <CodeBlock title="Override PostgreSQL" code={detail.sql_postgresql} />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium text-foreground">
          Bases bloqueadas hoy ({detail.affected_databases_total})
        </p>
        <ul className="list-disc pl-5 text-sm text-muted-foreground">
          {shownDatabases.map((database) => (
            <li key={database.id}>
              <span className="font-mono text-foreground">{database.name}</span>
              {database.environment_slug ? ` · entorno ${database.environment_slug}` : ''}
              {database.cached_version ? ` · en la versión ${database.cached_version}` : ''}
            </li>
          ))}
        </ul>
        {hiddenDatabasesCount > 0 && (
          <p className="text-xs text-muted-foreground">
            y {hiddenDatabasesCount} más que no se listan acá.
          </p>
        )}
      </div>
    </div>
  )
}
