import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { verifySynchronizationAudit } from '../src/audit/sync-auditor';
import {
  calculateAverageOffset,
  calculateClockOffset,
  calculateIndividualAdjustment,
  normalizeCircularOffset,
} from '../src/berkeley/berkeley-math';
import { BerkeleyMessageTag } from '../src/berkeley/berkeley-types';
import { ClockNode } from '../src/berkeley/clock-node';
import { TimeDaemon } from '../src/berkeley/time-daemon';
import { parseCliOptions } from '../src/cli/parse-options';
import {
  LocalClock,
  formatMinutesToClockString,
  formatSignedMinutes,
  parseClockStringToMinutes,
} from '../src/clock/local-clock';
import { MpiCommunicator } from '../src/mpi/mpi-communicator';

/**
 * Dublê de comunicador em memória para validar o protocolo do Daemon e dos Nós sem processos externos.
 */
class InMemoryMpiHarness {
  private readonly slaveClocks: LocalClock[];
  private readonly daemonClock: LocalClock;
  private readonly totalNodes: number;
  private polledDaemonTime = 0;
  private readonly pendingAdjustments = new Map<number, number>();

  constructor(initialClocksMinutes: readonly number[]) {
    this.totalNodes = initialClocksMinutes.length;
    this.daemonClock = new LocalClock(initialClocksMinutes[0]);
    this.slaveClocks = initialClocksMinutes.slice(1).map((minutes) => new LocalClock(minutes));
  }

  public runFullProtocol() {
    const daemonMpi: MpiCommunicator = {
      init: () => undefined,
      finalize: () => undefined,
      getRank: () => 0,
      getSize: () => this.totalNodes,
      barrier: () => undefined,
      sendNumber: (value, destinationRank, tag) => {
        if (tag === BerkeleyMessageTag.DAEMON_TIME_POLL) {
          this.polledDaemonTime = value;
        } else if (tag === BerkeleyMessageTag.CLOCK_ADJUSTMENT) {
          this.pendingAdjustments.set(destinationRank, value);
        }
      },
      receiveNumber: (sourceRank, tag) => {
        assert.equal(tag, BerkeleyMessageTag.CLOCK_OFFSET_REPLY);
        const slaveClock = this.slaveClocks[sourceRank - 1];
        return calculateClockOffset(slaveClock.getMinutes(), this.polledDaemonTime);
      },
    };

    const daemonResult = new TimeDaemon(daemonMpi, this.daemonClock).synchronize();

    const slaveResults = this.slaveClocks.map((slaveClock, index) => {
      const rank = index + 1;
      const slaveMpi: MpiCommunicator = {
        init: () => undefined,
        finalize: () => undefined,
        getRank: () => rank,
        getSize: () => this.totalNodes,
        barrier: () => undefined,
        sendNumber: () => undefined,
        receiveNumber: (sourceRank, tag) => {
          assert.equal(sourceRank, 0);
          if (tag === BerkeleyMessageTag.DAEMON_TIME_POLL) {
            return this.polledDaemonTime;
          }
          const adjustment = this.pendingAdjustments.get(rank);
          assert.notEqual(adjustment, undefined);
          return adjustment as number;
        },
      };
      return new ClockNode(slaveMpi, slaveClock, 0).synchronize();
    });

    return { daemonResult, slaveResults };
  }
}

describe('LocalClock e formatação de horários em minutos', () => {
  it('converte horários HH:MM e HH:MM:SS para minutos e vice-versa com segundos', () => {
    assert.equal(parseClockStringToMinutes('03:00'), 180);
    assert.equal(parseClockStringToMinutes('03:03:20'), 183 + 20 / 60);
    assert.equal(formatMinutesToClockString(180), '03:00:00');
    assert.equal(formatMinutesToClockString(180 + 10 / 3), '03:03:20');
  });

  it('trata corretamente a virada de meia-noite no ciclo de 24 horas', () => {
    assert.equal(formatMinutesToClockString(-5), '23:55:00');
    assert.equal(formatMinutesToClockString(1445), '00:05:00');
  });

  it('rejeita formatos de horário inválidos', () => {
    assert.throws(() => parseClockStringToMinutes('25:00'), /intervalo de 24h/);
    assert.throws(() => parseClockStringToMinutes('abc'), /Horário inválido/);
  });

  it('formata diferenças em minutos com sinal explícito', () => {
    assert.equal(formatSignedMinutes(0), '0 min');
    assert.equal(formatSignedMinutes(-10), '-10 min');
    assert.equal(formatSignedMinutes(25), '+25 min');
    assert.equal(formatSignedMinutes(10 / 3), '+3.33 min');
  });
});

