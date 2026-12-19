import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/src/test/db";
import { USER, request, signIn } from "@/src/test/helpers";
import { POST } from "./route";

describe("POST /api/daily-log", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("recusa humor e energia fora de 1 a 5", async () => {
    signIn();
    expect((await POST(request("POST", { mood: 6 }))).status).toBe(400);
    expect((await POST(request("POST", { energy: 0 }))).status).toBe(400);
    expect(db.dailyLog.upsert).not.toHaveBeenCalled();
  });

  it("grava um registro por dia, sobrescrevendo o do mesmo dia", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 2, 5, 22, 30));
    signIn();

    await POST(request("POST", { mood: 4 }));

    const today = new Date(2026, 2, 5);
    expect(db.dailyLog.upsert).toHaveBeenCalledWith({
      where: { userId_date: { userId: USER.id, date: today } },
      update: { mood: 4, energy: null, symptoms: [] },
      create: { userId: USER.id, date: today, mood: 4, energy: null, symptoms: [] },
    });
  });
});
