import { Router, type IRouter } from "express";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { SignupBody, LoginBody } from "@workspace/api-zod";
import {
  requireAuth,
  signAuthToken,
  type AuthenticatedRequest,
} from "../lib/auth";

const router: IRouter = Router();

function publicUser(row: { id: number; email: string; createdAt: Date }) {
  return {
    id: row.id,
    email: row.email,
    createdAt: row.createdAt.toISOString(),
  };
}

// POST /auth/signup
router.post("/auth/signup", async (req, res): Promise<void> => {
  const parsed = SignupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email or password (min 8 characters)" });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = await db.query.usersTable.findFirst({
    where: eq(usersTable.email, email),
  });
  if (existing) {
    res.status(409).json({ error: "An account with this email already exists" });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const [created] = await db
    .insert(usersTable)
    .values({ email, passwordHash })
    .returning();

  if (!created) {
    res.status(500).json({ error: "Failed to create account" });
    return;
  }

  const user = publicUser(created);
  const token = signAuthToken({ id: user.id, email: user.email });
  res.status(201).json({ token, user });
});

// POST /auth/login
router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email or password" });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const row = await db.query.usersTable.findFirst({
    where: eq(usersTable.email, email),
  });
  if (!row) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const ok = await bcrypt.compare(parsed.data.password, row.passwordHash);
  if (!ok) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const user = publicUser(row);
  const token = signAuthToken({ id: user.id, email: user.email });
  res.json({ token, user });
});

// GET /auth/me
router.get("/auth/me", requireAuth, async (req: AuthenticatedRequest, res): Promise<void> => {
  const userId = req.user!.id;
  const row = await db.query.usersTable.findFirst({
    where: eq(usersTable.id, userId),
  });
  if (!row) {
    res.status(401).json({ error: "User not found" });
    return;
  }
  res.json(publicUser(row));
});

export default router;
