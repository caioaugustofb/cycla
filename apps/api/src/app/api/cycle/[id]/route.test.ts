import { describe, expect, it } from "vitest";
import { db } from "@/src/test/db";
import { USER, params, request, signIn, utc } from "@/src/test/helpers";
import { DELETE, PATCH } from "./route";

function withCycle(overrides: Record<string, unknown> = {}) {
  signIn();
  db.cycle.findUnique.mockResolvedValue({
    id: "c1",
    userId: USER.id,
    startDate: utc("2026-03-01"),
    endDate: null,
    ...overrides,
  });
}

function patch(body: unknown) {
  return PATCH(request("PATCH", body), params("c1"));
}

describe("PATCH /api/cycle/[id]", () => {
  it("exige login", async () => {
    expect((await patch({ endDate: null })).status).toBe(401);
  });

  it("não altera ciclo de outra usuária", async () => {
    withCycle({ userId: "outra" });
    expect((await patch({ endDate: "2026-03-05" })).status).toBe(404);
    expect(db.cycle.update).not.toHaveBeenCalled();
  });

  it("confirma o fim da menstruação", async () => {
    withCycle();
    expect((await patch({ endDate: "2026-03-05" })).status).toBe(200);
    expect(db.cycle.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { endDate: utc("2026-03-05") } });
  });

  it("recusa fim antes do início ou depois de 15 dias", async () => {
    withCycle();
    expect((await patch({ endDate: "2026-02-28" })).status).toBe(400);
    expect((await patch({ endDate: "2026-03-16" })).status).toBe(400);
    expect((await patch({ endDate: "não é data" })).status).toBe(400);
    expect(db.cycle.update).not.toHaveBeenCalled();
  });

  it("desfazer o fim zera também a extensão", async () => {
    withCycle({ endDate: utc("2026-03-05") });
    await patch({ endDate: null });
    expect(db.cycle.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { endDate: null, periodExtension: 0 },
    });
  });

  it("estende a menstruação em andamento", async () => {
    withCycle();
    await patch({ extendPeriod: 2 });
    expect(db.cycle.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { periodExtension: { increment: 2 } },
    });
  });

  it("não estende uma menstruação que já terminou", async () => {
    withCycle({ endDate: utc("2026-03-05") });
    expect((await patch({ extendPeriod: 1 })).status).toBe(400);
    expect(db.cycle.update).not.toHaveBeenCalled();
  });

  it("recusa corpo sem alteração válida", async () => {
    withCycle();
    expect((await patch({})).status).toBe(400);
    expect((await patch({ extendPeriod: 0 })).status).toBe(400);
    expect(db.cycle.update).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/cycle/[id]", () => {
  it("não apaga ciclo de outra usuária", async () => {
    withCycle({ userId: "outra" });
    expect((await DELETE(request("DELETE"), params("c1"))).status).toBe(404);
    expect(db.cycle.delete).not.toHaveBeenCalled();
  });

  it("apaga o próprio ciclo", async () => {
    withCycle();
    expect((await DELETE(request("DELETE"), params("c1"))).status).toBe(200);
    expect(db.cycle.delete).toHaveBeenCalledWith({ where: { id: "c1" } });
  });
});
