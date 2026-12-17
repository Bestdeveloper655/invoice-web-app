import { request } from "./api";

export type Interval = "month" | "year";

export type Provider = "stripe" | "paddle";

export type Plans = {
  /** Who takes the payment. Null when Pro isn't for sale. */
  provider: Provider | null;
  /** Null when Pro isn't for sale. */
  prices: Record<
    Interval,
    {
      amount_minor: number;
      currency: string;
      tax: "none" | "included" | "may_be_added";
    }
  > | null;
  limits: {
    free_history: number;
    free_ai: number;
    /** "Improve" and reminder drafts a month, apart from the readings. */
    free_assist: number;
    pro_ai: number;
    free_emails: number;
    pro_emails: number;
    team_members: number;
  };
};

export type BillingStatus = {
  state: "none" | "granted" | "active" | "ending" | "past_due";
  interval: Interval | null;
  date: string | null;
  for_sale: boolean;
};

type Setup = { client_token: string; sandbox: boolean };

export const fetchPlans = (): Promise<Plans> => request("/billing/plans");
export const fetchBilling = (): Promise<BillingStatus> => request("/billing");
export const cancelPlan = (): Promise<BillingStatus> => request("/billing/cancel", "POST");
export const keepPlan = (): Promise<BillingStatus> => request("/billing/keep", "POST");
/** The link is signed in and temporary: use it at once and don't keep it. */
export const portalLink = (): Promise<{ url: string }> =>
  request("/billing/portal", "POST");

type PaddleEvent = { name?: string };
type Paddle = {
  Environment: { set: (environment: "sandbox" | "production") => void };
  Initialize: (options: {
    token: string;
    eventCallback: (event: PaddleEvent) => void;
  }) => void;
  Checkout: {
    open: (options: {
      transactionId: string;
      settings?: { displayMode: "overlay"; theme: "light" | "dark" };
    }) => void;
  };
};
declare global {
  interface Window {
    Paddle?: Paddle;
  }
}

const SCRIPT = "https://cdn.paddle.com/paddle/v2/paddle.js";
let ready: Promise<Paddle> | null = null;
/** Paddle takes one callback for the life of the page, so it calls this. */
let onEvent: (event: PaddleEvent) => void = () => {};

/**
 * Load Paddle's checkout, once, when someone wants to pay. It comes from Paddle
 * because the card form is theirs: card numbers never touch this site.
 */
function loadPaddle(setup: Setup): Promise<Paddle> {
  ready ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("blocked"));
    };
    document.head.appendChild(script);
  })
    .then(() => {
      const paddle = window.Paddle;
      if (!paddle) throw new Error("missing");
      if (setup.sandbox) paddle.Environment.set("sandbox");
      paddle.Initialize({
        token: setup.client_token,
        eventCallback: (event) => onEvent(event),
      });
      return paddle;
    })
    .catch((err) => {
      ready = null; // Let the next click try again.
      throw err;
    });
  return ready;
}

/**
 * Start paying.
 *
 * Stripe has its own page, which comes back to /pricing?paid=1 afterwards.
 * Paddle opens over this one, and `onPaid` runs once payment goes through.
 */
export async function openCheckout(interval: Interval, onPaid: () => void): Promise<void> {
  const { url, paddle } = await request<{
    url: string | null;
    paddle: (Setup & { transaction_id: string }) | null;
  }>("/billing/checkout", "POST", { interval });
  if (paddle) await openTransaction(paddle.transaction_id, paddle, onPaid);
  else if (url) window.location.assign(url);
}

/** Open a purchase that already exists, such as one from Paddle's emails. */
export async function openExisting(
  transactionId: string,
  onPaid: () => void,
): Promise<void> {
  await openTransaction(transactionId, await request<Setup>("/billing/setup"), onPaid);
}

export class CheckoutBlocked extends Error {}

async function openTransaction(transactionId: string, setup: Setup, onPaid: () => void) {
  let paddle: Paddle;
  try {
    paddle = await loadPaddle(setup);
  } catch {
    throw new CheckoutBlocked();
  }
  onEvent = (event) => {
    if (event.name === "checkout.completed") onPaid();
  };
  paddle.Checkout.open({
    transactionId,
    settings: {
      displayMode: "overlay",
      theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    },
  });
}
