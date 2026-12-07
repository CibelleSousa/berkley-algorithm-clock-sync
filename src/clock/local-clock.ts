const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_DAY = 24 * MINUTES_PER_HOUR * SECONDS_PER_MINUTE;

/** Quantidade de minutos em um ciclo completo de 24 horas. */
export const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

const CLOCK_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Converte uma representação textual de horário (`HH:MM` ou `HH:MM:SS`) para o total de minutos desde `00:00:00`.
 *
 * @param clockText Horário no formato `HH:MM` ou `HH:MM:SS` (24 horas).
 * @returns Total de minutos correspondente ao horário informado.
 * @throws {Error} Caso o texto não respeite o formato ou os limites de um relógio de 24 horas.
 */
export function parseClockStringToMinutes(clockText: string): number {
  const match = CLOCK_PATTERN.exec(clockText.trim());
  if (!match) {
    throw new Error(
      `Horário inválido "${clockText}". Utilize o formato 24h HH:MM ou HH:MM:SS (ex.: 03:00 ou 03:03:20).`
    );
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] !== undefined ? Number(match[3]) : 0;

  if (hours > 23 || minutes > 59 || seconds > 59) {
    throw new Error(
      `Valores fora do intervalo de 24h em "${clockText}" (horas: 0-23, minutos: 0-59, segundos: 0-59).`
    );
  }

  return hours * MINUTES_PER_HOUR + minutes + seconds / SECONDS_PER_MINUTE;
}

/**
 * Formata um total de minutos no padrão de relógio de 24 horas `HH:MM:SS`.
 *
 * @param totalMinutes Quantidade acumulada de minutos.
 * @returns Horário formatado como `HH:MM:SS` ajustado ao ciclo de 24 horas.
 */
export function formatMinutesToClockString(totalMinutes: number): string {
  // Arredonda o total em segundos antes do módulo diário para evitar artefatos como "03:04:60".
  const roundedTotalSeconds = Math.round(totalMinutes * SECONDS_PER_MINUTE);
  const normalizedSeconds =
    ((roundedTotalSeconds % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;

  const hours = Math.floor(normalizedSeconds / (MINUTES_PER_HOUR * SECONDS_PER_MINUTE));
  const remainingAfterHours = normalizedSeconds % (MINUTES_PER_HOUR * SECONDS_PER_MINUTE);
  const minutes = Math.floor(remainingAfterHours / SECONDS_PER_MINUTE);
  const seconds = remainingAfterHours % SECONDS_PER_MINUTE;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  return `${hh}:${mm}:${ss}`;
}

/**
 * Formata uma diferença ou ajuste em minutos exibindo sinal explícito (`+` ou `-`).
 *
 * @param minutes Valor da defasagem ou ajuste em minutos.
 * @returns Texto legível em minutos (ex.: `+25 min`, `-10 min`, `0 min`, `+3.33 min`).
 */
export function formatSignedMinutes(minutes: number): string {
  const normalized = Math.abs(minutes) < 1e-9 ? 0 : minutes;
  if (normalized === 0) {
    return '0 min';
  }

  const sign = normalized > 0 ? '+' : '-';
  const absolute = Math.abs(normalized);
  const formattedValue = Number.isInteger(absolute)
    ? String(absolute)
    : Number(absolute.toFixed(2)).toString();

  return `${sign}${formattedValue} min`;
}

/**
 * Representa o relógio físico local de um nó no sistema distribuído, mantido internamente em minutos.
 */
export class LocalClock {
  private currentMinutes: number;

  /**
   * Cria um relógio local inicializado com uma quantidade específica de minutos.
   *
   * @param initialMinutes Tempo inicial do relógio em minutos desde `00:00:00`.
   */
  constructor(initialMinutes: number) {
    if (!Number.isFinite(initialMinutes)) {
      throw new TypeError(`Tempo inicial do relógio deve ser um número finito: ${initialMinutes}`);
    }
    this.currentMinutes = initialMinutes;
  }

  /**
   * Cria uma instância de {@link LocalClock} a partir de um texto `HH:MM` ou `HH:MM:SS`.
   *
   * @param clockText Horário textual inicial.
   * @returns Nova instância de relógio local configurada.
   */
  public static fromClockString(clockText: string): LocalClock {
    return new LocalClock(parseClockStringToMinutes(clockText));
  }

  /**
   * Retorna o valor atual do relógio em minutos.
   *
   * @returns Minutos atuais do relógio local.
   */
  public getMinutes(): number {
    return this.currentMinutes;
  }

  /**
   * Aplica um deslocamento relativo (positivo ou negativo) em minutos ao relógio local.
   *
   * @param adjustmentMinutes Quantidade de minutos a somar ao relógio atual.
   */
  public adjustBy(adjustmentMinutes: number): void {
    if (!Number.isFinite(adjustmentMinutes)) {
      throw new TypeError(`Ajuste do relógio deve ser um número finito: ${adjustmentMinutes}`);
    }
    this.currentMinutes += adjustmentMinutes;
  }

  /**
   * Retorna o horário atual formatado como `HH:MM:SS`.
   *
   * @returns Representação textual `HH:MM:SS` do relógio.
   */
  public format(): string {
    return formatMinutesToClockString(this.currentMinutes);
  }
}
