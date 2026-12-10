import { useState } from 'react'
import {
  Badge,
  Button,
  Callout,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ChevronRightIcon,
  ConfirmDialog,
  KeyIcon,
  type BadgeTone,
} from '@/components/ui'
import { CapabilityHint, useCapabilityGuard } from '@/features/auth'
import { toApiError } from '@/lib/api/errors'
import { CAPABILITIES, READONLY_PROC_ACK_TEXT, type ServerOut } from '@/lib/contracts'
import { cn, formatDateTime, formatUtcDateTime } from '@/lib/utils'
import {
  READONLY_MAX_AGE_DAYS,
  READONLY_PROBE_FAILED,
  procGrantOutcome,
  readonlyCredentialState,
  readonlyValidity,
  readonlyViolationLabel,
  showsProcGrantControl,
  type ReadonlyCredentialState,
  type ReadonlyValidity,
} from '../readonly-credential'
import {
  useClearReadonlyCredential,
  useProvisionReadonlyCredential,
  useSetReadonlyProcGrant,
  useTestReadonlyConnection,
} from '../hooks/use-server-mutations'
import { ReadonlyCredentialModal } from './ReadonlyCredentialModal'

const STATE_BADGE: Record<ReadonlyCredentialState, { tone: BadgeTone; label: string }> = {
  missing: { tone: 'neutral', label: 'Sin credencial' },
  unverified: { tone: 'warning', label: 'Sin verificar' },
  stale: { tone: 'warning', label: 'Verificación vencida' },
  verified: { tone: 'success', label: 'Verificada' },
}

/** Qué significa cada estado para el MCP, en una frase. */
function stateExplanation(state: ReadonlyCredentialState, verifiedAt: string | null): string {
  switch (state) {
    case 'missing':
      return 'El servidor MCP no puede leer este servidor: las tools que leen el motor responden «mcp.readonly_credential_missing».'
    case 'unverified':
      return 'Hay credencial, pero la sonda todavía no la verificó. Hasta que pase, el MCP no la usa.'
    case 'stale':
      return `Se verificó el ${formatUtcDateTime(verifiedAt)}, hace más de ${READONLY_MAX_AGE_DAYS} días. El MCP la rechaza hasta volver a verificarla.`
    case 'verified':
      return `Verificada el ${formatUtcDateTime(verifiedAt)}. El MCP la usa para leer el catálogo; vence a los ${READONLY_MAX_AGE_DAYS} días.`
  }
}

/** Por debajo de estos días el medidor pasa a ámbar: hay que agendar la re-verificación. */
const EXPIRY_WARNING_DAYS = 7

function formatDaysLeft(days: number): string {
  if (days === 0) return 'Menos de 1 día'
  return days === 1 ? '1 día' : `${days} días`
}

/**
 * Vigencia de la verificación en tres cifras y una barra. La frase de estado ya dice QUÉ pasa;
 * esto dice CUÁNDO, que es lo que el operador necesita para no enterarse por un agente que falla.
 */
function ValidityReadout({
  verifiedAt,
  validity,
}: {
  verifiedAt: string
  validity: ReadonlyValidity
}) {
  const isExpired = validity.remainingRatio === 0
  const isExpiringSoon = !isExpired && validity.daysLeft < EXPIRY_WARNING_DAYS
  const meterColor = isExpired ? 'bg-error' : isExpiringSoon ? 'bg-warning' : 'bg-success'
  return (
    <div className="rounded-lg border border-border">
      <dl className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="flex flex-col gap-1 px-4 py-3">
          <dt className="text-xs text-muted-foreground">Última verificación</dt>
          <dd className="text-sm font-semibold text-foreground tabular-nums">
            {formatUtcDateTime(verifiedAt)}
          </dd>
        </div>
        <div className="flex flex-col gap-1 px-4 py-3">
          <dt className="text-xs text-muted-foreground">El MCP la acepta hasta</dt>
          <dd className="text-sm font-semibold text-foreground tabular-nums">
            {formatDateTime(validity.expiresAtIso)}
          </dd>
        </div>
        <div className="flex flex-col gap-2 px-4 py-3">
          <dt className="text-xs text-muted-foreground">Vigencia restante</dt>
          <dd className="flex flex-col gap-2">
            <span
              className={cn(
                'text-sm font-semibold tabular-nums',
                isExpired ? 'text-error' : isExpiringSoon ? 'text-warning' : 'text-foreground',
              )}
            >
              {isExpired ? 'Vencida' : formatDaysLeft(validity.daysLeft)}
            </span>
            {/* Decorativa: la cifra de arriba ya lo dice en texto. */}
            <span className="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
              <span
                className={cn('block h-full rounded-full', meterColor)}
                style={{ width: `${Math.round(validity.remainingRatio * 100)}%` }}
              />
            </span>
          </dd>
        </div>
      </dl>
    </div>
  )
}

