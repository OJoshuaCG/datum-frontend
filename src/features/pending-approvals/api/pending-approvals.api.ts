import { fetchData, fetchPage, mutateData } from '@/lib/api/client'
import {
  batchPreviewSchema,
  destructiveMigrationDetailSchema,
  pendingBatchResultSchema,
  unreviewedVersionDetailSchema,
  type BatchPreview,
  type PendingBatchApproveItemInput,
  type PendingBatchResult,
  type UnreviewedVersionDetail,
  pendingApprovalCountSchema,
  pendingApprovalSchema,
  type DestructiveMigrationDetail,
  type Page,
  type PendingApproval,
  type PendingApprovalCount,
  type DestructiveDirection,
} from '@/lib/contracts'

import {
  approveAccessRequest,
  rejectAccessRequest,
} from '@/features/gateway-users/api/access-requests.api'
import {
  approveCapabilityGrant,
  rejectCapabilityGrant,
} from '@/features/gateway-users/api/capability-grants.api'
import {
  approveDataAccess,
  rejectDataAccess,
} from '@/features/managed-databases/api/managed-databases.api'
import { updateModelMigration } from '@/features/database-models/api/model-migrations.api'
import { approveDestructiveForBlueprint } from '@/features/destructive-approvals/api/destructive-approvals.api'

const BASE = '/pending-approvals'

/** `GET /pending-approvals?type=&page=&size=` — paginada, más recientes primero. */
export function listPendingApprovals(
  params: { type?: string; page: number; size: number },
  signal?: AbortSignal,
): Promise<Page<PendingApproval>> {
  return fetchPage(BASE, pendingApprovalSchema, {
    query: { type: params.type, page: params.page, size: params.size },
    signal,
  })
}

/** `GET /pending-approvals/count` — el contador del menú. 403 si la persona no ve ningún tipo. */
export function getPendingApprovalCount(signal?: AbortSignal): Promise<PendingApprovalCount> {
  return fetchData(`${BASE}/count`, pendingApprovalCountSchema, { signal })
}

/** `GET /pending-approvals/destructive-migrations/{id}` — el SQL y la huella que se va a aprobar. */
export function getDestructiveMigrationDetail(
  migrationId: number,
  signal?: AbortSignal,
): Promise<DestructiveMigrationDetail> {
  return fetchData(
    `${BASE}/destructive-migrations/${migrationId}`,
    destructiveMigrationDetailSchema,
    { signal },
  )
}

/** `GET /pending-approvals/unreviewed-versions/{id}` — el SQL, las sentencias y la huella. */
export function getUnreviewedVersionDetail(
  migrationId: number,
  signal?: AbortSignal,
): Promise<UnreviewedVersionDetail> {
  return fetchData(`${BASE}/unreviewed-versions/${migrationId}`, unreviewedVersionDetailSchema, {
    signal,
  })
}

/**
 * `POST /pending-approvals/batch/preview` — solo lectura: devuelve por ítem el SQL, la huella y la
 * prueba (15 min) que `batch/approve` exige. Sin pedir esto no se puede aprobar un lote.
 */
export function previewPendingBatch(
  type: string,
  migrationIds: number[],
  signal?: AbortSignal,
): Promise<BatchPreview> {
  return mutateData('POST', `${BASE}/batch/preview`, batchPreviewSchema, {
    body: { type, migration_ids: migrationIds },
    signal,
  })
}

/**
 * `POST /pending-approvals/batch/approve` — resultado PARCIAL con 200: hay que mirar
 * `failed_count`. Un tipo destructivo pide step-up (lo atiende la capa de peticiones).
 */
export function approvePendingBatch(input: {
  type: string
  reason: string
  items: PendingBatchApproveItemInput[]
}): Promise<PendingBatchResult> {
  return mutateData('POST', `${BASE}/batch/approve`, pendingBatchResultSchema, {
    body: {
      type: input.type,
      // Opcional salvo en destructivas: vacío se omite en vez de mandar una cadena en blanco.
      ...(input.reason ? { reason: input.reason } : {}),
      items: input.items.map((item) => ({
        migration_id: item.migrationId,
        expected_hash: item.expectedHash,
        review_proof: item.reviewProof,
      })),
    },
  })
}

/** Lo que hace falta para decidir un pendiente, ya resuelto por el hook. */
export type PendingDecision =
  | {
      kind: 'approve' | 'reject'
      type: 'access_elevation' | 'capability_grant'
      id: number
      reason?: string
    }
  | { kind: 'approve' | 'reject'; type: 'data_access'; managedDatabaseId: number }
  | {
      kind: 'approve'
      type: 'destructive_migration'
      /** Para invalidar el detalle exacto si el SQL cambió. */
      migrationId: number
      modelId: number
      version: string
      /** Dirección de la versión que se leyó: el hash corresponde al SQL de ESA dirección. */
      direction: DestructiveDirection
      /** La huella que la persona vio en el detalle: ata la aprobación a ese SQL exacto. */
      expectedSqlHash: string
      reason: string
    }
  | {
      kind: 'approve'
      type: 'baseline_review' | 'capture_review'
      migrationId: number
      modelId: number
      version: string
      /** La huella (checksum) del SQL que la persona vio: ata la aprobación a ese SQL exacto. */
      expectedChecksum: string
    }

/**
 * Decide un pendiente llamando al endpoint que YA existía para su tipo (api-reference §26): la
 * bandeja es de solo lectura y no tiene una vía propia de aprobar. Los permisos, el step-up y la
 * auditoría son los de cada endpoint; el step-up lo atiende la capa de peticiones.
 */
export async function decidePending(decision: PendingDecision): Promise<void> {
  const reasonBody = (reason: string | undefined) =>
    reason?.trim() ? { reason: reason.trim() } : {}
  switch (decision.type) {
    case 'access_elevation':
      await (decision.kind === 'approve' ? approveAccessRequest : rejectAccessRequest)(
        decision.id,
        reasonBody(decision.reason),
      )
      return
    case 'capability_grant':
      await (decision.kind === 'approve' ? approveCapabilityGrant : rejectCapabilityGrant)(
        decision.id,
        reasonBody(decision.reason),
      )
      return
    case 'data_access':
      await (decision.kind === 'approve' ? approveDataAccess : rejectDataAccess)(
        decision.managedDatabaseId,
      )
      return
    case 'baseline_review':
    case 'capture_review':
      await updateModelMigration(decision.modelId, decision.version, {
        reviewed: true,
        expected_checksum: decision.expectedChecksum,
      })
      return
    case 'destructive_migration':
      await approveDestructiveForBlueprint(decision.modelId, decision.version, {
        direction: decision.direction,
        expectedSqlHash: decision.expectedSqlHash,
        reason: decision.reason,
      })
      return
  }
}
