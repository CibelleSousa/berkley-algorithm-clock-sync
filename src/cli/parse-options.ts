import { parseClockStringToMinutes } from '../clock/local-clock';

const DEFAULT_MAX_DRIFT_MINUTES = 30;

/**
 * Opções de configuração interpretadas a partir da linha de comando (CLI).
 */
export interface CliOptions {
  /** Modo de definição dos relógios iniciais (`automatic` usa hora real do PC; `manual` usa `--clocks`). */
  readonly mode: 'automatic' | 'manual';

  /** Lista opcional de horários iniciais em minutos quando `--clocks` é informado. */
  readonly manualClocksMinutes?: readonly number[];

  /** Amplitude máxima em minutos inteiros para sorteio de desvios dos `N - 1` nós no modo automático. */
  readonly maxDriftMinutes: number;

  /** Semente inteira opcional para reproduzir sorteios de desvio no modo automático. */
  readonly seed?: number;

  /** Quando verdadeiro, imprime o relatório final em JSON estruturado em vez de texto formatado. */
  readonly jsonOutput: boolean;

  /** Indica se o usuário solicitou a exibição do texto de ajuda (`--help` ou `-h`). */
  readonly showHelp: boolean;
}

/**
 * Lê o valor associado a uma flag CLI exigindo argumento subsequente.
 */
function readFlagValue(args: readonly string[], index: number, flagName: string): string {
  const nextArg = args[index + 1];
  if (nextArg === undefined || nextArg.startsWith('--')) {
    throw new Error(`A opção "${flagName}" exige um valor.`);
  }
  return nextArg;
}

/**
 * Interpreta e valida os argumentos de linha de comando para qualquer número `N` de nós MPI.
 *
 * @param argv Vetor de argumentos (por exemplo, `process.argv.slice(2)`).
 * @param totalNodes Quantidade total de processos (`N`) em execução no comunicador MPI.
 * @returns Objeto tipado contendo as opções resolvidas para a execução.
 * @throws {Error} Caso algum argumento seja desconhecido, malformado ou incompatível com `totalNodes`.
 */
export function parseCliOptions(argv: readonly string[], totalNodes: number): CliOptions {
  let manualClocksMinutes: number[] | undefined;
  let maxDriftMinutes = DEFAULT_MAX_DRIFT_MINUTES;
  let seed: number | undefined;
  let jsonOutput = false;
  let showHelp = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      showHelp = true;
      continue;
    }

    if (arg === '--json') {
      jsonOutput = true;
      continue;
    }

    if (arg === '--clocks') {
      const rawList = readFlagValue(argv, i, '--clocks');
      i++;
      const tokens = rawList
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0);

      if (tokens.length !== totalNodes) {
        throw new Error(
          `Foram informados ${tokens.length} horários em "--clocks", mas o MPI iniciou ${totalNodes} processo(s).`
        );
      }

      manualClocksMinutes = tokens.map((token) => parseClockStringToMinutes(token));
      continue;
    }

    if (arg === '--max-drift') {
      const rawDrift = readFlagValue(argv, i, '--max-drift');
      i++;
      const parsedDrift = Number(rawDrift);
      if (!Number.isInteger(parsedDrift) || parsedDrift < 0 || parsedDrift > 720) {
        throw new Error(
          `Valor inválido em "--max-drift": "${rawDrift}". Informe um inteiro entre 0 e 720 minutos.`
        );
      }
      maxDriftMinutes = parsedDrift;
      continue;
    }

    if (arg === '--seed') {
      const rawSeed = readFlagValue(argv, i, '--seed');
      i++;
      const parsedSeed = Number(rawSeed);
      if (!Number.isInteger(parsedSeed)) {
        throw new Error(`Valor inválido em "--seed": "${rawSeed}". Informe um número inteiro.`);
      }
      seed = parsedSeed;
      continue;
    }

    throw new Error(`Argumento desconhecido: "${arg}". Utilize "--help" para ver as opções.`);
  }

  return {
    mode: manualClocksMinutes !== undefined ? 'manual' : 'automatic',
    manualClocksMinutes,
    maxDriftMinutes,
    seed,
    jsonOutput,
    showHelp,
  };
}

/**
 * Retorna o guia resumido de uso da interface de linha de comando.
 *
 * @returns Texto de ajuda pronto para exibição no terminal.
 */
export function getCliHelpText(): string {
  return [
    'Uso: mpirun [--oversubscribe] -np <N> node dist/src/index.js [opções]',
    '',
    'Opções:',
    '  --clocks <h0,h1,...>   Define manualmente os N horários iniciais (HH:MM ou HH:MM:SS).',
    '                         Ex.: --clocks 03:00,02:50,03:25',
    '                         Virada da meia-noite: --clocks 23:50,00:10,00:00 (-> 00:00:00).',
    '                         Cada relógio deve estar a no máximo 12 h do Daemon (h0); a diferença',
    '                         é lida pelo menor caminho no ciclo de 24 h. Exatamente 12 h é ambíguo',
    '                         e fica como calculado (ex.: 00:00,12:00 -> +720 min).',
    '  --max-drift <minutos>  Amplitude máxima do desvio inteiro aleatório no modo automático (padrão: 30).',
    '  --seed <inteiro>       Semente opcional para repetir exatamente um sorteio aleatório.',
    '  --json                 Exibe o resultado completo e a auditoria em formato JSON.',
    '  -h, --help             Mostra esta mensagem de ajuda.',
  ].join('\n');
}
