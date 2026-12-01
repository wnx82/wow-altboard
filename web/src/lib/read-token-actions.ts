"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import type { TokenState } from "@/lib/dashboard/actions";
import { createReadToken, revokeReadToken } from "@/lib/read-tokens";

// Jetons de lecture (page Paramètres). Chaque action vérifie la session elle-même : une Server Action
// est un point d'entrée HTTP à part entière.

const id = z.coerce.number().int().positive();
const label = z.string().trim().min(1).max(60).regex(/^[^\u0000]*$/);

/** Crée un jeton de lecture. Il n'est renvoyé qu'ici, une seule fois : seule son empreinte est stockée. */
export async function createReadTokenAction(_previous: TokenState, formData: FormData): Promise<TokenState> {
  await requireSession();
  const parsed = label.safeParse(formData.get("label") ?? "");
  if (!parsed.success) return { error: "Indiquez un libellé (60 caractères maximum), par exemple n8n ou Claude." };
  const { id: tokenId, token } = await createReadToken(getDatabase(), parsed.data);
  console.log(JSON.stringify({ event: "read_token.created", tokenId }));
  revalidatePath("/settings");
  return { token, label: parsed.data };
}

export async function revokeReadTokenAction(formData: FormData): Promise<void> {
  await requireSession();
  const parsed = id.safeParse(formData.get("id"));
  if (!parsed.success) return;
  if (await revokeReadToken(getDatabase(), parsed.data, new Date())) console.log(JSON.stringify({ event: "read_token.revoked", tokenId: parsed.data }));
  revalidatePath("/settings");
}
