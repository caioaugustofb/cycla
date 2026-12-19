import * as Notifications from "expo-notifications";
import { apiFetch } from "./api";
import { scheduleExerciseReminders, schedulePeriodReminders } from "./notifications";

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

jest.mock("./api", () => ({ apiFetch: jest.fn() }));

const notifications = jest.mocked(Notifications);

type Cycle = { startDate: string; endDate?: string | null; cycleLength?: number | null };

function serve(cycles: Cycle[], settings: object = { periodLength: 5, reminderPeriod: null }) {
  jest.mocked(apiFetch).mockImplementation(
    async (path) =>
      ({ ok: true, json: async () => (path === "/api/cycle" ? cycles : settings) }) as Response,
  );
}

function scheduled() {
  return notifications.scheduleNotificationAsync.mock.calls.map(([request]) => {
    const data = request.content.data as { tag: string; phase?: string; kind?: string };
    const date = (request.trigger as { date: Date }).date;
    return { ...data, at: `${date.getDate()}/${date.getMonth() + 1} ${date.getHours()}h` };
  });
}

const current = { startDate: "2026-03-01T00:00:00.000Z", endDate: null, cycleLength: 28 };

beforeEach(() => {
  jest.clearAllMocks();
  notifications.getPermissionsAsync.mockResolvedValue({ granted: true } as never);
  notifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
});

afterEach(() => {
  jest.useRealTimers();
});

function now(day: number, hour: number) {
  jest.useFakeTimers({ now: new Date(2026, 2, day, hour, 30) });
}

describe("scheduleExerciseReminders", () => {
  it("agenda 14 dias seguindo o horário de cada fase", async () => {
    now(1, 8);
    serve([current]);

    expect(await scheduleExerciseReminders()).toEqual({ ok: true, count: 16 });
    const all = scheduled();
    expect(all[0]).toMatchObject({ phase: "menstrual", at: "1/3 9h" });
    expect(all.find((n) => n.phase === "follicular")).toMatchObject({ at: "6/3 8h" });
    expect(all.filter((n) => n.phase === "ovulatory").map((n) => n.at)).toEqual([
      "13/3 8h",
      "13/3 17h",
      "14/3 8h",
      "14/3 17h",
    ]);
  });

  it("pula horários que já passaram", async () => {
    now(1, 9);
    serve([current]);
    expect(await scheduleExerciseReminders()).toEqual({ ok: true, count: 15 });
    expect(scheduled()[0].at).toBe("2/3 9h");
  });

  it("usa o período escolhido e, na ovulatória, um segundo lembrete 4h antes se passaria das 21h", async () => {
    now(1, 8);
    serve([current], { periodLength: 5, reminderPeriod: "night" });
    await scheduleExerciseReminders();
    const all = scheduled();
    expect(all[0].at).toBe("1/3 19h");
    expect(all.filter((n) => n.phase === "ovulatory").map((n) => n.at).slice(0, 2)).toEqual([
      "13/3 15h",
      "13/3 19h",
    ]);
  });

  it("não repete a mesma mensagem em dois lembretes seguidos", async () => {
    now(1, 8);
    serve([current]);
    await scheduleExerciseReminders();
    const bodies = notifications.scheduleNotificationAsync.mock.calls.map(([r]) => r.content.body);
    bodies.slice(1).forEach((body, i) => expect(body).not.toBe(bodies[i]));
  });

  it("cancela só os lembretes de treino anteriores", async () => {
    now(1, 8);
    serve([current]);
    notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: "treino", content: { data: { tag: "exercise-reminder" } } },
      { identifier: "menstruacao", content: { data: { tag: "period-reminder" } } },
    ] as never);
    await scheduleExerciseReminders();
    expect(notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
    expect(notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("treino");
  });

  it("sem permissão, não agenda nada", async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ granted: false } as never);
    notifications.requestPermissionsAsync.mockResolvedValue({ granted: false } as never);
    expect(await scheduleExerciseReminders()).toEqual({ ok: false, reason: "permission" });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("sem ciclo registrado, não agenda nada", async () => {
    serve([]);
    expect(await scheduleExerciseReminders()).toEqual({ ok: false, reason: "no-cycle" });
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe("schedulePeriodReminders", () => {
  it("avisa 3 dias antes, na véspera e pergunta do fim no último dia e no seguinte", async () => {
    now(1, 8);
    serve([current]);
    expect(await schedulePeriodReminders()).toEqual({ ok: true, count: 4 });
    expect(scheduled()).toEqual([
      { tag: "period-reminder", kind: "approaching", at: "26/3 10h" },
      { tag: "period-reminder", kind: "tomorrow", at: "28/3 10h" },
      { tag: "period-reminder", kind: "end", at: "5/3 19h" },
      { tag: "period-reminder", kind: "endFollowUp", at: "6/3 19h" },
    ]);
  });

  it("não pergunta do fim quando ele já foi confirmado", async () => {
    now(1, 8);
    serve([{ ...current, endDate: "2026-03-04T00:00:00.000Z" }]);
    await schedulePeriodReminders();
    expect(scheduled().map((n) => n.kind)).toEqual(["approaching", "tomorrow"]);
  });

  it("usa a média das menstruações confirmadas no lugar do perfil", async () => {
    now(1, 8);
    serve([
      current,
      { startDate: "2026-02-01T00:00:00.000Z", endDate: "2026-02-07T00:00:00.000Z" },
      { startDate: "2026-01-04T00:00:00.000Z", endDate: "2026-01-10T00:00:00.000Z" },
      { startDate: "2025-12-07T00:00:00.000Z", endDate: "2025-12-13T00:00:00.000Z" },
    ]);
    await schedulePeriodReminders();
    expect(scheduled().find((n) => n.kind === "end")?.at).toBe("7/3 19h");
  });

  it("pula avisos que já passaram", async () => {
    now(27, 8);
    serve([current]);
    expect(await schedulePeriodReminders()).toEqual({ ok: true, count: 1 });
    expect(scheduled()[0].kind).toBe("tomorrow");
  });
});
