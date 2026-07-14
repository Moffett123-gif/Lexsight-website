import { Router, type IRouter } from "express";
import multer from "multer";
import pdfParse from "pdf-parse";
import mammoth from "mammoth";
import { eq, avg, count, sql, isNull, and, inArray } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  contractsTable,
  redFlagsTable,
  keyDatesTable,
  missingClausesTable,
  contractMessagesTable,
} from "@workspace/db";
import {
  GetContractParams,
  DeleteContractParams,
  CreateFixCheckoutParams,
  CreateFixCheckoutBody,
  ConfirmFixParams,
  ConfirmFixBody,
  RevenuecatUnlockParams,
  RevenuecatUnlockBody,
  GetFixedDocumentParams,
  CreateAnalyzeCheckoutParams,
  ConfirmAnalyzeParams,
  ConfirmAnalyzeBody,
  ListContractMessagesParams,
  AskContractQuestionParams,
  AskContractQuestionBody,
  SetFavoriteBody,
} from "@workspace/api-zod";
import {
  analyzeContract,
  extractTextFromImage,
  generateFixedContract,
  answerContractQuestion,
} from "../../lib/contractAnalyzer";
import { getUncachableStripeClient, isStripeLiveMode } from "../../lib/stripeClient";
import { getPublicAppUrl } from "../../lib/publicUrl";
import { hasActivePremiumEntitlement } from "../../lib/revenueCatVerify";
import {
  optionalAuth,
  requireAuth,
  type AuthenticatedRequest,
  type AuthUser,
} from "../../lib/auth";

const router: IRouter = Router();

// Files up to 5 MB are analyzed for free. Larger files (up to the hard cap)
// require a $4.99 payment before analysis runs.
const FREE_SIZE_LIMIT = 5 * 1024 * 1024;
const MAX_SIZE_LIMIT = 25 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_SIZE_LIMIT } });

function canAccessContract(
  contract: { userId: number | null },
  user?: AuthUser,
): boolean {
  if (user) return contract.userId === user.id;
  return contract.userId == null;
}

async function getContractWithRelations(id: number) {
  const contract = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, id),
  });
  if (!contract) return null;

  const [redFlags, keyDates, missingClauses] = await Promise.all([
    db.select().from(redFlagsTable).where(eq(redFlagsTable.contractId, id)),
    db.select().from(keyDatesTable).where(eq(keyDatesTable.contractId, id)),
    db.select().from(missingClausesTable).where(eq(missingClausesTable.contractId, id)),
  ]);

  return {
    ...contract,
    redFlags,
    keyDates,
    missingClauses,
  };
}

// Run the AI analysis on already-extracted text and persist results + relations.
// Used by both the free upload path and the paid /confirm-analyze path.
async function runAnalysisAndStore(contractId: number, rawText: string): Promise<void> {
  const analysis = await analyzeContract(rawText);

  // Clear any relations from a prior (failed/retried) analysis run so a retry
  // after the paid revert-to-payment_required path cannot duplicate rows.
  await Promise.all([
    db.delete(redFlagsTable).where(eq(redFlagsTable.contractId, contractId)),
    db.delete(keyDatesTable).where(eq(keyDatesTable.contractId, contractId)),
    db.delete(missingClausesTable).where(eq(missingClausesTable.contractId, contractId)),
  ]);

  await db
    .update(contractsTable)
    .set({
      status: "complete",
      summary: analysis.summary,
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      contractType: analysis.contractType,
      parties: analysis.parties,
      rawText,
    })
    .where(eq(contractsTable.id, contractId));

  await Promise.all([
    analysis.redFlags.length > 0
      ? db.insert(redFlagsTable).values(
          analysis.redFlags.map((rf) => ({
            contractId,
            severity: rf.severity,
            clause: rf.clause,
            explanation: rf.explanation,
            category: rf.category,
          }))
        )
      : Promise.resolve(),
    analysis.keyDates.length > 0
      ? db.insert(keyDatesTable).values(
          analysis.keyDates.map((kd) => ({
            contractId,
            description: kd.description,
            date: kd.date,
            type: kd.type,
          }))
        )
      : Promise.resolve(),
    analysis.missingClauses.length > 0
      ? db.insert(missingClausesTable).values(
          analysis.missingClauses.map((mc) => ({
            contractId,
            name: mc.name,
            description: mc.description,
            severity: mc.severity,
          }))
        )
      : Promise.resolve(),
  ]);
}

