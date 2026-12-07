import { normalizeCircularOffset } from '../berkeley/berkeley-math';
import { DaemonSyncResult } from '../berkeley/berkeley-types';
import { LocalClock } from '../clock/local-clock';
import { MpiCommunicator } from '../mpi/mpi-communicator';

const FLOATING_POINT_TOLERANCE_MINUTES = 1e-9;

/**
 * Tags MPI exclusivas para coleta de estado na auditoria pós-sincronização,
 * mantidas separadas das tags do protocolo de Berkeley.
 */
enum AuditMessageTag {
  INITIAL_CLOCK_SNAPSHOT = 90,
  FINAL_CLOCK_SNAPSHOT = 91,
}

/**
 * Dados de entrada necessários para validar matematicamente uma rodada de sincronização.
 */
export interface AuditVerificationInput {
  /** Horários iniciais reais (em minutos) coletados de cada processo `0 .. N - 1`. */
  readonly initialMinutesByRank: readonly number[];

  /** Horários finais reais (em minutos) coletados de cada processo `0 .. N - 1` após a Fase (c). */
  readonly finalMinutesByRank: readonly number[];

  /** Resumo reportado pelo Daemon de Tempo ao encerrar o protocolo de Berkeley. */
  readonly daemonResult: DaemonSyncResult;
}

/**
 * Relatório detalhado das contraprovas matemáticas executadas pelo auditor.
 */
export interface SynchronizationAuditReport {
  /** Indica se todas as verificações matemáticas foram aprovadas simultaneamente. */
  readonly passed: boolean;

  /** Horários iniciais reais de cada processo em minutos, indexados por rank. */
  readonly initialMinutesByRank: readonly number[];

  /** Horários finais reais de cada processo em minutos, indexados por rank. */
  readonly finalMinutesByRank: readonly number[];

  /** Soma algébrica de todas as diferenças reportadas na Fase (b), em minutos. */
  readonly sumOfOffsetsMinutes: number;

  /**
   * Média direta independente calculada a partir dos horários iniciais absolutos coletados via MPI.
   *
   * Cada horário é "desembrulhado" em torno do horário inicial do Daemon antes da soma
   * (`T_daemon + soma(wrap(T_i - T_daemon)) / N`), para que relógios dos dois lados da meia-noite
   * (ex.: `23:50` e `00:10`) não produzam uma média ingênua de `12:00`. Sem virada, o valor é
   * idêntico a `soma(T_i) / N`.
   */
  readonly directInitialMeanMinutes: number;

  /**
   * Maior diferença circular (menor caminho no ciclo de 24 h) entre quaisquer dois relógios finais
   * do sistema, em minutos: `max |wrap(final_i - final_j)|`.
   */
  readonly maxSpreadMinutes: number;

  /** Soma residual das diferenças circulares dos relógios finais em relação ao horário final do Daemon, em minutos. */
  readonly residualOffsetSumMinutes: number;

  /** Prova 1: Todos os `N` processos convergiram ao mesmo horário final dentro da tolerância numérica. */
  readonly isUnanimous: boolean;

  /** Prova 2: O horário sincronizado coincide (no ciclo de 24 h) com a média direta dos horários iniciais. */
  readonly matchesDirectInitialMean: boolean;

  /** Prova 3: A soma das diferenças residuais após o ajuste é nula. */
  readonly hasZeroResidualOffsetSum: boolean;
}

/**
 * Normaliza valores residuais próximos de zero para evitar ruído de ponto flutuante como `-0`.
 */
function cleanNearZero(value: number): number {
  return Math.abs(value) <= FLOATING_POINT_TOLERANCE_MINUTES ? 0 : value;
}

/**
 * Traz os horários para a mesma "volta" do relógio do Daemon, somando apenas o múltiplo de
 * 1440 min necessário para que cada um fique a no máximo 12 h da âncora. Horários que já
 * estão nessa faixa são devolvidos exatamente como estão (sem ruído de ponto flutuante).
 */
function unwrapAroundAnchor(minutesByRank: readonly number[], anchorMinutes: number): number[] {
  return minutesByRank.map((minutes) => {
    const linearOffset = minutes - anchorMinutes;
    return minutes + (normalizeCircularOffset(linearOffset) - linearOffset);
  });
}

/**
 * Executa três contraprovas matemáticas independentes sobre os relógios iniciais e finais do sistema.
 *
 * Como o relógio é circular, todas as comparações usam a diferença pelo menor caminho no ciclo
 * de 24 h, ancorada no Daemon. Assim, relógios finais em `1440` e `0` minutos (ambos `00:00:00`)
 * são considerados iguais. Os valores brutos em minutos dos relatórios não são alterados.
 *
 * @param input Snapshots reais antes/depois da sincronização e resultado do Daemon.
 * @returns Relatório consolidado de auditoria.
 */
