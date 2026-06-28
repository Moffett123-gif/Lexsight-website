import { useParams, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle, Calendar, ShieldAlert, CheckSquare, ArrowLeft,
  Clock, Trash2, ChevronDown, ChevronUp, Info,
  Sparkles, Download, Loader2, MessageSquare, Send,
} from "lucide-react";
import {
  useGetContract, useDeleteContract, getGetContractQueryKey,
  useCreateFixCheckout, useConfirmFix, getGetFixedDocumentUrl,
  useCreateAnalyzeCheckout, useConfirmAnalyze,
  useListContractMessages, useAskContractQuestion, getListContractMessagesQueryKey,
  type ContractMessage,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

const SEVERITY_BADGE: Record<string, string> = {
  low: "bg-emerald-100 text-emerald-800 border-emerald-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  high: "bg-orange-100 text-orange-800 border-orange-200",
  critical: "bg-red-100 text-red-800 border-red-200",
};

const RISK_BG: Record<string, string> = {
  low: "bg-emerald-500",
  medium: "bg-amber-500",
  high: "bg-orange-500",
  critical: "bg-red-600",
};

const MISSING_SEVERITY: Record<string, string> = {
  suggested: "text-muted-foreground",
  recommended: "text-amber-600",
  critical: "text-red-600",
};

function RiskGauge({ score, level }: { score: number; level: string }) {
  const pct = Math.min(100, Math.max(0, score));
  return (
    <div className="flex items-center gap-5" data-testid="risk-gauge">
      <div className="relative w-24 h-24 shrink-0">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
          <circle cx="60" cy="60" r="50" fill="none" stroke="hsl(var(--muted))" strokeWidth="10" />
          <motion.circle
            cx="60"
            cy="60"
            r="50"
            fill="none"
            stroke={pct >= 76 ? "#dc2626" : pct >= 51 ? "#f97316" : pct >= 26 ? "#f59e0b" : "#22c55e"}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 50}`}
            initial={{ strokeDashoffset: 2 * Math.PI * 50 }}
            animate={{ strokeDashoffset: 2 * Math.PI * 50 * (1 - pct / 100) }}
            transition={{ duration: 1, ease: "easeOut" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xl font-bold font-mono text-foreground" data-testid="text-risk-score">{score}</span>
        </div>
      </div>
      <div>
        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Risk Score</p>
        <Badge className={`mt-1 capitalize border text-sm px-3 py-0.5 ${SEVERITY_BADGE[level]}`} data-testid="badge-risk-level">
          {level} risk
        </Badge>
      </div>
    </div>
  );
}

function RedFlagCard({ flag }: { flag: { id: number; severity: string; clause: string; explanation: string; category: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.div
      className="border border-border rounded-lg overflow-hidden"
      initial={false}
      data-testid={`card-redflag-${flag.id}`}
    >
      <button
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-accent/30 transition-colors"
        onClick={() => setOpen(!open)}
        data-testid={`button-redflag-${flag.id}`}
      >
        <AlertTriangle className={`w-4 h-4 shrink-0 ${flag.severity === "critical" || flag.severity === "high" ? "text-red-500" : "text-amber-500"}`} />
        <p className="flex-1 text-sm font-medium text-foreground line-clamp-2">{flag.clause}</p>
        <div className="flex items-center gap-2 shrink-0">
          <Badge className={`text-xs capitalize border ${SEVERITY_BADGE[flag.severity]}`}>
            {flag.severity}
          </Badge>
          <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded capitalize">{flag.category.replace(/-/g, " ")}</span>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-1 border-t border-border bg-accent/20">
              <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">What this means</p>
              <p className="text-sm text-foreground">{flag.explanation}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function QAChat({ contractId }: { contractId: number }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: messages, isLoading, isError, refetch } = useListContractMessages(contractId, {
    query: { queryKey: getListContractMessagesQueryKey(contractId) },
  });
  const ask = useAskContractQuestion();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || ask.isPending) return;
    setPending(q);
    setInput("");
    ask.mutate(
      { id: contractId, data: { question: q } },
      {
        onSuccess: (resp) => {
          queryClient.setQueryData<ContractMessage[]>(
            getListContractMessagesQueryKey(contractId),
            (old) => [...(old ?? []), resp.userMessage, resp.assistantMessage]
          );
        },
        onError: () => {
          toast({
            title: "Couldn't get an answer",
            description: "Please try again in a moment.",
            variant: "destructive",
          });
          setInput(q);
        },
        onSettled: () => setPending(null),
      }
    );
  };

  const hasMessages = (messages?.length ?? 0) > 0 || pending !== null;

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden" data-testid="card-qa-chat">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-border bg-accent/20">
        <MessageSquare className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold text-foreground">Ask anything about this contract</h3>
        <span className="ml-auto text-xs text-muted-foreground">Unlimited Q&amp;A</span>
      </div>

      <div ref={scrollRef} className="max-h-96 overflow-y-auto px-5 py-4 space-y-3" data-testid="list-qa-messages">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-2/3 rounded-lg" />
            <Skeleton className="h-10 w-3/4 ml-auto rounded-lg" />
          </div>
        ) : isError ? (
          <div className="text-center py-8" data-testid="error-qa">
            <AlertTriangle className="w-8 h-8 text-destructive/60 mx-auto mb-2" />
            <p className="text-sm text-foreground">Couldn't load your conversation</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()} data-testid="button-retry-qa">
              Try again
            </Button>
          </div>
        ) : !hasMessages ? (
          <div className="text-center py-8" data-testid="empty-qa">
            <MessageSquare className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">Ask your first question</p>
            <p className="text-xs text-muted-foreground/70 mt-1">
              e.g. “Can I terminate this contract early?” or “What am I liable for?”
            </p>
          </div>
        ) : (
          <>
            {messages?.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                data-testid={`message-${m.role}-${m.id}`}
              >
                <div
                  className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {pending !== null && (
              <>
                <div className="flex justify-end" data-testid="message-pending-user">
                  <div className="max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed bg-primary text-primary-foreground opacity-70">
                    {pending}
                  </div>
                </div>
                <div className="flex justify-start" data-testid="message-pending-assistant">
                  <div className="rounded-lg px-3.5 py-2.5 bg-muted text-muted-foreground flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="text-sm">Thinking…</span>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-border p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about this contract…"
          disabled={ask.isPending}
          className="flex-1 bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
          data-testid="input-qa-question"
        />
        <Button type="submit" disabled={!input.trim() || ask.isPending} size="icon" data-testid="button-qa-send">
          {ask.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </Button>
      </form>
    </div>
  );
}

export default function ContractView() {
  const { id } = useParams<{ id: string }>();
  const contractId = parseInt(id, 10);
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: contract, isLoading } = useGetContract(contractId, {
    query: { enabled: !!contractId, queryKey: getGetContractQueryKey(contractId) },
  });

  const deleteContract = useDeleteContract();
  const createFixCheckout = useCreateFixCheckout();
  const confirmFix = useConfirmFix();
  const createAnalyzeCheckout = useCreateAnalyzeCheckout();
  const confirmAnalyze = useConfirmAnalyze();
  const confirmedRef = useRef(false);

  useEffect(() => {
    if (!contractId) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("fix") === "success" && params.get("session_id") && !confirmedRef.current) {
      confirmedRef.current = true;
      const sessionId = params.get("session_id")!;
      window.history.replaceState({}, "", `/contracts/${contractId}`);
      confirmFix.mutate(
        { id: contractId, data: { sessionId } },
        {
          onSuccess: (updated) => {
            queryClient.setQueryData(getGetContractQueryKey(contractId), updated);
            const hasFixedDoc = updated.redFlags.length > 0 || updated.missingClauses.length > 0;
            toast({
              title: "Premium unlocked",
              description: hasFixedDoc
                ? "You can now ask unlimited questions and download your corrected contract."
                : "You can now ask unlimited questions about this contract.",
            });
          },
          onError: () => {
            toast({
              title: "Could not confirm payment",
              description: "If you were charged, please refresh in a moment.",
              variant: "destructive",
            });
          },
        }
      );
    } else if (params.get("fix") === "cancel") {
      window.history.replaceState({}, "", `/contracts/${contractId}`);
      toast({ title: "Payment cancelled" });
    } else if (params.get("analyze") === "success" && params.get("session_id") && !confirmedRef.current) {
      confirmedRef.current = true;
      const sessionId = params.get("session_id")!;
      window.history.replaceState({}, "", `/contracts/${contractId}`);
      confirmAnalyze.mutate(
        { id: contractId, data: { sessionId } },
        {
          onSuccess: (updated) => {
            queryClient.setQueryData(getGetContractQueryKey(contractId), updated);
            toast({ title: "Payment confirmed", description: "Your contract has been analyzed." });
          },
          onError: () => {
            toast({
              title: "Could not confirm payment",
              description: "If you were charged, please refresh in a moment.",
              variant: "destructive",
            });
          },
        }
      );
    } else if (params.get("analyze") === "cancel") {
      window.history.replaceState({}, "", `/contracts/${contractId}`);
      toast({ title: "Payment cancelled" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractId]);

  const handleAnalyze = () => {
    createAnalyzeCheckout.mutate(
      { id: contractId },
      {
        onSuccess: ({ url }) => {
          window.location.href = url;
        },
        onError: () => {
          toast({
            title: "Could not start checkout",
            description: "Please try again in a moment.",
            variant: "destructive",
          });
        },
      }
    );
  };

  const handleFix = () => {
    createFixCheckout.mutate(
      { id: contractId },
      {
        onSuccess: ({ url }) => {
          window.location.href = url;
        },
        onError: () => {
          toast({
            title: "Could not start checkout",
            description: "Please try again in a moment.",
            variant: "destructive",
          });
        },
      }
    );
  };

  const handleDelete = () => {
    deleteContract.mutate(
      { id: contractId },
      {
        onSuccess: () => {
          toast({ title: "Contract deleted" });
          navigate("/");
        },
      }
    );
  };

  if (isLoading) {
    return (
      <div className="flex-1 p-8 max-w-3xl mx-auto w-full space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <ShieldAlert className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Contract not found.</p>
          <Button variant="ghost" className="mt-3" onClick={() => navigate("/")} data-testid="button-go-back">Go back</Button>
        </div>
      </div>
    );
  }

  if (contract.status === "processing") {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <div className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin mx-auto mb-4" />
          <p className="font-medium text-foreground">Analyzing {contract.filename}...</p>
          <p className="text-sm text-muted-foreground mt-1">This takes 15–30 seconds.</p>
        </div>
      </div>
    );
  }

  if (contract.status === "payment_required") {
    const sizeMb = contract.fileSize ? (contract.fileSize / (1024 * 1024)).toFixed(1) : null;
    const confirming = confirmAnalyze.isPending;
    return (
      <div className="flex-1 p-8 max-w-2xl mx-auto w-full">
        <button
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
          data-testid="button-back"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="rounded-lg border border-primary/30 bg-gradient-to-br from-primary/5 to-primary/10 p-6"
          data-testid="card-analyze-cta"
        >
          <div className="w-12 h-12 rounded-lg bg-primary/15 border border-primary/20 flex items-center justify-center mb-4">
            <Sparkles className="w-6 h-6 text-primary" />
          </div>
          <h1 className="text-lg font-bold text-foreground break-all" data-testid="heading-contract-name">
            {contract.filename}
          </h1>
          <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
            This contract{sizeMb ? ` (${sizeMb} MB)` : ""} is over the 5 MB free limit. Unlock the full
            AI analysis — plain-language summary, risk score, red flags, key dates, and missing
            clauses — for a one-time $4.99.
          </p>
          <Button
            onClick={handleAnalyze}
            disabled={createAnalyzeCheckout.isPending || confirming}
            className="mt-5"
            data-testid="button-analyze-contract"
          >
            {createAnalyzeCheckout.isPending ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Redirecting…</>
            ) : confirming ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Analyzing…</>
            ) : (
              <>Analyze this contract — $4.99</>
            )}
          </Button>
        </motion.div>
      </div>
    );
  }

  if (contract.status === "error") {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <AlertTriangle className="w-10 h-10 text-destructive mx-auto mb-3" />
          <p className="font-medium text-foreground">Analysis failed</p>
          <p className="text-sm text-muted-foreground mt-1">Could not extract text from this file.</p>
          <Button variant="ghost" className="mt-3" onClick={() => navigate("/")} data-testid="button-go-back-error">Go back</Button>
        </div>
      </div>
    );
  }

  const criticalCount = contract.redFlags.filter((f) => f.severity === "critical").length;
  const highCount = contract.redFlags.filter((f) => f.severity === "high").length;
  const hasIssues = contract.redFlags.length > 0 || contract.missingClauses.length > 0;

  return (
    <div className="flex-1 p-8 max-w-3xl mx-auto w-full">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
        {/* Header */}
        <div className="flex items-start justify-between mb-6 gap-4">
          <div className="flex items-start gap-3">
            <button
              onClick={() => navigate("/")}
              className="mt-1 p-1.5 rounded hover:bg-accent transition-colors"
              data-testid="button-back"
            >
              <ArrowLeft className="w-4 h-4 text-muted-foreground" />
            </button>
            <div>
              <h1 className="text-xl font-bold text-foreground break-all" data-testid="heading-contract-name">{contract.filename}</h1>
              <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                {contract.contractType && <span className="font-medium text-foreground">{contract.contractType}</span>}
                {contract.contractType && <span>·</span>}
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{new Date(contract.uploadedAt).toLocaleDateString()}</span>
                {contract.parties && <span>· {contract.parties}</span>}
              </div>
            </div>
          </div>
          <button
            className="p-2 rounded hover:bg-destructive/10 hover:text-destructive transition-colors text-muted-foreground shrink-0"
            onClick={handleDelete}
            data-testid="button-delete-contract"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* Risk + Summary card */}
        <div className="bg-card border border-border rounded-lg p-5 mb-6" data-testid="card-overview">
          <div className="flex items-start gap-6 flex-wrap">
            {contract.riskScore !== null && contract.riskLevel && (
              <RiskGauge score={contract.riskScore} level={contract.riskLevel} />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Plain-Language Summary</p>
              <p className="text-sm text-foreground leading-relaxed" data-testid="text-summary">{contract.summary}</p>
              {(criticalCount > 0 || highCount > 0) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {criticalCount > 0 && (
                    <span className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-2.5 py-1 rounded-full flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />{criticalCount} critical flag{criticalCount > 1 ? "s" : ""}
                    </span>
                  )}
                  {highCount > 0 && (
                    <span className="text-xs font-medium text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-1 rounded-full flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />{highCount} high-risk clause{highCount > 1 ? "s" : ""}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Red Flags */}
        <section className="mb-6" data-testid="section-red-flags">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Red Flags
              {contract.redFlags.length > 0 && (
                <span className="text-xs bg-muted text-muted-foreground rounded-full px-2 py-0.5">{contract.redFlags.length}</span>
              )}
            </h2>
          </div>
          {contract.redFlags.length === 0 ? (
            <div className="flex items-center gap-3 px-4 py-4 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">
              <CheckSquare className="w-4 h-4 shrink-0" />
              No red flags detected — this contract looks clean on standard checks.
            </div>
          ) : (
            <div className="space-y-2">
              {contract.redFlags
                .sort((a, b) => {
                  const order = { critical: 0, high: 1, medium: 2, low: 3 };
                  return (order[a.severity as keyof typeof order] ?? 4) - (order[b.severity as keyof typeof order] ?? 4);
                })
                .map((flag, idx) => (
                  <motion.div key={flag.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.06 }}>
                    <RedFlagCard flag={flag} />
                  </motion.div>
                ))}
            </div>
          )}
        </section>

        {/* Premium: Fix + Unlimited Q&A (single $4.99 unlock) */}
        <section className="mb-6" data-testid="section-premium">
          {contract.fixPaid ? (
            <div className="space-y-4">
              {hasIssues && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5" data-testid="card-fix-ready">
                  <div className="flex items-start gap-4 flex-wrap">
                    <div className="w-10 h-10 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center justify-center shrink-0">
                      <CheckSquare className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-emerald-900">Your corrected contract is ready</h3>
                      <p className="text-sm text-emerald-700 mt-0.5">
                        We rewrote this contract to fix the red flags and add the missing protections.
                      </p>
                    </div>
                    <a
                      href={getGetFixedDocumentUrl(contractId)}
                      download={`${contract.filename.replace(/\.[^.]+$/, "")}-corrected.txt`}
                      className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors shrink-0"
                      data-testid="button-download-fixed"
                    >
                      <Download className="w-4 h-4" />
                      Download
                    </a>
                  </div>
                  <p className="text-xs text-emerald-700/80 mt-4" data-testid="text-legal-disclaimer-fixed">
                    This is for informational purposes only. It is not a substitution for legal advice.
                  </p>
                </div>
              )}
              <QAChat contractId={contractId} />
            </div>
          ) : (
            <div className="rounded-lg border border-primary/30 bg-gradient-to-br from-primary/5 to-primary/10 p-5" data-testid="card-premium-cta">
              <div className="flex items-start gap-4 flex-wrap">
                <div className="w-10 h-10 rounded-lg bg-primary/15 border border-primary/20 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-foreground">Unlock Premium — $4.99</h3>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    One payment unlocks everything for this contract:
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {hasIssues && (
                      <li className="flex items-start gap-2 text-sm text-foreground">
                        <CheckSquare className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        A fully rewritten version with every red flag corrected and missing clauses added.
                      </li>
                    )}
                    <li className="flex items-start gap-2 text-sm text-foreground">
                      <MessageSquare className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      Unlimited Q&amp;A — ask anything about this contract and get instant answers.
                    </li>
                  </ul>
                </div>
                <Button
                  onClick={handleFix}
                  disabled={createFixCheckout.isPending || confirmFix.isPending}
                  className="shrink-0"
                  data-testid="button-unlock-premium"
                >
                  {createFixCheckout.isPending ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Redirecting…</>
                  ) : confirmFix.isPending ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Unlocking…</>
                  ) : (
                    <>Unlock — $4.99</>
                  )}
                </Button>
              </div>
            </div>
          )}
        </section>

        {/* Key Dates */}
        {contract.keyDates.length > 0 && (
          <section className="mb-6" data-testid="section-key-dates">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
              <Calendar className="w-4 h-4 text-blue-500" />
              Key Dates & Deadlines
              <span className="text-xs bg-muted text-muted-foreground rounded-full px-2 py-0.5">{contract.keyDates.length}</span>
            </h2>
            <div className="space-y-2">
              {contract.keyDates.map((kd, idx) => (
                <motion.div
                  key={kd.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="flex items-start gap-4 px-4 py-3 bg-card border border-border rounded-lg"
                  data-testid={`card-keydate-${kd.id}`}
                >
                  <div className="w-8 h-8 rounded bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4 text-blue-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{kd.description}</p>
                    {kd.date && (
                      <p className="text-xs text-muted-foreground mt-0.5 font-mono">{kd.date}</p>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded capitalize shrink-0">{kd.type}</span>
                </motion.div>
              ))}
            </div>
          </section>
        )}

        {/* Missing Clauses */}
        {contract.missingClauses.length > 0 && (
          <section className="mb-6" data-testid="section-missing-clauses">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
              <Info className="w-4 h-4 text-purple-500" />
              Missing Clauses
              <span className="text-xs bg-muted text-muted-foreground rounded-full px-2 py-0.5">{contract.missingClauses.length}</span>
            </h2>
            <div className="space-y-2">
              {contract.missingClauses
                .sort((a, b) => {
                  const order = { critical: 0, recommended: 1, suggested: 2 };
                  return (order[a.severity as keyof typeof order] ?? 3) - (order[b.severity as keyof typeof order] ?? 3);
                })
                .map((mc, idx) => (
                  <motion.div
                    key={mc.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    className="flex items-start gap-4 px-4 py-3 bg-card border border-border rounded-lg"
                    data-testid={`card-missing-${mc.id}`}
                  >
                    <div className="mt-0.5 w-4 h-4 rounded border-2 border-border shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium ${MISSING_SEVERITY[mc.severity]}`}>{mc.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{mc.description}</p>
                    </div>
                    <Badge className="text-xs capitalize shrink-0 border" variant="outline">{mc.severity}</Badge>
                  </motion.div>
                ))}
            </div>
          </section>
        )}
      </motion.div>
    </div>
  );
}