// GET /contracts
router.get("/contracts", optionalAuth, async (req: AuthenticatedRequest, res): Promise<void> => {
  const contracts = req.user
    ? await db
        .select()
        .from(contractsTable)
        .where(eq(contractsTable.userId, req.user.id))
        .orderBy(contractsTable.uploadedAt)
    : await db
        .select()
        .from(contractsTable)
        .where(isNull(contractsTable.userId))
        .orderBy(contractsTable.uploadedAt);

  const contractsWithRelations = await Promise.all(
    contracts.map(async (c) => {
      const [redFlags, keyDates, missingClauses] = await Promise.all([
        db.select().from(redFlagsTable).where(eq(redFlagsTable.contractId, c.id)),
        db.select().from(keyDatesTable).where(eq(keyDatesTable.contractId, c.id)),
        db.select().from(missingClausesTable).where(eq(missingClausesTable.contractId, c.id)),
      ]);
      // Omit the (potentially large) fixed-contract text from list payloads;
      // the list UI only needs the fixPaid flag. Full text is served by the
      // gated /fixed-document endpoint.
      const { fixedText: _omit, ...rest } = c;
      return { ...rest, fixedText: null, redFlags, keyDates, missingClauses };
    })
  );

  res.json(contractsWithRelations);
});

// GET /contracts/stats
router.get("/contracts/stats", optionalAuth, async (req: AuthenticatedRequest, res): Promise<void> => {
  const ownerFilter = req.user
    ? eq(contractsTable.userId, req.user.id)
    : isNull(contractsTable.userId);

  const [totalResult, avgResult, allContracts] = await Promise.all([
    db.select({ count: count() }).from(contractsTable).where(ownerFilter),
    db
      .select({ avg: avg(contractsTable.riskScore) })
      .from(contractsTable)
      .where(and(ownerFilter, sql`${contractsTable.riskScore} IS NOT NULL`)),
    db.select().from(contractsTable).where(ownerFilter).orderBy(contractsTable.uploadedAt),
  ]);

  const contractIds = allContracts.map((c) => c.id);
  const redFlagCount =
    contractIds.length === 0
      ? [{ count: 0 }]
      : await db
          .select({ count: count() })
          .from(redFlagsTable)
          .where(inArray(redFlagsTable.contractId, contractIds));

  const totalContracts = Number(totalResult[0]?.count ?? 0);
  const averageRiskScore = Number(avgResult[0]?.avg ?? 0);
  const totalRedFlags = Number(redFlagCount[0]?.count ?? 0);

  // Risk distribution
  const riskDist = await db
    .select({ riskLevel: contractsTable.riskLevel, cnt: count() })
    .from(contractsTable)
    .where(and(ownerFilter, sql`${contractsTable.riskLevel} IS NOT NULL`))
    .groupBy(contractsTable.riskLevel);

  const distribution = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const row of riskDist) {
    if (row.riskLevel && row.riskLevel in distribution) {
      distribution[row.riskLevel as keyof typeof distribution] = Number(row.cnt);
    }
  }

  // Recent contracts (last 5) with relations
  const recent = allContracts.slice(-5).reverse();
  const recentContracts = await Promise.all(
    recent.map(async (c) => {
      const [redFlags, keyDates, missingClauses] = await Promise.all([
        db.select().from(redFlagsTable).where(eq(redFlagsTable.contractId, c.id)),
        db.select().from(keyDatesTable).where(eq(keyDatesTable.contractId, c.id)),
        db.select().from(missingClausesTable).where(eq(missingClausesTable.contractId, c.id)),
      ]);
      const { fixedText: _omit, ...rest } = c;
      return { ...rest, fixedText: null, redFlags, keyDates, missingClauses };
    })
  );

  res.json({
    totalContracts,
    averageRiskScore,
    riskDistribution: distribution,
    totalRedFlags,
    recentContracts,
  });
});

