import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { cancelAllReminders } from "@/lib/notifications";
import { AuthProvider, useAuth } from "./AuthContext";

jest.mock("@/lib/notifications", () => ({ cancelAllReminders: jest.fn() }));

const USER = { id: "user-1", name: "Ana", email: "ana@cycla.app" };

function jwt(exp: number) {
  return `header.${btoa(JSON.stringify({ exp }))}.assinatura`;
}

const validToken = () => jwt(Math.floor(Date.now() / 1000) + 3600);

async function renderAuth() {
  const hook = await renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook.result;
}

function respond(status: number, body: object) {
  jest.mocked(fetch).mockResolvedValueOnce({ ok: status < 400, json: async () => body } as Response);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  globalThis.fetch = jest.fn();
});

describe("useAuth", () => {
  it("restaura a sessão salva", async () => {
    const token = validToken();
    await AsyncStorage.multiSet([
      ["@cycla:token", token],
      ["@cycla:user", JSON.stringify(USER)],
    ]);
    const result = await renderAuth();
    expect(result.current.token).toBe(token);
    expect(result.current.user).toEqual(USER);
  });

  it("descarta sessão com token expirado", async () => {
    await AsyncStorage.multiSet([
      ["@cycla:token", jwt(Math.floor(Date.now() / 1000) - 1)],
      ["@cycla:user", JSON.stringify(USER)],
    ]);
    const result = await renderAuth();
    expect(result.current.user).toBeNull();
    expect(await AsyncStorage.getItem("@cycla:token")).toBeNull();
    expect(await AsyncStorage.getItem("@cycla:user")).toBeNull();
  });

  it("login salva token e usuária", async () => {
    const result = await renderAuth();
    const token = validToken();
    respond(200, { token, user: USER });

    let response = {};
    await act(async () => {
      response = await result.current.login(USER.email, "12345678");
    });

    expect(response).toEqual({});
    expect(result.current.user).toEqual(USER);
    expect(await AsyncStorage.getItem("@cycla:token")).toBe(token);
  });

  it("login recusado devolve o erro da API", async () => {
    const result = await renderAuth();
    respond(401, { error: "Credenciais inválidas" });

    let response = {};
    await act(async () => {
      response = await result.current.login(USER.email, "errada");
    });

    expect(response).toEqual({ error: "Credenciais inválidas" });
    expect(result.current.user).toBeNull();
  });

  it("cadastro faz login mas só entra no app depois do finalizeLogin", async () => {
    const result = await renderAuth();
    respond(201, USER);
    respond(200, { token: validToken(), user: USER });

    await act(async () => {
      await result.current.register(USER.name, USER.email, "12345678");
    });
    expect(result.current.user).toBeNull();

    await act(() => result.current.finalizeLogin());
    expect(result.current.user).toEqual(USER);
  });

  it("logout apaga a sessão, as preferências locais e os lembretes", async () => {
    await AsyncStorage.multiSet([
      ["@cycla:token", validToken()],
      ["@cycla:user", JSON.stringify(USER)],
      ["@cycla:hormonal-note-dismissed", "1"],
      ["@cycla:exercise-reminders", "1"],
    ]);
    const result = await renderAuth();

    await act(() => result.current.logout());

    expect(result.current.user).toBeNull();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
    expect(cancelAllReminders).toHaveBeenCalled();
  });

  it("logout com keepLocalData mantém preferências e lembretes", async () => {
    await AsyncStorage.multiSet([
      ["@cycla:token", validToken()],
      ["@cycla:user", JSON.stringify(USER)],
      ["@cycla:exercise-reminders", "1"],
    ]);
    const result = await renderAuth();

    await act(() => result.current.logout({ keepLocalData: true }));

    expect(result.current.user).toBeNull();
    expect(await AsyncStorage.getAllKeys()).toEqual(["@cycla:exercise-reminders"]);
    expect(cancelAllReminders).not.toHaveBeenCalled();
  });

  it("exige o AuthProvider", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(renderHook(() => useAuth())).rejects.toThrow("useAuth must be used inside AuthProvider");
  });
});
