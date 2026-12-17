"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { AdSlot } from "@/components/AdSlot";
import { AiPanel } from "@/components/AiPanel";
import { Aurora } from "@/components/Aurora";
import { useAuth } from "@/components/AuthProvider";
import { ClientPicker } from "@/components/ClientPicker";
import { Hero } from "@/components/Hero";
import { InvoiceDocument } from "@/components/InvoiceDocument";
import { InvoiceForm } from "@/components/InvoiceForm";
import { Notice } from "@/components/Notice";
import { SavedBar } from "@/components/SavedBar";
import { SheetControls } from "@/components/SheetControls";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { rewriteDescription } from "@/lib/ai";
import { count } from "@/lib/analytics";
import { ApiError, messageFor } from "@/lib/api";
import { DEFAULT_STYLE } from "@/lib/invoice/style";
import { computeTotals } from "@/lib/invoice/totals";
import { downloadDraft, downloadSaved, fetchInvoice } from "@/lib/saved";
import { useAiStatus } from "@/lib/useAiStatus";
import { hasContent, useInvoice } from "@/lib/useInvoice";

type Message = { tone: "error" | "info"; body: ReactNode };

export function Editor() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const { user, loading: authLoading, isPro } = useAuth();
  const editor = useInvoice(user, authLoading);
  const { doc, open, reset } = editor;
  const ai = useAiStatus(user?.id ?? null);

  const [preview, setPreview] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const workspaceRef = useRef<HTMLElement>(null);

  const invoice = doc?.invoice;
  const totals = useMemo(() => (invoice ? computeTotals(invoice) : null), [invoice]);
  const style = isPro && doc ? doc.style : DEFAULT_STYLE;

  const showWorkspace = useCallback(
    () => workspaceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    [],
  );

  const mayDiscard = () =>
    !doc?.dirty ||
    !invoice ||
    !hasContent(invoice) ||
    window.confirm("This invoice has unsaved changes. Discard them?");

  /** Save to the account. Returns null, with the reason on screen, on failure. */
  async function save() {
    if (!doc) return null;
    if (doc.saved && !doc.dirty) return doc.saved;
    setSaving(true);
    try {
      return await editor.save();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        editor.detach();
        setMessage({
          tone: "error",
          body: "This invoice is no longer in your history. Save again to keep it as a new one.",
        });
      } else {
        setMessage({ tone: "error", body: messageFor(err) });
      }
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload() {
    if (!doc) return;
    setDownloading(true);
    setMessage(null);
    try {
      // Signed in, a download is also a save. If saving fails the download
      // still goes ahead, with the reason left on screen.
      const saved = user && hasContent(doc.invoice) ? await save() : null;
      if (saved) await downloadSaved(saved.id, doc.invoice.number);
      else await downloadDraft(doc);
      count("PDF download", window.location.origin);
      if (!user) setMessage({ tone: "info", body: <SignUpPrompt /> });
    } catch (err) {
      setMessage({ tone: "error", body: messageFor(err) });
    } finally {
      setDownloading(false);
    }
  }

  // Links from other pages say what to do in the address: open an invoice,
  // start a new one, or (after signing up) keep the one already here. Each is
  // acted on once and then cleared, so a refresh doesn't repeat it.
  const handled = useRef<string | null>(null);
  const act = async () => {
    const params = new URLSearchParams(query);
    const id = params.get("invoice");
    router.replace("/", { scroll: false });

    if (params.has("welcome")) {
      if (user && doc && !doc.saved && hasContent(doc.invoice) && (await save())) {
        setMessage({ tone: "info", body: "Welcome. Your invoice is saved to your account." });
      }
      showWorkspace();
    } else if (params.has("new")) {
      if (mayDiscard()) reset();
      showWorkspace();
    } else if (id) {
      showWorkspace();
      if (!user) {
        setMessage({ tone: "error", body: "Sign in to open that invoice." });
      } else if (mayDiscard()) {
        try {
          open(await fetchInvoice(id));
        } catch (err) {
          setMessage({ tone: "error", body: messageFor(err) });
        }
      }
    }
  };
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
  });
  const ready = !authLoading && doc !== null;
  useEffect(() => {
    if (!query) {
      handled.current = null;
      return;
    }
    if (!ready || handled.current === query) return;
    handled.current = query;
    void actRef.current();
  }, [query, ready]);

  async function improve(text: string): Promise<string> {
    try {
      const result = await rewriteDescription(text);
      ai.setRemaining(result.quota_remaining, "helper");
      return result.text;
    } catch (err) {
      setMessage({ tone: "error", body: messageFor(err) });
      void ai.refresh();
      throw err;
    }
  }

  return (
    <>
      <Suspense>
        <AddressReader onChange={setQuery} />
      </Suspense>
      <Aurora />

      <div className="page min-h-screen">
        <SiteHeader />

        <Hero
          onPreview={() => {
            setPreview(true);
            showWorkspace();
          }}
          onDownload={handleDownload}
          downloading={downloading}
          disabled={!doc}
        />

        <section
          id="invoice"
          ref={workspaceRef}
          className="scroll-mt-4 px-4 pb-24 sm:px-6"
        >
          {!doc || !invoice || !totals ? (
            <p className="py-20 text-center text-sm text-text-muted">Loading…</p>
          ) : (
            <div className="mx-auto max-w-[1500px] space-y-5">
              {message && (
                <Notice tone={message.tone} className="text-center">
                  {message.body}
                </Notice>
              )}

              <SheetControls
                style={doc.style}
                canStyle={isPro}
                onStyle={(next) => editor.patch(() => ({ style: next }))}
                pageSize={doc.pageSize}
                onPageSize={(pageSize) => editor.patch(() => ({ pageSize }))}
                onNew={() => {
                  if (!mayDiscard()) return;
                  reset();
                  setMessage(null);
                }}
                onPreview={() => setPreview((v) => !v)}
                onDownload={handleDownload}
                onSave={
                  user
                    ? () => {
                        setMessage(null);
                        void save();
                      }
                    : undefined
                }
                canSave={!saving && (doc.dirty || !doc.saved) && hasContent(invoice)}
                saveLabel={
                  saving ? "Saving…" : doc.saved ? (doc.dirty ? "Save changes" : "Saved") : "Save"
                }
                preview={preview}
                downloading={downloading}
              />

              {user && doc.saved && (
                <SavedBar
                  key={doc.saved.id}
                  saved={doc.saved}
                  invoice={invoice}
                  isPro={isPro}
                  ai={ai.status}
                  onAiRemaining={(left) => ai.setRemaining(left, "helper")}
                  onConverted={open}
                  onSaved={editor.setStatus}
                  saveFirst={save}
                />
              )}

              {/* Two panels above `xl`: form left, live preview right. Below
                  that there is not enough width for both, so the Preview button
                  swaps between them instead. */}
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,760px)] xl:items-start">
                <div
                  className={[preview ? "hidden xl:block" : "", "min-w-0 space-y-5"].join(" ")}
                >
                  <AiPanel
                    status={ai.status}
                    onRemaining={ai.setRemaining}
                    onRefresh={ai.refresh}
                    onExtracted={(r) => editor.applyExtracted(r.invoice, r.days_to_pay)}
                  />

                  <InvoiceForm
                    invoice={invoice}
                    totals={totals}
                    localState={editor.localState}
                    billToExtra={
                      isPro && (
                        <ClientPicker
                          party={invoice.client}
                          clientId={doc.clientId}
                          onPick={(clientId, party) =>
                            editor.patch((d) => ({
                              clientId,
                              invoice: party ? { ...d.invoice, client: party } : d.invoice,
                            }))
                          }
                        />
                      )
                    }
                    onImprove={
                      ai.status?.configured && ai.status.assist_remaining > 0
                        ? improve
                        : undefined
                    }
                    typeLocked={doc.saved !== null}
                    onUpdate={editor.update}
                    onType={editor.setType}
                    onCurrency={editor.setCurrency}
                    onUpdateItem={editor.updateItem}
                    onAddItem={editor.addItem}
                    onRemoveItem={editor.removeItem}
                    onMoveItem={editor.moveItem}
                  />
                </div>

                <div
                  className={[
                    preview ? "" : "hidden xl:block",
                    "min-w-0 xl:sticky xl:top-6",
                  ].join(" ")}
                >
                  <div
                    className="overflow-hidden rounded-[18px]"
                    style={{ boxShadow: "var(--shadow-card)" }}
                  >
                    <InvoiceDocument
                      invoice={invoice}
                      totals={totals}
                      style={style}
                      branded={!isPro}
                    />
                  </div>
                  <p className="no-print mt-3 text-center text-xs text-text-faint">
                    This is how your PDF will look.
                  </p>
                </div>
              </div>

              <AdSlot placement="editor" />
            </div>
          )}
        </section>

        <SiteFooter />
      </div>
    </>
  );
}

/**
 * Reports what follows the ? in the address.
 *
 * On its own because reading it makes everything up to the nearest Suspense
 * wait for the browser. Around the whole editor, that sent the home page out
 * blank: slow to appear, and empty to a search engine.
 */
function AddressReader({ onChange }: { onChange: (query: string) => void }) {
  const query = useSearchParams().toString();
  useEffect(() => onChange(query), [query, onChange]);
  return null;
}

function SignUpPrompt() {
  return (
    <>
      Your PDF is downloading.{" "}
      <Link href="/signup" className="font-semibold underline underline-offset-2">
        Sign up free to save this invoice
      </Link>{" "}
      and come back to it later.
    </>
  );
}
