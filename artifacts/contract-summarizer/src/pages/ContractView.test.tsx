import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Drive the route param so ContractView resolves a contract id of 1.
vi.mock("wouter", () => ({
  __esModule: true,
  useParams: () => ({ id: "1" }),
  useLocation: () => ["/contracts/1", vi.fn()],
}));

// Mock the generated API client so the page renders against fixture data
// instead of hitting the network. useGetContract is overridden per test to
// drive the locked / unlocked states.
const mockUseGetContract = vi.fn();
vi.mock("@workspace/api-client-react", () => ({
  __esModule: true,
  useGetContract: (...args: unknown[]) => mockUseGetContract(...args),
  useDeleteContract: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateFixCheckout: () => ({ mutate: vi.fn(), isPending: false }),
  useConfirmFix: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateAnalyzeCheckout: () => ({ mutate: vi.fn(), isPending: false }),
  useConfirmAnalyze: () => ({ mutate: vi.fn(), isPending: false }),
  useListContractMessages: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useAskContractQuestion: () => ({ mutate: vi.fn(), isPending: false }),
  getGetContractQueryKey: () => ["contract", 1],
  getListContractMessagesQueryKey: () => ["messages", 1],
  getGetFixedDocumentUrl: (id: number) => `/api/contracts/${id}/fixed`,
}));

import ContractView from "./ContractView";

type SeedOptions = { fixPaid: boolean; hasIssues: boolean };

// A representative analyzed contract, mirroring the shape returned by the API.
function seedContract({ fixPaid, hasIssues }: SeedOptions) {
  return {
    id: 1,
    filename: "freelance-agreement.pdf",
    status: "complete",
    contractType: "Freelance Services Agreement",
    parties: "Acme Co. and Jane Doe",
    summary: "A standard freelance services agreement with a few risky clauses.",
    riskScore: 62,
    riskLevel: "high",
    fixPaid,
    isFavorite: false,
    fileSize: 1024,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    redFlags: hasIssues
      ? [
          {
            id: 11,
            clause: "Unlimited liability for the contractor",
            severity: "critical",
            category: "liability",
            explanation: "The contractor bears unlimited liability for any damages.",
          },
        ]
      : [],
    keyDates: [
      { id: 21, description: "Contract start date", date: "2026-01-01", type: "start" },
    ],
    missingClauses: hasIssues
      ? [
          {
            id: 31,
            name: "Limitation of Liability",
            description: "No cap on liability is defined.",
            severity: "critical",
          },
        ]
      : [],
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ContractView />
    </QueryClientProvider>,
  );
}

describe("ContractView premium gating", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("locked state: shows the unlock CTA and hides Q&A + corrected contract", () => {
    mockUseGetContract.mockReturnValue({
      data: seedContract({ fixPaid: false, hasIssues: true }),
      isLoading: false,
    });

    const { queryByTestId } = renderPage();

    expect(queryByTestId("button-unlock-premium")).toBeInTheDocument();
    expect(queryByTestId("input-qa-question")).not.toBeInTheDocument();
    expect(queryByTestId("button-download-fixed")).not.toBeInTheDocument();
  });

  it("unlocked state: shows Q&A + corrected contract and hides the unlock CTA", () => {
    mockUseGetContract.mockReturnValue({
      data: seedContract({ fixPaid: true, hasIssues: true }),
      isLoading: false,
    });

    const { queryByTestId } = renderPage();

    expect(queryByTestId("button-unlock-premium")).not.toBeInTheDocument();
    expect(queryByTestId("input-qa-question")).toBeInTheDocument();
    expect(queryByTestId("button-download-fixed")).toBeInTheDocument();
  });

  it("unlocked but no issues: hides the corrected-contract card, keeps Q&A", () => {
    mockUseGetContract.mockReturnValue({
      data: seedContract({ fixPaid: true, hasIssues: false }),
      isLoading: false,
    });

    const { queryByTestId } = renderPage();

    expect(queryByTestId("button-unlock-premium")).not.toBeInTheDocument();
    expect(queryByTestId("input-qa-question")).toBeInTheDocument();
    expect(queryByTestId("button-download-fixed")).not.toBeInTheDocument();
  });

  it("payment_required (oversized): shows the analyze CTA and hides the full analysis", () => {
    mockUseGetContract.mockReturnValue({
      data: {
        id: 1,
        filename: "huge-contract.pdf",
        status: "payment_required",
        contractType: null,
        parties: null,
        summary: null,
        riskScore: null,
        riskLevel: null,
        fixPaid: false,
        isFavorite: false,
        fileSize: 8 * 1024 * 1024,
        uploadedAt: "2026-01-01T00:00:00.000Z",
        redFlags: [],
        keyDates: [],
        missingClauses: [],
      },
      isLoading: false,
    });

    const { queryByTestId } = renderPage();

    expect(queryByTestId("button-analyze-contract")).toBeInTheDocument();
    expect(queryByTestId("card-analyze-cta")).toBeInTheDocument();
    expect(queryByTestId("text-summary")).not.toBeInTheDocument();
    expect(queryByTestId("section-red-flags")).not.toBeInTheDocument();
    expect(queryByTestId("card-overview")).not.toBeInTheDocument();
  });
});
