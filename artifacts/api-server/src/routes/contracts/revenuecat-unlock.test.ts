import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

// Shared, mutable test fixtures wired into the module mocks below. Using
// `vi.hoisted` lets the `vi.mock` factories (which are hoisted above imports)
// reference these without "cannot access before initialization" errors.
const h = vi.hoisted(() => {
  type Contract = {
    id: number;
    filename: string;
    fileType: string;
    status: string;
    fixPaid: boolean;
    fixedText: string | null;
    rawText: string | null;
    fixCheckoutSessionId: string | null;
    analyzeCheckoutSessionId: string | null;
    [key: string]: unknown;
  };

  const state: {
    contract: Contract | null;
    relations: unknown[];
    generateFixedCalls: number;
    entitled: boolean;
    entitlementCalls: number;
    lastAppUserId: string | null;
  } = {
    contract: null,
    relations: [],
    generateFixedCalls: 0,
    entitled: false,
    entitlementCalls: 0,
    lastAppUserId: null,
  };

  // Minimal drizzle-query-builder doubles. The route never inspects the SQL it
  // builds (it's all ignored here); these only need to resolve to plausible
  // results so the handlers run their control flow.
  const selectChain = () => {
    const c: Record<string, unknown> = {
      from: () => c,
      where: () => Promise.resolve(state.relations),
      orderBy: () => Promise.resolve(state.relations),
    };
    return c;
  };

  const updateChain = () => {
    let pending: Record<string, unknown> = {};
    const c: Record<string, unknown> = {
      set: (values: Record<string, unknown>) => {
        pending = values;
        return c;
      },
      where: () => {
        // Apply the update to the shared contract so a follow-up read reflects
        // the unlock. The route's conditional WHERE (fixPaid = false) is not
        // evaluated here; the handler only reaches this after its own guard
        // checks, so unconditional application matches tested paths.
        if (state.contract) Object.assign(state.contract, pending);
        const rows = state.contract ? [{ ...state.contract }] : [];
        return {
          then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
            Promise.resolve(rows).then(res, rej),
          returning: () => Promise.resolve(rows),
        };
      },
    };
    return c;
  };

  const db = {
    query: {
      contractsTable: {
        findFirst: async () =>
          state.contract ? { ...state.contract } : undefined,
      },
    },
    select: () => selectChain(),
    update: () => updateChain(),
    delete: () => ({ where: () => Promise.resolve([]) }),
    insert: () => ({ values: () => Promise.resolve([]) }),
    execute: async () => ({ rows: [] }),
  };

  const analyzer = {
    analyzeContract: async () => ({
      summary: "summary",
      riskScore: 10,
      riskLevel: "low",
      contractType: "nda",
      parties: [],
      redFlags: [],
      keyDates: [],
      missingClauses: [],
    }),
    generateFixedContract: async () => {
      state.generateFixedCalls += 1;
      return "FIXED CONTRACT TEXT";
    },
    answerContractQuestion: async () => "answer",
    extractTextFromImage: async () => "text",
  };

  return { state, db, analyzer };
});

vi.mock("@workspace/db", () => ({
  db: h.db,
  contractsTable: { id: {}, fixPaid: {}, status: {} },
  redFlagsTable: { contractId: {} },
  keyDatesTable: { contractId: {} },
  missingClausesTable: { contractId: {} },
  contractMessagesTable: { contractId: {}, createdAt: {}, id: {} },
}));

vi.mock("../../lib/stripeClient", () => ({
  getUncachableStripeClient: async () => {
    throw new Error("Stripe should not be called in RevenueCat unlock tests");
  },
  getStripeSync: async () => {
    throw new Error("getStripeSync should not be called in these tests");
  },
}));

vi.mock("../../lib/contractAnalyzer", () => h.analyzer);

// The server-side entitlement check is the security boundary under test. We
// drive its result per-test via the shared `entitled` flag and record how it
// was called so we can assert the handler verifies before unlocking.
vi.mock("../../lib/revenueCatVerify", () => ({
  hasActivePremiumEntitlement: async (appUserId: string) => {
    h.state.entitlementCalls += 1;
    h.state.lastAppUserId = appUserId;
    return h.state.entitled;
  },
}));

// Import the app only after the mocks are registered.
const { default: app } = await import("../../app");