// POST /contracts
const uploadSingle = upload.single("file");
router.post(
  "/contracts",
  optionalAuth,
  (req, res, next) => {
    uploadSingle(req, res, (err) => {
      if (err) {
        req.log.error(
          { err: String(err), code: (err as any)?.code },
          "Multer parse error"
        );
        res.status(400).json({ error: `Upload failed: ${(err as any)?.message ?? String(err)}` });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res): Promise<void> => {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }

  const { originalname, mimetype, buffer, size } = req.file;
  const requiresPayment = size > FREE_SIZE_LIMIT;
  req.log.info({ filename: originalname, mimetype, size, requiresPayment }, "Processing contract upload");

  // Insert contract record immediately with "processing" status
  const [contract] = await db
    .insert(contractsTable)
    .values({
      userId: req.user?.id ?? null,
      filename: originalname,
      fileType: mimetype,
      status: "processing",
      fileSize: size,
    })
    .returning();

  try {
    // Extract text
    let rawText: string;
    const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const DOC_MIME = "application/msword";
    if (mimetype === "application/pdf") {
      const pdfData = await pdfParse(buffer);
      rawText = pdfData.text;
    } else if (mimetype === DOCX_MIME || mimetype === DOC_MIME) {
      const result = await mammoth.extractRawText({ buffer });
      rawText = result.value;
    } else if (mimetype.startsWith("image/")) {
      rawText = await extractTextFromImage(buffer, mimetype);
    } else {
      // Try to treat as text
      rawText = buffer.toString("utf-8");
    }

    if (!rawText.trim()) {
      await db
        .update(contractsTable)
        .set({ status: "error" })
        .where(eq(contractsTable.id, contract.id));
      res.status(400).json({ error: "Could not extract text from the uploaded file" });
      return;
    }

    // Large files are gated behind a $4.99 payment. Store the extracted text
    // and stop here; analysis runs later in /confirm-analyze once paid.
    if (requiresPayment) {
      await db
        .update(contractsTable)
        .set({ status: "payment_required", rawText })
        .where(eq(contractsTable.id, contract.id));
      const result = await getContractWithRelations(contract.id);
      res.status(201).json(result);
      return;
    }

    await runAnalysisAndStore(contract.id, rawText);
    const result = await getContractWithRelations(contract.id);
    res.status(201).json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to analyze contract");
    await db
      .update(contractsTable)
      .set({ status: "error" })
      .where(eq(contractsTable.id, contract.id));
    res.status(500).json({ error: "Failed to analyze contract" });
  }
});

// GET /contracts/:id
router.get("/contracts/:id", optionalAuth, async (req: AuthenticatedRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetContractParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const result = await getContractWithRelations(params.data.id);
  if (!result || !canAccessContract(result, req.user)) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }

  res.json(result);
});

// DELETE /contracts/:id
router.delete("/contracts/:id", optionalAuth, async (req: AuthenticatedRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteContractParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const existing = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, params.data.id),
  });
  if (!existing || !canAccessContract(existing, req.user)) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }

  const [deleted] = await db
    .delete(contractsTable)
    .where(eq(contractsTable.id, params.data.id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }

  res.sendStatus(204);
});

// PATCH /contracts/:id/favorite
router.patch(
  "/contracts/:id/favorite",
  requireAuth,
  async (req: AuthenticatedRequest, res): Promise<void> => {
    const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = parseInt(raw, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid contract id" });
      return;
    }

    const body = SetFavoriteBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: "isFavorite boolean is required" });
      return;
    }

    const existing = await db.query.contractsTable.findFirst({
      where: eq(contractsTable.id, id),
    });
    if (!existing || existing.userId !== req.user!.id) {
      res.status(404).json({ error: "Contract not found" });
      return;
    }

    await db
      .update(contractsTable)
      .set({ isFavorite: body.data.isFavorite })
      .where(eq(contractsTable.id, id));

    const result = await getContractWithRelations(id);
    res.json(result);
  },
);

const FIX_PRODUCT_KIND = "contract_fix";
const ANALYSIS_PRODUCT_KIND = "large_analysis";

function appBaseUrl(): string {
  return getPublicAppUrl();
}

