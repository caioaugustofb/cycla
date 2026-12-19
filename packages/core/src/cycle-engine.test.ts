import { describe, expect, it } from "vitest";
import {
  averageCycleLength,
  calculateCycleStatus,
  cycleLengthStats,
  effectivePeriodLength,
  pastCycles,
  periodLengthBetween,
  periodLengthStats,
  phaseForCycleDay,
  regularityStats,
} from "./cycle-engine";

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function startsEvery(first: string, lengths: number[]): string[] {
  const dates = [first];
  for (const length of lengths) dates.push(addDays(dates[dates.length - 1], length));
  return dates;
}

describe("phaseForCycleDay", () => {
  it("divide um ciclo de 28 dias com menstruação de 5", () => {
    const phases = Array.from({ length: 28 }, (_, i) => phaseForCycleDay(i + 1, 5, 28));
    expect(phases.filter((p) => p === "menstrual")).toHaveLength(5);
    expect(phases.filter((p) => p === "follicular")).toHaveLength(7);
    expect(phases.filter((p) => p === "ovulatory")).toHaveLength(3);
    expect(phases.filter((p) => p === "luteal")).toHaveLength(13);
    expect(phaseForCycleDay(15, 5, 28)).toBe("ovulatory");
    expect(phaseForCycleDay(16, 5, 28)).toBe("luteal");
  });

  it("mantém a lútea em 13 dias e ajusta a folicular em ciclos longos", () => {
    expect(phaseForCycleDay(19, 5, 35)).toBe("follicular");
    expect(phaseForCycleDay(20, 5, 35)).toBe("ovulatory");
    expect(phaseForCycleDay(22, 5, 35)).toBe("ovulatory");
    expect(phaseForCycleDay(23, 5, 35)).toBe("luteal");
  });

  it("deixa a folicular sem dias sem encostar a ovulatória na menstruação", () => {
    expect(phaseForCycleDay(7, 7, 21)).toBe("menstrual");
    expect(phaseForCycleDay(8, 7, 21)).toBe("ovulatory");
    expect(phaseForCycleDay(10, 7, 21)).toBe("ovulatory");
    expect(phaseForCycleDay(11, 7, 21)).toBe("luteal");
  });
});

describe("calculateCycleStatus", () => {
  const start = "2026-03-01T00:00:00.000Z";

  it("começa no dia 1 da menstruação", () => {
    const status = calculateCycleStatus(start, 28, new Date(2026, 2, 1), 5);
    expect(status).toMatchObject({
      currentDay: 1,
      phase: "menstrual",
      phaseDay: 1,
      daysLeftInPhase: 4,
      isLate: false,
      daysLate: 0,
    });
    expect(status.nextPeriodDate.toISOString()).toBe("2026-03-29T00:00:00.000Z");
  });

  it("não perde um dia à noite em UTC-3", () => {
    const status = calculateCycleStatus(start, 28, new Date(2026, 2, 1, 22, 30), 5);
    expect(status.currentDay).toBe(1);
  });

  it("calcula o dia dentro da fase e quantos dias faltam", () => {
    const status = calculateCycleStatus(start, 28, new Date(2026, 2, 14), 5);
    expect(status).toMatchObject({ currentDay: 14, phase: "ovulatory", phaseDay: 2, daysLeftInPhase: 1 });
  });

  it("ainda não está atrasada no último dia do ciclo", () => {
    const status = calculateCycleStatus(start, 28, new Date(2026, 2, 28), 5);
    expect(status).toMatchObject({ currentDay: 28, phase: "luteal", phaseDay: 13, daysLeftInPhase: 0, isLate: false });
  });

  it("espera a menstruação no dia seguinte ao fim do ciclo", () => {
    const status = calculateCycleStatus(start, 28, new Date(2026, 2, 29), 5);
    expect(status).toMatchObject({ currentDay: 29, phase: "luteal", isLate: true, daysLate: 0 });
    expect(status.phaseInfo.description).toContain("esperada hoje");
  });

  it("conta os dias de atraso sem avançar para um novo ciclo", () => {
    expect(calculateCycleStatus(start, 28, new Date(2026, 2, 30), 5).phaseInfo.description).toContain("há 1 dia.");
    const status = calculateCycleStatus(start, 28, new Date(2026, 3, 2), 5);
    expect(status).toMatchObject({ currentDay: 33, isLate: true, daysLate: 4 });
    expect(status.phaseInfo.description).toContain("há 4 dias.");
  });
});

