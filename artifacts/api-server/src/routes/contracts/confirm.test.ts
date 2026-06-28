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
    stripeSession: unknown;
    generateFixedCalls: number;
    analyzeCalls: number;
  } = {
    contract: null,
    relations: [],
    stripeSession: null,
    generateFixedCalls: 0,
    analyzeCalls: 0,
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
        // the unlock. The route's conditional WHERE (e.g. fixPaid = false) is
        // not evaluated here; the handlers only reach this after their own
        // guard checks, so unconditional application matches tested paths.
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

  const stripe = {
    checkout: {
      sessions: {
        retrieve: async () => state.stripeSession,
      },
    },
  };

  const analyzer = {
    analyzeContract: async () => {
      state.analyzeCalls += 1;
      return {
        summary: "summary",
        riskScore: 10,
        riskLevel: "low",
        contractType: "nda",
        parties: [],
        redFlags: [],
        keyDates: [],
        missingClauses: [],
      };
    },
    generateFixedContract: async () => {
      state.generateFixedCalls += 1;
      return "FIXED CONTRACT TEXT";
    },
    answerContractQuestion: async () => "answer",
    extractTextFromImage: async () => "text",
  };

  return { state, db, stripe, analyzer };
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
  getUncachableStripeClient: async () => h.stripe,
  getStripeSync: async () => {
    throw new Error("getStripeSync should not be called in these tests");
  },
}));

vi.mock("../../lib/contractAnalyzer", () => h.analyzer);

vi.mock("../../lib/revenueCatVerify", () => ({
  hasActivePremiumEntitlement: async () => false,
}));

// Import the app only after the mocks are registered.
const { default: app } = await import("../../app");

const FIX_KIND = "contract_fix";
const ANALYSIS_KIND = "large_analysis";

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
  h.state.stripeSession = null;
  h.state.generateFixedCalls = 0;
  h.state.analyzeCalls = 0;
});