describe('Matemática e Protocolo do Algoritmo de Berkeley (Slides do Prof. Giacomin)', () => {
  it('reproduz fielmente o exemplo do Slide 8 (03:00, 02:50, 03:25 -> 03:05:00)', () => {
    const initial = [180, 170, 205];
    const { daemonResult, slaveResults } = new InMemoryMpiHarness(initial).runFullProtocol();

    assert.equal(daemonResult.averageOffsetMinutes, 5);
    assert.deepEqual(
      daemonResult.records.map((r) => r.offsetMinutes),
      [0, -10, 25]
    );
    assert.deepEqual(
      daemonResult.records.map((r) => r.adjustmentMinutes),
      [5, 15, -20]
    );
    assert.equal(formatMinutesToClockString(daemonResult.finalMinutes), '03:05:00');
    assert.equal(formatMinutesToClockString(slaveResults[0].finalMinutes), '03:05:00');
    assert.equal(formatMinutesToClockString(slaveResults[1].finalMinutes), '03:05:00');
  });

  it('reproduz o exercício do Slide 12 para a matrícula 202310768 (18:00, -48, +68, -88 -> 17:43:00)', () => {
    const daemonBase = parseClockStringToMinutes('18:00');
    const initial = [daemonBase, daemonBase - 48, daemonBase + 68, daemonBase - 88];
    const { daemonResult, slaveResults } = new InMemoryMpiHarness(initial).runFullProtocol();

    assert.equal(daemonResult.averageOffsetMinutes, -17);
    assert.equal(formatMinutesToClockString(daemonResult.finalMinutes), '17:43:00');
    for (const slave of slaveResults) {
      assert.equal(formatMinutesToClockString(slave.finalMinutes), '17:43:00');
    }
  });

  it('calcula médias fracionárias preservando precisão em segundos (03:03:20)', () => {
    const avg = calculateAverageOffset([0, 10, 0]);
    const adjustment = calculateIndividualAdjustment(avg, 10);
    assert.equal(Math.abs(adjustment - -20 / 3) < 1e-12, true);
    assert.equal(formatMinutesToClockString(180 + avg), '03:03:20');
  });
});

describe('Virada da meia-noite: diferenças pelo menor caminho no ciclo de 24 h', () => {
  it('normaliza diferenças para o menor caminho circular', () => {
    assert.equal(normalizeCircularOffset(-1420), 20);
    assert.equal(normalizeCircularOffset(1420), -20);
    assert.equal(normalizeCircularOffset(20), 20);
    assert.equal(Object.is(normalizeCircularOffset(0), 0), true);
    assert.equal(Object.is(normalizeCircularOffset(-0), 0), true);
    assert.equal(Object.is(normalizeCircularOffset(1440), 0), true);
    assert.equal(Object.is(normalizeCircularOffset(-1440), 0), true);
    assert.equal(normalizeCircularOffset(721), -719);
    assert.equal(normalizeCircularOffset(-721), 719);
    assert.equal(normalizeCircularOffset(2900), 20);
    assert.equal(normalizeCircularOffset(-2900), -20);
  });

  it('preserva o caso ambíguo de exatamente 12 h (±720 min) sem virar o sinal', () => {
    assert.equal(normalizeCircularOffset(720), 720);
    assert.equal(normalizeCircularOffset(-720), -720);
    // Ruído de ponto flutuante no limite não pode virar o sinal (modo automático com --max-drift 720).
    assert.equal(normalizeCircularOffset(720.0000000000001), 720.0000000000001);
    assert.equal(normalizeCircularOffset(-720.0000000000001), -720.0000000000001);
  });

  it('mantém frações de minuto ao normalizar (ex.: 3,33 min)', () => {
    assert.equal(Math.abs(normalizeCircularOffset(10 / 3 - 1440) - 10 / 3) < 1e-9, true);
    assert.equal(Math.abs(normalizeCircularOffset(1440 - 10 / 3) - -10 / 3) < 1e-9, true);
  });

  it('calcula a defasagem da Fase (b) atravessando a meia-noite', () => {
    assert.equal(calculateClockOffset(10, 1430), 20);
    assert.equal(calculateClockOffset(1430, 10), -20);
  });

  it('documenta o ruído de ponto flutuante com hora base em segundos (00:00:01 + 1 min)', () => {
    // No modo automático a base tem segundos (s / 60); a subtração nem sempre devolve o desvio exato.
    const offset = calculateClockOffset(1 / 60 + 1, 1 / 60);
    assert.notEqual(offset, 1); // 0.9999999999999999
    assert.equal(Math.abs(offset - 1) <= 1e-9, true);
  });

  it('sincroniza 23:50 e 00:10 em 00:00:00', () => {
    const initial = [1430, 10];
    const { daemonResult, slaveResults } = new InMemoryMpiHarness(initial).runFullProtocol();

    assert.deepEqual(
      daemonResult.records.map((r) => r.offsetMinutes),
      [0, 20]
    );
    assert.equal(daemonResult.averageOffsetMinutes, 10);
    assert.equal(formatMinutesToClockString(daemonResult.finalMinutes), '00:00:00');
    assert.equal(formatMinutesToClockString(slaveResults[0].finalMinutes), '00:00:00');

    const audit = verifySynchronizationAudit({
      initialMinutesByRank: initial,
      finalMinutesByRank: [daemonResult.finalMinutes, slaveResults[0].finalMinutes],
      daemonResult,
    });
    assert.equal(audit.passed, true);
    assert.equal(formatMinutesToClockString(audit.directInitialMeanMinutes), '00:00:00');
  });

  it('sincroniza 23:50, 00:10 e 00:00 em 00:00:00', () => {
    const { daemonResult, slaveResults } = new InMemoryMpiHarness([1430, 10, 0]).runFullProtocol();

    assert.equal(formatMinutesToClockString(daemonResult.finalMinutes), '00:00:00');
    for (const slave of slaveResults) {
      assert.equal(formatMinutesToClockString(slave.finalMinutes), '00:00:00');
    }
  });

  it('sincroniza daemon 00:10 com nós 23:50 e 23:40 em 23:53:20 (média fracionária)', () => {
    const initial = [10, 1430, 1420];
    const { daemonResult, slaveResults } = new InMemoryMpiHarness(initial).runFullProtocol();

    assert.deepEqual(
      daemonResult.records.map((r) => r.offsetMinutes),
      [0, -20, -30]
    );
    assert.equal(Math.abs(daemonResult.averageOffsetMinutes - -50 / 3) < 1e-12, true);
    assert.equal(formatMinutesToClockString(daemonResult.finalMinutes), '23:53:20');
    for (const slave of slaveResults) {
      assert.equal(formatMinutesToClockString(slave.finalMinutes), '23:53:20');
    }

    const audit = verifySynchronizationAudit({
      initialMinutesByRank: initial,
      finalMinutesByRank: [
        daemonResult.finalMinutes,
        ...slaveResults.map((slave) => slave.finalMinutes),
      ],
      daemonResult,
    });
    assert.equal(audit.passed, true);
  });
});

