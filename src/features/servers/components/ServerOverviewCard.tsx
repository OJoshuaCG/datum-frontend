import type { ReactNode } from 'react'
import { Badge, Card, DatabaseIcon, HistoryIcon, KeyIcon } from '@/components/ui'
import type { ServerOut } from '@/lib/contracts'
import { formatDateTime } from '@/lib/utils'
import { ServerStatusBadge } from './ServerStatusBadge'

interface ServerOverviewCardProps {
  server: ServerOut
}

/**
 * Ficha técnica del servidor (pestaña «Información»). Agrupa los datos por la pregunta que
 * responden —cómo se llega al motor, con qué cuenta se administra, en qué estado está— en vez de
 * una grilla plana: así el operador encuentra el dato sin leer las ocho etiquetas.
 *
 * Los valores que se copian a otra herramienta (host, puerto, usuario, modo TLS) van en monoespaciada
 * porque son identificadores exactos; las fechas usan cifras tabulares para alinearse.
 */
export function ServerOverviewCard({ server }: ServerOverviewCardProps) {
  const hasTls = Boolean(server.ssl_mode)
  return (
    <Card className="overflow-hidden">
      <div className="grid divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <FactGroup icon={<DatabaseIcon />} title="Conexión">
          <Fact label="Host">
            <Mono>{server.host}</Mono>
          </Fact>
          <Fact label="Puerto">
            <Mono>{server.port}</Mono>
          </Fact>
          <Fact label="Motor">
            <Mono>{server.engine}</Mono>
          </Fact>
          <Fact label="Modo TLS">
            {/* Sin TLS es un dato de riesgo, no un valor más: se marca para que no pase inadvertido. */}
            {hasTls ? <Mono>{server.ssl_mode}</Mono> : <Badge tone="warning">sin TLS</Badge>}
          </Fact>
        </FactGroup>

        <FactGroup icon={<KeyIcon />} title="Cuenta administradora">
          <Fact label="Usuario root">
            <Mono>{server.root_username}</Mono>
          </Fact>
          <Fact label="Contraseña root">
            <Badge tone={server.has_root_password ? 'success' : 'warning'}>
              {server.has_root_password ? 'Configurada' : 'No configurada'}
            </Badge>
          </Fact>
        </FactGroup>

        <FactGroup icon={<HistoryIcon />} title="Estado y registro">
          <Fact label="Estado">
            <ServerStatusBadge status={server.status} showIndicator />
          </Fact>
          <Fact label="Activo">{server.is_active ? 'Sí' : 'No'}</Fact>
          <Fact label="Creado">
            <span className="tabular-nums">{formatDateTime(server.created_at)}</span>
          </Fact>
          <Fact label="Actualizado">
            <span className="tabular-nums">{formatDateTime(server.updated_at)}</span>
          </Fact>
        </FactGroup>
      </div>

      {server.notes && (
        <div className="border-t border-border px-5 py-4">
          <dl>
            <dt className="text-xs font-medium text-muted-foreground">Notas</dt>
            <dd className="mt-1 text-sm whitespace-pre-line text-foreground">{server.notes}</dd>
          </dl>
        </div>
      )}
    </Card>
  )
}

function FactGroup({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3 p-5" aria-label={title}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          {icon}
        </span>
        {title}
      </h3>
      <dl className="flex flex-col">{children}</dl>
    </section>
  )
}

/** Fila de hoja de datos: etiqueta a la izquierda, valor alineado a la derecha. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-4 border-b border-dashed border-border py-2 last:border-b-0">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-sm break-all text-foreground">{children}</dd>
    </div>
  )
}

function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono">{children}</span>
}
