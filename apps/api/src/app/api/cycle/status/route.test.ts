import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/src/test/db";
import { USER, signIn, utc } from "@/src/test/helpers";
import { GET } from "./route";

type Cycle = { startDate: Date; endDate?: Date | null; periodExtension?: number };

function withData(cycles: Cycle[], profile: Record<string, unknown> = {}) {
  signIn();
  db.user.findUnique.mockResolvedValue({
    cycleLength: 28,
    periodLength: 5,
    cycleRegularity: null,
    contraceptive: null,
    ...profile,
  });
  db.cycle.findMany.mockResolvedValue(
    cycles.map((c, i) => ({ id: `c${i}`, endDate: null, periodExtension: 0, cycleLength: null, ...c })),
  );
}

async function statusOn(day: number) {
  vi.setSystemTime(new Date(2026, 2, day, 12));
  return (await GET()).json();
}

const current = { startDate: utc("2026-03-01") };

describe("GET /api/cycle/status", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("exige login", async () => {
    expect((await GET()).status).toBe(401);
  });

  it("responde 404 sem nenhum ciclo", async () => {
    withData([]);
    expect((await GET()).status).toBe(404);
  });

  it("busca só os dados da usuária logada", async () => {
    withData([current]);
    await statusOn(3);
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: USER.id } }));
    expect(db.cycle.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: USER.id } }));
  });

  it("usa o perfil enquanto não há ciclos suficientes", async () => {
    withData([current], { cycleLength: 30, periodLength: 6 });
    const status = await statusOn(3);
    expect(status).toMatchObject({
      currentDay: 3,
      phase: "menstrual",
      cycleLength: 30,
      periodLength: 6,
      cycleStats: { samples: 0, average: null, required: 3, estimated: 30 },
    });
  });

  it("troca o perfil pela média dos ciclos e das menstruações confirmadas", async () => {
    withData([
      current,
      { startDate: utc("2026-01-31"), endDate: utc("2026-02-06") },
      { startDate: utc("2026-01-01"), endDate: utc("2026-01-06") },
      { startDate: utc("2025-12-02"), endDate: utc("2025-12-08") },
    ]);
    const status = await statusOn(3);
    expect(status.cycleLength).toBe(30);
    expect(status.periodLength).toBe(7);
  });

  it("pergunta do fim no último dia previsto e no dia seguinte", async () => {
    withData([current]);
    expect((await statusOn(4)).askPeriodEnd).toBeNull();
    expect((await statusOn(5)).askPeriodEnd).toBe("lastDay");
    expect((await statusOn(6)).askPeriodEnd).toBe("dayAfter");
    expect((await statusOn(7)).askPeriodEnd).toBeNull();
  });

  it("permite estender a menstruação por mais alguns dias depois das perguntas", async () => {
    withData([current]);
    expect((await statusOn(6)).canExtendPeriod).toBe(false);
    expect((await statusOn(7)).canExtendPeriod).toBe(true);
    expect((await statusOn(8)).canExtendPeriod).toBe(true);
    expect((await statusOn(9)).canExtendPeriod).toBe(false);
  });

  it("não pergunta de novo depois que o fim foi confirmado", async () => {
    withData([{ ...current, endDate: utc("2026-03-04") }]);
    const status = await statusOn(5);
    expect(status.askPeriodEnd).toBeNull();
    expect(status.canExtendPeriod).toBe(false);
  });

  it("a extensão empurra a pergunta para depois", async () => {
    withData([{ ...current, periodExtension: 2 }]);
    const status = await statusOn(5);
    expect(status.currentPeriodLength).toBe(7);
    expect(status.askPeriodEnd).toBeNull();
    expect((await statusOn(7)).askPeriodEnd).toBe("lastDay");
  });

  it("indica anticoncepcional hormonal", async () => {
    withData([current], { contraceptive: "pill" });
    expect((await statusOn(3)).usesHormonalContraceptive).toBe(true);
  });
});
