import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE, apiFetch, isTokenExpired, setUnauthorizedHandler } from "./api";

function base64Url(value: object) {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function jwt(payload: object) {
  return `${base64Url({ alg: "HS256" })}.${base64Url(payload)}.assinatura`;
}

const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;

describe("isTokenExpired", () => {
  it("lê o exp do payload em base64url", () => {
    // "???" e ">>>" viram "_" e "-" no base64url.
    expect(isTokenExpired(jwt({ exp: inOneHour(), name: "???>>>" }))).toBe(false);
    expect(isTokenExpired(jwt({ exp: Math.floor(Date.now() / 1000) - 1 }))).toBe(true);
  });

  it("aceita base64 comum com padding", () => {
    const payload = btoa(JSON.stringify({ exp: inOneHour(), name: "???>>>" }));
    expect(isTokenExpired(`x.${payload}.y`)).toBe(false);
  });

  it("token sem exp não expira", () => {
    expect(isTokenExpired(jwt({ sub: "user-1" }))).toBe(false);
  });

  it("trata token malformado como expirado", () => {
    expect(isTokenExpired("nao-e-jwt")).toBe(true);
    expect(isTokenExpired("a.!!!.b")).toBe(true);
  });
});

describe("apiFetch", () => {
  const fetchMock = jest.fn();
  const onUnauthorized = jest.fn();

  beforeEach(async () => {
    await AsyncStorage.clear();
    fetchMock.mockReset().mockResolvedValue({ status: 200 });
    onUnauthorized.mockReset();
    globalThis.fetch = fetchMock;
    setUnauthorizedHandler(onUnauthorized);
  });

  it("envia o token salvo como Bearer", async () => {
    await AsyncStorage.setItem("@cycla:token", "token-1");
    await apiFetch("/api/cycle", { method: "POST" });
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE}/api/cycle`,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer token-1" },
      }),
    );
  });

  it("sem token, não manda Authorization", async () => {
    await apiFetch("/api/cycle");
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
  });

  it("avisa do 401 uma vez por token, mesmo com chamadas em paralelo", async () => {
    await AsyncStorage.setItem("@cycla:token", "token-2");
    fetchMock.mockResolvedValue({ status: 401 });
    await Promise.all([apiFetch("/api/a"), apiFetch("/api/b"), apiFetch("/api/c")]);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    await AsyncStorage.setItem("@cycla:token", "token-3");
    await apiFetch("/api/a");
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
  });

  it("não avisa do 401 sem token", async () => {
    fetchMock.mockResolvedValue({ status: 401 });
    await apiFetch("/api/auth/token");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
