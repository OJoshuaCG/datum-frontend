import { useEffect } from 'react'
import { useBlocker, type Blocker } from 'react-router-dom'

/**
 * Pide confirmación antes de abandonar una pantalla con cambios sin guardar. Cubre las dos formas
 * de salir: la navegación de la SPA (enlaces, sidebar, «atrás» y «adelante» del navegador) con el
 * `useBlocker` del data router, y cerrar o recargar la pestaña con `beforeunload`, que el
 * navegador resuelve con su propio diálogo y no deja personalizar el texto.
 *
 * Solo funciona bajo un data router (`createBrowserRouter`), que es el de la app. Para pintar la
 * confirmación sin repetir el diálogo en cada pantalla, usar `UnsavedChangesGuard`.
 */
export function useUnsavedChangesGuard(hasUnsavedChanges: boolean): Blocker {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!hasUnsavedChanges) return false
    // Se compara también el query string: un «atrás» entre dos vistas de la misma ruta también
    // abandona lo que se estaba escribiendo.
    const currentUrl = currentLocation.pathname + currentLocation.search
    const nextUrl = nextLocation.pathname + nextLocation.search
    return currentUrl !== nextUrl
  })

  useEffect(() => {
    if (!hasUnsavedChanges) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasUnsavedChanges])

  return blocker
}
