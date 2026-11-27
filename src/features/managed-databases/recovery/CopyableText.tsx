import { useRef } from 'react'
import { Button, CopyIcon, Textarea } from '@/components/ui'
import { isClipboardAvailable } from '@/lib/utils'
import { useToast } from '@/lib/toast/use-toast'

const MIN_ROWS = 4
const MAX_ROWS = 16

/**
 * Texto de solo lectura que se selecciona entero de un clic (o al enfocarlo con teclado).
 *
 * NO depende de `navigator.clipboard`: la SPA también se sirve por HTTP plano, donde no existe.
 * La selección completa funciona siempre y «Ctrl+C» hace el resto; el botón «Copiar» es un extra
 * que solo se habilita si el navegador tiene portapapeles (`isClipboardAvailable`, el mismo
 * criterio que `OneTimeSecretPanel`), y su ausencia se explica en texto, no se esconde.
 */
export function CopyableText({ text, label }: { text: string; label: string }) {
  const toast = useToast()
  const ref = useRef<HTMLTextAreaElement>(null)
  const clipboardReady = isClipboardAvailable()
  const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, text.split('\n').length + 1))

  const selectAll = () => {
    const node = ref.current
    if (!node) return
    node.select()
    node.setSelectionRange(0, node.value.length)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Texto copiado al portapapeles')
    } catch {
      selectAll()
      toast.error('No se pudo copiar al portapapeles', 'Quedó seleccionado: copialo con Ctrl+C.')
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Textarea
        ref={ref}
        readOnly
        value={text}
        rows={rows}
        aria-label={label}
        onClick={selectAll}
        onFocus={selectAll}
        spellCheck={false}
        className="resize-y font-mono text-xs leading-5"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!clipboardReady}
          onClick={() => void copy()}
          aria-label={`Copiar: ${label}`}
        >
          <CopyIcon /> Copiar
        </Button>
        <p className="text-xs text-muted-foreground">
          {clipboardReady
            ? 'Un clic en el texto lo selecciona entero.'
            : 'El portapapeles no está disponible en este navegador: un clic selecciona todo el texto y se copia con Ctrl+C.'}
        </p>
      </div>
    </div>
  )
}
