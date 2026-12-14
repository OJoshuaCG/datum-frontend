import { Badge, Callout, CodeBlock, ErrorState, Spinner } from '@/components/ui'
import { ForbiddenState } from '@/features/auth'
import type { UnreviewedVersionDetail } from '@/lib/contracts'
import { blocksSummary, isPendingForbidden } from '../messages'

interface UnreviewedVersionSectionProps {
  detail: UnreviewedVersionDetail | undefined
  isLoading: boolean
  error: unknown
  onRetry: () => void
}

/**
 * Lo que se va a aprobar de una versión sin revisar, con su carga/error: es el detalle individual
 * de un `baseline_review` o `capture_review`. Lo que muestra sale solo del backend.
 */
export function UnreviewedVersionSection({
  detail,
  isLoading,
  error,
  onRetry,
}: UnreviewedVersionSectionProps) {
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
  return <UnreviewedVersionContent detail={detail} />
}

/**
 * El SQL de la versión y, si guarda datos, cada SELECT por separado. Sirve tanto al detalle
 * individual como a la revisión dentro del diálogo de lote (donde el SQL ya viene cargado).
 */
export function UnreviewedVersionContent({
  detail,
  hideDataWarning = false,
}: {
  detail: UnreviewedVersionDetail
  /** El lote ya avisa una sola vez arriba; repetirlo en cada ítem solo tapa el SQL. */
  hideDataWarning?: boolean
}) {
  const selectStatements = Object.entries(detail.statements).flatMap(([origin, statements]) =>
    statements
      .filter((statement) => statement.is_select)
      .map((statement) => ({ origin, ...statement })),
  )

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

      {detail.blocks.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Mientras no se apruebe no se puede:{' '}
          <strong className="text-foreground">{blocksSummary(detail.blocks)}</strong>.
        </p>
      )}

      {detail.captures_selects && !hideDataWarning && (
        <Callout tone="warning" title="Esta versión guarda datos de negocio">
          <p>
            Sus consultas SELECT ({detail.select_count}) se ejecutan al aplicar y el resultado se
            guarda cifrado. Aprobás exactamente las consultas que ves acá: si el SQL cambia, no se
            aprueba nada.
          </p>
        </Callout>
      )}

      <div className="flex flex-col gap-3">
        <CodeBlock title="SQL" code={detail.sql} />
        {detail.sql_mysql && <CodeBlock title="Override MySQL / MariaDB" code={detail.sql_mysql} />}
        {detail.sql_postgresql && (
          <CodeBlock title="Override PostgreSQL" code={detail.sql_postgresql} />
        )}
      </div>

      {selectStatements.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-foreground">
            Consultas que guardan datos ({selectStatements.length})
          </p>
          {selectStatements.map((statement) => (
            <CodeBlock
              key={`${statement.origin}-${statement.index}`}
              title={`SELECT ${statement.index + 1} · ${statement.origin}`}
              extra={<Badge tone="warning">Guarda datos</Badge>}
              code={statement.text}
              hideLineNumbers
            />
          ))}
        </div>
      )}
    </div>
  )
}
