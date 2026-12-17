import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/db";
import { z } from "zod/v4";
import { periodLengthBetween, MAX_REASONABLE_PERIOD } from "@cycla/core";
import { getUser } from "@/src/lib/get-user";

const patchSchema = z.object({
  endDate: z.string().nullable().optional(),
  extendPeriod: z.number().int().min(1).max(MAX_REASONABLE_PERIOD).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const cycle = await prisma.cycle.findUnique({ where: { id } });

  if (!cycle || cycle.userId !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = patchSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  }

  const { endDate, extendPeriod } = parsed.data;

  if (extendPeriod) {
    if (cycle.endDate) {
      return NextResponse.json({ error: "Period already ended" }, { status: 400 });
    }
    const updated = await prisma.cycle.update({
      where: { id },
      data: { periodExtension: { increment: extendPeriod } },
    });
    return NextResponse.json(updated);
  }

  if (endDate === undefined) {
    return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  }

  if (endDate === null) {
    const updated = await prisma.cycle.update({
      where: { id },
      data: { endDate: null, periodExtension: 0 },
    });
    return NextResponse.json(updated);
  }

  const date = new Date(endDate);
  if (isNaN(date.getTime()) || periodLengthBetween(cycle.startDate, date) === null) {
    return NextResponse.json({ error: "Invalid end date" }, { status: 400 });
  }

  const updated = await prisma.cycle.update({ where: { id }, data: { endDate: date } });
  return NextResponse.json(updated);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const cycle = await prisma.cycle.findUnique({ where: { id } });

  if (!cycle || cycle.userId !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await prisma.cycle.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
