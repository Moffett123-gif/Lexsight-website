import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

// Mirrors the setup in confirm.test.ts: shared, mutable fixtures wired into the
// module mocks below via `vi.hoisted` so the hoisted `vi.mock` factories can
// reference them. These tests exercise the premium-content endpoints that gate
// on `fixPaid` (Q&A messages + corrected-document download).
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
    messages: unknown[];
    answerCalls: number;
    insertedMessages: { contractId: number; role: string; content: string }[];
  } = {
    contract: null,
    messages: [],
    answerCalls: 0,
    insertedMessages: [],
  };

  // Minimal drizzle-query-builder double for the messages SELECT chain. The
  // route never inspects the SQL it builds; this only needs to resolve to the
  // fixture message list so the handler's control flow runs.
  const selectChain = () => {
    const c: Record<string, unknown> = {
      from: () => c,
      where: () => {
        const r: Record<string, unknown> = {
          orderBy: () => Promise.resolve(state.messages),
          then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
            Promise.resolve(state.messages).then(res, rej),
        };
        return r;
      },
    };
    return c;
  };

  let messageId = 100;
  const makeInsertedMessage = (values: {
    contractId: number;
    role: string;
    content: string;
  }) => {
    messageId += 1;
    state.insertedMessages.push(values);
    return {
      id: messageId,
      contractId: values.contractId,
      role: values.role,
      content: values.content,
      createdAt: new Date("2026-01-01T00:00:00Z").toISOString(),
    };
  };

  const db = {
    query: {
      contractsTable: {
        findFirst: async () =>
          state.contract ? { ...state.contract } : undefined,
      },
    },
    select: () => selectChain(),
    transaction: async (
      fn: (tx: {
        insert: () => {
          values: (v: {
            contractId: number;
            role: string;
            content: string;
          }) => { returning: () => Promise<unknown[]> };
        };
      }) => Promise<unknown>,
    ) => {
      const tx = {
        insert: () => ({
          values: (v: { contractId: number; role: string; content: string }) => ({
            returning: async () => [makeInsertedMessage(v)],
          }),
        }),
      };
      return fn(tx);
    },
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
    generateFixedContract: async () => "FIXED CONTRACT TEXT",
    answerContractQuestion: async () => {
      state.answerCalls += 1;
      return "AI answer";
    },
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
    throw new Error("Stripe should not be called in these tests");
  },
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
  h.state.messages = [];
  h.state.answerCalls = 0;
  h.state.insertedMessages = [];
});

describe("GET /api/contracts/:id/messages", () => {
  it("returns 403 when premium is not unlocked (fixPaid false)", async () => {
    h.state.contract = baseContract({ fixPaid: false });

    const res = await request(app).get("/api/contracts/1/messages");

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/premium/i);
  });

  it("returns the conversation once premium is unlocked (fixPaid true)", async () => {
    h.state.contract = baseContract({ fixPaid: true });
    h.state.messages = [
      {
        id: 1,
        contractId: 1,
        role: "user",
        content: "What is the term?",
        createdAt: new Date("2026-01-01T00:00:00Z").toISOString(),
      },
      {
        id: 2,
        contractId: 1,
        role: "assistant",
        content: "One year.",
        createdAt: new Date("2026-01-01T00:00:01Z").toISOString(),
      },
    ];

    const res = await request(app).get("/api/contracts/1/messages");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].content).toBe("What is the term?");
  });

  it("returns 404 when the contract does not exist", async () => {
    h.state.contract = null;

    const res = await request(app).get("/api/contracts/1/messages");

    expect(res.status).toBe(404);
  });
});

describe("POST /api/contracts/:id/messages", () => {
  it("returns 403 and does not call the AI when premium is not unlocked", async () => {
    h.state.contract = baseContract({ fixPaid: false });

    const res = await request(app)
      .post("/api/contracts/1/messages")
      .send({ question: "Is this enforceable?" });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/premium/i);
    expect(h.state.answerCalls).toBe(0);
    expect(h.state.insertedMessages).toHaveLength(0);
  });

  it("answers and persists both turns once premium is unlocked", async () => {
    h.state.contract = baseContract({ fixPaid: true });

    const res = await request(app)
      .post("/api/contracts/1/messages")
      .send({ question: "Is this enforceable?" });

    expect(res.status).toBe(200);
    expect(h.state.answerCalls).toBe(1);
    expect(res.body.userMessage.content).toBe("Is this enforceable?");
    expect(res.body.assistantMessage.content).toBe("AI answer");
    expect(h.state.insertedMessages).toHaveLength(2);
  });
});

describe("GET /api/contracts/:id/fixed-document", () => {
  it("returns 403 when premium is not unlocked (fixPaid false)", async () => {
    h.state.contract = baseContract({ fixPaid: false, fixedText: "FIXED TEXT" });

    const res = await request(app).get("/api/contracts/1/fixed-document");

    expect(res.status).toBe(403);
  });

  it("returns 403 when premium is unlocked but there is no fixed text", async () => {
    h.state.contract = baseContract({ fixPaid: true, fixedText: null });

    const res = await request(app).get("/api/contracts/1/fixed-document");

    expect(res.status).toBe(403);
  });

  it("serves the corrected document when unlocked and fixed text exists", async () => {
    h.state.contract = baseContract({ fixPaid: true, fixedText: "FIXED TEXT" });

    const res = await request(app).get("/api/contracts/1/fixed-document");

    expect(res.status).toBe(200);
    expect(res.text).toBe("FIXED TEXT");
    expect(res.headers["content-disposition"]).toMatch(/attachment/);
    expect(res.headers["content-disposition"]).toMatch(/agreement-corrected\.txt/);
  });
});
