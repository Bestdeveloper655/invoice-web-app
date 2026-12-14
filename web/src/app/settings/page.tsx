import { PageShell } from "@/components/PageShell";
import { Settings } from "@/components/Settings";

export const metadata = { title: "Settings", robots: { index: false } };

export default function SettingsPage() {
  return (
    <PageShell title="Settings">
      <Settings />
    </PageShell>
  );
}
