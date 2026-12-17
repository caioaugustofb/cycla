import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db";
import { getUser } from "@/src/lib/get-user";
import {
  calculateCycleStatus,
  cycleLengthStats,
  effectivePeriodLength,
  isHormonalContraceptive,
  periodLengthStats,
  DEFAULT_PERIOD_LENGTH,
  MAX_REASONABLE_PERIOD,
  MIN_CYCLE_SAMPLES,
} from "@cycla/core";

const EXTEND_PERIOD_WINDOW = 3;

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const [dbUser, cycles] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: { cycleLength: true, periodLength: true, cycleRegularity: true, contraceptive: true },
    }),
    prisma.cycle.findMany({
      where: { userId: user.id },
      orderBy: { startDate: "desc" },
      select: { id: true, startDate: true, endDate: true, periodExtension: true, cycleLength: true },
    }),
  ]);

  const current = cycles[0];
  if (!current) return NextResponse.json({ error: "Ciclo não encontrado" }, { status: 404 });

  const estimated = dbUser?.cycleLength ?? current.cycleLength ?? 28;
  const stats = cycleLengthStats(cycles.map((c) => c.startDate));
  const cycleLength = stats.average ?? estimated;

  // Com 3 menstruações confirmadas, a média delas substitui o valor do perfil.
  const periodLength =
    periodLengthStats(cycles).average ?? dbUser?.periodLength ?? DEFAULT_PERIOD_LENGTH;
  const currentPeriodLength = effectivePeriodLength(current, periodLength);
  const status = calculateCycleStatus(current.startDate, cycleLength, new Date(), currentPeriodLength);

  const daysPastPeriod = status.currentDay - currentPeriodLength;
  const canAdjustPeriod =
    !current.endDate && !status.isLate && currentPeriodLength < MAX_REASONABLE_PERIOD;

  // Pergunta no último dia previsto e, se ela ignorar, mais uma vez no dia seguinte.
  const askPeriodEnd = !canAdjustPeriod
    ? null
    : daysPastPeriod === 0
      ? "lastDay"
      : daysPastPeriod === 1
        ? "dayAfter"
        : null;

  // Depois da segunda pergunta, ainda dá para esticar a menstruação por alguns dias.
  const canExtendPeriod =
    canAdjustPeriod &&
    daysPastPeriod > 1 &&
    daysPastPeriod <= EXTEND_PERIOD_WINDOW &&
    status.currentDay < MAX_REASONABLE_PERIOD;

  return NextResponse.json({
    ...status,
    cycleLength,
    periodLength,
    currentPeriodLength,
    currentCycleId: current.id,
    askPeriodEnd,
    canExtendPeriod,
    cycleStats: { ...stats, required: MIN_CYCLE_SAMPLES, estimated },
    cycleRegularity: dbUser?.cycleRegularity ?? null,
    usesHormonalContraceptive: isHormonalContraceptive(dbUser?.contraceptive),
  });
}
