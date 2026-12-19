import { describe, expect, it } from "vitest";
import { db } from "@/src/test/db";
import { USER, request, signIn, utc } from "@/src/test/helpers";
import { POST } from "./route";

describe("POST /api/onboarding", () => {
  it("exige login", async () => {
    expect((await POST(request("POST", { lastPeriodDate: "2026-03-01" }))).status).toBe(401);
  });

  it("recusa valores fora da faixa", async () => {
    signIn();
    const res = await POST(request("POST", { lastPeriodDate: "2026-03-01", cycleLength: 50 }));
    expect(res.status).toBe(400);
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.cycle.create).not.toHaveBeenCalled();
  });

  it("salva o perfil e cria o primeiro ciclo", async () => {
    signIn();
    const res = await POST(
      request("POST", {
        lastPeriodDate: "2026-03-01",
        cycleLength: 30,
        periodLength: 6,
        contraceptive: "pill",
      }),
    );
    expect(res.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: USER.id },
      data: { periodLength: 6, contraceptive: "pill", cycleLength: 30 },
    });
    expect(db.cycle.create).toHaveBeenCalledWith({
      data: { userId: USER.id, startDate: utc("2026-03-01"), cycleLength: 30 },
    });
  });

  it("sem duração informada, mantém o padrão do perfil", async () => {
    signIn();
    await POST(request("POST", { lastPeriodDate: "2026-03-01" }));
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: USER.id }, data: {} });
    expect(db.cycle.create).toHaveBeenCalledWith({
      data: { userId: USER.id, startDate: utc("2026-03-01"), cycleLength: null },
    });
  });
});
