import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, it } from 'node:test';
import { JsonExecutionOutput } from '../src/cli/report-printer';

const ENTRYPOINT = path.resolve(__dirname, '..', 'src', 'index.js');

const INTEGER_TOLERANCE_MINUTES = 1e-9;

/** Verifica se um valor é inteiro a menos de ruído de ponto flutuante (ex.: 0.9999999999999999). */
function isNearlyInteger(value: number): boolean {
  return Math.abs(value - Math.round(value)) <= INTEGER_TOLERANCE_MINUTES;
}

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

  it('sincroniza 2 processos reais atravessando a meia-noite (23:50, 00:10 -> 00:00:00)', () => {
    const output = runMpiSynchronization(2, ['--clocks', '23:50,00:10']);

    assert.equal(output.audit.passed, true);
    assert.deepEqual(
      output.daemonResult.records.map((r) => r.offsetMinutes),
      [0, 20]
    );
    assert.deepEqual(output.formattedClocks.finalByRank, ['00:00:00', '00:00:00']);
  });

  it('sincroniza 3 processos reais com o Daemon após a meia-noite (00:10, 23:50, 23:40 -> 23:53:20)', () => {
    const output = runMpiSynchronization(3, ['--clocks', '00:10,23:50,23:40']);

    assert.equal(output.audit.passed, true);
    assert.deepEqual(
      output.daemonResult.records.map((r) => r.offsetMinutes),
      [0, -20, -30]
    );
    assert.deepEqual(output.formattedClocks.finalByRank, ['23:53:20', '23:53:20', '23:53:20']);
  });

  it('mantém o modo automático aprovado e reprodutível no extremo --max-drift 720 (N = 6)', () => {
    const firstRun = runMpiSynchronization(6, ['--seed', '7', '--max-drift', '720']);
    const secondRun = runMpiSynchronization(6, ['--seed', '7', '--max-drift', '720']);

    assert.equal(firstRun.audit.passed, true);
    assert.equal(secondRun.audit.passed, true);
    // Desvios sorteados pela seed 7 antes da correção da meia-noite: a normalização circular não os altera.
    // A comparação arredonda porque a hora base tem segundos e a subtração pode deixar ruído
    // (ex.: 264.99999999999994), que varia entre execuções feitas em segundos diferentes.
    const expectedDrifts = [0, 265, -4, -19, -166, -36];
    for (const run of [firstRun, secondRun]) {
      for (const record of run.daemonResult.records) {
        assert.equal(isNearlyInteger(record.offsetMinutes), true);
      }
      assert.deepEqual(
        run.daemonResult.records.map((r) => Math.round(r.offsetMinutes)),
        expectedDrifts
      );
    }
    assert.equal(new Set(firstRun.formattedClocks.finalByRank).size, 1);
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
      // O desvio sorteado é inteiro, mas a hora base tem segundos (s / 60) e a subtração
      // (base + desvio) - base pode deixar ruído de ponto flutuante (ex.: 0.9999999999999999).
      for (const record of output.daemonResult.records) {
        assert.equal(
          isNearlyInteger(record.offsetMinutes),
          true,
          `offset ${record.offsetMinutes} do nó ${record.rank} não é um número inteiro de minutos`
        );
        assert.equal(Math.abs(Math.round(record.offsetMinutes)) <= 30, true);
      }

      const uniqueFinalFormatted = new Set(output.formattedClocks.finalByRank);
      assert.equal(uniqueFinalFormatted.size, 1);
    }
  });

  it('permite reproduzir exatamente os mesmos desvios inteiros usando --seed', () => {
    const firstRun = runMpiSynchronization(5, ['--seed', '42', '--max-drift', '25']);
    const secondRun = runMpiSynchronization(5, ['--seed', '42', '--max-drift', '25']);

    // As execuções ocorrem em segundos diferentes, então o ruído de ponto flutuante da
    // subtração pode mudar entre elas (ex.: 265 vs 264.99999999999994): compara arredondado.
    const roundedOffsets = (run: JsonExecutionOutput) =>
      run.daemonResult.records.map((r) => Math.round(r.offsetMinutes));

    assert.deepEqual(roundedOffsets(firstRun), roundedOffsets(secondRun));
    for (const record of [...firstRun.daemonResult.records, ...secondRun.daemonResult.records]) {
      assert.equal(isNearlyInteger(record.offsetMinutes), true);
    }
    assert.equal(firstRun.audit.passed, true);
    assert.equal(secondRun.audit.passed, true);
  });
});
