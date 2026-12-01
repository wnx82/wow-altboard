import { getDatabase } from "@/db/client";
import { getSession } from "@/lib/auth/session";
import { handleProfessionsRead } from "@/lib/professions/read-api";
import { RateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rateLimiter = new RateLimiter();

// Lecture des métiers en JSON (Claude, n8n) : voir lib/professions/read-api.ts. Le proxy ne couvre
// pas /api : jeton ou session sont vérifiés là.
export async function GET(request: Request): Promise<Response> {
  return handleProfessionsRead(request, {
    db: getDatabase(),
    rateLimiter,
    getSession,
    now: new Date(),
    trustedIpHeader: process.env.WOW_TRUSTED_IP_HEADER || undefined,
  });
}
