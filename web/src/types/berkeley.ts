/**
 * Registro individual de defasagem e ajuste de um nó retornado pelo Daemon de Tempo.
 */
export interface NodeSyncRecord {
  readonly rank: number;
  readonly offsetMinutes: number;
  readonly adjustmentMinutes: number;
}

/**
 * Resumo produzido pelo Daemon de Tempo no protocolo de Berkeley.
 */
export interface DaemonSyncResult {
  readonly daemonRank: number;
  readonly totalNodes: number;
  readonly initialMinutes: number;
  readonly averageOffsetMinutes: number;
  readonly adjustmentMinutes: number;
  readonly finalMinutes: number;
  readonly records: readonly NodeSyncRecord[];
}

/**
 * Relatório de auditoria pós-sincronização retornado pelo `sync-auditor.ts`.
 */
export interface SyncAuditReport {
  readonly passed: boolean;
  readonly initialMinutesByRank: readonly number[];
  readonly finalMinutesByRank: readonly number[];
  readonly sumOfOffsetsMinutes: number;
  readonly directInitialMeanMinutes: number;
  readonly maxSpreadMinutes: number;
  readonly residualOffsetSumMinutes: number;
  readonly isUnanimous: boolean;
  readonly matchesDirectInitialMean: boolean;
  readonly hasZeroResidualOffsetSum: boolean;
}

/**
 * Payload JSON completo devolvido por `POST /api/sync` após executar `mpirun`.
 */
export interface SyncExecutionResponse {
  readonly mode: 'automatic' | 'manual';
  readonly daemonResult: DaemonSyncResult;
  readonly formattedClocks: {
    readonly initialByRank: readonly string[];
    readonly finalByRank: readonly string[];
  };
  readonly audit: SyncAuditReport;
}

/**
 * Parâmetros configuráveis pelo usuário para disparar uma sincronização Open MPI.
 */
export interface SimulationConfig {
  readonly nodes: number;
  readonly mode: 'automatic' | 'manual';
  readonly manualClocks: readonly string[];
  readonly maxDrift: number;
  readonly seed: string;
  readonly playbackMode: 'manual' | 'auto';
}

/**
 * Etapas visuais percorridas na tela de simulação do Algoritmo de Berkeley.
 */
export type SimulationPhase = 'phaseA' | 'phaseB' | 'phaseC' | 'audit';

/**
 * Telas principais da aplicação BERKELEY89.
 */
export type AppScreen = 'boot' | 'menu' | 'simulation';

/**
 * Formata uma diferença ou ajuste em minutos com sinal explícito (`+` / `-`).
 */
export function formatSignedMinutes(minutes: number): string {
  const normalized = Math.abs(minutes) < 1e-9 ? 0 : minutes;
  if (normalized === 0) {
    return '0 MIN';
  }
  const sign = normalized > 0 ? '+' : '-';
  const abs = Math.abs(normalized);
  const value = Number.isInteger(abs) ? String(abs) : Number(abs.toFixed(2)).toString();
  return `${sign}${value} MIN`;
}

/**
 * Formata um total absoluto de minutos com até duas casas decimais.
 */
export function formatMinutesValue(minutes: number): string {
  const value = Number.isInteger(minutes) ? String(minutes) : Number(minutes.toFixed(2)).toString();
  return `${value} MIN`;
}
