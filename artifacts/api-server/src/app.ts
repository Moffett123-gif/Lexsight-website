import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { WebhookHandlers } from "./lib/webhookHandlers";

const app: Express = express();

// Stripe webhook must be registered BEFORE express.json() so it receives the
// raw Buffer body required for signature verification.
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.headers["stripe-signature"];
    if (!signature) {
      res.status(400).json({ error: "Missing stripe-signature" });
      return;
    }
    try {
      const sig = Array.isArray(signature) ? signature[0] : signature;
      if (!Buffer.isBuffer(req.body)) {
        logger.error("Stripe webhook body is not a Buffer (express.json ran too early)");
        res.status(500).json({ error: "Webhook processing error" });
        return;
      }
      await WebhookHandlers.processWebhook(req.body as Buffer, sig);
      res.status(200).json({ received: true });
    } catch (err) {
      logger.error({ err: String(err) }, "Stripe webhook error");
      res.status(400).json({ error: "Webhook processing error" });
    }
  },
);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

const staticRoot = process.env.STATIC_ROOT?.trim();
if (staticRoot) {
  const resolved = path.resolve(staticRoot);
  if (fs.existsSync(resolved)) {
    app.use(express.static(resolved));
    // Express 5 (path-to-regexp v8) rejects a bare "*" path; a regex catch-all
    // is the version-safe equivalent for the SPA fallback.
    app.get(/.*/, (req, res, next) => {
      if (req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(path.join(resolved, "index.html"), (err) => {
        if (err) next(err);
      });
    });
    logger.info({ staticRoot: resolved }, "Serving frontend static files");
  } else {
    logger.warn({ staticRoot: resolved }, "STATIC_ROOT path missing; API-only mode");
  }
}

export default app;
