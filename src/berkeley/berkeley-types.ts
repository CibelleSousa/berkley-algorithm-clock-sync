/**
 * Etiquetas (tags MPI) utilizadas para distinguir as três fases de comunicação do Algoritmo de Berkeley.
 */
export enum BerkeleyMessageTag {
  /** Fase (a): Daemon de Tempo envia seu horário atual aos nós escravos. */
  DAEMON_TIME_POLL = 1,

  /** Fase (b): Nó escravo responde sua diferença em minutos em relação ao horário do Daemon. */
  CLOCK_OFFSET_REPLY = 2,

  /** Fase (c): Daemon de Tempo envia o ajuste relativo individual calculado para cada nó. */
  CLOCK_ADJUSTMENT = 3,
}

/**
 * Registro detalhado da participação de um nó específico sob a visão do Daemon de Tempo.
 */
export interface NodeSynchronizationRecord {
  /** Rank MPI do nó (`0` até `N - 1`). */
  readonly rank: number;

  /** Diferença reportada na Fase (b) em minutos (`T_no - T_daemon`). */
  readonly offsetMinutes: number;

  /** Ajuste individual enviado/aplicado na Fase (c) em minutos (`media - offset`). */
  readonly adjustmentMinutes: number;
}

/**
 * Resultado consolidado produzido pelo Daemon de Tempo ao final da sincronização de Berkeley.
 */
export interface DaemonSyncResult {
  /** Rank MPI do processo que atuou como Daemon de Tempo. */
  readonly daemonRank: number;

  /** Quantidade total de nós sincronizados no sistema (`N`). */
  readonly totalNodes: number;

  /** Horário inicial do Daemon em minutos na Fase (a). */
  readonly initialMinutes: number;

  /** Média aritmética das diferenças de todos os `N` relógios em minutos. */
  readonly averageOffsetMinutes: number;

  /** Ajuste aplicado ao próprio relógio do Daemon em minutos. */
  readonly adjustmentMinutes: number;

  /** Horário final sincronizado do Daemon em minutos após a Fase (c). */
  readonly finalMinutes: number;

  /** Registros individuais de defasagem e ajuste de todos os `N` nós ordenados por rank. */
  readonly records: readonly NodeSynchronizationRecord[];
}

/**
 * Resultado produzido por um nó cliente/escravo ao final da sincronização de Berkeley.
 */
export interface ClockNodeSyncResult {
  /** Rank MPI deste nó. */
  readonly rank: number;

  /** Rank MPI do Daemon de Tempo que coordenou a rodada. */
  readonly daemonRank: number;

  /** Horário local inicial deste nó em minutos antes da sincronização. */
  readonly initialMinutes: number;

  /** Horário do Daemon recebido durante a consulta da Fase (a), em minutos. */
  readonly receivedDaemonMinutes: number;

  /** Diferença calculada e enviada ao Daemon na Fase (b), em minutos. */
  readonly reportedOffsetMinutes: number;

  /** Ajuste relativo recebido do Daemon e aplicado na Fase (c), em minutos. */
  readonly receivedAdjustmentMinutes: number;

  /** Horário local final deste nó em minutos após aplicar o ajuste. */
  readonly finalMinutes: number;
}