export function verifySynchronizationAudit(
  input: AuditVerificationInput
): SynchronizationAuditReport {
  const { initialMinutesByRank, finalMinutesByRank, daemonResult } = input;
  const totalNodes = initialMinutesByRank.length;

  const sumOfOffsetsMinutes = cleanNearZero(
    daemonResult.records.reduce((sum, record) => sum + record.offsetMinutes, 0)
  );

  const daemonInitialMinutes = initialMinutesByRank[daemonResult.daemonRank];
  const sumOfInitialClocks = unwrapAroundAnchor(initialMinutesByRank, daemonInitialMinutes).reduce(
    (sum, minutes) => sum + minutes,
    0
  );
  const directInitialMeanMinutes = sumOfInitialClocks / totalNodes;

  let largestCircularSpread = 0;
  for (const firstFinal of finalMinutesByRank) {
    for (const secondFinal of finalMinutesByRank) {
      largestCircularSpread = Math.max(
        largestCircularSpread,
        Math.abs(normalizeCircularOffset(firstFinal - secondFinal))
      );
    }
  }
  const maxSpreadMinutes = cleanNearZero(largestCircularSpread);

  const daemonFinalMinutes = finalMinutesByRank[daemonResult.daemonRank];
  const finalOffsetsFromDaemon = finalMinutesByRank.map((nodeFinal) =>
    normalizeCircularOffset(nodeFinal - daemonFinalMinutes)
  );
  const rawResidualSum = finalOffsetsFromDaemon.reduce((sum, offset) => sum + offset, 0);
  const residualOffsetSumMinutes = cleanNearZero(rawResidualSum);

  const isUnanimous = finalOffsetsFromDaemon.every(
    (offset) => Math.abs(offset) <= FLOATING_POINT_TOLERANCE_MINUTES
  );
  const matchesDirectInitialMean = finalMinutesByRank.every(
    (nodeFinal) =>
      Math.abs(normalizeCircularOffset(nodeFinal - directInitialMeanMinutes)) <=
      FLOATING_POINT_TOLERANCE_MINUTES
  );
  const hasZeroResidualOffsetSum =
    Math.abs(rawResidualSum) <= FLOATING_POINT_TOLERANCE_MINUTES * totalNodes;

  return {
    passed: isUnanimous && matchesDirectInitialMean && hasZeroResidualOffsetSum,
    initialMinutesByRank,
    finalMinutesByRank,
    sumOfOffsetsMinutes,
    directInitialMeanMinutes,
    maxSpreadMinutes,
    residualOffsetSumMinutes,
    isUnanimous,
    matchesDirectInitialMean,
    hasZeroResidualOffsetSum,
  };
}

/**
 * Coleta via MPI os relógios iniciais e finais reais de todos os processos para auditoria no processo coordenador.
 *
 * Deve ser chamado após o término do protocolo de Berkeley para inspecionar a memória real dos nós.
 *
 * @param mpi Comunicador MPI ativo.
 * @param initialMinutes Valor em minutos que este processo possuía antes da sincronização.
 * @param clock Relógio local deste processo já ajustado após a sincronização.
 * @param daemonResult Resultado consolidado do Daemon (presente apenas no processo coordenador).
 * @param daemonRank Rank do processo coordenador (padrão `0`).
 * @returns Relatório completo de auditoria no coordenador, ou `null` nos nós escravos.
 */
export function collectAndVerifyMpiAudit(
  mpi: MpiCommunicator,
  initialMinutes: number,
  clock: LocalClock,
  daemonResult: DaemonSyncResult | null,
  daemonRank: number = 0
): SynchronizationAuditReport | null {
  const rank = mpi.getRank();
  const totalNodes = mpi.getSize();
  const finalMinutes = clock.getMinutes();

  if (rank !== daemonRank) {
    mpi.sendNumber(initialMinutes, daemonRank, AuditMessageTag.INITIAL_CLOCK_SNAPSHOT);
    mpi.sendNumber(finalMinutes, daemonRank, AuditMessageTag.FINAL_CLOCK_SNAPSHOT);
    return null;
  }

  if (!daemonResult) {
    throw new Error('O processo coordenador precisa do resultado do Daemon para executar a auditoria.');
  }

  const initialMinutesByRank = new Array<number>(totalNodes).fill(0);
  const finalMinutesByRank = new Array<number>(totalNodes).fill(0);

  initialMinutesByRank[daemonRank] = initialMinutes;
  finalMinutesByRank[daemonRank] = finalMinutes;

  for (let nodeRank = 0; nodeRank < totalNodes; nodeRank++) {
    if (nodeRank !== daemonRank) {
      initialMinutesByRank[nodeRank] = mpi.receiveNumber(
        nodeRank,
        AuditMessageTag.INITIAL_CLOCK_SNAPSHOT
      );
      finalMinutesByRank[nodeRank] = mpi.receiveNumber(
        nodeRank,
        AuditMessageTag.FINAL_CLOCK_SNAPSHOT
      );
    }
  }

  return verifySynchronizationAudit({
    initialMinutesByRank,
    finalMinutesByRank,
    daemonResult,
  });
}
