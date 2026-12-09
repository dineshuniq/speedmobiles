import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { LoginForm } from "@/components/staff/login-form";
import { getSession } from "@/lib/auth";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export const metadata: Metadata = { title: "Staff sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const denied = sp.denied === "1";
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/dashboard";

  const session = await getSession();
  if (session && !denied && !session.user.banned) redirect(next);

  return (
    <div className="flex min-h-full flex-1 flex-col items-center justify-center bg-canvas px-4 py-16">
      <div className="w-full max-w-[400px]">
        <div className="flex justify-center">
          <Logo height={44} />
        </div>
        <div className="mt-10 rounded-[28px] border border-line/80 bg-surface p-8 shadow-lift">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Staff sign in</h1>
          <p className="mt-1 text-[14px] text-muted">Front desk, technicians, managers and administrators.</p>
          <div className="mt-7">
            <LoginForm next={next} denied={denied} />
          </div>
        </div>
        <p className="mt-6 text-center text-[13px] text-muted">
          Customer?{" "}
          <Link href="/status" className="font-medium text-ink underline-offset-4 hover:underline">
            Check your service status
          </Link>
        </p>
      </div>
    </div>
  );
}
