import { Aurora } from "@/components/Aurora";
import { ForgotPasswordForm } from "@/components/ForgotPasswordForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Reset your password — AI Invoice Generator" };

export default function ForgotPasswordPage() {
  return (
    <>
      <Aurora />
      <div className="page min-h-screen">
        <SiteHeader />
        <main className="px-5 pb-24 pt-10 sm:pt-16">
          <ForgotPasswordForm />
        </main>
      </div>
    </>
  );
}
