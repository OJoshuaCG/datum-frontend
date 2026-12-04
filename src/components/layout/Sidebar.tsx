import { NavLink } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useCapabilities } from '@/features/auth/hooks/use-capabilities'
import { usePendingApprovalCount } from '@/features/pending-approvals/hooks/use-pending-approvals'
import { toApiError } from '@/lib/api/errors'
import { CAPABILITIES, type Capability } from '@/lib/contracts'
import { cn } from '@/lib/utils'
import { BrandLogo } from './BrandLogo'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  /**
   * Capacidades que justifican la entrada: se muestra si el usuario tiene AL MENOS UNA; sin
   * ninguna, el módulo no le sirve y se esconde. Es una PISTA de navegación, no autorización — un
   * enlace directo igual llega a la página, que muestra el 403 compartido. Con un backend que no
   * publica capacidades no se esconde nada (falla abierto).
   */
  anyOf?: readonly Capability[]
}

const iconClass = 'h-5 w-5 shrink-0'

/** Ruta de la bandeja: el menú le agrega el contador y la esconde si la persona no ve ningún tipo. */
const PENDING_APPROVALS_NAV_PATH = '/pending-approvals'

/** Por encima de esto el contador se muestra como «99+»: un número largo desborda la pastilla. */
const PENDING_BADGE_MAX = 99