describe('Auditor matemático e validação de opções CLI', () => {
  it('detecta divergência caso algum nó não tenha aplicado o ajuste corretamente', () => {
    const initial = [180, 170, 205];
    const { daemonResult } = new InMemoryMpiHarness(initial).runFullProtocol();

    const validAudit = verifySynchronizationAudit({
      initialMinutesByRank: initial,
      finalMinutesByRank: [185, 185, 185],
      daemonResult,
    });
    assert.equal(validAudit.passed, true);

    const tamperedAudit = verifySynchronizationAudit({
      initialMinutesByRank: initial,
      finalMinutesByRank: [185, 184, 185],
      daemonResult,
    });
    assert.equal(tamperedAudit.passed, false);
    assert.equal(tamperedAudit.isUnanimous, false);
  });

  it('aprova relógios finais iguais no círculo (1440 e 0 min = 00:00:00)', () => {
    const initial = [1430, 10];
    const { daemonResult } = new InMemoryMpiHarness(initial).runFullProtocol();

    const audit = verifySynchronizationAudit({
      initialMinutesByRank: initial,
      finalMinutesByRank: [1440, 0],
      daemonResult,
    });
    assert.equal(audit.isUnanimous, true);
    assert.equal(audit.matchesDirectInitialMean, true);
    assert.equal(audit.hasZeroResidualOffsetSum, true);
    assert.equal(audit.maxSpreadMinutes, 0);
    assert.equal(audit.passed, true);
  });

  it('reprova um caso circular adulterado (1440 e 5 min)', () => {
    const initial = [1430, 10];
    const { daemonResult } = new InMemoryMpiHarness(initial).runFullProtocol();

    const audit = verifySynchronizationAudit({
      initialMinutesByRank: initial,
      finalMinutesByRank: [1440, 5],
      daemonResult,
    });
    assert.equal(audit.passed, false);
    assert.equal(audit.isUnanimous, false);
    assert.equal(audit.maxSpreadMinutes, 5);
  });

  it('valida quantidade de relógios informados em --clocks contra N processos', () => {
    assert.throws(
      () => parseCliOptions(['--clocks', '03:00,02:50'], 3),
      /Foram informados 2 horários/
    );

    const parsed = parseCliOptions(['--clocks', '03:00,02:50,03:25', '--json'], 3);
    assert.equal(parsed.mode, 'manual');
    assert.equal(parsed.jsonOutput, true);
    assert.deepEqual(parsed.manualClocksMinutes, [180, 170, 205]);
  });
});
