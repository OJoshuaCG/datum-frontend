/**
 * Versión de blueprint con su nombre (`0150 «nombre»`). Presentacional: el formato vive en
 * `formatVersionLabel`, el mismo que usa el texto plano de la pantalla de recuperación.
 */
export function VersionLabel({
  version,
  name,
}: {
  version: string | null | undefined
  name?: string | null
}) {
  const label = name?.trim() ?? ''
  return (
    <span>
      <code className="rounded bg-surface-muted px-1.5 py-0.5 text-xs">{version ?? '—'}</code>
      {label !== '' && <span className="ml-1 text-muted-foreground">«{label}»</span>}
    </span>
  )
}
