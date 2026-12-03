import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, it } from 'node:test';
import { JsonExecutionOutput } from '../src/cli/report-printer';

const ENTRYPOINT = path.resolve(__dirname, '..', 'src', 'index.js');

/**
 * Executa o programa real via `mpirun` com `totalNodes` processos do sistema operacional
 * e retorna o relatório JSON auditado.
 */
function runMpiSynchronization(
  totalNodes: number,
  extraArgs: readonly string[] = []
): JsonExecutionOutput {
  const stdout = execFileSync(
    'mpirun',
    ['--oversubscribe', '-np', String(totalNodes), 'node', ENTRYPOINT, '--json', ...extraArgs],
    { encoding: 'utf-8' }
  );

  return JSON.parse(stdout.trim()) as JsonExecutionOutput;
}

describe('Integração Real Open MPI (mpirun) + Auditoria Automatizada', () => {
  it('sincroniza 3 processos reais no cenário do Slide 8 (03:00, 02:50, 03:25 -> 03:05:00)', () => {
    const output = runMpiSynchronization(3, ['--clocks', '03:00,02:50,03:25']);

    assert.equal(output.audit.passed, true);
    assert.equal(output.daemonResult.averageOffsetMinutes, 5);
    assert.deepEqual(output.formattedClocks.finalByRank, ['03:05:00', '03:05:00', '03:05:00']);
  });

  it('sincroniza 4 processos reais no exercício do Slide 12 (18:00, 17:12, 19:08, 16:32 -> 17:43:00)', () => {
    const output = runMpiSynchronization(4, ['--clocks', '18:00,17:12,19:08,16:32']);

    assert.equal(output.audit.passed, true);
    assert.equal(output.daemonResult.averageOffsetMinutes, -17);
    assert.deepEqual(output.formattedClocks.finalByRank, [
      '17:43:00',
      '17:43:00',
      '17:43:00',
      '17:43:00',
    ]);
  });

  it('funciona sem bloqueio quando há apenas N = 1 nó no sistema', () => {
    const output = runMpiSynchronization(1);

    assert.equal(output.audit.passed, true);
    assert.equal(output.daemonResult.totalNodes, 1);
    assert.equal(output.daemonResult.averageOffsetMinutes, 0);
  });

  it('sincroniza e audita hora real atual do computador para múltiplas escalas arbitrárias de nós (N = 3, 6 e 20)', () => {
    for (const nodeCount of [3, 6, 20]) {
      const output = runMpiSynchronization(nodeCount, ['--max-drift', '30']);

      assert.equal(output.mode, 'automatic');
      assert.equal(output.daemonResult.totalNodes, nodeCount);
      assert.equal(output.audit.passed, true);
      assert.equal(output.audit.isUnanimous, true);
      assert.equal(output.audit.matchesDirectInitialMean, true);
      assert.equal(output.audit.hasZeroResidualOffsetSum, true);

      // Confirma que todos os N - 1 nós receberam desvios em minutos inteiros sobre a hora do Daemon.
      for (const record of output.daemonResult.records) {
        assert.equal(Number.isInteger(record.offsetMinutes), true);
      }

      const uniqueFinalFormatted = new Set(output.formattedClocks.finalByRank);
      assert.equal(uniqueFinalFormatted.size, 1);
    }
  });

  it('permite reproduzir exatamente os mesmos desvios inteiros usando --seed', () => {
    const firstRun = runMpiSynchronization(5, ['--seed', '42', '--max-drift', '25']);
    const secondRun = runMpiSynchronization(5, ['--seed', '42', '--max-drift', '25']);

    assert.deepEqual(
      firstRun.daemonResult.records.map((r) => r.offsetMinutes),
      secondRun.daemonResult.records.map((r) => r.offsetMinutes)
    );
    assert.equal(firstRun.audit.passed, true);
    assert.equal(secondRun.audit.passed, true);
  });
});