// Only allow bouncing back to native app deep links (custom URI schemes) so the
// checkout-return endpoint can't be abused as an open redirect to arbitrary
// web pages. `exp`/`exps` cover Expo Go (dev); `lexsight-mobile` is the
// production app scheme.
const ALLOWED_RETURN_SCHEMES = ["exp:", "exps:", "lexsight-mobile:"];

function isAllowedReturnUrl(url: string): boolean {
  const idx = url.indexOf(":");
  if (idx === -1) return false;
  const scheme = url.slice(0, idx + 1).toLowerCase();
  return ALLOWED_RETURN_SCHEMES.includes(scheme);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Resolve the active price ID for a one-time product by its metadata `kind`.
// Prefer the synced local stripe schema; fall back to the live Stripe API.
async function resolvePriceId(kind: string): Promise<string | null> {
  // Scope to the current livemode. The production DB can still hold TEST products
  // and prices (livemode=false) seeded from dev data; using one against the live
  // key fails with "No such price". Live runtime -> livemode=true, dev -> false.
  const isLive = isStripeLiveMode();
  const rows = await db.execute(
    sql`SELECT pr.id AS id
        FROM stripe.prices pr
        JOIN stripe.products p ON pr.product = p.id
        WHERE p.metadata->>'kind' = ${kind}
          AND pr.active = true
          AND p.active = true
          AND pr.livemode = ${isLive}
          AND p.livemode = ${isLive}
        LIMIT 1`,
  );
  const synced = rows.rows[0] as { id?: string } | undefined;
  if (synced?.id) return synced.id;

  const stripe = await getUncachableStripeClient();
  const products = await stripe.products.search({
    query: `metadata['kind']:'${kind}' AND active:'true'`,
  });
  if (products.data.length === 0) return null;
  const prices = await stripe.prices.list({ product: products.data[0].id, active: true });
  return prices.data[0]?.id ?? null;
}

// POST /contracts/:id/fix-checkout
router.post("/contracts/:id/fix-checkout", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = CreateFixCheckoutParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const body = CreateFixCheckoutBody.safeParse(req.body ?? {});
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const returnUrl = body.data.returnUrl;
  if (returnUrl && !isAllowedReturnUrl(returnUrl)) {
    res.status(400).json({ error: "Invalid return URL" });
    return;
  }

  const contract = await getContractWithRelations(params.data.id);
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (contract.status !== "complete") {
    res.status(400).json({ error: "Contract analysis is not complete yet" });
    return;
  }
  // The fix payment is the single premium unlock: it enables both the
  // AI-rewritten contract download (when there are issues to fix) and the
  // unlimited Q&A chat. So any completed contract is eligible — a clean
  // contract with no issues can still be unlocked for Q&A.
  if (contract.fixPaid) {
    res.status(400).json({ error: "Premium is already unlocked for this contract" });
    return;
  }

  const priceId = await resolvePriceId(FIX_PRODUCT_KIND);
  if (!priceId) {
    req.log.error("Contract Fix price not found in Stripe");
    res.status(400).json({ error: "Payment is not configured. Please try again later." });
    return;
  }

  const stripe = await getUncachableStripeClient();
  const base = appBaseUrl();

  // Mobile (native) flow: bounce Stripe's redirect through a server page that
  // forwards to the app's deep link, so the in-app auth session returns
  // deterministically (no polling). Web flow keeps redirecting to the web app.
  let successUrl: string;
  let cancelUrl: string;
  if (returnUrl) {
    const ret = encodeURIComponent(returnUrl);
    successUrl = `${base}/api/contracts/${contract.id}/checkout-return?status=success&to=${ret}&session_id={CHECKOUT_SESSION_ID}`;
    cancelUrl = `${base}/api/contracts/${contract.id}/checkout-return?status=cancel&to=${ret}`;
  } else {
    successUrl = `${base}/contracts/${contract.id}?fix=success&session_id={CHECKOUT_SESSION_ID}`;
    cancelUrl = `${base}/contracts/${contract.id}?fix=cancel`;
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ price: priceId, quantity: 1 }],
    metadata: { contractId: String(contract.id), kind: FIX_PRODUCT_KIND },
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  if (!session.url) {
    res.status(400).json({ error: "Could not create checkout session" });
    return;
  }

  await db
    .update(contractsTable)
    .set({ fixCheckoutSessionId: session.id })
    .where(eq(contractsTable.id, contract.id));

  res.json({ url: session.url, sessionId: session.id });
});

