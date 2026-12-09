'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
const DOT_SPACING_PX = 28;
const DOT_STEP_DELAY_MS = 140;

interface TrailPoint {
  readonly x: number;
  readonly y: number;
  readonly stepIndex: number;
  readonly totalSteps: number;
}

interface ComputedNetworkGeometry {
  readonly width: number;
  readonly height: number;
  readonly trails: readonly {
    readonly id: string;
    readonly points: readonly TrailPoint[];
  }[];
  readonly selfLoopPoints: readonly TrailPoint[];
  readonly selfBadgePos: { readonly x: number; readonly y: number } | null;
}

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
 * Amostra pontos igualmente espaçados ao longo de uma polilinha ortogonal conectando
 * exatamente a borda do monitor Daemon à borda superior de cada monitor escravo.
 */
function samplePolylineDots(vertices: readonly { x: number; y: number }[]): TrailPoint[] {
  const rawPoints: { x: number; y: number }[] = [];

  for (let i = 0; i < vertices.length - 1; i++) {
    const start = vertices[i];
    const end = vertices[i + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const segmentLength = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.round(segmentLength / DOT_SPACING_PX));

    for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
      const t = s / steps;
      rawPoints.push({ x: start.x + dx * t, y: start.y + dy * t });
    }
  }

  return rawPoints.map((pt, idx) => ({
    x: pt.x,
    y: pt.y,
    stepIndex: idx,
    totalSteps: rawPoints.length,
  }));
}

/**
 * Gera os pontos do auto-loop local no canto superior direito do Daemon (fiel ao Slide 8),
 * representando a leitura/ajuste interno do próprio relógio do Daemon.
 */
function buildDaemonSelfLoop(daemonRect: DOMRect, canvasRect: DOMRect): {
  points: TrailPoint[];
  badgePos: { x: number; y: number };
} {
  const rightEdgeX = daemonRect.right - canvasRect.left - 8;
  const topEdgeY = daemonRect.top - canvasRect.top + 30;
  const loopOutX = rightEdgeX + 58;
  const loopBottomY = topEdgeY + 84;

  const loopVertices = [
    { x: rightEdgeX, y: topEdgeY },
    { x: loopOutX, y: topEdgeY },
    { x: loopOutX, y: loopBottomY },
    { x: rightEdgeX, y: loopBottomY },
  ];

  return {
    points: samplePolylineDots(loopVertices),
    badgePos: { x: loopOutX + 12, y: topEdgeY + 26 },
  };
}

/**
 * Retorna a cor do fósforo das bolinhas conforme a fase ativa.
 */
