import { AdminDashboard } from "@/components/AdminDashboard";
import { PageShell } from "@/components/PageShell";

export const metadata = { title: "Admin", robots: { index: false } };

export default function AdminPage() {
  return (
    <PageShell title="Admin">
      <AdminDashboard />
    </PageShell>
  );
}
