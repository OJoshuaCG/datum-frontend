import { useMemo } from 'react'
import type { MigrationRecovery, RecoveryVerify } from '@/lib/contracts'
import { CopyableText } from './CopyableText'
import { buildAiPrompt } from './recovery-ai-text'

/**
 * «Texto para una IA»: sección propia y siempre visible bajo el diagnóstico. Se arma con
 * `buildAiPrompt` desde el mismo JSON y la misma guía de acciones que la pantalla, así que el
 * asistente nombra los botones tal como están en la interfaz.
 */
export function AiTextSection({
  data,
  verification,
}: {
  data: MigrationRecovery
  /** Resultado de «Comprobar esquema real», si la persona ya lo pidió. */
  verification?: RecoveryVerify
}) {
  const text = useMemo(() => buildAiPrompt(data, { verification }), [data, verification])
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-ai-title">
      <h3 id="recovery-ai-title" className="text-sm font-semibold text-foreground">
        Texto para una IA
      </h3>
      <p className="text-xs text-muted-foreground">
        Para pedir ayuda a un asistente: la IA solo diagnostica y guía, no ejecuta nada. No lleva
        credenciales.
      </p>
      <CopyableText text={text} label="Texto para una IA" />
    </section>
  )
}
