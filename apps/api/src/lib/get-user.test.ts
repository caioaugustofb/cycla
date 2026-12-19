import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { USER } from "@/src/test/helpers";

const mocks = vi.hoisted(() => ({ headers: vi.fn(), auth: vi.fn() }));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/src/auth", () => ({ auth: mocks.auth }));

const { getUser } = await vi.importActual<typeof import("./get-user")>("./get-user");

function sign(secret: string, expiresIn = "1h") {
  return new SignJWT({ email: USER.email, name: USER.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(USER.id)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(secret));
}

function withAuthorization(value?: string) {
  mocks.headers.mockResolvedValue(new Headers(value ? { Authorization: value } : {}));
}

describe("getUser", () => {
  beforeEach(() => {
    mocks.auth.mockResolvedValue(null);
  });

  it("aceita um Bearer assinado com o AUTH_SECRET", async () => {
    withAuthorization(`Bearer ${await sign("test-secret")}`);
    expect(await getUser()).toEqual(USER);
  });

  it("recusa token assinado com outro segredo sem cair na sessão", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "outra", email: "", name: "" } });
    withAuthorization(`Bearer ${await sign("outro-segredo")}`);
    expect(await getUser()).toBeNull();
    expect(mocks.auth).not.toHaveBeenCalled();
  });

  it("recusa token expirado", async () => {
    withAuthorization(`Bearer ${await sign("test-secret", "-1s")}`);
    expect(await getUser()).toBeNull();
  });

  it("sem Bearer, usa a sessão do NextAuth", async () => {
    withAuthorization();
    mocks.auth.mockResolvedValue({ user: { id: USER.id, email: USER.email, name: USER.name } });
    expect(await getUser()).toEqual(USER);
  });

  it("sem token nem sessão, não há usuário", async () => {
    withAuthorization();
    expect(await getUser()).toBeNull();
  });
});
