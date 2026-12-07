import { MINUTES_PER_DAY } from '../clock/local-clock';

const HALF_DAY_MINUTES = MINUTES_PER_DAY / 2;

/**
 * Folga numérica no limite de 12 h. Horários com segundos (ex.: `796.1166...`) somados a desvios
 * inteiros produzem diferenças como `720.0000000000001`; sem a folga, elas seriam tratadas como
 * maiores que 12 h e o sinal de um `-720` ruidoso poderia virar `+720`.
 */
const HALF_DAY_TOLERANCE_MINUTES = 1e-9;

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
 * Traz uma diferença em minutos para o menor caminho no ciclo de 24 h.
 *
 * Premissa: nenhum relógio está a mais de 12 h (720 min) do Daemon. Valores em `[-720, +720]`
 * (com folga de `1e-9` para ruído de ponto flutuante) são devolvidos sem alteração, o que preserva
 * o modo automático (desvios sorteados até ±720) e mantém o caso ambíguo de exatamente 12 h como
 * foi calculado. Os demais valores, inclusive
 * os que excedem um dia inteiro, caem em `(-720, +720]` somando ou subtraindo múltiplos de 1440.
 *
 * @param offsetMinutes Diferença linear em minutos (ex.: `10 - 1430 = -1420`).
 * @returns Diferença equivalente pelo menor caminho no círculo (ex.: `+20`).
 */
export function normalizeCircularOffset(offsetMinutes: number): number {
  if (Math.abs(offsetMinutes) <= HALF_DAY_MINUTES + HALF_DAY_TOLERANCE_MINUTES) {
    return normalizeZero(offsetMinutes);
  }
  const wrapped = ((offsetMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return normalizeZero(wrapped > HALF_DAY_MINUTES ? wrapped - MINUTES_PER_DAY : wrapped);
}

/**
 * Calcula a diferença relativa (atraso ou adiantamento) de um nó em relação ao Daemon de Tempo na Fase (b).
 *
 * Valores negativos indicam relógio atrasado; valores positivos indicam relógio adiantado.
 * Como o relógio é circular, a diferença é tomada pelo menor caminho no ciclo de 24 h
 * (ver {@link normalizeCircularOffset}): com o Daemon em `23:50` e o nó em `00:10`,
 * o nó está `+20 min` adiantado, e não `-1420 min` atrasado.
 *
 * @param nodeMinutes Horário local atual do nó em minutos.
 * @param daemonMinutes Horário informado pelo Daemon de Tempo em minutos.
 * @returns Diferença `nodeMinutes - daemonMinutes` normalizada para o menor caminho circular, em minutos.
 */
export function calculateClockOffset(nodeMinutes: number, daemonMinutes: number): number {
  return normalizeCircularOffset(nodeMinutes - daemonMinutes);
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
