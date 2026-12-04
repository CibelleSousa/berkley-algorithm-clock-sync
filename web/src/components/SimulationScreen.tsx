'use client';

import type {
  SimulationConfig,
  SimulationPhase,
  SyncExecutionResponse,
} from '@/types/berkeley';
import { formatMinutesValue, formatSignedMinutes } from '@/types/berkeley';
import { BlueprintMonitor } from './BlueprintMonitor';
import { CrtShell } from './CrtShell';
import { OptionsModal } from './OptionsModal';
import './SimulationScreen.css';

const PHASE_ORDER: readonly SimulationPhase[] = ['phaseA', 'phaseB', 'phaseC', 'audit'];

interface SimulationScreenProps {
  /** Configuração atualmente ativa na simulação. */
  readonly config: SimulationConfig;
  /** Resultado JSON real retornado pelo Open MPI (`POST /api/sync`). */
  readonly data: SyncExecutionResponse | null;
  /** Indica se `mpirun` está em execução no momento. */
  readonly loading: boolean;
  /** Mensagem de erro caso a execução MPI ou validação falhe. */
  readonly error: string | null;
  /** Fase atualmente exibida na visualização didática. */
  readonly activePhase: SimulationPhase;
  /** Controla se o modal `OPTIONS` está aberto sobre a simulação. */
  readonly optionsOpen: boolean;
  /** Altera a fase atual da simulação. */
  readonly onPhaseChange: (phase: SimulationPhase) => void;
  /** Abre ou fecha o modal de opções. */
  readonly onToggleOptions: (open: boolean) => void;
  /** Aplica nova configuração e dispara novo `mpirun`. */
  readonly onApplyConfig: (nextConfig: SimulationConfig) => void;
  /** Volta ao Menu Principal. */
  readonly onBackToMenu: () => void;
}

/**
 * Retorna o texto descritivo do banner superior para a fase selecionada.
 */
function getPhaseBannerText(phase: SimulationPhase, data: SyncExecutionResponse | null): string {
  if (!data) {
    return 'OPEN MPI // SYNCHRONIZING PROCESSES...';
  }
  const daemonInitial = data.formattedClocks.initialByRank[data.daemonResult.daemonRank];
  const avgLabel = formatSignedMinutes(data.daemonResult.averageOffsetMinutes);

  if (phase === 'phaseA') {
    return `PHASE (A) // DAEMON POLLING ${daemonInitial}`;
  }
  if (phase === 'phaseB') {
    return `PHASE (B) // COLLECTING OFFSETS (SUM: ${formatSignedMinutes(data.audit.sumOfOffsetsMinutes)})`;
  }
  if (phase === 'phaseC') {
    return `PHASE (C) // AVG ${avgLabel} -> APPLYING ADJUSTMENTS`;
  }
  return `AUDIT // ${data.audit.passed ? 'ALL 3 PROOFS PASSED ✓' : 'DIVERGENCE DETECTED'}`;
}

/**
 * Tela 3 (`03 / Clock Sync Simulation`): exibe o Daemon e os `N - 1` nós em monitores
 * blueprint 3D, os sinais das fases `(a)`, `(b)` e `(c)` e os controles de auditoria.
 */
