import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { readTokens } from "@/db/schema";
import { sha256Hex } from "@/lib/hash";

// Jeton de lecture (Claude, n8n) : lecture seule des routes /api/read. Préfixe et table distincts de
// ceux des jetons d'agent : un jeton d'agent ne lit rien, un jeton de lecture ne synchronise rien.
// 256 bits aléatoires ; seul son SHA-256 est stocké, le jeton en clair n'est affiché qu'à sa création.

export const READ_TOKEN_PATTERN = /^wabr_[A-Za-z0-9_-]{43}$/;

export function generateReadToken(): string {
  return `wabr_${randomBytes(32).toString("base64url")}`;
}

/** Extrait un jeton de lecture d'un en-tête Authorization, ou null s'il est absent ou mal formé. */
export function parseReadBearer(header: string | null): string | null {
  const match = /^Bearer ([^\s]+)$/.exec(header ?? "");
  return match && READ_TOKEN_PATTERN.test(match[1]) ? match[1] : null;
}

export async function createReadToken(db: Database, label: string): Promise<{ id: number; token: string }> {
  const token = generateReadToken();
  const [row] = await db
    .insert(readTokens)
    .values({ tokenHash: sha256Hex(token), label: label.trim().slice(0, 120) })
    .returning({ id: readTokens.id });
  return { id: row.id, token };
}

/** Identifiant du jeton actif correspondant, ou null (inconnu ou révoqué). Date son dernier usage. */
export async function authenticateReadToken(db: Database, token: string, now: Date): Promise<number | null> {
  const [row] = await db
    .update(readTokens)
    .set({ lastUsedAt: now })
    .where(and(eq(readTokens.tokenHash, sha256Hex(token)), isNull(readTokens.revokedAt)))
    .returning({ id: readTokens.id });
  return row?.id ?? null;
}

export async function revokeReadToken(db: Database, id: number, now: Date): Promise<boolean> {
  const revoked = await db
    .update(readTokens)
    .set({ revokedAt: now })
    .where(and(eq(readTokens.id, id), isNull(readTokens.revokedAt)))
    .returning({ id: readTokens.id });
  return revoked.length > 0;
}

export type ReadTokenItem = { id: number; label: string; createdAt: Date; lastUsedAt: Date | null; revokedAt: Date | null };

export async function listReadTokens(db: Database): Promise<ReadTokenItem[]> {
  return db
    .select({ id: readTokens.id, label: readTokens.label, createdAt: readTokens.createdAt, lastUsedAt: readTokens.lastUsedAt, revokedAt: readTokens.revokedAt })
    .from(readTokens)
    .orderBy(desc(readTokens.createdAt), desc(readTokens.id));
}