// GET /contracts/:id/checkout-return
// Bounce page for the mobile checkout flow. Stripe redirects the in-app browser
// here on success/cancel; we forward to the app's native deep link so
// `WebBrowser.openAuthSessionAsync` resolves deterministically.
router.get("/contracts/:id/checkout-return", (req, res): void => {
  const status = req.query.status === "cancel" ? "cancel" : "success";
  const to = typeof req.query.to === "string" ? req.query.to : "";
  const sessionId = typeof req.query.session_id === "string" ? req.query.session_id : "";

  let target = "";
  if (to && isAllowedReturnUrl(to)) {
    const sep = to.includes("?") ? "&" : "?";
    const qp = new URLSearchParams({ fix: status });
    if (status === "success" && sessionId) qp.set("session_id", sessionId);
    target = `${to}${sep}${qp.toString()}`;
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(
    `<!doctype html><html><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1">` +
      (target ? `<meta http-equiv="refresh" content="0;url=${escapeHtmlAttr(target)}">` : "") +
      `<title>Returning to LexSight…</title></head>` +
      `<body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 24px;color:#334155">` +
      (target ? `<script>window.location.replace(${JSON.stringify(target)});</script>` : "") +
      `<p>Returning to the app…</p>` +
      (target
        ? `<p><a href="${escapeHtmlAttr(target)}">Tap here if you are not redirected automatically.</a></p>`
        : "") +
      `</body></html>`,
  );
});

// POST /contracts/:id/confirm-fix
router.post("/contracts/:id/confirm-fix", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = ConfirmFixParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = ConfirmFixBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const contract = await getContractWithRelations(params.data.id);
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }

  // Idempotent: premium already unlocked → return as-is. fixedText may be null
  // for a clean contract that was unlocked only for Q&A, so key on fixPaid.
  if (contract.fixPaid) {
    res.json(contract);
    return;
  }

  const stripe = await getUncachableStripeClient();
  const session = await stripe.checkout.sessions.retrieve(body.data.sessionId);

  if (session.payment_status !== "paid") {
    res.status(402).json({ error: "Payment has not been completed" });
    return;
  }
  if (session.metadata?.contractId !== String(contract.id)) {
    res.status(402).json({ error: "Payment does not match this contract" });
    return;
  }
  if (session.metadata?.kind !== FIX_PRODUCT_KIND) {
    res.status(402).json({ error: "Payment does not match this product" });
    return;
  }
  if (contract.fixCheckoutSessionId !== session.id) {
    res.status(402).json({ error: "Payment session does not match this contract" });
    return;
  }

  // Only generate an AI-rewritten contract when there are actual issues to
  // fix. A clean contract is still unlocked (for Q&A) but has no fixed text.
  const hasIssues = contract.redFlags.length > 0 || contract.missingClauses.length > 0;
  try {
    const fixedText = hasIssues
      ? await generateFixedContract({
          originalText: contract.rawText ?? "",
          redFlags: contract.redFlags,
          missingClauses: contract.missingClauses,
        })
      : null;

    // Conditional update: only the first concurrent confirm to finish wins.
    // If another request already set fixPaid, this updates 0 rows and we keep
    // the existing fixed text rather than clobbering it.
    await db
      .update(contractsTable)
      .set({ fixedText, fixPaid: true, fixCheckoutSessionId: session.id })
      .where(sql`${contractsTable.id} = ${contract.id} AND ${contractsTable.fixPaid} = false`);
  } catch (err) {
    req.log.error({ err }, "Failed to generate fixed contract");
    res.status(500).json({ error: "Failed to generate the corrected contract" });
    return;
  }

  const updated = await getContractWithRelations(contract.id);
  res.json(updated);
});

