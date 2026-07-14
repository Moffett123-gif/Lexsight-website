import { useState, useCallback } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  FileText, AlertTriangle, CheckCircle2, Trash2, ChevronRight,
  CloudUpload, BookOpen, Calendar, ShieldCheck, ListChecks, Lock, Sparkles,
} from "lucide-react";
import { useListContracts, useCreateContract, useDeleteContract, getListContractsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

const RISK_COLORS: Record<string, string> = {
  low: "bg-emerald-100 text-emerald-800 border-emerald-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  high: "bg-orange-100 text-orange-800 border-orange-200",
  critical: "bg-red-100 text-red-800 border-red-200",
};

const FEATURES = [
  {
    icon: BookOpen,
    title: "Plain-English Summary",
    desc: "No law degree required. Get a clear explanation of what the contract actually means for you.",
    color: "text-blue-500",
    bg: "bg-blue-50 border-blue-100",
  },
  {
    icon: AlertTriangle,
    title: "Red Flag Detection",
    desc: "Risky clauses — one-sided terms, hidden fees, unfair liability — highlighted with severity ratings.",
    color: "text-amber-500",
    bg: "bg-amber-50 border-amber-100",
  },
  {
    icon: Calendar,
    title: "Key Dates & Deadlines",
    desc: "Every important date pulled out and listed clearly, so nothing slips through the cracks.",
    color: "text-purple-500",
    bg: "bg-purple-50 border-purple-100",
  },
  {
    icon: ListChecks,
    title: "Missing Clause Checklist",
    desc: "Know what protections you're signing away. Common safeguards checked against your contract.",
    color: "text-emerald-600",
    bg: "bg-emerald-50 border-emerald-100",
  },
];

const USE_CASES = [
  { label: "Freelancers", example: "Client service agreements, late payment clauses" },
  { label: "Renters", example: "Lease agreements, deposit terms, exit conditions" },
  { label: "Small businesses", example: "Vendor contracts, employment agreements" },
  { label: "Professionals", example: "NDAs, partnership agreements, SLAs" },
];

export default function Home() {
  const [, navigate] = useLocation();
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: contracts = [], isLoading } = useListContracts();
  const createContract = useCreateContract();
  const deleteContract = useDeleteContract();

  const handleFile = useCallback(async (file: File) => {
    const allowed = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];
    if (!allowed.includes(file.type)) {
      toast({ title: "Unsupported file type", description: "Please upload a PDF, Word document, or image file.", variant: "destructive" });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast({ title: "File too large", description: "Maximum file size is 25 MB.", variant: "destructive" });
      return;
    }

    setUploading(true);

    createContract.mutate(
      { data: { file } },
      {
        onSuccess: (contract) => {
          queryClient.invalidateQueries({ queryKey: getListContractsQueryKey() });
          if (contract.status === "payment_required") {
            toast({ title: "Large file uploaded", description: "Unlock the analysis for $4.99 to continue." });
          } else {
            toast({ title: "Analysis complete", description: `${contract.filename} has been analyzed.` });
          }
          navigate(`/contracts/${contract.id}`);
        },
        onError: () => {
          toast({ title: "Analysis failed", description: "Could not analyze the contract. Please try again.", variant: "destructive" });
          setUploading(false);
        },
        onSettled: () => setUploading(false),
      }
    );
  }, [createContract, navigate, queryClient, toast]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const onFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    deleteContract.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListContractsQueryKey() });
          toast({ title: "Contract deleted" });
        },
      }
    );
  };

  const completed = contracts.filter((c) => c.status === "complete");
  const processing = contracts.filter((c) => c.status === "processing");
  const hasContracts = completed.length > 0 || isLoading;

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-6 sm:px-8 py-10 sm:py-12 w-full">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>

          {/* Hero */}
          <div className="mb-10 text-center sm:text-left">
            <Badge variant="secondary" className="mb-4 px-3 py-1 text-xs font-medium border border-primary/15 bg-primary/5 text-primary">
              <Sparkles className="w-3 h-3 mr-1.5 inline" />
              AI contract review
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight max-w-2xl" data-testid="heading-home">
              Understand any contract — before you sign
            </h1>
            <p className="text-muted-foreground mt-4 text-base leading-relaxed max-w-2xl">
              Upload a contract in seconds. LexSight reads it like a lawyer would, then explains what it means in plain English — catching risks, deadlines, and missing protections that matter to <em>you</em>.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-2 mt-5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-primary/70" /> Private analysis</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-primary/70" /> No account required</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-primary/70" /> PDF, Word &amp; images</span>
            </div>
            <p className="text-xs text-muted-foreground/90 mt-4 max-w-2xl" data-testid="text-legal-disclaimer">
              For informational purposes only. Not a substitute for legal advice.
            </p>
          </div>

          {/* Upload Zone */}
          <label
            htmlFor="file-upload"
            className={`relative flex flex-col items-center justify-center w-full border-2 border-dashed rounded-xl cursor-pointer transition-all duration-200 card-elevated ${
              isDragging
                ? "border-primary bg-primary/5 scale-[1.01] shadow-md"
                : "hover:border-primary/40 hover:shadow-md"
            } ${uploading ? "pointer-events-none opacity-60" : ""}`}
            style={{ minHeight: 200 }}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            data-testid="upload-zone"
          >
            <input
              id="file-upload"
              type="file"
              className="sr-only"
              accept=".pdf,.doc,.docx,image/*"
              onChange={onFileChange}
              disabled={uploading}
              data-testid="input-file"
            />
            <AnimatePresence mode="wait">
              {uploading ? (
                <motion.div key="uploading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-3 py-10">
                  <div className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
                  <p className="text-sm font-medium text-foreground">Reading your contract...</p>
                  <p className="text-xs text-muted-foreground">This usually takes 15–30 seconds</p>
                </motion.div>
              ) : (
                <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-3 py-12 px-4">
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center transition-colors shadow-inner ${isDragging ? "bg-primary" : "bg-primary/10"}`}>
                    <CloudUpload className={`w-8 h-8 transition-colors ${isDragging ? "text-primary-foreground" : "text-primary"}`} />
                  </div>
                  <div className="text-center">
                    <p className="font-semibold text-foreground">Drop your contract here</p>
                    <p className="text-sm text-muted-foreground mt-1">or <span className="text-primary font-medium">browse files</span></p>
                  </div>
                  <div className="flex gap-2 mt-1">
                    {["PDF", "DOCX", "JPG", "PNG", "WEBP"].map((fmt) => (
                      <span key={fmt} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded font-mono">{fmt}</span>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Free up to 5 MB · Larger files (up to 25 MB) $4.99</p>
                </motion.div>
              )}
            </AnimatePresence>
          </label>

          {/* Processing notices */}
          <AnimatePresence>
            {processing.length > 0 && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-3">
                {processing.map((c) => (
                  <div key={c.id} className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm">
                    <div className="w-4 h-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin shrink-0" />
                    <span className="text-amber-800 font-medium">{c.filename}</span>
                    <span className="text-amber-600 ml-auto">Analyzing...</span>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* What you get — shown when no contracts yet */}
          {!hasContracts && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.4 }}
              className="mt-10"
            >
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">What you'll get</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FEATURES.map((f, idx) => (
                  <motion.div
                    key={f.title}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 + idx * 0.07 }}
                    className="flex items-start gap-3 p-4 card-elevated rounded-xl hover:shadow-md transition-shadow"
                  >
                    <div className={`w-8 h-8 rounded border flex items-center justify-center shrink-0 ${f.bg}`}>
                      <f.icon className={`w-4 h-4 ${f.color}`} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{f.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{f.desc}</p>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Who it's for */}
              <div className="mt-8">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Works for</p>
                <div className="flex flex-wrap gap-2">
                  {USE_CASES.map((uc) => (
                    <div
                      key={uc.label}
                      className="group flex items-center gap-2 px-3 py-2.5 card-elevated rounded-xl cursor-default hover:border-primary/25 hover:shadow-sm transition-all"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-foreground">{uc.label}</p>
                        <p className="text-xs text-muted-foreground">{uc.example}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* Recent contracts */}
          {hasContracts && (
            <div className="mt-10">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3" data-testid="heading-recent">
                Recent Contracts
              </h2>
              {isLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {completed.slice().reverse().map((contract, idx) => (
                    <motion.div
                      key={contract.id}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.05 }}
                      className="flex items-center gap-4 p-4 card-elevated rounded-xl cursor-pointer hover:border-primary/30 hover:shadow-md transition-all group"
                      onClick={() => navigate(`/contracts/${contract.id}`)}
                      data-testid={`card-contract-${contract.id}`}
                    >
                      <div className="w-9 h-9 rounded bg-muted flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm text-foreground truncate" data-testid={`text-filename-${contract.id}`}>{contract.filename}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {contract.contractType ?? "Contract"} · {new Date(contract.uploadedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {contract.riskLevel && (
                          <Badge className={`text-xs capitalize border ${RISK_COLORS[contract.riskLevel]}`} data-testid={`badge-risk-${contract.id}`}>
                            {contract.riskLevel}
                          </Badge>
                        )}
                        {contract.redFlags.length > 0 && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-amber-500" />
                            {contract.redFlags.length}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                        <button
                          className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 hover:text-destructive"
                          onClick={(e) => handleDelete(e, contract.id)}
                          data-testid={`button-delete-${contract.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          )}

        </motion.div>
      </div>
    </div>
  );
}
