import crypto from 'node:crypto';
import { LocalClock } from '../clock/local-clock';
import { MpiCommunicator } from '../mpi/mpi-communicator';
import { CliOptions } from './parse-options';

/** Tag reservada à distribuição do instante base do sistema antes do início do protocolo de Berkeley. */
const SYSTEM_BASE_TIME_SETUP_TAG = 0;

/**
 * Converte um objeto `Date` para o total de minutos decorridos desde `00:00:00` no fuso horário local.
 *
 * @param date Instante de tempo local do computador.
 * @returns Minutos equivalentes (com precisão até o segundo atual).
 */
export function getSystemTimeInMinutes(date: Date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/**
 * Sorteia um desvio inteiro em minutos no intervalo fechado `[-maxDrift, +maxDrift]`.
 *
 * Quando `seed` é fornecido, utiliza um gerador determinístico (Mulberry32) combinado ao `rank`
 * para permitir repetição exata em auditorias e testes.
 */
function sampleIntegerDriftMinutes(
  rank: number,
  maxDriftMinutes: number,
  seed?: number
): number {
  if (maxDriftMinutes === 0) {
    return 0;
  }

  const span = maxDriftMinutes * 2 + 1;

  if (seed === undefined) {
    return crypto.randomInt(-maxDriftMinutes, maxDriftMinutes + 1);
  }

  // Mistura determinística de bits (Mulberry32) para gerar valores independentes por rank a partir da semente.
  let state = (seed ^ Math.imul(rank + 1, 0x9e3779b1)) >>> 0;
  state = Math.imul(state ^ (state >>> 15), state | 1);
  state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
  const normalized = ((state ^ (state >>> 14)) >>> 0) / 4294967296;

  return Math.floor(normalized * span) - maxDriftMinutes;
}

/**
 * Inicializa o {@link LocalClock} deste processo de acordo com o modo configurado (manual ou automático).
 *
 * No modo automático:
 * - O Daemon (`daemonRank`) assume exatamente a hora real atual do computador;
 * - Os demais `N - 1` nós partem desse mesmo instante base acrescido de um desvio aleatório em minutos inteiros.
 *
 * @param mpi Comunicador MPI ativo.
 * @param options Opções interpretadas da CLI.
 * @param daemonRank Rank do processo coordenador (padrão `0`).
 * @returns Relógio local inicializado para este processo.
 */
export function initializeProcessClock(
  mpi: MpiCommunicator,
  options: CliOptions,
  daemonRank: number = 0
): LocalClock {
  const rank = mpi.getRank();
  const totalNodes = mpi.getSize();

  if (options.mode === 'manual' && options.manualClocksMinutes !== undefined) {
    return new LocalClock(options.manualClocksMinutes[rank]);
  }

  let baseSystemMinutes: number;

  if (rank === daemonRank) {
    baseSystemMinutes = getSystemTimeInMinutes();
    // Compartilha o mesmo segundo base na preparação para evitar que a virada do relógio do SO
    // durante o boot dos processos introduza frações de segundo espúrias nos desvios iniciais.
    for (let targetRank = 0; targetRank < totalNodes; targetRank++) {
      if (targetRank !== daemonRank) {
        mpi.sendNumber(baseSystemMinutes, targetRank, SYSTEM_BASE_TIME_SETUP_TAG);
      }
    }
  } else {
    baseSystemMinutes = mpi.receiveNumber(daemonRank, SYSTEM_BASE_TIME_SETUP_TAG);
  }

  const driftMinutes =
    rank === daemonRank
      ? 0
      : sampleIntegerDriftMinutes(rank, options.maxDriftMinutes, options.seed);

  return new LocalClock(baseSystemMinutes + driftMinutes);
}
