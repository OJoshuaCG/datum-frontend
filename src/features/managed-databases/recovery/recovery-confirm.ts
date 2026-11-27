import type { EnvironmentOut } from '@/lib/contracts'

/**
 * ¿La confirmación de una etapa exige teclear el nombre de la base?
 *
 * Proporcional al riesgo y decidido por el DATO del entorno, no por su nombre: la política
 * `blocks_destructive_migrations` es la que marca un entorno protegido (la SPA nunca hardcodea
 * «production»). Staging y desarrollo se confirman con una casilla.
 *
 * Falla CERRADO: con la base asignada a un entorno y el catálogo todavía sin resolver (o caído),
 * se exige teclear el nombre. Pedir de más durante un instante cuesta una pulsación; pedir de
 * menos sobre una base protegida cuesta un incidente. Una base sin entorno no tiene política.
 */
export function requiresTypedName(
  environmentId: number | null | undefined,
  catalog: { byId: Map<number, EnvironmentOut>; isPending: boolean; isError: boolean },
): boolean {
  if (environmentId == null) return false
  const env = catalog.byId.get(environmentId)
  if (env) return env.blocks_destructive_migrations
  return catalog.isPending || catalog.isError
}