describe("POST /api/contracts/:id/confirm-fix", () => {
  beforeEach(() => {
    h.state.contract = baseContract({
      status: "complete",
      fixPaid: false,
      fixCheckoutSessionId: "cs_fix_correct",
    });
  });

  it("rejects a session that has not been paid", async () => {
    h.state.stripeSession = {
      id: "cs_fix_correct",
      payment_status: "unpaid",
      metadata: { contractId: "1", kind: FIX_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-fix")
      .send({ sessionId: "cs_fix_correct" });

    expect(res.status).toBe(402);
    expect(h.state.contract?.fixPaid).toBe(false);
    expect(h.state.generateFixedCalls).toBe(0);
  });

  it("rejects a session whose contractId does not match", async () => {
    h.state.stripeSession = {
      id: "cs_fix_correct",
      payment_status: "paid",
      metadata: { contractId: "999", kind: FIX_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-fix")
      .send({ sessionId: "cs_fix_correct" });

    expect(res.status).toBe(402);
    expect(h.state.contract?.fixPaid).toBe(false);
  });

  it("rejects a session whose kind is for a different product", async () => {
    // A paid session for the large-analysis product must not unlock the fix
    // feature, even though its contractId and session id line up.
    h.state.stripeSession = {
      id: "cs_fix_correct",
      payment_status: "paid",
      metadata: { contractId: "1", kind: ANALYSIS_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-fix")
      .send({ sessionId: "cs_fix_correct" });

    expect(res.status).toBe(402);
    expect(res.body.error).toMatch(/product/i);
    expect(h.state.contract?.fixPaid).toBe(false);
  });

  it("rejects a session id that does not match the stored checkout session", async () => {
    h.state.stripeSession = {
      id: "cs_some_other_paid_session",
      payment_status: "paid",
      metadata: { contractId: "1", kind: FIX_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-fix")
      .send({ sessionId: "cs_some_other_paid_session" });

    expect(res.status).toBe(402);
    expect(h.state.contract?.fixPaid).toBe(false);
  });

  it("unlocks the fix feature for a valid, correctly-bound session", async () => {
    h.state.relations = [
      { id: 1, contractId: 1, severity: "high", clause: "x", explanation: "y", category: "z" },
    ];
    h.state.stripeSession = {
      id: "cs_fix_correct",
      payment_status: "paid",
      metadata: { contractId: "1", kind: FIX_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-fix")
      .send({ sessionId: "cs_fix_correct" });

    expect(res.status).toBe(200);
    expect(res.body.fixPaid).toBe(true);
    expect(res.body.fixedText).toBe("FIXED CONTRACT TEXT");
    expect(h.state.generateFixedCalls).toBe(1);
  });
});

describe("POST /api/contracts/:id/confirm-analyze", () => {
  beforeEach(() => {
    h.state.contract = baseContract({
      status: "payment_required",
      fixPaid: false,
      analyzeCheckoutSessionId: "cs_analyze_correct",
    });
  });

  it("rejects a session that has not been paid", async () => {
    h.state.stripeSession = {
      id: "cs_analyze_correct",
      payment_status: "unpaid",
      metadata: { contractId: "1", kind: ANALYSIS_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-analyze")
      .send({ sessionId: "cs_analyze_correct" });

    expect(res.status).toBe(402);
    expect(h.state.contract?.status).toBe("payment_required");
    expect(h.state.analyzeCalls).toBe(0);
  });

  it("rejects a session whose contractId does not match", async () => {
    h.state.stripeSession = {
      id: "cs_analyze_correct",
      payment_status: "paid",
      metadata: { contractId: "999", kind: ANALYSIS_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-analyze")
      .send({ sessionId: "cs_analyze_correct" });

    expect(res.status).toBe(402);
    expect(h.state.contract?.status).toBe("payment_required");
  });

  it("rejects a session whose kind is for a different product", async () => {
    // A paid session for the fix product must not unlock the analysis feature.
    h.state.stripeSession = {
      id: "cs_analyze_correct",
      payment_status: "paid",
      metadata: { contractId: "1", kind: FIX_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-analyze")
      .send({ sessionId: "cs_analyze_correct" });

    expect(res.status).toBe(402);
    expect(res.body.error).toMatch(/product/i);
    expect(h.state.contract?.status).toBe("payment_required");
  });

  it("rejects a session id that does not match the stored checkout session", async () => {
    h.state.stripeSession = {
      id: "cs_some_other_paid_session",
      payment_status: "paid",
      metadata: { contractId: "1", kind: ANALYSIS_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-analyze")
      .send({ sessionId: "cs_some_other_paid_session" });

    expect(res.status).toBe(402);
    expect(h.state.contract?.status).toBe("payment_required");
  });

  it("runs the analysis for a valid, correctly-bound session", async () => {
    h.state.stripeSession = {
      id: "cs_analyze_correct",
      payment_status: "paid",
      metadata: { contractId: "1", kind: ANALYSIS_KIND },
    };

    const res = await request(app)
      .post("/api/contracts/1/confirm-analyze")
      .send({ sessionId: "cs_analyze_correct" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("complete");
    expect(h.state.analyzeCalls).toBe(1);
  });
});

describe("cross-feature payment replay is blocked", () => {
  it("a fix-paid session cannot also unlock analysis", async () => {
    // Same paid session bound to the fix product; reused against analyze.
    const sharedSession = {
      id: "cs_shared",
      payment_status: "paid",
      metadata: { contractId: "1", kind: FIX_KIND },
    };

    h.state.contract = baseContract({
      status: "payment_required",
      analyzeCheckoutSessionId: "cs_shared",
    });
    h.state.stripeSession = sharedSession;

    const res = await request(app)
      .post("/api/contracts/1/confirm-analyze")
      .send({ sessionId: "cs_shared" });

    expect(res.status).toBe(402);
    expect(res.body.error).toMatch(/product/i);
    expect(h.state.analyzeCalls).toBe(0);
  });

  it("an analyze-paid session cannot also unlock the fix feature", async () => {
    const sharedSession = {
      id: "cs_shared",
      payment_status: "paid",
      metadata: { contractId: "1", kind: ANALYSIS_KIND },
    };

    h.state.contract = baseContract({
      status: "complete",
      fixPaid: false,
      fixCheckoutSessionId: "cs_shared",
    });
    h.state.stripeSession = sharedSession;

    const res = await request(app)
      .post("/api/contracts/1/confirm-fix")
      .send({ sessionId: "cs_shared" });

    expect(res.status).toBe(402);
    expect(res.body.error).toMatch(/product/i);
    expect(h.state.contract?.fixPaid).toBe(false);
    expect(h.state.generateFixedCalls).toBe(0);
  });
});
