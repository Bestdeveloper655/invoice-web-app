import { Suspense } from "react";

import { JoinTeam } from "@/components/JoinTeam";
import { PageShell } from "@/components/PageShell";

export const metadata = {
  title: "Join a team",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function JoinPage() {
  return (
    <PageShell title="Join a team">
      <Suspense>
        <JoinTeam />
      </Suspense>
    </PageShell>
  );
}
