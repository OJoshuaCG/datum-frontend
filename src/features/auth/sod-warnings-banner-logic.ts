import type { SodWarning } from '@/lib/contracts'
import { sodRulePair, sodWarningCopy } from './separation-of-duties'

/** Clave de `sessionStorage` donde se guarda la combinación de funciones ya descartada. */
export const SOD_BANNER_DISMISSED_KEY = 'datum.sod-warnings-banner.dismissed'

/** Titular cuando los avisos de la cuenta no comparten el mismo texto (p. ej. heredada + excepción). */
const MIXED_HEADLINE = 'Tu cuenta tiene avisos de separación de funciones'

/**
 * Huella de la combinación que se descartó: regla + estado de cada aviso, ordenados. Si cambia
 * (otra regla, o la misma pasa de heredada a neutralizada) el aviso vuelve a salir aunque la
 * sesión del navegador siga abierta: lo descartado era OTRA situación.
 */
export function sodWarningsSignature(warnings: readonly SodWarning[]): string {
  return warnings
    .map((warning) => `${warning.rule}:${warning.status}`)
    .sort()
    .join('|')
}

export interface SodWarningsSummary {
  tone: 'warning' | 'danger'
  /** Una línea: titular + combinaciones. */
  headline: string
  pairs: string[]
  /** Texto largo de cada aviso, para «Ver detalle». */
  details: { key: string; body: string }[]
}

/** Resume N avisos en UN solo bloque; `danger` si alguno lo es (funciones ya desactivadas). */
export function summarizeSodWarnings(warnings: readonly SodWarning[]): SodWarningsSummary {
  const copies = warnings.map((warning) => ({ warning, copy: sodWarningCopy(warning) }))
  const titles = new Set(copies.map(({ copy }) => copy.title))
  const [onlyTitle] = titles
  const headline = titles.size === 1 && onlyTitle !== undefined ? onlyTitle : MIXED_HEADLINE
  const tone = copies.some(({ copy }) => copy.tone === 'danger') ? 'danger' : 'warning'
  return {
    tone,
    headline,
    pairs: warnings.map((warning) => sodRulePair(warning.rule)),
    details: copies.map(({ warning, copy }) => ({
      key: `${warning.rule}:${warning.status}`,
      body: copy.body,
    })),
  }
}

/** `sessionStorage` puede lanzar (modo privado, datos bloqueados): sin él, el aviso no se descarta. */
export function readDismissedSodSignature(): string | null {
  try {
    return window.sessionStorage.getItem(SOD_BANNER_DISMISSED_KEY)
  } catch {
    return null
  }
}

export function writeDismissedSodSignature(signature: string): void {
  try {
    window.sessionStorage.setItem(SOD_BANNER_DISMISSED_KEY, signature)
  } catch {
    // Sin almacenamiento el descarte vale solo para esta vista (estado del componente).
  }
}
