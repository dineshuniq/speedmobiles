import type { Metadata } from "next";
import { QrCode } from "lucide-react";
import { StatusLookupForm } from "@/components/public/status-lookup-form";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export const metadata: Metadata = {
  title: "Know your Service status",
  robots: { index: false },
};

export default async function StatusLookupPage({ searchParams }: PageProps<"/status">) {
  const sp = await searchParams;
  const no = typeof sp.no === "string" ? sp.no.replace(/-(\d+)$/, "/$1") : "";
  const invalid = sp.invalid === "1";

  return (
    <div className="mx-auto flex max-w-xl flex-col px-4 py-16 sm:px-6 md:py-24">
      <span className="grid size-12 place-items-center rounded-2xl border border-line bg-surface shadow-soft">
        <QrCode className="size-5 text-ink-2" />
      </span>
      <h1 className="mt-7 text-[34px] font-semibold leading-tight tracking-[-0.03em]">Know your Service status</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-muted">
        Enter the job sheet number from your receipt and the last 4 digits of the mobile number you registered with.
      </p>
      <div className="mt-10 rounded-[28px] border border-line/80 bg-surface p-7 shadow-lift sm:p-8">
        <StatusLookupForm
          defaultNo={no}
          notice={invalid ? "That status link is incomplete or has expired. Please enter your details below." : undefined}
        />
      </div>
    </div>
  );
}
