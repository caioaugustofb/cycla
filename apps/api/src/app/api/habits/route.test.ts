import { describe, expect, it } from "vitest";
import { db } from "@/src/test/db";
import { USER, params, request, signIn } from "@/src/test/helpers";
import { GET, POST } from "./route";
import { DELETE } from "./[id]/route";

describe("/api/habits", () => {
  it("filtra pela fase quando informada", async () => {
    signIn();
    db.habit.findMany.mockResolvedValue([]);
    await GET(request("GET", undefined, "/api/habits?phase=luteal"));
    expect(db.habit.findMany).toHaveBeenCalledWith({
      where: { userId: USER.id, phase: "luteal" },
      orderBy: { createdAt: "asc" },
    });
  });

  it("só aceita as quatro fases", async () => {
    signIn();
    expect((await POST(request("POST", { phase: "outra", text: "Yoga" }))).status).toBe(400);
    expect(db.habit.create).not.toHaveBeenCalled();
  });

  it("não apaga hábito de outra usuária", async () => {
    signIn();
    db.habit.findUnique.mockResolvedValue({ id: "h1", userId: "outra" });
    expect((await DELETE(request("DELETE"), params("h1"))).status).toBe(404);
    expect(db.habit.delete).not.toHaveBeenCalled();
  });
});
