import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);

const MIN_NODES = 1;
const MAX_NODES = 64;

/**
 * Parâmetros aceitos pelo Route Handler `POST /api/sync` para acionar o programa Open MPI real.
 */
export interface SyncRequestPayload {
  /** Quantidade de processos MPI (`N`). */
  readonly nodes: number;
  /** Modo de inicialização dos relógios (`automatic` usa a hora real do PC; `manual` usa `clocks`). */
  readonly mode: 'automatic' | 'manual';
  /** Lista de horários `HH:MM` ou `HH:MM:SS` quando `mode === 'manual'`. */
  readonly clocks?: readonly string[];
  /** Amplitude máxima do sorteio inteiro em minutos no modo automático. */
  readonly maxDrift?: number;
  /** Semente inteira opcional para reproduzir sorteios no modo automático. */
  readonly seed?: number;
}

/**
 * Resolve o caminho absoluto do entrypoint compilado do projeto Open MPI a partir da pasta `web/`.
 */
function resolveMpiEntrypoint(): string {
  return path.resolve(process.cwd(), '..', 'dist', 'src', 'index.js');
}

/**
 * Valida o payload recebido da interface e monta os argumentos exatos passados ao `mpirun`.
 *
 * @param payload Corpo JSON enviado pelo frontend Next.js.
 * @returns Quantidade validada de processos e flags CLI do programa Open MPI.
 */
function buildMpiCliArgs(payload: SyncRequestPayload): {
  nodes: number;
  cliArgs: string[];
} {
  const nodes = Number(payload.nodes);
  if (!Number.isInteger(nodes) || nodes < MIN_NODES || nodes > MAX_NODES) {
    throw new Error(
      `Quantidade de nós inválida: informe um inteiro entre ${MIN_NODES} e ${MAX_NODES}.`
    );
  }

  const cliArgs: string[] = ['--json'];

  if (payload.mode === 'manual') {
    if (!Array.isArray(payload.clocks) || payload.clocks.length !== nodes) {
      throw new Error(`No modo manual, informe exatamente ${nodes} horário(s) em "clocks".`);
    }
    cliArgs.push('--clocks', payload.clocks.join(','));
  } else {
    if (payload.maxDrift !== undefined) {
      cliArgs.push('--max-drift', String(payload.maxDrift));
    }
    if (payload.seed !== undefined && String(payload.seed).trim() !== '') {
      cliArgs.push('--seed', String(payload.seed));
    }
  }

  return { nodes, cliArgs };
}

/**
 * Rota `POST /api/sync`: dispara o binário real `mpirun` com o programa compilado em C + TypeScript
 * e devolve o relatório JSON completo das fases (a), (b), (c) e da auditoria matemática.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const payload = (await request.json()) as SyncRequestPayload;
    const { nodes, cliArgs } = buildMpiCliArgs(payload);
    const mpiEntrypoint = resolveMpiEntrypoint();

    // Usa execFile (sem shell intermediário) para evitar injeção de comandos via argumentos da requisição.
    const { stdout } = await execFileAsync(
      'mpirun',
      ['--oversubscribe', '-np', String(nodes), 'node', mpiEntrypoint, ...cliArgs],
      { encoding: 'utf-8', timeout: 20_000 }
    );

    const parsedResult = JSON.parse(stdout.trim());
    return NextResponse.json(parsedResult, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