export function SimulationScreen({
  config,
  data,
  loading,
  error,
  activePhase,
  optionsOpen,
  onPhaseChange,
  onToggleOptions,
  onApplyConfig,
  onBackToMenu,
}: SimulationScreenProps) {
  const phaseIndex = PHASE_ORDER.indexOf(activePhase);
  const isSyncedPhase = activePhase === 'phaseC' || activePhase === 'audit';
  const totalNodes = data?.daemonResult.totalNodes ?? config.nodes;
  const compactMonitors = totalNodes > 4;

  function stepPhase(delta: number): void {
    const nextIndex = Math.min(PHASE_ORDER.length - 1, Math.max(0, phaseIndex + delta));
    onPhaseChange(PHASE_ORDER[nextIndex]);
  }

  function getMonitorClock(rank: number): string {
    if (!data) {
      return '--:--:--';
    }
    return isSyncedPhase
      ? data.formattedClocks.finalByRank[rank]
      : data.formattedClocks.initialByRank[rank];
  }

  function getMonitorTelemetry(rank: number): string {
    if (!data) {
      return 'WAITING MPI...';
    }
    const record = data.daemonResult.records[rank];
    const minutesNow = isSyncedPhase
      ? data.audit.finalMinutesByRank[rank]
      : data.audit.initialMinutesByRank[rank];

    if (activePhase === 'phaseA') {
      return `${formatMinutesValue(minutesNow)} | REF: ${formatMinutesValue(data.daemonResult.initialMinutes)}`;
    }
    if (activePhase === 'phaseB') {
      return `${formatMinutesValue(minutesNow)} | OFFSET: ${formatSignedMinutes(record.offsetMinutes)}`;
    }
    return `${formatMinutesValue(minutesNow)} | ADJ: ${formatSignedMinutes(record.adjustmentMinutes)}`;
  }

  function getSlavePacketLabel(rank: number): string {
    if (!data) {
      return '...';
    }
    const record = data.daemonResult.records[rank];
    const daemonInitial = data.formattedClocks.initialByRank[data.daemonResult.daemonRank];

    if (activePhase === 'phaseA') {
      return `MPI_Send -> ${daemonInitial}`;
    }
    if (activePhase === 'phaseB') {
      return `MPI_Recv <- ${formatSignedMinutes(record.offsetMinutes)}`;
    }
    if (activePhase === 'phaseC') {
      return `MPI_Send -> ADJ ${formatSignedMinutes(record.adjustmentMinutes)}`;
    }
    return `VERIFIED: ${data.formattedClocks.finalByRank[rank]}`;
  }

  const headerCenter = (
    <div className="sim-phase-banner">
      <span className="sim-phase-banner__dot" aria-hidden="true" />
      <span>{getPhaseBannerText(activePhase, data)}</span>
    </div>
  );

  const headerRight = (
    <>
      <button type="button" className="sim-header-btn" onClick={onBackToMenu}>
        &lt; MENU
      </button>
      <button type="button" className="sim-header-btn" onClick={() => onToggleOptions(true)}>
        <span>OPTIONS</span>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M10 2H14V4.5L16 5.3L17.8 3.5L20.5 6.2L18.7 8L19.5 10H22V14H19.5L18.7 16L20.5 17.8L17.8 20.5L16 18.7L14 19.5V22H10V19.5L8 18.7L6.2 20.5L3.5 17.8L5.3 16L4.5 14H2V10H4.5L5.3 8L3.5 6.2L6.2 3.5L8 5.3L10 4.5V2Z"
            stroke="#38FF88"
            strokeWidth="1.6"
            strokeLinejoin="miter"
          />
          <circle cx="12" cy="12" r="3.5" stroke="#2EFFC0" strokeWidth="1.6" />
        </svg>
      </button>
    </>
  );

  return (
    <CrtShell headerCenter={headerCenter} headerRight={headerRight}>
      <section className={`sim-stage ${optionsOpen ? 'sim-stage--dimmed' : ''}`}>
        {loading ? (
          <div className="sim-status-box">
            EXECUTING REAL OPEN MPI (`mpirun -np {config.nodes}`)...
          </div>
        ) : error ? (
          <div className="sim-status-box sim-status-box--error">ERROR: {error}</div>
        ) : data ? (
          <>
            <div className="sim-daemon-row">
              <BlueprintMonitor
                roleLabel={`NODE ${String(data.daemonResult.daemonRank).padStart(2, '0')} // TIME DAEMON`}
                clockDisplay={getMonitorClock(data.daemonResult.daemonRank)}
                telemetryLine={getMonitorTelemetry(data.daemonResult.daemonRank)}
                isDaemon
                isSynced={isSyncedPhase}
                compact={compactMonitors}
              />
            </div>

            {activePhase === 'audit' ? (
              <div className="sim-audit-panel" aria-label="Resumo da auditoria matemática">
                <div className="sim-audit-item">
                  <span className="sim-audit-item__label">1. UNANIMIDADE REAL ({totalNodes} NÓS)</span>
                  <span className="sim-audit-item__value">
                    {data.audit.isUnanimous ? 'OK' : 'FALHA'} (SPREAD: {formatMinutesValue(data.audit.maxSpreadMinutes)})
                  </span>
                </div>
                <div className="sim-audit-item">
                  <span className="sim-audit-item__label">2. MÉDIA DIRETA INICIAL</span>
                  <span className="sim-audit-item__value">
                    {data.audit.matchesDirectInitialMean ? 'OK' : 'FALHA'} ({formatMinutesValue(data.audit.directInitialMeanMinutes)})
                  </span>
                </div>
                <div className="sim-audit-item">
                  <span className="sim-audit-item__label">3. SOMA RESIDUAL FINAL</span>
                  <span className="sim-audit-item__value">
                    {data.audit.hasZeroResidualOffsetSum ? 'OK' : 'FALHA'} ({formatSignedMinutes(data.audit.residualOffsetSumMinutes)})
                  </span>
                </div>
              </div>
            ) : (
              <div className="sim-signal-bus" aria-live="polite">
                <div className="sim-dot-trail" aria-hidden="true">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <span key={idx} className="sim-dot-trail__dot" />
                  ))}
                </div>
                <div className="sim-packet-badge">
                  {activePhase === 'phaseA'
                    ? `FASE (A): DAEMON ENVIOU ${data.formattedClocks.initialByRank[0]} (${formatMinutesValue(data.daemonResult.initialMinutes)}) PARA ${Math.max(0, totalNodes - 1)} NÓ(S)`
                    : activePhase === 'phaseB'
                      ? `FASE (B): SOMA DAS ${totalNodes} DIFERENÇAS = ${formatSignedMinutes(data.audit.sumOfOffsetsMinutes)}`
                      : `FASE (C): MÉDIA (${formatSignedMinutes(data.audit.sumOfOffsetsMinutes)} / ${totalNodes}) = ${formatSignedMinutes(data.daemonResult.averageOffsetMinutes)} -> SINCRONIZADO EM ${data.formattedClocks.finalByRank[0]}`}
                </div>
              </div>
            )}

            {totalNodes > 1 ? (
              <div className="sim-slaves-grid">
                {data.daemonResult.records
                  .filter((record) => record.rank !== data.daemonResult.daemonRank)
                  .map((record) => (
                    <div key={record.rank} className="sim-slave-slot">
                      <span className="sim-slave-packet">{getSlavePacketLabel(record.rank)}</span>
                      <BlueprintMonitor
                        roleLabel={`NODE ${String(record.rank).padStart(2, '0')} // SLAVE`}
                        clockDisplay={getMonitorClock(record.rank)}
                        telemetryLine={getMonitorTelemetry(record.rank)}
                        isSynced={isSyncedPhase}
                        compact={compactMonitors}
                      />
                    </div>
                  ))}
              </div>
            ) : null}
          </>
        ) : null}

        <div className="sim-control-bar" role="toolbar" aria-label="Controle de fases e auditoria">
          <button
            type="button"
            className={`sim-chip ${activePhase === 'phaseA' ? 'sim-chip--active' : ''}`}
            onClick={() => onPhaseChange('phaseA')}
          >
            PHASE (A)
          </button>
          <button
            type="button"
            className={`sim-chip ${activePhase === 'phaseB' ? 'sim-chip--active' : ''}`}
            onClick={() => onPhaseChange('phaseB')}
          >
            PHASE (B)
          </button>
          <button
            type="button"
            className={`sim-chip ${activePhase === 'phaseC' ? 'sim-chip--active' : ''}`}
            onClick={() => onPhaseChange('phaseC')}
          >
            PHASE (C)
          </button>
          <button
            type="button"
            className={`sim-chip sim-chip--mint ${activePhase === 'audit' ? 'sim-chip--active' : ''}`}
            onClick={() => onPhaseChange('audit')}
          >
            AUDIT: {data?.audit.passed ? 'PASSED ✓' : '...'}
          </button>

          <span className="sim-control-sep" aria-hidden="true" />

          <button
            type="button"
            className="sim-nav-btn"
            disabled={phaseIndex <= 0}
            onClick={() => stepPhase(-1)}
          >
            [ &lt; PREV ]
          </button>
          <button
            type="button"
            className="sim-nav-btn sim-nav-btn--accent"
            disabled={phaseIndex >= PHASE_ORDER.length - 1}
            onClick={() => stepPhase(1)}
          >
            [ NEXT PHASE &gt; ]
          </button>
          <button
            type="button"
            className="sim-nav-btn"
            onClick={() => onToggleOptions(true)}
          >
            [ MODE: {config.playbackMode === 'manual' ? 'MANUAL CLICK' : 'AUTO PLAY'} ]
          </button>
        </div>
      </section>

      {optionsOpen ? (
        <OptionsModal
          initialConfig={config}
          onClose={() => onToggleOptions(false)}
          onApply={onApplyConfig}
        />
      ) : null}
    </CrtShell>
  );
}
