/**
 * Etiqueta de una versión de blueprint con su nombre: `0150 «índice de pedidos»`, o solo `0150`
 * si no tiene nombre.
 *
 * El número solo no dice qué hacía la migración que falló; el nombre sí, y es lo que el operador
 * reconoce. Un nombre vacío o de puros espacios cuenta como ausente: `0150 «»` sería ruido.
 * Una sola función para toda la pantalla de recuperación (y el texto para una IA): si dos sitios
 * componen la etiqueta por su cuenta, uno acaba con otro formato.
 */
export function formatVersionLabel(
  version: string | null | undefined,
  name?: string | null,
): string {
  const number = version?.trim() ?? ''
  const label = name?.trim() ?? ''
  if (number === '') return label === '' ? '—' : `«${label}»`
  return label === '' ? number : `${number} «${label}»`
}
