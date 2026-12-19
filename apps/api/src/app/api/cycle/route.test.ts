import { describe, expect, it } from "vitest";
import { db } from "@/src/test/db";
import { USER, request, signIn, utc } from "@/src/test/helpers";
import { GET, POST } from "./route";

describe("GET /api/cycle", () => {
  it("exige login", async () => {
    expect((await GET()).status).toBe(401);
    expect(db.cycle.findMany).not.toHaveBeenCalled();
  });

  it("lista só os ciclos da usuária, do mais recente para o mais antigo", async () => {
    signIn();
    db.cycle.findMany.mockResolvedValue([]);
    await GET();
    expect(db.cycle.findMany).toHaveBeenCalledWith({
      where: { userId: USER.id },
      orderBy: { startDate: "desc" },
    });
  });
});

describe("POST /api/cycle", () => {
  it("exige a data de início", async () => {
    signIn();
    expect((await POST(request("POST", {}))).status).toBe(400);
  });

  it("cria o ciclo com a duração do perfil", async () => {
    signIn();
    db.user.findUnique.mockResolvedValue({ cycleLength: 30 });
    db.cycle.findFirst.mockResolvedValue(null);
    db.cycle.create.mockResolvedValue({ id: "c1" });

    const res = await POST(request("POST", { startDate: "2026-03-01" }));
    expect(res.status).toBe(201);
    expect(db.cycle.create).toHaveBeenCalledWith({
      data: { userId: USER.id, startDate: utc("2026-03-01"), cycleLength: 30 },
    });
  });

  it("não duplica um ciclo que já começa na mesma data", async () => {
    signIn();
    db.user.findUnique.mockResolvedValue({ cycleLength: 30 });
    db.cycle.findFirst.mockResolvedValue({ id: "c1" });
    db.cycle.update.mockResolvedValue({ id: "c1" });

    const res = await POST(request("POST", { startDate: "2026-03-01" }));
    expect(res.status).toBe(200);
    expect(db.cycle.findFirst).toHaveBeenCalledWith({
      where: { userId: USER.id, startDate: utc("2026-03-01") },
    });
    expect(db.cycle.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { cycleLength: 30 } });
    expect(db.cycle.create).not.toHaveBeenCalled();
  });
});
