import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="px-5 pb-24 pt-10 sm:pt-16">
        <AuthForm mode="login" />
      </main>
    </div>
  );
}
