"use client";

import { useActionState } from "react";
import { updateShoppingQuantityAction } from "@/lib/shopping/actions";
import { MAX_QUANTITY } from "@/lib/shopping/limits";

/** Quantité d'un objet de la liste d'achats, modifiable sur place. */
export function QuantityForm({ id, quantity, label }: { id: number; quantity: number; label: string }) {
  const [state, action, pending] = useActionState(updateShoppingQuantityAction, {});
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <span className="flex items-center gap-1.5">
        <input
          className="field w-24 text-right tabular-nums"
          type="number"
          name="quantity"
          min={1}
          max={MAX_QUANTITY}
          step={1}
          defaultValue={quantity}
          aria-label={`Quantité : ${label}`}
          key={quantity}
        />
        <button className="button px-2.5 py-1 text-sm" type="submit" disabled={pending} aria-label={`Enregistrer la quantité : ${label}`}>
          {pending ? "…" : "OK"}
        </button>
      </span>
      {state.error && (
        <span className="text-xs text-danger" role="status">
          {state.error}
        </span>
      )}
    </form>
  );
}
