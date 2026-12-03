import { LocalClock } from '../clock/local-clock';
import { MpiCommunicator } from '../mpi/mpi-communicator';
import { calculateClockOffset } from './berkeley-math';
import { BerkeleyMessageTag, ClockNodeSyncResult } from './berkeley-types';

/**
 * Nó participante (cliente/escravo) do Algoritmo de Berkeley.
 *
 * Aguarda o horário de referência do Daemon de Tempo na Fase (a), responde sua defasagem
 * relativa na Fase (b) e aplica o ajuste recebido do Daemon na Fase (c).
 */
export class ClockNode {
  /**
   * Cria uma nova instância de nó participante.
   *
   * @param mpi Comunicador MPI utilizado para comunicação com o Daemon de Tempo.
   * @param clock Relógio local deste nó.
   * @param daemonRank Rank MPI do processo Daemon de Tempo (padrão `0`).
   */
  constructor(
    private readonly mpi: MpiCommunicator,
    private readonly clock: LocalClock,
    private readonly daemonRank: number = 0
  ) {}

  /**
   * Participa de uma rodada de sincronização coordenada pelo Daemon de Tempo.
   *
   * @returns Registro completo com os valores recebidos, reportados e ajustados por este nó.
   */
  public synchronize(): ClockNodeSyncResult {
    const rank = this.mpi.getRank();
    const initialMinutes = this.clock.getMinutes();

    const receivedDaemonMinutes = this.mpi.receiveNumber(
      this.daemonRank,
      BerkeleyMessageTag.DAEMON_TIME_POLL
    );

    const reportedOffsetMinutes = calculateClockOffset(initialMinutes, receivedDaemonMinutes);
    this.mpi.sendNumber(
      reportedOffsetMinutes,
      this.daemonRank,
      BerkeleyMessageTag.CLOCK_OFFSET_REPLY
    );

    const receivedAdjustmentMinutes = this.mpi.receiveNumber(
      this.daemonRank,
      BerkeleyMessageTag.CLOCK_ADJUSTMENT
    );
    this.clock.adjustBy(receivedAdjustmentMinutes);

    return {
      rank,
      daemonRank: this.daemonRank,
      initialMinutes,
      receivedDaemonMinutes,
      reportedOffsetMinutes,
      receivedAdjustmentMinutes,
      finalMinutes: this.clock.getMinutes(),
    };
  }
}