interface ReadonlyCredentialPanelProps {
  server: ServerOut
}

/**
 * «Acceso de agentes (MCP)» en el detalle del servidor (api-reference-v30): estado de la credencial
 * de solo lectura, y generarla automáticamente (v32), cargarla a mano, verificarla o quitarla.
 *
 * Las acciones son `servers.admin` + step-up. La guarda es una pista: si el acceso cambió, el
 * 403 lo resuelve `notifyMutationError`, y el step-up lo pide `runRequest` al primer 403.
 */
export function ReadonlyCredentialPanel({ server }: ReadonlyCredentialPanelProps) {
  // El reloj se lee UNA vez, en el inicializador: leerlo en render sería impuro y el vencimiento
  // tiene granularidad de días, así que no hace falta un tick.
  const [nowMs] = useState(() => Date.now())
  const [formOpen, setFormOpen] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmProvision, setConfirmProvision] = useState(false)
  const [confirmProcGrantEnable, setConfirmProcGrantEnable] = useState(false)
  const [confirmProcGrantDisable, setConfirmProcGrantDisable] = useState(false)
  // La casilla de «Leí el aviso» arranca desmarcada CADA vez que se abre el diálogo.
  const [procGrantAccepted, setProcGrantAccepted] = useState(false)

  const guard = useCapabilityGuard(
    CAPABILITIES.serversAdmin,
    'administrar la credencial de solo lectura del MCP',
  )
  const verify = useTestReadonlyConnection(server.id)
  const clear = useClearReadonlyCredential(server.id)
  const provision = useProvisionReadonlyCredential(server.id)
  const procGrant = useSetReadonlyProcGrant(server.id)

  // Ausente (backend anterior) se lee como apagada: falla cerrado.
  const procGrantEnabled = server.readonly_proc_grant === true
  // Solo el valor INICIAL de la bandera decide si arranca abierto: después manda el usuario, así
  // que habilitarla desde acá no pliega la sección bajo sus pies.
  const [advancedOpen, setAdvancedOpen] = useState(procGrantEnabled)
  const procGrantOutcomeView =
    procGrant.data && procGrant.variables
      ? procGrantOutcome(procGrant.data.engine_grant, procGrant.variables.enabled)
      : null

  const state = readonlyCredentialState(server, nowMs)
  const badge = STATE_BADGE[state]
  const hasCredential = state !== 'missing'
  const verifiedAt = server.readonly_verified_at ?? null
  const validity =
    state === 'verified' || state === 'stale' ? readonlyValidity(verifiedAt, nowMs) : null

  // La sonda corre en «Verificar» y también dentro del aprovisionamiento: los dos 422 se muestran
  // en el mismo Callout. Gana el más reciente que haya fallado.
  const failedMutationError = provision.error ?? verify.error
  const probeError = failedMutationError ? toApiError(failedMutationError) : null
  const violations =
    probeError?.code === READONLY_PROBE_FAILED ? (probeError.readonlyProbeViolations ?? []) : []

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <KeyIcon className="h-5 w-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Acceso de agentes (MCP)</CardTitle>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </div>
            <CardDescription>
              Credencial de solo lectura con la que el servidor MCP lee el catálogo de este motor.
              Ni el usuario ni la contraseña se vuelven a mostrar.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-foreground">{stateExplanation(state, verifiedAt)}</p>

        {validity && verifiedAt && <ValidityReadout verifiedAt={verifiedAt} validity={validity} />}

        {probeError?.code === READONLY_PROBE_FAILED && (
          <Callout tone="danger" title="La credencial no es de solo lectura">
            <p className="mb-2">
              El motor le permite escribir o tiene permisos de más. Pedile al DBA que quite estos
              grants y volvé a verificar, o generá la credencial de nuevo:
            </p>
            {violations.length > 0 ? (
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {violations.map((reason) => (
                  <li key={reason}>
                    {readonlyViolationLabel(reason)}{' '}
                    <code className="text-xs text-muted-foreground">{reason}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{probeError.message}</p>
            )}
          </Callout>
        )}

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {/* Primaria mientras el MCP no puede leer; si ya está verificada, regenerar rota la
              contraseña y no es lo que se quiere por defecto. */}
          <Button
            variant={state === 'verified' ? 'outline' : 'primary'}
            onClick={() => setConfirmProvision(true)}
            disabled={!guard.allowed}
            aria-describedby={guard.describedBy}
          >
            {hasCredential ? 'Regenerar credencial 🔌' : 'Generar credencial automáticamente 🔌'}
          </Button>
          <Button
            variant="outline"
            onClick={() => setFormOpen(true)}
            disabled={!guard.allowed}
            aria-describedby={guard.describedBy}
          >
            {hasCredential ? 'Reemplazar credencial' : 'Cargar credencial'}
          </Button>
          {hasCredential && (
            <>
              <Button
                variant="outline"
                onClick={() => verify.mutate()}
                isLoading={verify.isPending}
                disabled={!guard.allowed}
                aria-describedby={guard.describedBy}
              >
                Verificar 🔌
              </Button>
              {/* `danger-soft`: esto solo abre la confirmación, donde va el rojo pleno. */}
              <Button
                variant="danger-soft"
                onClick={() => setConfirmClear(true)}
                disabled={!guard.allowed}
                aria-describedby={guard.describedBy}
              >
                Quitar
              </Button>
            </>
          )}
        </div>
        <CapabilityHint guard={guard} />

        {showsProcGrantControl(server) && (
          // Plegado por defecto: en MariaDB >= 11.3 y MySQL 8 no hace falta y el motor rechaza
          // habilitarlo, así que mostrarlo abierto confundía a quien no lo necesita. Abre solo si la
          // bandera ya está encendida, para que se pueda apagar. El contenido se monta recién al
          // desplegar (mismo patrón que «SQL traducido» en ModelMigrationDetailPanel).
          <details
            className="group rounded-lg border border-border"
            open={advancedOpen}
            // El navegador ya abre y cierra el `<details>` al pulsar el `<summary>`; `onToggle`
            // solo copia ese estado para decidir si se monta el contenido.
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              Opciones avanzadas: servidores antiguos (MariaDB &lt; 11.3 o MySQL 5.7)
            </summary>
            {advancedOpen && (
              <section
                aria-labelledby={`proc-grant-title-${server.id}`}
                className="flex flex-col gap-3 border-t border-border px-3 pt-3 pb-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`proc-grant-title-${server.id}`} className="text-sm font-medium">
                    Lectura de cuerpos de rutinas
                  </h3>
                  <Badge tone={procGrantEnabled ? 'warning' : 'neutral'}>
                    {procGrantEnabled ? 'Habilitada' : 'Deshabilitada'}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Solo hace falta si el servidor es MariaDB anterior a 11.3 o MySQL 5.7 (se
                  comprueba con <code className="text-xs">SELECT VERSION()</code>). En versiones más
                  nuevas el botón «Regenerar credencial» ya otorga lo necesario y habilitar esto es
                  rechazado por el motor. En las antiguas, el código de las rutinas solo se puede
                  leer con SELECT ON <code className="text-xs">mysql.proc</code>, y ese permiso es
                  de TODO el servidor, no de una base.
                </p>
                {procGrantOutcomeView?.tone === 'warning' && (
                  <Callout tone="warning" title={procGrantOutcomeView.title}>
                    <p>{procGrantOutcomeView.description}</p>
                  </Callout>
                )}
                <div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setProcGrantAccepted(false)
                      if (procGrantEnabled) setConfirmProcGrantDisable(true)
                      else setConfirmProcGrantEnable(true)
                    }}
                    disabled={!guard.allowed}
                    aria-describedby={guard.describedBy}
                  >
                    {procGrantEnabled
                      ? 'Deshabilitar lectura de cuerpos 🔌'
                      : 'Habilitar lectura de cuerpos 🔌'}
                  </Button>
                </div>
              </section>
            )}
          </details>
        )}
      </CardContent>

      <ReadonlyCredentialModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false)
          // Una credencial nueva invalida el resultado de la sonda anterior.
          verify.reset()
          provision.reset()
        }}
        serverId={server.id}
        replacing={hasCredential}
      />

      <ConfirmDialog
        open={confirmProvision}
        onClose={() => setConfirmProvision(false)}
        onConfirm={() => {
          verify.reset()
          // Se cierra al terminar, bien o mal: el resultado (toast o Callout) queda en el panel.
          provision.mutate(undefined, { onSettled: () => setConfirmProvision(false) })
        }}
        title={
          hasCredential
            ? 'Regenerar la credencial de solo lectura'
            : 'Generar la credencial de solo lectura'
        }
        description={`Se opera sobre el motor de «${server.name}» (${server.host}:${server.port}).`}
        confirmLabel={hasCredential ? 'Regenerar 🔌' : 'Generar 🔌'}
        tone="primary"
        isLoading={provision.isPending}
        confirmDisabled={!guard.allowed}
      >
        <Callout tone="warning" title="La credencial es por servidor, no por base de datos">
          <p>
            Alcanza TODAS las bases no internas de este servidor, no solo una. Las bases que se
            creen después no quedan cubiertas hasta que la regeneres.
          </p>
        </Callout>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-foreground">
          <li>
            El gateway usa la cuenta de administrador del servidor para crear
            {hasCredential ? ' o rotar' : ''} la cuenta de solo lectura en el motor.
          </li>
          <li>
            El nombre y el host de la cuenta salen de la configuración del gateway; no se eligen
            acá.
          </li>
          <li>
            La contraseña se genera y se guarda cifrada: nunca se muestra.
            {hasCredential
              ? ' Regenerar invalida la contraseña anterior.'
              : ' Si la cuenta ya existía, se le rota la contraseña.'}
          </li>
          <li>
            Los permisos son fijos y de solo lectura: SELECT, SHOW VIEW, TRIGGER y EVENT, más la
            visibilidad de rutinas donde el motor lo soporta.
          </li>
          <li>Al terminar, el gateway verifica que la cuenta no pueda escribir.</li>
        </ul>
        <p className="text-sm text-muted-foreground">
          Para elegir vos la cuenta, cerrá este aviso y usá «
          {hasCredential ? 'Reemplazar credencial' : 'Cargar credencial'}».
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmProcGrantEnable}
        onClose={() => setConfirmProcGrantEnable(false)}
        onConfirm={() => {
          verify.reset()
          // Se manda EXACTAMENTE el texto que el diálogo muestra: el backend lo compara letra por
          // letra. Se cierra al terminar, bien o mal; el resultado queda en un toast o en el panel.
          procGrant.mutate(
            { enabled: true, acknowledgement: READONLY_PROC_ACK_TEXT },
            { onSettled: () => setConfirmProcGrantEnable(false) },
          )
        }}
        title="Habilitar la lectura de cuerpos de rutinas"
        description={`Se opera sobre el motor de «${server.name}» (${server.host}:${server.port}).`}
        confirmLabel="Habilitar 🔌"
        isLoading={procGrant.isPending}
        confirmDisabled={!guard.allowed || !procGrantAccepted}
      >
        <Callout tone="danger" title="Este permiso es de TODO el servidor">
          <p className="mb-2">
            SELECT ON <code className="text-xs">mysql.proc</code> no se puede acotar a una base: la
            credencial de solo lectura podrá leer el código de las rutinas de TODAS las bases de
            este servidor, también las que están fuera del proyecto o excluidas. Solo el filtrado
            del gateway lo contiene.
          </p>
          <p>
            Ese código es texto de terceros y puede contener secretos. Con credencial generada por
            el gateway, la cuenta se re-aprovisiona en el motor; con una cargada a mano, el gateway
            no toca sus grants y el DBA tiene que agregar el permiso.
          </p>
        </Callout>
        <blockquote className="border-l-2 border-border pl-3 text-sm text-foreground">
          {READONLY_PROC_ACK_TEXT}
        </blockquote>
        <Checkbox
          label="Leí el aviso y lo acepto"
          checked={procGrantAccepted}
          onChange={(event) => setProcGrantAccepted(event.target.checked)}
          disabled={procGrant.isPending}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmProcGrantDisable}
        onClose={() => setConfirmProcGrantDisable(false)}
        onConfirm={() => {
          verify.reset()
          procGrant.mutate(
            { enabled: false },
            { onSettled: () => setConfirmProcGrantDisable(false) },
          )
        }}
        title="Deshabilitar la lectura de cuerpos de rutinas"
        description={`Se opera sobre el motor de «${server.name}» (${server.host}:${server.port}).`}
        confirmLabel="Deshabilitar 🔌"
        tone="primary"
        isLoading={procGrant.isPending}
        confirmDisabled={!guard.allowed}
      >
        <p className="text-sm text-foreground">
          El MCP deja de poder leer el código de las rutinas en este servidor. Con credencial
          generada por el gateway se re-aprovisiona la cuenta sin SELECT ON{' '}
          <code className="text-xs">mysql.proc</code>; con una cargada a mano, quitale ese permiso
          en el motor.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() =>
          clear.mutate(undefined, {
            onSuccess: () => {
              setConfirmClear(false)
              verify.reset()
            },
          })
        }
        title="Quitar la credencial de solo lectura"
        description={`El servidor MCP dejará de poder leer «${server.name}» hasta que se cargue y verifique otra.`}
        confirmLabel="Quitar"
        isLoading={clear.isPending}
        confirmDisabled={!guard.allowed}
      />
    </Card>
  )
}
