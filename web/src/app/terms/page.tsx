import { LegalPage } from "@/components/LegalPage";

export const metadata = {
  title: "Terms of use",
  description: "The rules for using this site.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms">
      <h2>What this is</h2>
      <p>
        This site helps you write, download and send invoices. You can use it without an
        account. An account lets you save your work.
      </p>

      <h2>Your invoices are yours</h2>
      <p>
        You own what you enter. You are responsible for it being correct, including
        amounts, tax rates, and whatever the law where you work requires an invoice to
        show. This site does not give tax, legal or accounting advice.
      </p>

      <h2>AI features</h2>
      <p>
        AI can misread a document or a description. Check every figure before you send an
        invoice that AI helped to write.
      </p>

      <h2>Fair use</h2>
      <p>Don&apos;t use this site to:</p>
      <ul>
        <li>send false, misleading or fraudulent invoices;</li>
        <li>send unwanted email;</li>
        <li>pretend to be another person or business;</li>
        <li>disrupt the service or get around its limits.</li>
      </ul>
      <p>We may close an account that does.</p>

      <h2>Your account</h2>
      <p>
        Keep your password private. You can delete your account at any time in{" "}
        <a href="/settings">Settings</a>.
      </p>

      <h2>No guarantee</h2>
      <p>
        The service is provided as it is. We try to keep it running and correct, but we
        can&apos;t promise it will always be available or free of errors. Keep your own
        copies of important invoices.
      </p>

      <h2>Changes</h2>
      <p>
        These terms may change. The current version is always on this page.
      </p>
    </LegalPage>
  );
}
