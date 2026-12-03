/**
 * Normaliza o zero negativo (`-0`) do padrão IEEE-754 para `0` positivo.
 *
 * @param value Valor numérico calculado.
 * @returns Valor equivalente sem sinal negativo em zero.
 */
function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Calcula a diferença relativa (atraso ou adiantamento) de um nó em relação ao Daemon de Tempo na Fase (b).
 *
 * Valores negativos indicam relógio atrasado; valores positivos indicam relógio adiantado.
 *
 * @param nodeMinutes Horário local atual do nó em minutos.
 * @param daemonMinutes Horário informado pelo Daemon de Tempo em minutos.
 * @returns Diferença `nodeMinutes - daemonMinutes` em minutos.
 */
export function calculateClockOffset(nodeMinutes: number, daemonMinutes: number): number {
  return normalizeZero(nodeMinutes - daemonMinutes);
}

/**
 * Calcula a média aritmética simples das diferenças de todos os `N` relógios da rede na Fase (c),
 * incluindo o próprio Daemon de Tempo (cuja diferença consigo mesmo é `0`).
 *
 * @param offsets Lista contendo as diferenças em minutos dos `N` nós do sistema.
 * @returns Média aritmética das diferenças em minutos.
 * @throws {Error} Caso a lista de diferenças esteja vazia.
 */
export function calculateAverageOffset(offsets: readonly number[]): number {
  if (offsets.length === 0) {
    throw new Error('Não é possível calcular a média do Algoritmo de Berkeley sem relógios.');
  }

  const totalSum = offsets.reduce((accumulator, currentOffset) => accumulator + currentOffset, 0);
  return normalizeZero(totalSum / offsets.length);
}

/**
 * Calcula o ajuste relativo individual que um nó deve somar ao próprio relógio na Fase (c)
 * para convergir ao horário médio da rede.
 *
 * @param averageOffset Média aritmética das diferenças em minutos.
 * @param nodeOffset Diferença previamente informada pelo respectivo nó em minutos.
 * @returns Ajuste relativo `averageOffset - nodeOffset` em minutos.
 */
export function calculateIndividualAdjustment(averageOffset: number, nodeOffset: number): number {
  return normalizeZero(averageOffset - nodeOffset);
}