// POST /contracts/:id/revenuecat-unlock
// Mobile counterpart to confirm-fix. Instead of a Stripe session, the client
// proves payment by holding an active RevenueCat "premium" entitlement (a
// one-time, account/device-wide unlock). We verify the entitlement server-side
// with RevenueCat before flipping the contract to its unlocked state, so an
// entitled mobile user transparently unlocks every contract they open while the
// web (Stripe) gate is untouched.
router.post("/contracts/:id/revenuecat-unlock", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = RevenuecatUnlockParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = RevenuecatUnlockBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const contract = await getContractWithRelations(params.data.id);
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (contract.status !== "complete") {
    res.status(400).json({ error: "Contract analysis is not complete yet" });
    return;
  }

  // Idempotent: premium already unlocked → return as-is.
  if (contract.fixPaid) {
    res.json(contract);
    return;
  }

  const entitled = await hasActivePremiumEntitlement(body.data.appUserId);
  if (!entitled) {
    res.status(402).json({ error: "No active premium entitlement for this account" });
    return;
  }

  // Only generate an AI-rewritten contract when there are actual issues to fix.
  // A clean contract is still unlocked (for Q&A) but has no fixed text.
  const hasIssues = contract.redFlags.length > 0 || contract.missingClauses.length > 0;
  try {
    const fixedText = hasIssues
      ? await generateFixedContract({
          originalText: contract.rawText ?? "",
          redFlags: contract.redFlags,
          missingClauses: contract.missingClauses,
        })
      : null;

    // Conditional update mirrors confirm-fix: the first writer wins so a
    // concurrent Stripe confirm can't be clobbered.
    await db
      .update(contractsTable)
      .set({ fixedText, fixPaid: true })
      .where(sql`${contractsTable.id} = ${contract.id} AND ${contractsTable.fixPaid} = false`);
  } catch (err) {
    req.log.error({ err }, "Failed to generate fixed contract (RevenueCat unlock)");
    res.status(500).json({ error: "Failed to generate the corrected contract" });
    return;
  }

  const updated = await getContractWithRelations(contract.id);
  res.json(updated);
});

// GET /contracts/:id/fixed-document
router.get("/contracts/:id/fixed-document", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetFixedDocumentParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const contract = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, params.data.id),
  });
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (!contract.fixPaid || !contract.fixedText) {
    res.status(403).json({ error: "This contract has not been fixed" });
    return;
  }

  const safeName = contract.filename.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9-_]/g, "_");
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}-corrected.txt"`);
  res.send(contract.fixedText);
});

// POST /contracts/:id/analyze-checkout
router.post("/contracts/:id/analyze-checkout", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = CreateAnalyzeCheckoutParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const contract = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, params.data.id),
  });
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (contract.status !== "payment_required") {
    res.status(400).json({ error: "This contract does not require payment to analyze" });
    return;
  }

  const priceId = await resolvePriceId(ANALYSIS_PRODUCT_KIND);
  if (!priceId) {
    req.log.error("Large Contract Analysis price not found in Stripe");
    res.status(400).json({ error: "Payment is not configured. Please try again later." });
    return;
  }

  const stripe = await getUncachableStripeClient();
  const base = appBaseUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ price: priceId, quantity: 1 }],
    metadata: { contractId: String(contract.id), kind: ANALYSIS_PRODUCT_KIND },
    success_url: `${base}/contracts/${contract.id}?analyze=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/contracts/${contract.id}?analyze=cancel`,
  });

  if (!session.url) {
    res.status(400).json({ error: "Could not create checkout session" });
    return;
  }

  await db
    .update(contractsTable)
    .set({ analyzeCheckoutSessionId: session.id })
    .where(eq(contractsTable.id, contract.id));

  res.json({ url: session.url, sessionId: session.id });
});

