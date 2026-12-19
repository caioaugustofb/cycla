import { describe, expect, it } from "vitest";
import { db } from "@/src/test/db";
import { USER, request, signIn } from "@/src/test/helpers";
import { PATCH } from "./route";

describe("PATCH /api/settings", () => {
  it("exige login", async () => {
    expect((await PATCH(request("PATCH", { name: "Ana" }))).status).toBe(401);
  });

  it("recusa valores fora da faixa", async () => {
    signIn();
    expect((await PATCH(request("PATCH", { periodLength: 11 }))).status).toBe(400);
    expect((await PATCH(request("PATCH", { cycleLength: 20 }))).status).toBe(400);
    expect((await PATCH(request("PATCH", { contraceptive: "outro" }))).status).toBe(400);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("atualiza só os campos permitidos", async () => {
    signIn();
    await PATCH(request("PATCH", { periodLength: null, reminderPeriod: "night", role: "admin", email: "x@y.z" }));
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: USER.id },
        data: { periodLength: null, reminderPeriod: "night" },
      }),
    );
  });
});
