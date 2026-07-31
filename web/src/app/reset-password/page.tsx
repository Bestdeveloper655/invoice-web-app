import { Suspense } from "react";

import { Aurora } from "@/components/Aurora";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Choose a new password — AI Invoice Generator" };

export default function ResetPasswordPage() {
  return (
    <>
      <Aurora />
      <div className="page min-h-screen">
        <SiteHeader />
        <main className="px-5 pb-24 pt-10 sm:pt-16">
          {/* useSearchParams reads the token, so this subtree opts out of
              prerendering. Without the boundary the whole page does. */}
          <Suspense fallback={<div className="h-11" />}>
            <ResetPasswordForm />
          </Suspense>
        </main>
      </div>
    </>
  );
}
