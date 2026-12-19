import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import { db } from "@/src/test/db";
import { USER, request } from "@/src/test/helpers";
import { POST } from "./route";

async function withPassword(password: string) {
  db.user.findUnique.mockResolvedValue({ ...USER, passwordHash: await bcrypt.hash(password, 4) });
}

describe("POST /api/auth/token", () => {
  it("exige email e senha", async () => {
    const res = await POST(request("POST", { email: USER.email }));
    expect(res.status).toBe(400);
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it("recusa email desconhecido", async () => {
    db.user.findUnique.mockResolvedValue(null);
    const res = await POST(request("POST", { email: "x@cycla.app", password: "12345678" }));
    expect(res.status).toBe(401);
  });

  it("recusa senha errada", async () => {
    await withPassword("senha-certa");
    const res = await POST(request("POST", { email: USER.email, password: "senha-errada" }));
    expect(res.status).toBe(401);
  });

  it("emite um JWT de 30 dias com o id no subject", async () => {
    await withPassword("senha-certa");
    const res = await POST(request("POST", { email: USER.email, password: "senha-certa" }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.user).toEqual(USER);

    const { payload } = await jwtVerify(body.token, new TextEncoder().encode("test-secret"));
    expect(payload.sub).toBe(USER.id);
    expect(payload.exp! - payload.iat!).toBe(30 * 24 * 60 * 60);
  });
});
