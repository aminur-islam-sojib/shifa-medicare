import type { NextFunction, Request, Response } from "express";
import { decode } from "next-auth/jwt";

export type UserRole = "patient" | "doctor" | "admin" | "ambulance_provider";

export interface SessionUser {
  id: string;
  email?: string;
  name?: string;
  role: UserRole | string;
  doctorId?: string | null;
  profileCompleted?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

const COOKIE_NAMES = [
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
];

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;

  for (const part of header.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }

  return result;
}

export function extractSessionToken(cookieHeader: string | undefined): string | null {
  const cookies = parseCookies(cookieHeader);

  for (const name of COOKIE_NAMES) {
    if (cookies[name]) {
      return cookies[name];
    }

    // Reassemble NextAuth chunked cookies (e.g. next-auth.session-token.0, .1, ...)
    const chunks: string[] = [];
    for (let i = 0; ; i++) {
      const value = cookies[`${name}.${i}`];
      if (!value) break;
      chunks.push(value);
    }
    if (chunks.length > 0) {
      return chunks.join("");
    }
  }

  return null;
}

export function createAuthMiddleware(secret: string) {
  async function resolveUser(req: Request): Promise<SessionUser | null> {
    const rawToken = extractSessionToken(req.headers.cookie);
    if (!rawToken) return null;

    try {
      const decoded = await decode({ token: rawToken, secret });
      if (!decoded || typeof decoded !== "object" || !decoded.id) {
        return null;
      }

      return {
        id: String(decoded.id),
        email: typeof decoded.email === "string" ? decoded.email : undefined,
        name: typeof decoded.name === "string" ? decoded.name : undefined,
        role: typeof decoded.role === "string" ? decoded.role : "patient",
        doctorId:
          typeof decoded.doctorId === "string" ? decoded.doctorId : null,
        profileCompleted:
          typeof decoded.profileCompleted === "boolean"
            ? decoded.profileCompleted
            : undefined,
      };
    } catch {
      return null;
    }
  }

  async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const user = await resolveUser(req);
    if (!user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    req.user = user;
    next();
  }

  function requireRole(roles: string | string[]) {
    const allowed = Array.isArray(roles) ? roles : [roles];

    return async (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        const user = await resolveUser(req);
        if (!user) {
          res.status(401).json({ error: "Authentication required" });
          return;
        }
        req.user = user;
      }

      if (!allowed.includes(req.user.role)) {
        res.status(403).json({
          error: `Access denied. Required role: ${allowed.join(" or ")}`,
        });
        return;
      }

      next();
    };
  }

  return { resolveUser, requireAuth, requireRole };
}
