import { vi } from "vitest";

vi.mock("@/src/lib/db", async () => ({ prisma: (await import("./db")).db }));
vi.mock("@/src/lib/get-user", () => ({ getUser: vi.fn() }));
