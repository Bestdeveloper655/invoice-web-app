import { AuthForm } from "@/components/AuthForm";
import { Aurora } from "@/components/Aurora";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Sign in — AI Invoice Generator" };

export default function LoginPage() {
  return (
    <>
      <Aurora />
      <div className="page min-h-screen">
        <SiteHeader />
        <main className="px-5 pb-24 pt-10 sm:pt-16">
          <AuthForm mode="login" />
        </main>
      </div>
    </>
  );
}
