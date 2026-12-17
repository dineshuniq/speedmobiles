import type { Metadata } from "next";
import { connection } from "next/server";
import { Logo } from "@/components/brand/logo";
import { InviteForm } from "@/components/staff/invite-form";
import { inviteIsOpen } from "@/server/services/admin-invite";

// Checks the one-time link on every load, so this segment renders per request.
export const instant = false;
export const metadata: Metadata = { title: "Create your account", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Opening the page never spends the link (chat apps open it for previews); only submitting the form does. */
export default async function WelcomePage({ params }: PageProps<"/welcome/[token]">) {
  await connection();
  const { token } = await params;
  const open = await inviteIsOpen(token);
  return (
    <div className="flex min-h-full flex-1 flex-col items-center justify-center bg-canvas px-4 py-16">
      <div className="w-full max-w-[400px]">
        <div className="flex justify-center">
          <Logo height={44} />
        </div>
        <div className="mt-10 rounded-[28px] border border-line/80 bg-surface p-8 shadow-lift">
          {open ? (
            <InviteForm token={token} />
          ) : (
            <>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em]">This link no longer works</h1>
              <p className="mt-2 text-[14px] text-muted">It has been used already, or it has expired. Ask for a new one.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
