import { AD_CLIENT } from "@/lib/ads";

export const dynamic = "force-static";

/** Tells ad buyers that Google may sell space here. AdSense asks for it. */
export function GET() {
  if (!AD_CLIENT) return new Response("Not found", { status: 404 });
  return new Response(
    `google.com, ${AD_CLIENT.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`,
    { headers: { "content-type": "text/plain; charset=utf-8" } },
  );
}