const NAV_ITEMS: NavItem[] = [
  {
    to: PENDING_APPROVALS_NAV_PATH,
    label: 'Pendientes',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <path
          d="M4 13l2.5-7.5A1.5 1.5 0 0 1 7.9 4.5h8.2a1.5 1.5 0 0 1 1.4 1L20 13v5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18v-5z"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M4 13h4.5l1 2h5l1-2H20"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/servers',
    label: 'Servidores',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <rect x="3" y="4" width="18" height="6" rx="1.5" strokeWidth="1.6" />
        <rect x="3" y="14" width="18" height="6" rx="1.5" strokeWidth="1.6" />
        <path d="M7 7h.01M7 17h.01" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/server-users',
    label: 'Usuarios del motor',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <circle cx="9" cy="8" r="3" strokeWidth="1.6" />
        <path
          d="M3.5 19a5.5 5.5 0 0 1 11 0M16 11a3 3 0 1 0-2-5.2M20.5 19a5.5 5.5 0 0 0-4-5.3"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    to: '/database-models',
    label: 'Blueprints',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <rect x="4" y="4" width="7" height="7" rx="1.5" strokeWidth="1.6" />
        <rect x="13" y="4" width="7" height="7" rx="1.5" strokeWidth="1.6" />
        <rect x="4" y="13" width="7" height="7" rx="1.5" strokeWidth="1.6" />
        <rect x="13" y="13" width="7" height="7" rx="1.5" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    to: '/managed-databases',
    label: 'Bases de datos',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <ellipse cx="12" cy="5.5" rx="7" ry="2.5" strokeWidth="1.6" />
        <path
          d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"
          strokeWidth="1.6"
        />
      </svg>
    ),
  },
  {
    to: '/schema-comparisons',
    label: 'Comparar esquemas',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <rect x="2" y="5" width="8" height="14" rx="1.5" strokeWidth="1.6" />
        <rect x="14" y="5" width="8" height="14" rx="1.5" strokeWidth="1.6" />
        <path
          d="M10 12h4M12 10l2 2-2 2"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/database-clones',
    label: 'Clonaciones',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <ellipse cx="8" cy="5.5" rx="5" ry="2" strokeWidth="1.6" />
        <path d="M3 5.5v9c0 1.1 2.2 2 5 2s5-.9 5-2v-9" strokeWidth="1.6" />
        <path
          d="M15 10l4 4m0 0l-4 4m4-4H10"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/sql-console',
    label: 'Consola SQL',
    // Ejecutar o solo ver el historial: las dos justifican la entrada. Quien tiene solo
    // `sql_console.history` (los tres roles) entra directo a la pestaña de historial; la página
    // decide la pestaña por defecto y explica por qué no puede ejecutar.
    anyOf: [CAPABILITIES.sqlConsoleExecute, CAPABILITIES.sqlConsoleHistory],
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <rect x="3" y="4" width="18" height="16" rx="2" strokeWidth="1.6" />
        <path
          d="M7 9.5l2.5 2.5L7 14.5M12.5 15H17"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/permission-profiles',
    label: 'Perfiles de permisos',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <path d="M9 12h6M9 16h6M9 8h6" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="4" y="3" width="16" height="18" rx="2" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    to: '/collation-conversions',
    label: 'Convertir collation',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <ellipse cx="12" cy="5.5" rx="7" ry="2.5" strokeWidth="1.6" />
        <path d="M5 5.5v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6" strokeWidth="1.6" />
        <path
          d="M8 16l3 3-3 3M16 16l-3 3 3 3"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    // «del gateway» no es adorno: la entrada de arriba dice «Usuarios del motor» y son dos
    // poblaciones distintas. Sin el sufijo, las dos se leen igual y se entra a la equivocada.
    to: '/gateway-users',
    label: 'Usuarios del gateway',
    anyOf: [CAPABILITIES.accessAdmin],
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <circle cx="9" cy="8" r="3.2" strokeWidth="1.6" />
        <path d="M3.5 19a5.5 5.5 0 0111 0" strokeWidth="1.6" strokeLinecap="round" />
        <path
          d="M16 11.5l1.8 1.8 3.2-3.4"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/api-tokens',
    label: 'Tokens de agente',
    // `tokens.own` la tienen los tres roles: cualquiera ve sus propios tokens. `access.admin` ve
    // los de todos. El servidor filtra por dueño; la entrada solo decide si se ofrece la pantalla.
    anyOf: [CAPABILITIES.accessAdmin, CAPABILITIES.tokensOwn],
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <circle cx="7.5" cy="12" r="3.5" strokeWidth="1.6" />
        <path d="M11 12h9M17 12v3M20 12v2.5" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/integration-tokens',
    label: 'Tokens de integración',
    // Pista de UI (ADR-0007): `integration_tokens.own` la dan los roles que el servidor decida;
    // `access.admin` ve los de todos. El servidor filtra y autoriza.
    anyOf: [CAPABILITIES.accessAdmin, CAPABILITIES.integrationTokensOwn],
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <path
          d="M9 8L5 12l4 4M15 8l4 4-4 4"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M13 6l-2 12" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    // Lee el rastro quien NO hace los cambios de acceso: `audit.read` es solo de
    // `security_officer`, así que un `access_admin` a secas no la ve (v29 §11.2).
    to: '/audit-log',
    label: 'Auditoría',
    anyOf: [CAPABILITIES.auditRead],
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <rect x="5" y="3" width="14" height="18" rx="2" strokeWidth="1.6" />
        <path d="M9 8h6M9 12h6M9 16h3" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="16.5" cy="16.5" r="2.5" strokeWidth="1.6" />
        <path d="M18.3 18.3L20 20" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin',
    label: 'Administración',
    icon: (
      <svg viewBox="0 0 24 24" className={iconClass} fill="none" stroke="currentColor" aria-hidden>
        <circle cx="12" cy="12" r="3" strokeWidth="1.6" />
        <path
          d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
]

/**
 * Secciones del menú. Agrupan por la pregunta que el usuario se hace («¿dónde están mis
 * servidores?», «¿quién puede entrar?»), no por orden de alta. Solo cambia el orden visual: las
 * entradas, sus rutas y su visibilidad por capacidad siguen en `NAV_ITEMS`. Una entrada que no
 * figure aquí cae en una sección final sin título, así que olvidarla nunca la esconde.
 */
const NAV_SECTIONS: ReadonlyArray<{ title: string; paths: readonly string[] }> = [
  { title: 'Aprobaciones', paths: [PENDING_APPROVALS_NAV_PATH] },
  {
    title: 'Infraestructura',
    paths: ['/servers', '/server-users', '/managed-databases', '/permission-profiles'],
  },
  {
    title: 'Datos y esquemas',
    paths: [
      '/database-models',
      '/schema-comparisons',
      '/database-clones',
      '/collation-conversions',
      '/sql-console',
    ],
  },
  {
    title: 'Acceso',
    paths: ['/gateway-users', '/api-tokens', '/integration-tokens', '/audit-log', '/admin'],
  },
]

interface SidebarProps {
  onNavigate?: () => void
  /** Modo comprimido: solo iconos (desktop). */
  collapsed?: boolean
  /** Si se provee, muestra el botón de comprimir/expandir en la cabecera. */
  onToggleCollapse?: () => void
}

const brandIcon = <BrandLogo variant="icon" className="h-8" />

export function Sidebar({ onNavigate, collapsed = false, onToggleCollapse }: SidebarProps) {
  const { can } = useCapabilities()
  const pendingCount = usePendingApprovalCount()
  // Sin ningún tipo visible (403 o `types_visible` vacío) la bandeja no le sirve a esta persona.
  // Mientras carga o si el contador falla por otra causa, la entrada se queda (sin número).
  // Se mira solo el status: el contrato dice «403 si no ves ningún tipo», sin exigir un código.
  const hidePendingApprovals =
    (pendingCount.error !== null && toApiError(pendingCount.error).status === 403) ||
    (pendingCount.data !== undefined && pendingCount.data.types_visible.length === 0)
  const pendingTotal = pendingCount.data?.total ?? 0
  const items = NAV_ITEMS.filter(
    (item) =>
      (item.to !== PENDING_APPROVALS_NAV_PATH || !hidePendingApprovals) &&
      (!item.anyOf || item.anyOf.some(can)),
  )
  const groupedPaths = new Set(NAV_SECTIONS.flatMap((section) => section.paths))
  const sections: Array<{ title?: string; items: NavItem[] }> = NAV_SECTIONS.map((section) => ({
    title: section.title,
    items: section.paths.flatMap((path) => items.filter((item) => item.to === path)),
  }))
  const ungroupedItems = items.filter((item) => !groupedPaths.has(item.to))
  if (ungroupedItems.length > 0) sections.push({ items: ungroupedItems })
  // Un grupo sin entradas visibles (por capacidades) no deja ni su título.
  const visibleSections = sections.filter((section) => section.items.length > 0)
  return (
    <nav
      className={cn('flex h-full flex-col gap-1', collapsed ? 'p-3' : 'p-4')}
      aria-label="Navegación principal"
    >
      <div className={cn('mb-4 flex items-center gap-2', collapsed ? 'flex-col' : 'px-2')}>
        {collapsed ? (
          onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expandir menú lateral"
              title="Expandir menú lateral"
              className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {brandIcon}
            </button>
          ) : (
            brandIcon
          )
        ) : (
          <>
            <BrandLogo variant="full" className="h-8" />
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Comprimir menú lateral"
                title="Comprimir menú lateral"
                className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  aria-hidden
                >
                  <path
                    d="M14 8l-4 4 4 4"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
          </>
        )}
      </div>
      {/* Región viva fuera del enlace: el lector de pantalla oye el cambio sin mover el foco. Se
          vacía en 0 para que el número deje de anunciarse. */}
      <span className="sr-only" role="status" aria-live="polite">
        {pendingTotal > 0
          ? `${pendingTotal} ${pendingTotal === 1 ? 'pendiente' : 'pendientes'} de aprobación`
          : ''}
      </span>
      {visibleSections.map((section, sectionIndex) => (
        <div key={section.title ?? 'otros'} className="flex flex-col gap-1">
          {section.title &&
            (collapsed ? (
              // Comprimido no hay lugar para el título: una línea separa los grupos.
              sectionIndex > 0 && <hr className="my-2 border-border" aria-hidden />
            ) : (
              <p className="mt-3 px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {section.title}
              </p>
            ))}
          {section.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              aria-label={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'relative flex items-center gap-3 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  collapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground',
                )
              }
            >
              {item.icon}
              {!collapsed && item.label}
              {item.to === PENDING_APPROVALS_NAV_PATH && pendingTotal > 0 && (
                <span
                  aria-hidden
                  className={cn(
                    'rounded-full bg-primary px-1.5 text-xs font-semibold leading-5 text-primary-foreground',
                    collapsed ? 'absolute right-1 top-1 min-w-5 text-center' : 'ml-auto',
                  )}
                >
                  {pendingTotal > PENDING_BADGE_MAX ? `${PENDING_BADGE_MAX}+` : pendingTotal}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}
