import { SynchronizationAuditReport } from '../audit/sync-auditor';
import { DaemonSyncResult } from '../berkeley/berkeley-types';
import { formatMinutesToClockString, formatSignedMinutes } from '../clock/local-clock';
import { CliOptions } from './parse-options';

const DIVIDER = '='.repeat(74);

/**
 * Formata um valor absoluto em minutos sem sinal de adição para exibição ao lado do horário `HH:MM:SS`.
 */
function formatAbsoluteMinutes(minutes: number): string {
  const formatted = Number.isInteger(minutes)
    ? String(minutes)
    : Number(minutes.toFixed(2)).toString();
  return `${formatted} min`;
}

/**
 * Retorna o rótulo identificador de um nó destacando o Daemon de Tempo.
 */
function formatNodeLabel(rank: number, daemonRank: number): string {
  return rank === daemonRank ? `Nó ${rank} (Daemon)` : `Nó ${rank}         `;
}

/**
 * Constrói o relatório textual ordenado das fases (a), (b), (c) e da auditoria matemática.
 *
 * @param options Opções ativas da execução.
 * @param daemonResult Resultado consolidado pelo Daemon de Tempo.
 * @param audit Relatório da auditoria pós-sincronização.
 * @returns Texto completo pronto para impressão ordenada no terminal.
 */
export function formatSynchronizationReport(
  options: CliOptions,
  daemonResult: DaemonSyncResult,
  audit: SynchronizationAuditReport
): string {
  const { daemonRank, totalNodes, initialMinutes, averageOffsetMinutes, records } = daemonResult;
  const modeDescription =
    options.mode === 'manual'
      ? 'Manual (--clocks)'
      : `Automático (hora real do PC no Daemon + desvios inteiros de até ±${options.maxDriftMinutes} min)`;

  const lines: string[] = [
    DIVIDER,
    '  ALGORITMO DE BERKELEY - SINCRONIZAÇÃO DE RELÓGIOS (OPEN MPI)',
    DIVIDER,
    `Modo de inicialização : ${modeDescription}`,
    `Processos no sistema  : ${totalNodes} nó(s) (Daemon de Tempo = Nó ${daemonRank})`,
    '',
    '[Estado Inicial dos Relógios]',
  ];

  for (let rank = 0; rank < totalNodes; rank++) {
    const nodeInitial = audit.initialMinutesByRank[rank];
    lines.push(
      `  ${formatNodeLabel(rank, daemonRank)} : ${formatMinutesToClockString(nodeInitial)} (${formatAbsoluteMinutes(nodeInitial)})`
    );
  }

  lines.push('');
  lines.push('[Fase (a) - Consulta do Daemon de Tempo]');
  if (totalNodes === 1) {
    lines.push(
      `  Nó ${daemonRank} (Daemon) possui horário ${formatMinutesToClockString(initialMinutes)} (${formatAbsoluteMinutes(initialMinutes)}); não há outros nós para consultar.`
    );
  } else {
    lines.push(
      `  Nó ${daemonRank} (Daemon) enviou seu horário ${formatMinutesToClockString(initialMinutes)} (${formatAbsoluteMinutes(initialMinutes)}) via MPI_Send aos outros ${totalNodes - 1} nó(s).`
    );
  }

  lines.push('');
  lines.push('[Fase (b) - Diferenças Recebidas via MPI_Recv (T_i - T_daemon, menor caminho em 24 h)]');
  for (const record of records) {
    const suffix = record.rank === daemonRank ? ' (próprio referencial)' : '';
    lines.push(
      `  ${formatNodeLabel(record.rank, daemonRank)} : ${formatSignedMinutes(record.offsetMinutes)}${suffix}`
    );
  }

  lines.push('');
  lines.push('[Fase (c) - Média das Diferenças e Ajustes Individuais via MPI_Send]');
  lines.push(`  Soma das diferenças : ${formatSignedMinutes(audit.sumOfOffsetsMinutes)}`);
  lines.push(
    `  Média (soma / ${totalNodes})    : ${formatSignedMinutes(averageOffsetMinutes)}`
  );

  for (const record of records) {
    const nodeFinal = audit.finalMinutesByRank[record.rank];
    lines.push(
      `  ${formatNodeLabel(record.rank, daemonRank)} : ajuste de ${formatSignedMinutes(record.adjustmentMinutes).padEnd(11)} -> novo relógio ${formatMinutesToClockString(nodeFinal)} (${formatAbsoluteMinutes(nodeFinal)})`
    );
  }

  lines.push('');
  lines.push('[Auditoria Automática Pós-Sincronização (comparações circulares em 24 h)]');
  lines.push(
    `  1. Unanimidade real entre os ${totalNodes} processo(s) : ${audit.isUnanimous ? 'OK' : 'FALHA'} (desvio máximo = ${formatAbsoluteMinutes(audit.maxSpreadMinutes)})`
  );
  lines.push(
    `  2. Contraprova pela média direta inicial   : ${audit.matchesDirectInitialMean ? 'OK' : 'FALHA'} (${formatMinutesToClockString(audit.directInitialMeanMinutes)} | ${formatAbsoluteMinutes(audit.directInitialMeanMinutes)})`
  );
  lines.push(
    `  3. Soma residual das diferenças finais     : ${audit.hasZeroResidualOffsetSum ? 'OK' : 'FALHA'} (${formatSignedMinutes(audit.residualOffsetSumMinutes)})`
  );
  lines.push(
    `  Veredito da Auditoria                      : ${audit.passed ? 'APROVADA' : 'REPROVADA'}`
  );
  lines.push(DIVIDER);

  return lines.join('\n');
}

/**
 * Estrutura JSON serializada quando a opção `--json` é utilizada.
 */
export interface JsonExecutionOutput {
  readonly mode: 'automatic' | 'manual';
  readonly daemonResult: DaemonSyncResult;
  readonly formattedClocks: {
    readonly initialByRank: readonly string[];
    readonly finalByRank: readonly string[];
  };
  readonly audit: SynchronizationAuditReport;
}

/**
 * Constrói o objeto JSON completo da execução para consumo programático ou testes automatizados.
 *
 * @param options Opções ativas da CLI.
 * @param daemonResult Resultado consolidado do Daemon de Tempo.
 * @param audit Relatório de auditoria pós-sincronização.
 * @returns Estrutura serializável com dados brutos e horários formatados.
 */
export function buildJsonExecutionOutput(
  options: CliOptions,
  daemonResult: DaemonSyncResult,
  audit: SynchronizationAuditReport
): JsonExecutionOutput {
  return {
    mode: options.mode,
    daemonResult,
    formattedClocks: {
      initialByRank: audit.initialMinutesByRank.map((minutes) =>
        formatMinutesToClockString(minutes)
      ),
      finalByRank: audit.finalMinutesByRank.map((minutes) =>
        formatMinutesToClockString(minutes)
      ),
    },
    audit,
  };
}
