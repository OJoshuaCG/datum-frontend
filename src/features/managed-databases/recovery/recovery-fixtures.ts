import type { MigrationRecovery } from '@/lib/contracts'

/**
 * Diagnóstico de ejemplo para los tests de la pantalla de recuperación: la versión 0150 falló en
 * la sentencia 3 de 4, con avance guardado, manifiesto y vía de deshacer. `overrides` pisa
 * campos de primer nivel.
 */
export function makeRecovery(overrides: Partial<MigrationRecovery> = {}): MigrationRecovery {
  return {
    managed_database_id: 7,
    database_name: 'pedidos_prod',
    environment: { id: 2, slug: 'production', name: 'Producción' },
    server: {
      id: 3,
      name: 'mysql-01',
      host: '10.0.0.5',
      port: 3306,
      engine: 'mysql',
      engine_version: '8.0.36',
    },
    blueprint: {
      id: 11,
      slug: 'pedidos',
      name: 'Pedidos',
      latest_version: '0150',
      latest_version_name: 'índice de pedidos',
    },
    state: 'quarantined_by_migration',
    current_version: { version: '0149', name: 'alta de clientes' },
    failure: {
      version: '0150',
      version_name: 'índice de pedidos',
      failed_at: '2026-10-14T10:32:11',
      actor_username: 'ana',
      execution_ms: 842,
      error: 'Duplicate key name idx_pedidos_fecha',
      error_code: 'engine.duplicate_key',
      request_id: 'req-abc123',
      failed_statement_index: 3,
      total_statements: 4,
      applied_checksum: 'f00dfeedcafebabe',
      engine_version: '8.0.36',
    },
    progress: {
      version: '0150',
      applied_statements: 2,
      total_statements: 4,
      manifest_available: true,
      reconcilable: true,
      reconcilable_with_force: false,
      reason: null,
    },
    sql_frozen: false,
    statements_truncated: false,
    statements: [
      stmt(1, 'applied', { kind: 'column', object_type: 'column', object_name: 'pedidos.fecha' }),
      stmt(2, 'applied', {
        kind: 'column',
        object_type: 'column',
        object_name: 'pedidos.total',
        op_group: 'g1',
      }),
      stmt(3, 'failed_here', {
        kind: 'index',
        object_type: 'index',
        object_name: 'idx_pedidos_fecha',
        sql_preview: 'CREATE INDEX idx_pedidos_fecha ON pedidos (fecha)',
        op_group: 'g1',
      }),
      stmt(4, 'pending', { kind: 'data', destructive: true, reversible: false }),
    ],
    attempts: [
      attempt(3, '2026-10-14T10:32:11', {
        failed_statement_index: 3,
        error_code: 'engine.duplicate_key',
      }),
      attempt(2, '2026-10-14T10:20:00', {
        failed_statement_index: 2,
        error_code: 'engine.duplicate_key',
      }),
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 2, error_code: 'engine.syntax' }),
    ],
    blueprint_databases: {
      source: 'inventory',
      items_truncated: false,
      summary: { total: 3, up_to_date: 1, behind: 1, never_applied: 0, error: 1 },
      items: [
        {
          managed_database_id: 7,
          name: 'pedidos_prod',
          environment_slug: 'production',
          server_name: 'mysql-01',
          engine: 'mysql',
          engine_version: '8.0.36',
          version: '0149',
          version_name: 'alta de clientes',
          state: 'error',
        },
        {
          managed_database_id: 8,
          name: 'pedidos_stg',
          environment_slug: 'staging',
          server_name: 'mysql-02',
          engine: 'mariadb',
          engine_version: '10.11',
          version: '0150',
          version_name: 'índice de pedidos',
          state: 'up_to_date',
        },
      ],
    },
    actions: [
      { key: 'reconcile', available: true, blocked_reason: null },
      { key: 'edit_version', available: false, blocked_reason: 'partial_progress_blocks_edit' },
      { key: 'clear_state', available: false, blocked_reason: 'reconcile_first' },
      { key: 'mark_failed_version', available: false, blocked_reason: 'schema_not_verified' },
      { key: 'apply', available: false, blocked_reason: 'quarantined' },
      { key: 'apply_force', available: true, blocked_reason: null },
    ],
    ...overrides,
  }
}

function stmt(
  seq: number,
  progress_state: MigrationRecovery['statements'][number]['progress_state'],
  extra: Partial<MigrationRecovery['statements'][number]> = {},
): MigrationRecovery['statements'][number] {
  return {
    seq,
    kind: 'other',
    object_type: null,
    object_name: null,
    sql_preview: `SENTENCIA ${seq}`,
    progress_state,
    reversible: true,
    destructive: false,
    down_confirmed: true,
    op_group: null,
    sql: `SENTENCIA ${seq}`,
    sql_truncated: false,
    source: 'manifest',
    verification: 'not_checked',
    ...extra,
  }
}

export function attempt(
  id: number,
  at: string,
  extra: Partial<MigrationRecovery['attempts'][number]> = {},
): MigrationRecovery['attempts'][number] {
  return {
    id,
    at,
    actor_username: 'ana',
    version: '0150',
    version_name: 'índice de pedidos',
    direction: 'up',
    status: 'failed',
    applied_checksum: 'f00dfeed',
    error: null,
    error_code: null,
    request_id: null,
    failed_statement_index: null,
    ...extra,
  }
}

/** Sentencia de una versión SIN manifiesto (`source: 'sql'`): sin reverso conocido. */
export function sqlStatement(
  seq: number,
  progress_state: MigrationRecovery['statements'][number]['progress_state'],
  sql: string,
): MigrationRecovery['statements'][number] {
  return stmt(seq, progress_state, {
    sql,
    sql_preview: sql,
    source: 'sql',
    reversible: false,
    down_confirmed: false,
  })
}
