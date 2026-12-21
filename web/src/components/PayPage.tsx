"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { messageFor } from "@/lib/api";
import { CheckoutBlocked, openExisting } from "@/lib/billing";

export function PayPage() {
  // The name is Paddle's.
  const transaction = useSearchParams().get("_ptxn");
  const [state, setState] = useState<"opening" | "open" | "paid">("opening");
  const [error, setError] = useState<string | null>(
    transaction ? null : "There is nothing to pay here. Open the link from your email again.",
  );
  const opened = useRef(false);

  async function show() {
    if (!transaction) return;
    try {
      await openExisting(transaction, () => setState("paid"));
      setState("open");
    } catch (err) {
      setError(
        err instanceof CheckoutBlocked
          ? "The payment form couldn't load. If you use an ad blocker, allow paddle.com and reload this page."
          : messageFor(err),
      );
    }
  }
  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  });
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void showRef.current();
  }, []);

  return (
    <div className="panel mx-auto max-w-[560px] p-10 text-center text-[14px] text-text-muted">
      {error ? (
        <p role="alert">{error}</p>
      ) : state === "paid" ? (
        <p role="status">Thank you. Your payment went through.</p>
      ) : state === "open" ? (
        <button type="button" onClick={show} className="btn btn-primary">
          Open the payment form
        </button>
      ) : (
        <p>Opening the payment form…</p>
      )}
      <p className="mt-5">
        <Link href="/settings" className="underline underline-offset-2">
          Go to Settings
        </Link>
      </p>
    </div>
  );
}
