/**
 * Pasos MANUALES de reconciliación para el error «el objeto ya existe», derivados del error que
 * el contrato ya trae saneado. Puro: sin red, sin estado.
 *
 * Existen porque la salida de una deriva (alguien creó el objeto a mano en ESA base) no es editar
 * el SQL compartido de la versión: es comprobar qué hay de verdad en la base, reconciliarlo y
 * reintentar. Estas consultas son de SOLO LECTURA (`INFORMATION_SCHEMA`, `SHOW CREATE`), pensadas
 * para correrse en la Consola SQL de la plataforma sobre la base afectada, o para que la persona
 * se las pase a una IA cuando la base está cerrada a agentes y el MCP no puede leerla.
 *
 * El nombre se inserta en un literal SQL: por eso SOLO se acepta un identificador simple
 * (`[A-Za-z0-9_$]`, hasta 64). Cualquier otra cosa se descarta en vez de escapar: el error viene
 * del motor y no es una entrada de confianza para armar SQL.
 */

export type DuplicateObjectKind = 'column' | 'key' | 'table'

export interface DuplicateObject {
  kind: DuplicateObjectKind
  name: string
}

const SIMPLE_IDENTIFIER = /^[A-Za-z0-9_$]{1,64}$/

const PATTERNS: ReadonlyArray<[DuplicateObjectKind, RegExp]> = [
  ['column', /Duplicate column name '([^']+)'/i],
  ['key', /Duplicate key name '([^']+)'/i],
  ['table', /Table '([^']+)' already exists/i],
]

/** Qué objeto chocó, según el texto del error de MySQL/MariaDB; `null` si no se reconoce. */
export function parseDuplicateObject(error: string | null | undefined): DuplicateObject | null {
  if (!error) return null
  for (const [kind, pattern] of PATTERNS) {
    const name = pattern.exec(error)?.[1]
    if (name && SIMPLE_IDENTIFIER.test(name)) return { kind, name }
  }
  return null
}

/** Consultas de solo lectura para ver qué hay HOY en la base respecto del objeto que chocó. */
export function buildReadOnlyQueries(object: DuplicateObject): string[] {
  switch (object.kind) {
    case 'column':
      return [
        '-- Dónde existe la columna y con qué definición (tipo, nulabilidad, default, collation, comentario, posición)',
        'SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLLATION_NAME, COLUMN_COMMENT, ORDINAL_POSITION',
        'FROM INFORMATION_SCHEMA.COLUMNS',
        `WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = '${object.name}';`,
      ]
    case 'key':
      return [
        '-- Dónde existe el índice y qué columnas cubre',
        'SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME',
        'FROM INFORMATION_SCHEMA.STATISTICS',
        `WHERE TABLE_SCHEMA = DATABASE() AND INDEX_NAME = '${object.name}'`,
        'ORDER BY TABLE_NAME, SEQ_IN_INDEX;',
      ]
    case 'table':
      return [
        '-- La definición completa de la tabla que ya existe',
        `SHOW CREATE TABLE \`${object.name}\`;`,
      ]
  }
}

/** Recetas (descriptivas, sin imperativos propios del destino) que acompañan a las consultas. */
export const MANUAL_RECONCILE_STEPS = [
  'Comprobar con las consultas de solo lectura qué existe hoy en la base y compararlo con lo que define la sentencia que falló.',
  'Si lo que existe NO coincide o sobra (creado a mano), respaldar sus datos, quitarlo en la Consola SQL (requiere la confirmación de dos pasos de la consola) y dejar la base como la versión espera.',
  'Con la base reconciliada, usar «Reintentar apply (force)»: retoma en la sentencia que falló y ejecuta las que faltan.',
  'No cambiar el SQL compartido de la versión: la deriva es de esta base, y editarlo marca como divergentes a las demás que ya la aplicaron.',
] as const