describe("periodLengthBetween", () => {
  it("conta início e fim", () => {
    expect(periodLengthBetween("2026-03-01", "2026-03-05")).toBe(5);
    expect(periodLengthBetween("2026-03-01", "2026-03-01")).toBe(1);
  });

  it("descarta durações impossíveis", () => {
    expect(periodLengthBetween("2026-03-05", "2026-03-01")).toBeNull();
    expect(periodLengthBetween("2026-03-01", "2026-03-15")).toBe(15);
    expect(periodLengthBetween("2026-03-01", "2026-03-16")).toBeNull();
  });
});

describe("effectivePeriodLength", () => {
  it("usa o fim confirmado", () => {
    expect(effectivePeriodLength({ startDate: "2026-03-01", endDate: "2026-03-06" }, 5)).toBe(6);
  });

  it("sem fim confirmado, soma a extensão à duração do perfil", () => {
    expect(effectivePeriodLength({ startDate: "2026-03-01" }, 5)).toBe(5);
    expect(effectivePeriodLength({ startDate: "2026-03-01", periodExtension: 2 }, 5)).toBe(7);
    expect(effectivePeriodLength({ startDate: "2026-03-01", periodExtension: 30 }, 5)).toBe(15);
  });

  it("ignora um fim inválido", () => {
    expect(effectivePeriodLength({ startDate: "2026-03-05", endDate: "2026-03-01" }, 5)).toBe(5);
  });
});

describe("pastCycles", () => {
  it("lista do mais recente para o mais antigo, em qualquer ordem de entrada", () => {
    const dates = startsEvery("2026-01-01", [28, 30, 27]);
    const cycles = pastCycles([...dates].reverse().map((startDate) => ({ startDate })));
    expect(cycles.map((c) => c.length)).toEqual([27, 30, 28]);
    expect(cycles[0].startDate).toBe(`${dates[2]}T00:00:00.000Z`);
  });

  it("pula intervalos que indicam registro perdido ou duplicado", () => {
    const dates = startsEvery("2026-01-01", [28, 70, 10, 29]);
    expect(pastCycles(dates.map((startDate) => ({ startDate }))).map((c) => c.length)).toEqual([29, 28]);
  });

  it("considera no máximo 6 ciclos", () => {
    const dates = startsEvery("2026-01-01", Array(8).fill(28));
    expect(pastCycles(dates.map((startDate) => ({ startDate })))).toHaveLength(6);
  });

  it("traz a duração da menstruação só quando o fim foi confirmado", () => {
    const cycles = pastCycles([
      { startDate: "2026-01-01", endDate: "2026-01-05" },
      { startDate: "2026-01-29" },
      { startDate: "2026-02-26" },
    ]);
    expect(cycles.map((c) => c.periodLength)).toEqual([null, 5]);
  });
});

describe("cycleLengthStats", () => {
  it("precisa de 3 ciclos para ter média", () => {
    expect(cycleLengthStats(startsEvery("2026-01-01", [28, 30]))).toEqual({
      samples: 2,
      average: null,
      min: null,
      max: null,
    });
  });

  it("calcula média arredondada, mínimo e máximo", () => {
    expect(cycleLengthStats(startsEvery("2026-01-01", [28, 30, 27]))).toEqual({
      samples: 3,
      average: 28,
      min: 27,
      max: 30,
    });
  });
});

describe("averageCycleLength", () => {
  it("usa o fallback sem ciclos suficientes", () => {
    expect(averageCycleLength(startsEvery("2026-01-01", [32]), 28)).toBe(28);
    expect(averageCycleLength(startsEvery("2026-01-01", [32, 32, 33]), 28)).toBe(32);
  });
});

describe("periodLengthStats", () => {
  it("conta só menstruações com fim confirmado, incluindo a do ciclo atual", () => {
    const stats = periodLengthStats([
      { startDate: "2026-01-01", endDate: "2026-01-04" },
      { startDate: "2026-01-29" },
      { startDate: "2026-02-26", endDate: "2026-03-02" },
      { startDate: "2026-03-26", endDate: "2026-03-30" },
    ]);
    expect(stats).toEqual({ samples: 3, average: 5 });
  });

  it("precisa de 3 amostras para ter média", () => {
    expect(
      periodLengthStats([
        { startDate: "2026-01-01", endDate: "2026-01-05" },
        { startDate: "2026-01-29", endDate: "2026-01-01" },
      ]),
    ).toEqual({ samples: 1, average: null });
  });
});

describe("regularityStats", () => {
  it("mede a variação entre o ciclo mais curto e o mais longo", () => {
    const records = startsEvery("2026-01-01", [26, 33, 28]).map((startDate) => ({ startDate }));
    const stats = regularityStats(records);
    expect(stats.cycles).toHaveLength(3);
    expect(stats.variation).toBe(7);
  });

  it("não calcula variação sem ciclos suficientes", () => {
    const records = startsEvery("2026-01-01", [26, 33]).map((startDate) => ({ startDate }));
    expect(regularityStats(records).variation).toBeNull();
  });
});
