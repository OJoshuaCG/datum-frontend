import { useSyncExternalStore } from 'react'

/** Cada cuánto se refresca el reloj compartido. Alcanza para minutos; no pinta cada segundo. */
const TICK_MS = 30_000

let current = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function tick() {
  current = Date.now()
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (timer === undefined) {
    // Al primer suscriptor el valor puede venir viejo (del arranque del módulo): se refresca ya.
    current = Date.now()
    timer = setInterval(tick, TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
  }
}

function getSnapshot() {
  return current
}

/**
 * Hora actual en ms, refrescada cada 30 s.
 *
 * Existe porque `Date.now()` en el render es impuro (`react-hooks` lo marca como error) y un
 * `setState` síncrono en un efecto también. `useSyncExternalStore` lee un valor que cambia
 * fuera de React: el reloj es una fuente externa, y todos los componentes comparten un único
 * temporizador.
 */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
