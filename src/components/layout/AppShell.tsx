import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary } from 'react-error-boundary'
import { Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'
import { ActivityBar } from '@/features/operations/ActivityBar'
import { SodWarningsBanner } from '@/features/auth/components/SodWarningsBanner'
import { BootstrapWindowBanner } from '@/features/auth/components/BootstrapWindowBanner'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { SectionErrorFallback } from './SectionErrorFallback'

const COLLAPSE_KEY = 'sidebar-collapsed'
const MAIN_CONTENT_ID = 'contenido-principal'

function readCollapsed(): boolean {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(COLLAPSE_KEY) === '1'
}

/** Layout principal de la app autenticada: sidebar + topbar + contenido con boundary. */
export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const location = useLocation()

  useEffect(() => {
    window.localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0')
  }, [collapsed])

  // Esc cierra el menú móvil: sin esto, quien navega con teclado queda atrapado en el drawer.
  useEffect(() => {
    if (!mobileOpen) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen])

  return (
    // `minmax(0,1fr)` y no `1fr`: `1fr` es `minmax(auto,1fr)`, y ese `auto` impide que la columna
    // de contenido se encoja por debajo del `min-content` de lo que contiene. El `min-content` de
    // un `<pre>` con `white-space: pre` es su línea más larga, así que un SQL ancho ensanchaba la
    // columna —y con ella la página entera, topbar incluida— en vez de desplazarse dentro de su
    // propio bloque. El `min-w-0` de la columna y del `<main>` cierra la misma fuga por dentro.
    <div
      className={cn(
        'min-h-screen bg-background lg:grid',
        collapsed ? 'lg:grid-cols-[4.5rem_minmax(0,1fr)]' : 'lg:grid-cols-[16rem_minmax(0,1fr)]',
      )}
    >
      {/* Primer elemento enfocable: permite saltar la navegación de 14 entradas con el teclado. */}
      <a
        href={`#${MAIN_CONTENT_ID}`}
        className="sr-only z-50 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Saltar al contenido
      </a>

      <aside className="hidden border-r border-border bg-surface lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          <Sidebar collapsed={collapsed} onToggleCollapse={() => setCollapsed((value) => !value)} />
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
        >
          <button
            type="button"
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-overlay"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute left-0 top-0 h-full w-64 border-r border-border bg-surface">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-col">
        <Topbar
          onMenuClick={() => setMobileOpen(true)}
          onToggleSidebar={() => setCollapsed((value) => !value)}
          sidebarCollapsed={collapsed}
        />
        {/* Fuera del `<main>` y pegada a la topbar: tiene que verse en CUALQUIER vista y al hacer
            scroll, que es justo donde se perdía el avance de lo que se está ejecutando. */}
        <ActivityBar />
        {/* Sin tope de ancho: el margen fijo (`max-w-7xl`) dejaba una franja en blanco enorme al
            colapsar el sidebar, en vez de aprovechar el espacio que el colapso libera. El
            padding solo sigue existiendo para separar el contenido de los bordes de la
            ventana. */}
        <main
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          className="w-full min-w-0 flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {/* Fuera del boundary por sección: es un estado de la cuenta, no de la vista, y tiene que
              seguir a la vista aunque la sección falle. */}
          <SodWarningsBanner />
          <BootstrapWindowBanner />
          <ErrorBoundary FallbackComponent={SectionErrorFallback} resetKeys={[location.pathname]}>
            {/* Las vistas se cargan por ruta (`React.lazy` en el router): el fallback vive DENTRO
                del shell para que el sidebar y la topbar no parpadeen al navegar. */}
            <Suspense
              fallback={
                <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
                  <Spinner className="h-8 w-8" label="Cargando vista" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
