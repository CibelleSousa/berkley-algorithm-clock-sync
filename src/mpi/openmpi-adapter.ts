import fs from 'node:fs';
import path from 'node:path';
import { MpiCommunicator } from './mpi-communicator';

/**
 * Assinatura exata das funções exportadas pelo módulo nativo `build/mpi_addon.node`.
 */
interface NativeMpiAddon {
  init(): void;
  finalize(): void;
  commRank(): number;
  commSize(): number;
  sendDouble(value: number, destinationRank: number, tag: number): void;
  recvDouble(sourceRank: number, tag: number): number;
  barrier(): void;
}

/**
 * Localiza o caminho do binário `mpi_addon.node` tanto a partir do código compilado (`dist/src/mpi`)
 * quanto em execução direta do TypeScript (`src/mpi`).
 *
 * @returns Caminho absoluto resolvido para `build/mpi_addon.node`.
 */
function resolveAddonPath(): string {
  const candidates = [
    path.resolve(__dirname, '..', '..', '..', 'build', 'mpi_addon.node'),
    path.resolve(__dirname, '..', '..', 'build', 'mpi_addon.node'),
  ];

  const existingPath = candidates.find((candidate) => fs.existsSync(candidate));
  return existingPath ?? candidates[0];
}

/**
 * Carrega o binário nativo compilado com `mpicc` a partir da raiz do projeto.
 *
 * @returns Instância do addon nativo conectado à `libmpi`.
 */
function loadNativeMpiAddon(): NativeMpiAddon {
  const addonPath = resolveAddonPath();

  try {
    // Módulos nativos (.node) exigem carregamento dinâmico via CommonJS require em tempo de execução.
    return require(addonPath) as NativeMpiAddon;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Não foi possível carregar o módulo nativo Open MPI em "${addonPath}". ` +
        `Certifique-se de compilar o projeto com "npm run build" antes da execução. Detalhe: ${detail}`
    );
  }
}

/**
 * Implementação concreta de {@link MpiCommunicator} apoiada nas primitivas reais do Open MPI em C.
 */
export class OpenMpiAdapter implements MpiCommunicator {
  private readonly addon: NativeMpiAddon;

  /**
   * Cria uma nova instância do adaptador carregando o binding nativo Node-API + Open MPI.
   */
  constructor() {
    this.addon = loadNativeMpiAddon();
  }

  /** @inheritdoc */
  public init(): void {
    this.addon.init();
  }

  /** @inheritdoc */
  public finalize(): void {
    this.addon.finalize();
  }

  /** @inheritdoc */
  public getRank(): number {
    return this.addon.commRank();
  }

  /** @inheritdoc */
  public getSize(): number {
    return this.addon.commSize();
  }

  /** @inheritdoc */
  public sendNumber(value: number, destinationRank: number, tag: number): void {
    if (!Number.isFinite(value)) {
      throw new TypeError(`Valor inválido para envio via MPI_Send: ${value}`);
    }
    this.addon.sendDouble(value, destinationRank, tag);
  }

  /** @inheritdoc */
  public receiveNumber(sourceRank: number, tag: number): number {
    return this.addon.recvDouble(sourceRank, tag);
  }

  /** @inheritdoc */
  public barrier(): void {
    this.addon.barrier();
  }
}
