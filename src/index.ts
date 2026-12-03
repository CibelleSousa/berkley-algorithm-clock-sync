import { collectAndVerifyMpiAudit } from './audit/sync-auditor';
import { DaemonSyncResult } from './berkeley/berkeley-types';
import { ClockNode } from './berkeley/clock-node';
import { TimeDaemon } from './berkeley/time-daemon';
import { initializeProcessClock } from './cli/clock-initializer';
import { getCliHelpText, parseCliOptions } from './cli/parse-options';
import { buildJsonExecutionOutput, formatSynchronizationReport } from './cli/report-printer';
import { OpenMpiAdapter } from './mpi/openmpi-adapter';

const DAEMON_RANK = 0;

/**
 * Ponto de entrada de cada processo instanciado via `mpirun`.
 *
 * Orquestra o ciclo de vida do Open MPI, a criação do relógio local, a execução do
 * Algoritmo de Berkeley (Daemon ou Nó participante) e a auditoria matemática final.
 */
function main(): void {
  const mpi = new OpenMpiAdapter();
  mpi.init();

  let exitCode = 0;

  try {
    const rank = mpi.getRank();
    const totalNodes = mpi.getSize();
    const options = parseCliOptions(process.argv.slice(2), totalNodes);

    if (options.showHelp) {
      if (rank === DAEMON_RANK) {
        console.log(getCliHelpText());
      }
      return;
    }

    const clock = initializeProcessClock(mpi, options, DAEMON_RANK);
    const initialMinutes = clock.getMinutes();

    mpi.barrier();

    let daemonResult: DaemonSyncResult | null = null;
    if (rank === DAEMON_RANK) {
      daemonResult = new TimeDaemon(mpi, clock).synchronize();
    } else {
      new ClockNode(mpi, clock, DAEMON_RANK).synchronize();
    }

    mpi.barrier();

    const auditReport = collectAndVerifyMpiAudit(
      mpi,
      initialMinutes,
      clock,
      daemonResult,
      DAEMON_RANK
    );

    if (rank === DAEMON_RANK && daemonResult !== null && auditReport !== null) {
      if (options.jsonOutput) {
        console.log(JSON.stringify(buildJsonExecutionOutput(options, daemonResult, auditReport)));
      } else {
        console.log(formatSynchronizationReport(options, daemonResult, auditReport));
      }

      if (!auditReport.passed) {
        exitCode = 1;
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (mpi.getRank() === DAEMON_RANK) {
      console.error(`Erro: ${message}`);
    }
    exitCode = 1;
  } finally {
    mpi.finalize();
  }

  if (exitCode !== 0) {
    process.exitCode = exitCode;
  }
}

main();