function getTrailColor(phase: SimulationPhase): string {
  if (phase === 'phaseB') {
    return '#38FF88';
  }
  if (phase === 'phaseC' || phase === 'audit') {
    return '#5CFF3B';
  }
  return '#2EFFC0';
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
 * Tela 3 (`03 / Clock Sync Simulation`): conecta geometricamente a borda real do Daemon
 * à borda real de cada monitor escravo com ondas cadenciadas de bolinhas ovais e auto-loop local.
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
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const daemonAnchorRef = useRef<HTMLDivElement | null>(null);
  const slaveAnchorRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const [geometry, setGeometry] = useState<ComputedNetworkGeometry>({
    width: 0,
    height: 0,
    trails: [],
    selfLoopPoints: [],
    selfBadgePos: null,
  });

  const phaseIndex = PHASE_ORDER.indexOf(activePhase);
  const isSyncedPhase = activePhase === 'phaseC' || activePhase === 'audit';
  const totalNodes = data?.daemonResult.totalNodes ?? config.nodes;
  const compactMonitors = totalNodes > 4;

  const recalculateGeometry = useCallback(() => {
    const canvasEl = canvasRef.current;
    const daemonEl = daemonAnchorRef.current;
    if (!canvasEl || !daemonEl || !data) {
      return;
    }

    const canvasRect = canvasEl.getBoundingClientRect();
    const daemonRect = daemonEl.getBoundingClientRect();
    const daemonCenterX = daemonRect.left - canvasRect.left + daemonRect.width / 2;
    const daemonMidY = daemonRect.top - canvasRect.top + daemonRect.height * 0.44;
    const daemonLeftX = daemonRect.left - canvasRect.left + 12;
    const daemonRightX = daemonRect.right - canvasRect.left - 12;
    const daemonBottomY = daemonRect.bottom - canvasRect.top - 4;

    const trails: { id: string; points: TrailPoint[] }[] = [];

    for (const record of data.daemonResult.records) {
      if (record.rank === data.daemonResult.daemonRank) {
        continue;
      }
      const slaveEl = slaveAnchorRefs.current.get(record.rank);
      if (!slaveEl) {
        continue;
      }

      const slaveRect = slaveEl.getBoundingClientRect();
      const slaveCenterX = slaveRect.left - canvasRect.left + slaveRect.width / 2;
      const slaveTopY = slaveRect.top - canvasRect.top - 4;

      let vertices: { x: number; y: number }[];
      const horizontalDelta = slaveCenterX - daemonCenterX;

      if (Math.abs(horizontalDelta) < 42) {
        // Nó diretamente abaixo do Daemon: trilha vertical direta da base do Daemon ao topo do escravo.
        vertices = [
          { x: daemonCenterX, y: daemonBottomY },
          { x: slaveCenterX, y: slaveTopY },
        ];
      } else if (horizontalDelta < 0) {
        // Nó à esquerda: sai da borda esquerda do monitor Daemon em "L" até o topo do escravo.
        vertices = [
          { x: daemonLeftX, y: daemonMidY },
          { x: slaveCenterX, y: daemonMidY },
          { x: slaveCenterX, y: slaveTopY },
        ];
      } else {
        // Nó à direita: sai da borda direita do monitor Daemon em "L" até o topo do escravo.
        const startY = daemonMidY + 34;
        vertices = [
          { x: daemonRightX, y: startY },
          { x: slaveCenterX, y: startY },
          { x: slaveCenterX, y: slaveTopY },
        ];
      }

      trails.push({
        id: `trail-${record.rank}`,
        points: samplePolylineDots(vertices),
      });
    }

    const selfLoop = buildDaemonSelfLoop(daemonRect, canvasRect);

    setGeometry({
      width: canvasRect.width,
      height: canvasRect.height,
      trails,
      selfLoopPoints: selfLoop.points,
      selfBadgePos: selfLoop.badgePos,
    });
  }, [data]);

  useLayoutEffect(() => {
    recalculateGeometry();
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      return undefined;
    }

    const observer = new ResizeObserver(() => recalculateGeometry());
    observer.observe(canvasEl);
    window.addEventListener('resize', recalculateGeometry);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', recalculateGeometry);
    };
  }, [recalculateGeometry, totalNodes, activePhase]);

  function stepPhase(delta: number): void {
    const nextIndex = Math.min(PHASE_ORDER.length - 1, Math.max(0, phaseIndex + delta));
    onPhaseChange(PHASE_ORDER[nextIndex]);
  }

  useEffect(() => {
    if (optionsOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault();
        const nextIndex = Math.min(PHASE_ORDER.length - 1, phaseIndex + 1);
        onPhaseChange(PHASE_ORDER[nextIndex]);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const prevIndex = Math.max(0, phaseIndex - 1);
        onPhaseChange(PHASE_ORDER[prevIndex]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onBackToMenu();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [optionsOpen, phaseIndex, onPhaseChange, onBackToMenu]);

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

  function getSelfLoopLabel(): string {
    if (!data) {
      return '';
    }
    const daemonRank = data.daemonResult.daemonRank;
    if (activePhase === 'phaseA') {
      return `LOCAL (SELF): ${data.formattedClocks.initialByRank[daemonRank]}`;
    }
    if (activePhase === 'phaseB') {
      return 'LOCAL OFFSET: 0 MIN';
    }
    if (activePhase === 'phaseC') {
      return `LOCAL ADJ: ${formatSignedMinutes(data.daemonResult.adjustmentMinutes)}`;
    }
    return `LOCAL OK: ${data.formattedClocks.finalByRank[daemonRank]}`;
  }

  function getPointDelayMs(point: TrailPoint): number {
    // Na Fase (b), a onda inverte: parte do monitor escravo (fim da polilinha) até o Daemon (início).
    const directionalIndex =
      activePhase === 'phaseB' ? point.totalSteps - 1 - point.stepIndex : point.stepIndex;
    return directionalIndex * DOT_STEP_DELAY_MS;
  }

  const trailColor = getTrailColor(activePhase);

  const headerCenter = (
    <div className="sim-phase-banner" role="status" aria-live="polite">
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
            <div ref={canvasRef} className="sim-network-canvas">
              {geometry.width > 0 ? (
                <svg
                  key={`svg-${activePhase}-${totalNodes}`}
                  className="sim-trails-svg"
                  viewBox={`0 0 ${geometry.width} ${geometry.height}`}
                  aria-hidden="true"
                >
                  {/* Auto-loop local do Daemon consigo mesmo (fiel à seta interna do Slide 8) */}
                  {geometry.selfLoopPoints.map((pt) => (
                    <g key={`self-${pt.stepIndex}`}>
                      <ellipse
                        cx={pt.x}
                        cy={pt.y}
                        rx="9"
                        ry="6.5"
                        fill={trailColor}
                        fillOpacity="0.22"
                        className={`sim-trail-dot ${activePhase === 'audit' ? 'sim-trail-dot--audit' : ''}`}
                        style={{ animationDelay: `${pt.stepIndex * DOT_STEP_DELAY_MS}ms` }}
                      />
                      <ellipse
                        cx={pt.x}
                        cy={pt.y}
                        rx="4.8"
                        ry="3.5"
                        fill={trailColor}
                        className={`sim-trail-dot ${activePhase === 'audit' ? 'sim-trail-dot--audit' : ''}`}
                        style={{ animationDelay: `${pt.stepIndex * DOT_STEP_DELAY_MS}ms` }}
                      />
                    </g>
                  ))}

                  {/* Trilhas exatas em L conectando a borda do Daemon ao topo de cada escravo */}
                  {geometry.trails.map((trail) =>
                    trail.points.map((pt) => (
                      <g key={`${trail.id}-${pt.stepIndex}`}>
                        <ellipse
                          cx={pt.x}
                          cy={pt.y}
                          rx="9"
                          ry="6.5"
                          fill={trailColor}
                          fillOpacity="0.22"
                          className={`sim-trail-dot ${activePhase === 'audit' ? 'sim-trail-dot--audit' : ''}`}
                          style={{ animationDelay: `${getPointDelayMs(pt)}ms` }}
                        />
                        <ellipse
                          cx={pt.x}
                          cy={pt.y}
                          rx="4.8"
                          ry="3.5"
                          fill={trailColor}
                          className={`sim-trail-dot ${activePhase === 'audit' ? 'sim-trail-dot--audit' : ''}`}
                          style={{ animationDelay: `${getPointDelayMs(pt)}ms` }}
                        />
                      </g>
                    ))
                  )}
                </svg>
              ) : null}

              {geometry.selfBadgePos ? (
                <span
                  key={`self-lbl-${activePhase}`}
                  className="sim-self-badge"
                  style={{ left: geometry.selfBadgePos.x, top: geometry.selfBadgePos.y }}
                >
                  {getSelfLoopLabel()}
                </span>
              ) : null}

              <div className="sim-daemon-row">
                <div ref={daemonAnchorRef} className="sim-daemon-anchor">
                  <BlueprintMonitor
                    roleLabel={`NODE ${String(data.daemonResult.daemonRank).padStart(2, '0')} // TIME DAEMON`}
                    clockDisplay={getMonitorClock(data.daemonResult.daemonRank)}
                    telemetryLine={getMonitorTelemetry(data.daemonResult.daemonRank)}
                    isDaemon
                    isSynced={isSyncedPhase}
                    compact={compactMonitors}
                  />
                </div>
              </div>

              {totalNodes > 1 ? (
                <div className="sim-slaves-grid">
                  {data.daemonResult.records
                    .filter((record) => record.rank !== data.daemonResult.daemonRank)
                    .map((record) => (
                      <div key={record.rank} className="sim-slave-slot">
                        <div
                          ref={(element) => {
                            if (element) {
                              slaveAnchorRefs.current.set(record.rank, element);
                            } else {
                              slaveAnchorRefs.current.delete(record.rank);
                            }
                          }}
                          className="sim-slave-anchor"
                        >
                          <BlueprintMonitor
                            roleLabel={`NODE ${String(record.rank).padStart(2, '0')} // SLAVE`}
                            clockDisplay={getMonitorClock(record.rank)}
                            telemetryLine={getMonitorTelemetry(record.rank)}
                            isSynced={isSyncedPhase}
                            compact={compactMonitors}
                          />
                        </div>
                        <span key={`spkt-${record.rank}-${activePhase}`} className="sim-slave-packet">
                          {getSlavePacketLabel(record.rank)}
                        </span>
                      </div>
                    ))}
                </div>
              ) : null}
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
              <div key={`summary-${activePhase}`} className="sim-phase-summary" aria-live="polite">
                {activePhase === 'phaseA'
                  ? `FASE (A): DAEMON ENVIOU ${data.formattedClocks.initialByRank[0]} (${formatMinutesValue(data.daemonResult.initialMinutes)}) PARA OS ${Math.max(0, totalNodes - 1)} ESCRAVO(S) + AUTO-REFERÊNCIA LOCAL`
                  : activePhase === 'phaseB'
                    ? `FASE (B): SOMA DAS ${totalNodes} DIFERENÇAS (INCLUINDO 0 MIN DO DAEMON) = ${formatSignedMinutes(data.audit.sumOfOffsetsMinutes)}`
                    : `FASE (C): MÉDIA (${formatSignedMinutes(data.audit.sumOfOffsetsMinutes)} / ${totalNodes}) = ${formatSignedMinutes(data.daemonResult.averageOffsetMinutes)} -> SINCRONIZADO EM ${data.formattedClocks.finalByRank[0]}`}
              </div>
            )}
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