// POST /contracts/:id/confirm-analyze
router.post("/contracts/:id/confirm-analyze", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = ConfirmAnalyzeParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = ConfirmAnalyzeBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const contract = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, params.data.id),
  });
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }

  // Idempotent: already analyzed → return as-is
  if (contract.status === "complete") {
    const result = await getContractWithRelations(contract.id);
    res.json(result);
    return;
  }

  const stripe = await getUncachableStripeClient();
  const session = await stripe.checkout.sessions.retrieve(body.data.sessionId);

  if (session.payment_status !== "paid") {
    res.status(402).json({ error: "Payment has not been completed" });
    return;
  }
  if (session.metadata?.contractId !== String(contract.id)) {
    res.status(402).json({ error: "Payment does not match this contract" });
    return;
  }
  if (session.metadata?.kind !== ANALYSIS_PRODUCT_KIND) {
    res.status(402).json({ error: "Payment does not match this product" });
    return;
  }
  if (contract.analyzeCheckoutSessionId !== session.id) {
    res.status(402).json({ error: "Payment session does not match this contract" });
    return;
  }

  // Claim the contract so only one concurrent confirm runs the analysis.
  const claimed = await db
    .update(contractsTable)
    .set({ status: "processing", analyzeCheckoutSessionId: session.id })
    .where(sql`${contractsTable.id} = ${contract.id} AND ${contractsTable.status} = 'payment_required'`)
    .returning();

  if (claimed.length === 0) {
    // Another request already claimed it; return the current state.
    const result = await getContractWithRelations(contract.id);
    res.json(result);
    return;
  }

  try {
    await runAnalysisAndStore(contract.id, contract.rawText ?? "");
  } catch (err) {
    req.log.error({ err }, "Failed to analyze large contract after payment");
    // Revert so the (already-paid) user can retry the confirmation.
    await db
      .update(contractsTable)
      .set({ status: "payment_required" })
      .where(eq(contractsTable.id, contract.id));
    res.status(500).json({ error: "Failed to analyze the contract" });
    return;
  }

  const updated = await getContractWithRelations(contract.id);
  res.json(updated);
});

// GET /contracts/:id/messages — list the Q&A conversation (premium-gated)
router.get("/contracts/:id/messages", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = ListContractMessagesParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const contract = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, params.data.id),
  });
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (!contract.fixPaid) {
    res.status(403).json({ error: "Unlock premium to use Q&A for this contract" });
    return;
  }

  const messages = await db
    .select()
    .from(contractMessagesTable)
    .where(eq(contractMessagesTable.contractId, contract.id))
    .orderBy(contractMessagesTable.createdAt, contractMessagesTable.id);

  res.json(messages);
});

// POST /contracts/:id/messages — ask an AI question about the contract (premium-gated)
router.post("/contracts/:id/messages", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = AskContractQuestionParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = AskContractQuestionBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const question = body.data.question.trim();
  if (!question) {
    res.status(400).json({ error: "Question cannot be empty" });
    return;
  }

  const contract = await db.query.contractsTable.findFirst({
    where: eq(contractsTable.id, params.data.id),
  });
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (!contract.fixPaid) {
    res.status(403).json({ error: "Unlock premium to use Q&A for this contract" });
    return;
  }
  if (!contract.rawText?.trim()) {
    res.status(400).json({ error: "This contract has no analyzed text to answer questions about" });
    return;
  }

  // Load prior conversation (before inserting the new question) for AI context.
  // Keep Q&A "unlimited" by bounding the history window we send to the model:
  // the full transcript still persists, but only the most recent turns (plus
  // the contract text) are passed as context so requests never outgrow limits.
  const HISTORY_WINDOW = 20;
  const priorMessages = await db
    .select()
    .from(contractMessagesTable)
    .where(eq(contractMessagesTable.contractId, contract.id))
    .orderBy(contractMessagesTable.createdAt, contractMessagesTable.id);

  const history = priorMessages.slice(-HISTORY_WINDOW).map((m) => ({
    role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: m.content,
  }));

  let answer: string;
  try {
    answer = await answerContractQuestion({
      contractText: contract.rawText,
      question,
      history,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to answer contract question");
    res.status(500).json({ error: "Failed to get an answer. Please try again." });
    return;
  }

  // Persist both turns atomically so a partial failure can't orphan a user
  // message without its answer.
  const { userMessage, assistantMessage } = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(contractMessagesTable)
      .values({ contractId: contract.id, role: "user", content: question })
      .returning();
    const [assistant] = await tx
      .insert(contractMessagesTable)
      .values({ contractId: contract.id, role: "assistant", content: answer })
      .returning();
    return { userMessage: user, assistantMessage: assistant };
  });

  res.json({ userMessage, assistantMessage });
});

export default router;
