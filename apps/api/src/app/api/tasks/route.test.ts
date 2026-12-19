import { describe, expect, it } from "vitest";
import { db } from "@/src/test/db";
import { USER, params, request, signIn, utc } from "@/src/test/helpers";
import { POST } from "./route";
import { DELETE, PATCH } from "./[id]/route";

describe("POST /api/tasks", () => {
  it("exige texto e duração", async () => {
    signIn();
    expect((await POST(request("POST", { text: "", duration: 30 }))).status).toBe(400);
    expect((await POST(request("POST", { text: "Treino" }))).status).toBe(400);
    expect(db.task.create).not.toHaveBeenCalled();
  });

  it("aplica os padrões de categoria, unidade e fase", async () => {
    signIn();
    await POST(request("POST", { text: "Treino", duration: 30, date: "2026-03-05" }));
    expect(db.task.create).toHaveBeenCalledWith({
      data: {
        userId: USER.id,
        text: "Treino",
        category: null,
        duration: 30,
        durationUnit: "minutes",
        date: utc("2026-03-05"),
        phaseWhenCreated: null,
      },
    });
  });
});

describe("/api/tasks/[id]", () => {
  it("não altera nem apaga tarefa de outra usuária", async () => {
    signIn();
    db.task.findUnique.mockResolvedValue({ id: "t1", userId: "outra" });
    expect((await PATCH(request("PATCH", { completed: true }), params("t1"))).status).toBe(404);
    expect((await DELETE(request("DELETE"), params("t1"))).status).toBe(404);
    expect(db.task.update).not.toHaveBeenCalled();
    expect(db.task.delete).not.toHaveBeenCalled();
  });

  it("marca a própria tarefa como concluída", async () => {
    signIn();
    db.task.findUnique.mockResolvedValue({ id: "t1", userId: USER.id });
    expect((await PATCH(request("PATCH", { completed: true }), params("t1"))).status).toBe(200);
    expect(db.task.update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { completed: true } });
  });
});
