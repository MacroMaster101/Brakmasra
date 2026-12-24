import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ reconcile: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/payments", () => ({ reconcileCheckouts: mocks.reconcile }));
vi.mock("@/lib/payment-settings", () => ({ stripeConnection: () => null }));
vi.mock("@/lib/storage-cleanup", () => ({ retryStorageCleanup: async () => ({ deleted: 0, waiting: 0 }) }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => ({
  rpc: async () => ({ error: null }),
  from: () => ({ select: () => ({ eq: () => ({ lt: async () => ({ count: 0, error: null }) }) }) }),
}) }));

import { GET } from "@/app/api/cron/maintenance/route";

const secret = "a-long-random-cron-secret";
const run = () => GET(new NextRequest("http://localhost:3000/api/cron/maintenance", { headers: { authorization: `Bearer ${secret}` } }));
beforeEach(() => { vi.stubEnv("CRON_SECRET", secret); });

it("fails the daily job while a payment could not be checked, not while one is only slow", async () => {
  mocks.reconcile.mockResolvedValue({ settled: 1, waiting: 2, unresolved: 0, oldestHours: 0 });
  expect((await run()).status).toBe(200);
  mocks.reconcile.mockResolvedValue({ settled: 1, waiting: 0, unresolved: 3, oldestHours: 50 });
  const response = await run();
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ checkouts: { unresolved: 3, oldestHours: 50 } });
  mocks.reconcile.mockResolvedValue(null);
  expect((await run()).status).toBe(503);
});
