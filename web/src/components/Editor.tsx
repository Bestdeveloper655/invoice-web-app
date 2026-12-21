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
import { useAuth } from "@/components/AuthProvider";
import { ClientPicker } from "@/components/ClientPicker";
import { Icon } from "@/components/Icon";
import { InvoiceDocument } from "@/components/InvoiceDocument";
import { InvoiceForm } from "@/components/InvoiceForm";
import { Notice } from "@/components/Notice";
import { SavedBar } from "@/components/SavedBar";
import { SheetSettings } from "@/components/SheetSettings";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { rewriteDescription } from "@/lib/ai";
import { count } from "@/lib/analytics";
import { ApiError, messageFor } from "@/lib/api";
import { DEFAULT_STYLE } from "@/lib/invoice/style";
import { computeTotals } from "@/lib/invoice/totals";
import type { DocumentType } from "@/lib/invoice/types";
import { downloadDraft, downloadSaved, fetchInvoice } from "@/lib/saved";
import { useAiStatus } from "@/lib/useAiStatus";
import { hasContent, useInvoice } from "@/lib/useInvoice";

type Message = { tone: "error" | "info"; body: ReactNode };

export function Editor({
  startType,
  title,
  lead,
  children,
}: {
  /** The kind of document this page is for. Any kind, if left out. */
  startType?: DocumentType;
  title: string;
  lead: string;
  /** Below the sheet. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const { user, loading: authLoading, isPro, config } = useAuth();
  const editor = useInvoice(user, authLoading);
  const { doc, open, reset, setType } = editor;
  const ai = useAiStatus(user?.id ?? null);

  const [preview, setPreview] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  /** Goes up each time Save & send is pressed, to open the email form afresh. */
  const [sends, setSends] = useState(0);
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

  const startAgain = () => {
    if (!mayDiscard()) return;
    reset();
    if (startType) setType(startType);
    setPreview(false);
    setSends(0);
    setMessage(null);
  };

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

  async function handleSaveAndSend() {
    if (!user) {
      router.push("/signup");
      return;
    }
    setMessage(null);
    if (!(await save())) return;
    setSends((n) => n + 1);
    showWorkspace();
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

  // Once, on arriving at a page for one kind of document. A draft keeps what has
  // been typed; a document already on the account is left as it is there.
  const typed = useRef(false);
  useEffect(() => {
    if (!ready || typed.current) return;
    typed.current = true;
    if (!startType || !doc || doc.invoice.type === startType) return;
    if (doc.saved) {
      if (doc.dirty) return;
      reset();
    }
    setType(startType);
  }, [ready, startType, doc, reset, setType]);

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

  const send = (
    <button
      type="button"
      onClick={handleSaveAndSend}
      disabled={saving || !invoice || !hasContent(invoice)}
      className="btn btn-primary h-11 w-full text-[15px]"
    >
      {saving ? "Saving…" : user && !config.email ? "Save & share" : "Save & send"}
    </button>
  );
  const download = (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      className="btn btn-ghost h-11 w-full text-[15px]"
    >
      <Icon name="download" />
      {downloading ? "Generating…" : "Download PDF"}
    </button>
  );

  return (
    <>
      <Suspense>
        <AddressReader onChange={setQuery} />
      </Suspense>

      <div className="min-h-screen">
        <SiteHeader />
        <div className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-[1368px] flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-6 sm:px-6 sm:py-8">
            <div>
              <h1 className="hero-title text-[30px] sm:text-[40px]">{title}</h1>
              <p className="mt-1.5 text-[16px] text-text-muted sm:text-[18px]">{lead}</p>
            </div>
            <button
              type="button"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((v) => !v)}
              className="btn btn-primary h-12 px-6 text-[16px]"
            >
              <Icon name="sparkle" />
              Create with AI
            </button>
          </div>
        </div>

        <section id="invoice" ref={workspaceRef} className="scroll-mt-4 px-4 pb-12 pt-7 sm:px-6 sm:pt-9">
          {!doc || !invoice || !totals ? (
            // As tall as what replaces it, so the page below doesn't jump.
            <p className="mx-auto min-h-[1000px] max-w-[1320px] py-20 text-center text-sm text-text-muted">
              Loading…
            </p>
          ) : (
            <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-7 xl:grid-cols-[minmax(0,1fr)_15rem]">
              <div className="min-w-0 space-y-4">
                {message && <Notice tone={message.tone}>{message.body}</Notice>}

                {user && doc.saved && (
                  <SavedBar
                    key={`${doc.saved.id}:${sends}`}
                    startWithEmail={sends > 0}
                    saved={doc.saved}
                    invoice={invoice}
                    isPro={isPro}
                    ai={ai.status}
                    onAiRemaining={(left) => ai.setRemaining(left, "helper")}
                    onConverted={(made) => {
                      setSends(0);
                      open(made);
                    }}
                    onSaved={editor.setStatus}
                    saveFirst={save}
                  />
                )}

                {aiOpen && (
                  <div className="relative">
                    <AiPanel
                      status={ai.status}
                      onRemaining={ai.setRemaining}
                      onRefresh={ai.refresh}
                      onExtracted={(r) => editor.applyExtracted(r.invoice, r.days_to_pay)}
                    />
                    <button
                      type="button"
                      onClick={() => setAiOpen(false)}
                      aria-label="Close AI"
                      className="row-btn absolute right-3 top-3"
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                )}

                {preview ? (
                  <div className="paper overflow-hidden">
                    <InvoiceDocument
                      invoice={invoice}
                      totals={totals}
                      style={style}
                      branded={!isPro}
                    />
                  </div>
                ) : (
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
                    onUpdate={editor.update}
                    onUpdateItem={editor.updateItem}
                    onAddItem={editor.addItem}
                    onRemoveItem={editor.removeItem}
                    onMoveItem={editor.moveItem}
                  />
                )}

                {/* In reach while filling in the sheet on a smaller screen. It stays
                    with the sheet, so it never covers an ad. */}
                <div className="sticky bottom-0 z-10 -mx-4 flex gap-2.5 border-t border-border bg-surface px-4 py-3 sm:-mx-6 sm:px-6 xl:hidden">
                  {download}
                  {send}
                </div>
              </div>

              <aside aria-label="Actions and settings" className="space-y-6">
                <div className="space-y-2.5">
                  <div className="hidden space-y-2.5 xl:block">
                    {send}
                    {download}
                  </div>
                  <div className="flex justify-center gap-x-5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreview((v) => !v)}
                      className="text-btn"
                    >
                      {preview ? "Edit" : "Preview"}
                    </button>
                    {user && (
                      <button
                        type="button"
                        onClick={() => {
                          setMessage(null);
                          void save();
                        }}
                        disabled={saving || (!doc.dirty && doc.saved !== null) || !hasContent(invoice)}
                        className="text-btn"
                      >
                        {doc.saved ? (doc.dirty ? "Save changes" : "Saved") : "Save"}
                      </button>
                    )}
                    <button type="button" onClick={startAgain} className="text-btn">
                      New
                    </button>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <SheetSettings
                    invoice={invoice}
                    typeLocked={doc.saved !== null}
                    onType={setType}
                    onCurrency={editor.setCurrency}
                    onLanguage={(language) => editor.update({ language })}
                    pageSize={doc.pageSize}
                    onPageSize={(pageSize) => editor.patch(() => ({ pageSize }))}
                    style={doc.style}
                    canStyle={isPro}
                    onStyle={(next) => editor.patch(() => ({ style: next }))}
                  />
                </div>

                <AdSlot placement="side" className="border-t border-border pt-4" />
              </aside>

            </div>
          )}
        </section>

        {children}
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
