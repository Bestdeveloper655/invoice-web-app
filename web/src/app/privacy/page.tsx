import { LegalPage } from "@/components/LegalPage";
import { AD_CLIENT } from "@/lib/ads";
import { ANALYTICS_DOMAIN } from "@/lib/analytics";

export const metadata = {
  title: "Privacy policy",
  description: "What this site stores, why, who else handles it, and how to remove it.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy">
      <h2>Without an account</h2>
      <p>
        Your draft invoice is kept in your own browser. When you download a PDF, the
        invoice is sent to our server to make the file and is not stored there
        afterwards.
      </p>

      <h2>With an account</h2>
      <p>We store:</p>
      <ul>
        <li>your email address, name, and a scrambled (hashed) form of your password;</li>
        <li>the business details, logo, invoices and clients you save;</li>
        <li>
          a record of each AI request and each invoice you email, so that limits can be
          applied;
        </li>
        <li>who is on your team, if you invite people.</li>
      </ul>
      <p>
        If you sign in with Google, we receive your name and email address from Google. We
        never see your Google password.
      </p>

      <h2>Payments</h2>
      <p>
        If you buy Pro, Stripe or Paddle takes the payment, whichever is named at checkout,
        and handles your card and billing details under its own privacy policy (
        <a href="https://stripe.com/privacy">Stripe</a>,{" "}
        <a href="https://www.paddle.com/legal/privacy">Paddle</a>). We give it your email
        address and never see your card number. It tells us that you have paid, and until
        when. If you delete your account we keep that record of the sale, without your name
        or email.
      </p>

      <h2>Teams</h2>
      <p>
        If you join someone&apos;s team, what you create there belongs to their account and
        stays with it if you leave. People you invite to your team can see your invoices and
        clients.
      </p>

      <h2>AI features</h2>
      <p>
        When you use an AI feature, the text or file you provide is sent to Anthropic,
        which runs the AI model, so that it can read it. We do not keep the files you
        upload. Don&apos;t upload anything you aren&apos;t allowed to share.
      </p>

      <h2>Shared invoices</h2>
      <p>
        Each saved invoice has a private link. Anyone you give it to can view that
        invoice. Deleting the invoice stops the link working.
      </p>

      <h2>Counting use</h2>
      <p>
        We count how often things like sign-ups and downloads happen, and which account did
        them. We don&apos;t record what was in the document.
      </p>
      {ANALYTICS_DOMAIN && (
        <p>
          We also count page visits with Plausible, which uses no cookies and does not
          identify visitors.
        </p>
      )}
      {process.env.NEXT_PUBLIC_SENTRY_DSN && (
        <p>
          If a page breaks, an error report goes to Sentry so that we can fix it. It does
          not include your invoices or your email address.
        </p>
      )}

      <h2>Security records</h2>
      <p>
        To stop password guessing and abuse we briefly record the network address and email
        used to sign in, sign up, or request a password reset.
      </p>

      <h2>Cookies</h2>
      <p>
        We set one cookie to keep you signed in. Your browser also stores your draft and
        your light or dark theme choice. The site can&apos;t work properly without these.
      </p>
      {AD_CLIENT && (
        <p>
          Free pages show ads from Google. Google and its partners may use cookies to
          choose and measure them. Ads are only personalized if you allow it, and you can
          change your answer from “Cookie settings” at the bottom of any page. See{" "}
          <a href="https://policies.google.com/technologies/partner-sites">
            how Google uses this information
          </a>
          .
        </p>
      )}

      <h2>Who else handles your data</h2>
      <p>
        We use other companies to run the site: hosting and database providers, Resend to
        send email, and Anthropic for AI features. They handle data only to provide those
        services. We do not sell your data.
      </p>
      <p>
        If you use Speak, your browser&apos;s own speech service turns your voice into
        text: Google&apos;s in Chrome and Edge, Apple&apos;s in Safari. We receive only
        the text, never the recording.
      </p>

      <h2>Your choices</h2>
      <p>
        In <a href="/settings">Settings</a> you can correct your details, download
        everything we hold about you, or delete your account. Deleting it removes your
        details, invoices and clients straight away. Backups may hold a copy for a limited
        time after that.
      </p>
    </LegalPage>
  );
}
