import { DEFAULT_PERIOD_LENGTH } from "./profile";

export type CyclePhase = "menstrual" | "follicular" | "ovulatory" | "luteal";

export interface CycleStatus {
  currentDay: number;
  phase: CyclePhase;
  phaseDay: number;
  /** Dias depois de hoje: 0 = último dia da fase. */
  daysLeftInPhase: number;
  nextPeriodDate: Date;
  /** true quando o ciclo passou da duração prevista sem um novo registro. */
  isLate: boolean;
  /** Dias de atraso. 0 = menstruação esperada hoje. */
  daysLate: number;
  phaseInfo: {
    name: string;
    energy: string;
    description: string;
    label: string;
  };
}

const PHASE_INFO: Record<CyclePhase, { name: string; energy: string; description: string; label: string }> = {
  menstrual: {
    name: "Menstrual",
    label: "Menstrual",
    energy: "Baixa",
    description: "Momento de descanso e autocuidado.",
  },
  follicular: {
    name: "Folicular",
    label: "Folicular",
    energy: "Alta",
    description: "Ótimo momento para novos projetos e desafios.",
  },
  ovulatory: {
    name: "Ovulatória",
    label: "Ovulatória",
    energy: "Máxima",
    description: "Seu pico de energia. Aproveite para grandes entregas.",
  },
  luteal: {
    name: "Lútea",
    label: "Lútea",
    energy: "Média",
    description: "Foco em revisão, organização e tarefas conhecidas.",
  },
};

const LUTEAL_LENGTH = 13;
const OVULATORY_LENGTH = 3;

interface PhaseBounds {
  menstrualEnd: number;
  follicularEnd: number;
  ovulatoryEnd: number;
  cycleEnd: number;
}

// A lútea varia pouco (~13 dias após a ovulação); quem absorve a diferença entre ciclos é a folicular.
// A ovulatória (2 dias antes até a ovulação) nunca encosta na menstruação; a folicular pode ficar sem dias.
function phaseBounds(cycleLength: number, periodLength: number): PhaseBounds {
  const ovulationDay = Math.max(cycleLength - LUTEAL_LENGTH, periodLength + OVULATORY_LENGTH);
  return {
    menstrualEnd: periodLength,
    follicularEnd: ovulationDay - OVULATORY_LENGTH,
    ovulatoryEnd: ovulationDay,
    cycleEnd: cycleLength,
  };
}

export function phaseForCycleDay(
  cycleDay: number,
  periodLength: number = DEFAULT_PERIOD_LENGTH,
  cycleLength: number = 28,
): CyclePhase {
  const b = phaseBounds(cycleLength, periodLength);
  if (cycleDay <= b.menstrualEnd) return "menstrual";
  if (cycleDay <= b.follicularEnd) return "follicular";
  if (cycleDay <= b.ovulatoryEnd) return "ovulatory";
  return "luteal";
}

export function calculateCycleStatus(
  lastPeriodDate: Date | string,
  cycleLength: number,
  today: Date = new Date(),
  periodLength: number = DEFAULT_PERIOD_LENGTH,
): CycleStatus {
  const msPerDay = 1000 * 60 * 60 * 24;

  // startDate vem como meia-noite UTC; setHours() usaria o fuso local e perderia um dia em UTC-3.
  const rawStart = new Date(lastPeriodDate);
  const start = new Date(
    Date.UTC(rawStart.getUTCFullYear(), rawStart.getUTCMonth(), rawStart.getUTCDate()),
  );

  const rawToday = new Date(today);
  const now = new Date(
    Date.UTC(rawToday.getFullYear(), rawToday.getMonth(), rawToday.getDate()),
  );

  const daysSinceStart = Math.floor((now.getTime() - start.getTime()) / msPerDay);

  // Sem registro novo não há como saber que o ciclo recomeçou: entra em atraso, não avança.
  const nextPeriodDate = new Date(start.getTime() + cycleLength * msPerDay);
  const isLate = daysSinceStart >= cycleLength;
  const daysLate = isLate ? daysSinceStart - cycleLength : 0;

  const currentDay = daysSinceStart + 1;

  if (isLate) {
    return {
      currentDay,
      phase: "luteal",
      phaseDay: currentDay - phaseBounds(cycleLength, periodLength).ovulatoryEnd,
      daysLeftInPhase: 0,
      nextPeriodDate,
      isLate: true,
      daysLate,
      phaseInfo: {
        name: "Atrasada",
        label: "Atraso",
        energy: "Variável",
        description:
          daysLate === 0
            ? "Sua menstruação é esperada hoje. Registre quando ela começar."
            : `Sua menstruação está atrasada há ${daysLate} ${
                daysLate === 1 ? "dia" : "dias"
              }. Registre quando ela começar.`,
      },
    };
  }

  const phase = phaseForCycleDay(currentDay, periodLength, cycleLength);
  const b = phaseBounds(cycleLength, periodLength);
  const [phaseStart, phaseEnd] = {
    menstrual: [1, b.menstrualEnd],
    follicular: [b.menstrualEnd + 1, b.follicularEnd],
    ovulatory: [b.follicularEnd + 1, b.ovulatoryEnd],
    luteal: [b.ovulatoryEnd + 1, b.cycleEnd],
  }[phase];
  const phaseDay = currentDay - phaseStart + 1;
  const daysLeftInPhase = phaseEnd - currentDay;

  return {
    currentDay,
    phase,
    phaseDay,
    daysLeftInPhase,
    nextPeriodDate,
    isLate: false,
    daysLate: 0,
    phaseInfo: PHASE_INFO[phase],
  };
}