function baseContract(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    filename: "agreement.pdf",
    fileType: "application/pdf",
    uploadedAt: new Date("2026-01-01T00:00:00Z").toISOString(),
    status: "complete",
    fileSize: 1234,
    summary: "A summary",
    riskScore: 20,
    riskLevel: "low",
    contractType: "nda",
    parties: [],
    rawText: "Original contract text",
    fixedText: null,
    fixPaid: false,
    fixCheckoutSessionId: null,
    analyzeCheckoutSessionId: null,
    ...overrides,
  };
}

beforeEach(() => {
  h.state.contract = null;
  h.state.relations = [];
  h.state.generateFixedCalls = 0;
  h.state.entitled = false;
  h.state.entitlementCalls = 0;
  h.state.lastAppUserId = null;
});

describe("POST /api/contracts/:id/revenuecat-unlock", () => {
  it("rejects with 402 when the account has no active premium entitlement", async () => {
    h.state.contract = baseContract({ status: "complete", fixPaid: false });
    h.state.entitled = false;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({ appUserId: "rc_user_unpaid" });

    expect(res.status).toBe(402);
    // The fake entitlement must never flip the premium gate.
    expect(h.state.contract?.fixPaid).toBe(false);
    expect(h.state.generateFixedCalls).toBe(0);
    // The server verified the entitlement rather than trusting the client.
    expect(h.state.entitlementCalls).toBe(1);
    expect(h.state.lastAppUserId).toBe("rc_user_unpaid");
  });

  it("unlocks the contract and generates fixed text when entitled and issues exist", async () => {
    h.state.contract = baseContract({ status: "complete", fixPaid: false });
    h.state.relations = [
      {
        id: 1,
        contractId: 1,
        severity: "high",
        clause: "x",
        explanation: "y",
        category: "z",
      },
    ];
    h.state.entitled = true;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({ appUserId: "rc_user_paid" });

    expect(res.status).toBe(200);
    expect(res.body.fixPaid).toBe(true);
    expect(res.body.fixedText).toBe("FIXED CONTRACT TEXT");
    expect(h.state.generateFixedCalls).toBe(1);
    expect(h.state.entitlementCalls).toBe(1);
  });

  it("unlocks a clean contract without generating fixed text", async () => {
    // No red flags or missing clauses → unlocked for Q&A but no rewrite.
    h.state.contract = baseContract({ status: "complete", fixPaid: false });
    h.state.relations = [];
    h.state.entitled = true;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({ appUserId: "rc_user_paid" });

    expect(res.status).toBe(200);
    expect(res.body.fixPaid).toBe(true);
    expect(res.body.fixedText).toBeNull();
    expect(h.state.generateFixedCalls).toBe(0);
  });

  it("400s when the contract analysis is not complete", async () => {
    h.state.contract = baseContract({
      status: "payment_required",
      fixPaid: false,
    });
    // Even an entitled user cannot unlock an incomplete contract.
    h.state.entitled = true;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({ appUserId: "rc_user_paid" });

    expect(res.status).toBe(400);
    expect(h.state.contract?.fixPaid).toBe(false);
    expect(h.state.generateFixedCalls).toBe(0);
    // The handler bails on status before ever checking the entitlement.
    expect(h.state.entitlementCalls).toBe(0);
  });

  it("is idempotent: an already-unlocked contract returns 200 without re-verifying", async () => {
    h.state.contract = baseContract({ status: "complete", fixPaid: true });
    h.state.entitled = true;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({ appUserId: "rc_user_paid" });

    expect(res.status).toBe(200);
    expect(res.body.fixPaid).toBe(true);
    // Already unlocked → no entitlement check and no extra AI work.
    expect(h.state.entitlementCalls).toBe(0);
    expect(h.state.generateFixedCalls).toBe(0);
  });

  it("404s when the contract does not exist", async () => {
    h.state.contract = null;
    h.state.entitled = true;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({ appUserId: "rc_user_paid" });

    expect(res.status).toBe(404);
    expect(h.state.entitlementCalls).toBe(0);
  });

  it("400s when the appUserId is missing from the body", async () => {
    h.state.contract = baseContract({ status: "complete", fixPaid: false });
    h.state.entitled = true;

    const res = await request(app)
      .post("/api/contracts/1/revenuecat-unlock")
      .send({});

    expect(res.status).toBe(400);
    expect(h.state.entitlementCalls).toBe(0);
    expect(h.state.contract?.fixPaid).toBe(false);
  });
});
