import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="px-5 pb-24 pt-10 sm:pt-16">
        <AuthForm mode="signup" />
      </main>
    </div>
  );
}
