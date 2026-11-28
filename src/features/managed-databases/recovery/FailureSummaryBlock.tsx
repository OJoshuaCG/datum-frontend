import type { MigrationRecovery } from '@/lib/contracts'
import { CopyableText } from './CopyableText'
import { buildFailureText } from './recovery-summary'

/** Bloque «Qué pasó y dónde falló»: texto lineal, un clic lo selecciona entero. */
export function FailureSummaryBlock({
  data,
  showHeading = true,
}: {
  data: MigrationRecovery
  /** `false` cuando la pestaña que lo contiene ya lleva ese título: queda solo para lectores de pantalla. */
  showHeading?: boolean
}) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-failure-title">
      <h3
        id="recovery-failure-title"
        className={showHeading ? 'text-sm font-semibold text-foreground' : 'sr-only'}
      >
        Qué pasó y dónde falló
      </h3>
      <CopyableText text={buildFailureText(data)} label="Qué pasó y dónde falló" />
    </section>
  )
}
