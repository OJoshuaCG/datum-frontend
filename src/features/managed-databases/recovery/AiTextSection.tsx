import { useMemo } from 'react'
import type { MigrationRecovery, RecoveryVerify } from '@/lib/contracts'
import { CopyableText } from './CopyableText'
import type { AgentAccessState } from '../agent-access'
import { buildAiPrompt } from './recovery-ai-text'

/**
 * «Texto para una IA»: sección propia y siempre visible bajo el diagnóstico. Se arma con
 * `buildAiPrompt` desde el mismo JSON y la misma guía de acciones que la pantalla, así que el
 * asistente nombra los botones tal como están en la interfaz.
 */
export function AiTextSection({
  data,
  verification,
  agentAccess,
  showHeading = true,
}: {
  data: MigrationRecovery
  /** Resultado de «Comprobar esquema real», si la persona ya lo pidió. */
  verification?: RecoveryVerify
  /** Si la IA puede leer esta base por el MCP; viaja en el texto para que no pruebe lo que fallará. */
  agentAccess?: AgentAccessState
  /** `false` cuando la pestaña que lo contiene ya lleva ese título. */
  showHeading?: boolean
}) {
  const text = useMemo(
    () => buildAiPrompt(data, { verification, agentAccess }),
    [data, verification, agentAccess],
  )
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-ai-title">
      <h3
        id="recovery-ai-title"
        className={showHeading ? 'text-sm font-semibold text-foreground' : 'sr-only'}
      >
        Texto para una IA
      </h3>
      <p className="text-xs text-muted-foreground">
        Para pedir ayuda a un asistente: la IA solo diagnostica y guía, no ejecuta nada. No lleva
        credenciales.
      </p>
      {agentAccess === 'closed' && (
        <p className="rounded-lg border border-border bg-surface-muted p-2 text-xs text-foreground">
          Esta base está <strong>cerrada a agentes</strong>: la IA no puede leer su esquema por el
          MCP y tendrá que pedirte las consultas de solo lectura de abajo. Si quieres que lo lea
          directamente, ábrela desde la acción «Agentes» de la base (queda auditado).
        </p>
      )}
      <CopyableText text={text} label="Texto para una IA" />
    </section>
  )
}
