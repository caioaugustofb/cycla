import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { db } from "@/src/test/db";
import { USER, request, signIn } from "@/src/test/helpers";
import { DELETE, POST } from "./route";

const HOUR = 60 * 60 * 1000;

describe("POST /api/auth/register", () => {
  it("valida nome, email e senha", async () => {
    const res = await POST(request("POST", { name: "Ana", email: "ana", password: "123" }));
    expect(res.status).toBe(400);
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it("não cadastra email repetido", async () => {
    db.user.findUnique.mockResolvedValue({ id: "existente" });
    const res = await POST(request("POST", { ...USER, password: "12345678" }));
    expect(res.status).toBe(409);
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it("guarda só o hash da senha e não o devolve", async () => {
    db.user.findUnique.mockResolvedValue(null);
    db.user.create.mockImplementation(async (args) => ({ id: USER.id, ...args?.data }));

    const res = await POST(request("POST", { name: USER.name, email: USER.email, password: "12345678" }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(USER);

    const passwordHash = String(db.user.create.mock.calls[0][0]?.data?.passwordHash);
    expect(passwordHash).not.toBe("12345678");
    expect(await bcrypt.compare("12345678", passwordHash)).toBe(true);
  });
});

describe("DELETE /api/auth/register", () => {
  it("exige login", async () => {
    const res = await DELETE();
    expect(res.status).toBe(401);
  });

  it("desfaz um cadastro recente que não chegou a registrar ciclo", async () => {
    signIn();
    db.user.findUnique.mockResolvedValue({ createdAt: new Date(Date.now() - HOUR), _count: { cycles: 0 } });
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(db.user.delete).toHaveBeenCalledWith({ where: { id: USER.id } });
  });

  it("não desfaz conta que já tem ciclo", async () => {
    signIn();
    db.user.findUnique.mockResolvedValue({ createdAt: new Date(Date.now() - HOUR), _count: { cycles: 1 } });
    expect((await DELETE()).status).toBe(409);
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("não desfaz conta criada há mais de 24h", async () => {
    signIn();
    db.user.findUnique.mockResolvedValue({ createdAt: new Date(Date.now() - 25 * HOUR), _count: { cycles: 0 } });
    expect((await DELETE()).status).toBe(409);
    expect(db.user.delete).not.toHaveBeenCalled();
  });
});
