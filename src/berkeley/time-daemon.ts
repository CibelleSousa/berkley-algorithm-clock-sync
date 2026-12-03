import { LocalClock } from '../clock/local-clock';
import { MpiCommunicator } from '../mpi/mpi-communicator';
import { calculateAverageOffset, calculateIndividualAdjustment } from './berkeley-math';
import {
  BerkeleyMessageTag,
  DaemonSyncResult,
  NodeSynchronizationRecord,
} from './berkeley-types';

/**
 * Coordenador central (Daemon de Tempo) do Algoritmo de Berkeley.
 *
 * Executa as três fases descritas por Tanenbaum e Steen (2007) nos slides da disciplina:
 * - Fase (a): envia seu horário atual a todos os nós;
 * - Fase (b): recolhe as diferenças relativas de cada nó;
 * - Fase (c): calcula a média aritmética das diferenças (incluindo a sua própria, igual a 0),
 *   aplica seu ajuste e envia o ajuste relativo correspondente a cada nó.
 */
export class TimeDaemon {
  /**
   * Cria uma nova instância do Daemon de Tempo.
   *
   * @param mpi Comunicador MPI utilizado para envio e recepção ponto-a-ponto.
   * @param clock Relógio local pertencente ao processo Daemon.
   */
  constructor(
    private readonly mpi: MpiCommunicator,
    private readonly clock: LocalClock
  ) {}

  /**
   * Executa uma rodada completa de sincronização coordenando todos os processos do comunicador.
   *
   * @returns Resumo completo com os horários, diferenças, média e ajustes aplicados.
   */
  public synchronize(): DaemonSyncResult {
    const daemonRank = this.mpi.getRank();
    const totalNodes = this.mpi.getSize();
    const initialMinutes = this.clock.getMinutes();

    this.broadcastDaemonTime(daemonRank, totalNodes, initialMinutes);
    const offsetsByRank = this.collectNodeOffsets(daemonRank, totalNodes);

    const averageOffsetMinutes = calculateAverageOffset(offsetsByRank);
    const records = this.distributeAndApplyAdjustments(
      daemonRank,
      totalNodes,
      offsetsByRank,
      averageOffsetMinutes
    );

    return {
      daemonRank,
      totalNodes,
      initialMinutes,
      averageOffsetMinutes,
      adjustmentMinutes: records[daemonRank].adjustmentMinutes,
      finalMinutes: this.clock.getMinutes(),
      records,
    };
  }

  /**
   * Fase (a): envia o horário atual do Daemon para cada um dos demais nós via `MPI_Send`.
   */
  private broadcastDaemonTime(
    daemonRank: number,
    totalNodes: number,
    daemonMinutes: number
  ): void {
    for (let rank = 0; rank < totalNodes; rank++) {
      if (rank !== daemonRank) {
        this.mpi.sendNumber(daemonMinutes, rank, BerkeleyMessageTag.DAEMON_TIME_POLL);
      }
    }
  }

  /**
   * Fase (b): recebe via `MPI_Recv` a defasagem em minutos calculada por cada nó escravo.
   */
  private collectNodeOffsets(daemonRank: number, totalNodes: number): number[] {
    const offsets = new Array<number>(totalNodes).fill(0);

    for (let rank = 0; rank < totalNodes; rank++) {
      if (rank !== daemonRank) {
        offsets[rank] = this.mpi.receiveNumber(rank, BerkeleyMessageTag.CLOCK_OFFSET_REPLY);
      }
    }

    return offsets;
  }

  /**
   * Fase (c): calcula os ajustes individuais, envia-os via `MPI_Send` aos nós escravos e ajusta o próprio relógio.
   */
  private distributeAndApplyAdjustments(
    daemonRank: number,
    totalNodes: number,
    offsetsByRank: readonly number[],
    averageOffsetMinutes: number
  ): NodeSynchronizationRecord[] {
    const records: NodeSynchronizationRecord[] = [];

    for (let rank = 0; rank < totalNodes; rank++) {
      const offsetMinutes = offsetsByRank[rank];
      const adjustmentMinutes = calculateIndividualAdjustment(averageOffsetMinutes, offsetMinutes);

      if (rank === daemonRank) {
        this.clock.adjustBy(adjustmentMinutes);
      } else {
        this.mpi.sendNumber(adjustmentMinutes, rank, BerkeleyMessageTag.CLOCK_ADJUSTMENT);
      }

      records.push({
        rank,
        offsetMinutes,
        adjustmentMinutes,
      });
    }

    return records;
  }
}
