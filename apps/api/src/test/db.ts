import { vi } from "vitest";

type Args = { where?: unknown; data?: Record<string, unknown>; [key: string]: unknown };

function query(result: unknown) {
  return vi.fn<(args?: Args) => Promise<unknown>>(async () => result);
}

function model() {
  return {
    findUnique: query(null),
    findFirst: query(null),
    findMany: query([]),
    create: query({}),
    update: query({}),
    upsert: query({}),
    delete: query({}),
  };
}

export const db = {
  user: model(),
  cycle: model(),
  dailyLog: model(),
  task: model(),
  habit: model(),
};
