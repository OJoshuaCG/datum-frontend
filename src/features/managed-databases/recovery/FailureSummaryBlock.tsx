import type { MigrationRecovery } from '@/lib/contracts'
import { CopyableText } from './CopyableText'
import { buildFailureText } from './recovery-summary'

/** Bloque «Qué pasó y dónde falló»: texto lineal, un clic lo selecciona entero. */
export function FailureSummaryBlock({ data }: { data: MigrationRecovery }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-failure-title">
      <h3 id="recovery-failure-title" className="text-sm font-semibold text-foreground">
        Qué pasó y dónde falló
      </h3>
      <CopyableText text={buildFailureText(data)} label="Qué pasó y dónde falló" />
    </section>
  )
}
