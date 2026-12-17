import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db";
import { getUser } from "@/src/lib/get-user";
import { regularityStats, MIN_CYCLE_SAMPLES, REGULAR_VARIATION_DAYS } from "@cycla/core";

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const [dbUser, cycles] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: { periodLength: true },
    }),
    prisma.cycle.findMany({
      where: { userId: user.id },
      orderBy: { startDate: "desc" },
      select: { startDate: true, endDate: true },
    }),
  ]);

  return NextResponse.json({
    ...regularityStats(cycles),
    registered: cycles.length,
    required: MIN_CYCLE_SAMPLES,
    regularVariation: REGULAR_VARIATION_DAYS,
    informedPeriodLength: dbUser?.periodLength ?? null,
  });
}