const MIN_REASONABLE_CYCLE = 15;
const MAX_REASONABLE_CYCLE = 60;
export const MAX_REASONABLE_PERIOD = 15;
const MAX_CYCLES_CONSIDERED = 6;
export const MIN_CYCLE_SAMPLES = 3;
// FIGO: diferença de até 7 dias entre o ciclo mais curto e o mais longo é considerada regular.
export const REGULAR_VARIATION_DAYS = 7;

export interface CycleRecord {
  startDate: Date | string;
  endDate?: Date | string | null;
  periodExtension?: number;
}

export interface PastCycle {
  startDate: string;
  length: number;
  periodLength: number | null;
}

export interface CycleLengthStats {
  samples: number;
  average: number | null;
  min: number | null;
  max: number | null;
}

export interface PeriodLengthStats {
  samples: number;
  average: number | null;
}

export interface RegularityStats {
  cycles: PastCycle[];
  cycleLength: CycleLengthStats;
  periodLength: PeriodLengthStats;
  variation: number | null;
}

function utcDay(date: Date | string): number {
  const x = new Date(date);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
}

function periodDays(start: number, end: number | null): number | null {
  if (end === null) return null;
  const days = Math.round((end - start) / 86400000) + 1;
  return days >= 1 && days <= MAX_REASONABLE_PERIOD ? days : null;
}

export function periodLengthBetween(startDate: Date | string, endDate: Date | string): number | null {
  return periodDays(utcDay(startDate), utcDay(endDate));
}

// Sem fim confirmado, vale a duração do perfil mais os dias em que ela disse que ainda estava menstruada.
export function effectivePeriodLength(record: CycleRecord, profileLength: number): number {
  const confirmed = record.endDate ? periodLengthBetween(record.startDate, record.endDate) : null;
  return confirmed ?? Math.min(profileLength + (record.periodExtension ?? 0), MAX_REASONABLE_PERIOD);
}

function mean(values: number[]): number {
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

// Do mais recente para o mais antigo. Intervalos fora da faixa razoável indicam registro perdido, não um ciclo real.
export function pastCycles(records: CycleRecord[]): PastCycle[] {
  const days = records
    .map((r) => ({ start: utcDay(r.startDate), end: r.endDate ? utcDay(r.endDate) : null }))
    .sort((a, b) => b.start - a.start);

  const cycles: PastCycle[] = [];
  for (let i = 1; i < days.length && cycles.length < MAX_CYCLES_CONSIDERED; i++) {
    const { start, end } = days[i];
    const length = Math.round((days[i - 1].start - start) / 86400000);
    if (length < MIN_REASONABLE_CYCLE || length > MAX_REASONABLE_CYCLE) continue;
    cycles.push({
      startDate: new Date(start).toISOString(),
      length,
      periodLength: periodDays(start, end),
    });
  }
  return cycles;
}

function lengthStats(lengths: number[]): CycleLengthStats {
  if (lengths.length < MIN_CYCLE_SAMPLES) {
    return { samples: lengths.length, average: null, min: null, max: null };
  }

  return {
    samples: lengths.length,
    average: mean(lengths),
    min: Math.min(...lengths),
    max: Math.max(...lengths),
  };
}

export function cycleLengthStats(startDates: (Date | string)[]): CycleLengthStats {
  return lengthStats(pastCycles(startDates.map((startDate) => ({ startDate }))).map((c) => c.length));
}

// Inclui o ciclo atual: a menstruação dele pode já ter terminado mesmo com o ciclo em andamento.
export function periodLengthStats(records: CycleRecord[]): PeriodLengthStats {
  const lengths = records
    .map((r) => ({ start: utcDay(r.startDate), end: r.endDate ? utcDay(r.endDate) : null }))
    .sort((a, b) => b.start - a.start)
    .map((d) => periodDays(d.start, d.end))
    .filter((days): days is number => days !== null)
    .slice(0, MAX_CYCLES_CONSIDERED);

  if (lengths.length < MIN_CYCLE_SAMPLES) return { samples: lengths.length, average: null };
  return { samples: lengths.length, average: mean(lengths) };
}

export function regularityStats(records: CycleRecord[]): RegularityStats {
  const cycles = pastCycles(records);
  const cycleLength = lengthStats(cycles.map((c) => c.length));
  return {
    cycles,
    cycleLength,
    periodLength: periodLengthStats(records),
    variation:
      cycleLength.min !== null && cycleLength.max !== null
        ? cycleLength.max - cycleLength.min
        : null,
  };
}

export function averageCycleLength(startDates: (Date | string)[], fallback: number): number {
  return cycleLengthStats(startDates).average ?? fallback;
}