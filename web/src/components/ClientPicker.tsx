"use client";

import { useEffect, useState } from "react";

import { messageFor } from "@/lib/api";
import type { Party } from "@/lib/invoice/types";
import { listClients, saveClient, type Client } from "@/lib/saved";

/** Fill "Bill to" from a saved client, or save what was typed. Pro only. */
export function ClientPicker({
  party,
  clientId,
  onPick,
}: {
  party: Party;
  clientId: string | null;
  onPick: (clientId: string | null, party?: Party) => void;
}) {
  const [clients, setClients] = useState<Client[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listClients()
      .then((found) => !cancelled && setClients(found))
      .catch((err) => !cancelled && setNote(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const picked = clients.find((c) => c.id === clientId);
  const changed = picked
    ? (Object.keys(party) as Array<keyof Party>).some((k) => party[k] !== picked[k])
    : Boolean(party.name.trim());

  async function handleSave() {
    setBusy(true);
    setNote(null);
    try {
      const client = await saveClient(party, picked?.id);
      setClients((all) =>
        [...all.filter((c) => c.id !== client.id), client].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      onPick(client.id);
      setNote("Client saved.");
    } catch (err) {
      setNote(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-2.5">
      <div className="flex gap-2">
        <select
          aria-label="Saved clients"
          className="input min-w-0 flex-1"
          value={picked?.id ?? ""}
          onChange={(e) => {
            const client = clients.find((c) => c.id === e.target.value);
            setNote(null);
            if (!client) return onPick(null);
            const { id, ...details } = client;
            onPick(id, details);
          }}
        >
          <option value="">
            {clients.length ? "Choose a saved client" : "No saved clients yet"}
          </option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {changed && (
          <button
            type="button"
            onClick={handleSave}
            disabled={busy}
            className="dashed-btn shrink-0 px-3 text-[12.5px]"
          >
            {picked ? "Update client" : "Save client"}
          </button>
        )}
      </div>
      {note && (
        <p role="status" className="mt-1.5 text-[12px]" style={{ color: "var(--form-label)" }}>
          {note}
        </p>
      )}
    </div>
  );
}
