import { useId, useState } from 'react'
import { Button, IconButton, XIcon } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useSession } from '../hooks/use-session'
import { SOD_RULE_EXPLANATION } from '../separation-of-duties'
import {
  readDismissedSodSignature,
  sodWarningsSignature,
  summarizeSodWarnings,
  writeDismissedSodSignature,
} from '../sod-warnings-banner-logic'

/**
 * Aviso de separación de deberes para la persona de la sesión (`/auth/me.sod_warnings`, v29
 * §8.5). Lo monta el layout, así que se ve en toda la app —«Mi cuenta» incluida—.
 *
 * Es UN solo aviso compacto aunque la cuenta viole varias reglas: una línea con las
 * combinaciones y «Ver detalle» que despliega el texto largo. Antes eran un bloque grande por
 * regla en cada pantalla.
 *
 * Se puede descartar, pero solo por sesión del navegador (`sessionStorage`): reaparece en una
 * sesión nueva o si cambia la combinación de funciones (ver `sodWarningsSignature`). La regla
 * sigue aplicándose en el servidor; esto solo baja el ruido de un estado que la persona ya leyó.
 *
 * Sin avisos (el caso normal, o un backend anterior que no manda el campo) no pinta nada.
 */
export function SodWarningsBanner() {
  const { admin } = useSession()
  const detailId = useId()
  const [expanded, setExpanded] = useState(false)
  // Lectura perezosa: `sessionStorage` solo se toca en el cliente y con try/catch.
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(
    readDismissedSodSignature,
  )

  const warnings = admin?.sod_warnings ?? []
  if (warnings.length === 0) return null

  const signature = sodWarningsSignature(warnings)
  if (dismissedSignature === signature) return null

  const summary = summarizeSodWarnings(warnings)
  const isDanger = summary.tone === 'danger'

  const dismiss = () => {
    writeDismissedSodSignature(signature)
    setDismissedSignature(signature)
  }

  return (
    <div
      role="alert"
      className={cn(
        'mb-6 flex flex-col gap-2 rounded-card border px-4 py-2 text-sm text-foreground',
        isDanger ? 'border-error/40 bg-error/10' : 'border-warning/30 bg-warning/10',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 flex-1">
          <span className={cn('font-semibold', isDanger ? 'text-error' : 'text-warning')}>
            {summary.headline}:
          </span>{' '}
          {summary.pairs.join(' · ')}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={detailId}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? 'Ocultar detalle' : 'Ver detalle'}
          </Button>
          <IconButton
            label="Descartar aviso por esta sesión"
            icon={<XIcon />}
            variant="ghost"
            size="icon-sm"
            onClick={dismiss}
          />
        </div>
      </div>
      {expanded && (
        <div id={detailId} className="flex flex-col gap-1 text-muted-foreground">
          {summary.details.map((detail) => (
            <p key={detail.key}>{detail.body}</p>
          ))}
          <p>{SOD_RULE_EXPLANATION}</p>
        </div>
      )}
    </div>
  )
}
