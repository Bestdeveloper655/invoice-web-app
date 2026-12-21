"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Notice } from "@/components/Notice";
import { PartyFields } from "@/components/SenderFields";
import { SignedIn } from "@/components/SignedIn";
import { messageFor } from "@/lib/api";
import type { Party } from "@/lib/invoice/types";
import { deleteClient, listClients, saveClient, type Client } from "@/lib/saved";

const BLANK: Party = { name: "", address: "", email: "", phone: "", tax_number: "" };

export function Clients() {
  return (
    <SignedIn prompt="Saved clients need an account.">
      {(user) =>
        user.plan === "pro" ? (
          <ClientList />
        ) : (
          <p className="panel mx-auto max-w-[560px] p-10 text-center text-[14px] text-text-muted">
            Saving clients is part of{" "}
            <Link href="/pricing" className="underline underline-offset-2">
              Pro
            </Link>
            . On a free account you can duplicate a past
            invoice to reuse its details.
          </p>
        )
      }
    </SignedIn>
  );
}

function ClientList() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [editing, setEditing] = useState<{ id?: string; party: Party } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listClients()
      .then((found) => !cancelled && setClients(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setClients(await listClients());
      setEditing(null);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      {error && <Notice tone="error">{error}</Notice>}

      {editing ? (
        <form
          className="form-card p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => saveClient(editing.party, editing.id));
          }}
        >
          <PartyFields
            label={editing.id ? "Edit client" : "New client"}
            hint="Client or company name"
            idPrefix="client-form"
            party={editing.party}
            onChange={(patch) =>
              setEditing((e) => e && { ...e, party: { ...e.party, ...patch } })
            }
          />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !editing.party.name.trim()}
            >
              {busy ? "Saving…" : "Save client"}
            </button>
          </div>
        </form>
      ) : (
        <div className="text-right">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditing({ party: BLANK })}
          >
            New client
          </button>
        </div>
      )}

      {clients === null ? (
        !error && <p className="text-center text-[14px] text-text-muted">Loading…</p>
      ) : clients.length === 0 ? (
        <p className="panel p-8 text-center text-[14px] text-text-muted">
          No clients yet. Add one here, or save one from the “Bill to” box on an invoice.
        </p>
      ) : (
        <ul className="panel divide-y divide-border">
          {clients.map(({ id, ...party }) => (
            <li key={id} className="flex items-center gap-4 p-4 text-[13.5px]">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{party.name}</div>
                <div className="truncate text-text-muted">
                  {[party.email, party.phone].filter(Boolean).join(" · ")}
                </div>
              </div>
              <button
                type="button"
                className="row-btn"
                disabled={busy}
                aria-label={`Edit ${party.name}`}
                onClick={() => setEditing({ id, party })}
              >
                Edit
              </button>
              <button
                type="button"
                className="row-btn"
                disabled={busy}
                aria-label={`Delete ${party.name}`}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete ${party.name}? Invoices you already made for them are kept.`,
                    )
                  ) {
                    void run(() => deleteClient(id));
                  }
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
