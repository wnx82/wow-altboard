import type { Database } from "@/db/client";
import { readNotifySettings } from "@/lib/notify/config";
import type { CooldownBoard } from "./board";
import { readWatchedCooldowns, watchedEntries, watchedLabels } from "./watched";

/**
 * Données du panneau des cooldowns suivis (accueil, Comptes) : un bloc par sort suivi, les noms des
 * sorts, et les notifications réellement actives (webhook enregistré et événement coché).
 */
export async function loadWatchedPanel(db: Database, board: CooldownBoard) {
  const [watched, notify] = await Promise.all([readWatchedCooldowns(db), readNotifySettings(db)]);
  const active = (key: "cooldownSoon" | "cooldownReady") => notify.url !== null && notify.events.includes(key);
  return {
    spells: watched.spells,
    entries: watchedEntries(board.rows, board.groups, watched.spells),
    labels: watchedLabels(board.groups),
    notices: { soon: active("cooldownSoon"), ready: active("cooldownReady"), minutes: watched.noticeMinutes },
  };
}
