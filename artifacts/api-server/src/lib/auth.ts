import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export type AuthUser = {
  id: number;
  email: string;
};

export type AuthenticatedRequest = Request & {
  user?: AuthUser;
};

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    // Dev fallback so local boot works; production must set JWT_SECRET.
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET must be set");
    }
    return "lexsight-dev-jwt-secret";
  }
  return secret;
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign({ sub: user.id, email: user.email }, getJwtSecret(), {
    expiresIn: "30d",
  });
}

export function verifyAuthToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, getJwtSecret()) as {
      sub?: number | string;
      email?: string;
    };
    const id = typeof payload.sub === "string" ? parseInt(payload.sub, 10) : payload.sub;
    if (!id || !payload.email || Number.isNaN(id)) return null;
    return { id, email: payload.email };
  } catch {
    return null;
  }
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const user = verifyAuthToken(header.slice(7));
    if (user) req.user = user;
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const user = verifyAuthToken(header.slice(7));
  if (!user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }
  req.user = user;
  next();
}
