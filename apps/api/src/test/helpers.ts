import { vi } from "vitest";
import { NextRequest } from "next/server";
import { getUser } from "@/src/lib/get-user";

export const USER = { id: "user-1", email: "ana@cycla.app", name: "Ana" };

export function signIn() {
  vi.mocked(getUser).mockResolvedValue(USER);
}

export function request(method: string, body?: unknown, path = "/api") {
  return new NextRequest(`http://localhost${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

export function utc(date: string) {
  return new Date(`${date}T00:00:00.000Z`);
}
