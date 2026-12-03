/**
 * Contrato de comunicação por passagem de mensagens (MPI) entre os processos do sistema distribuído.
 *
 * Isola os detalhes do binding nativo para que os papéis do Algoritmo de Berkeley
 * dependam apenas de uma abstração limpa e testável.
 */
export interface MpiCommunicator {
  /**
   * Inicializa o ambiente MPI do processo atual.
   */
  init(): void;

  /**
   * Finaliza a participação do processo atual no ambiente MPI.
   */
  finalize(): void;

  /**
   * Retorna o identificador único (`rank`, de `0` até `N - 1`) deste processo no comunicador global.
   *
   * @returns O rank inteiro do processo atual.
   */
  getRank(): number;

  /**
   * Retorna o número total de processos (`N`) em execução no comunicador global.
   *
   * @returns A quantidade total de nós no sistema.
   */
  getSize(): number;

  /**
   * Envia um valor numérico em ponto flutuante de forma bloqueante (`MPI_Send`) para outro processo.
   *
   * @param value Valor numérico a ser transmitido (por exemplo, minutos do relógio ou ajuste).
   * @param destinationRank Rank do processo destinatário.
   * @param tag Rótulo inteiro que identifica a fase/tipo da mensagem.
   */
  sendNumber(value: number, destinationRank: number, tag: number): void;

  /**
   * Recebe um valor numérico em ponto flutuante de forma bloqueante (`MPI_Recv`) de outro processo.
   *
   * @param sourceRank Rank do processo remetente.
   * @param tag Rótulo inteiro esperado para a fase/tipo da mensagem.
   * @returns O valor numérico recebido.
   */
  receiveNumber(sourceRank: number, tag: number): number;

  /**
   * Bloqueia o processo atual até que todos os demais processos do comunicador atinjam este ponto.
   */
  barrier(): void;
}
