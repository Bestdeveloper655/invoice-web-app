import { Suspense } from "react";

import { PageShell } from "@/components/PageShell";
import { PayPage } from "@/components/PayPage";

export const metadata = { title: "Payment", robots: { index: false } };

/** Paddle's "default payment link". Its emails, such as the one sent when a card
 *  is declined, bring people here with the purchase in the address. */
export default function Pay() {
  return (
    <PageShell title="Payment">
      <Suspense>
        <PayPage />
      </Suspense>
    </PageShell>
  );
}
