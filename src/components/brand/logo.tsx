import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Speed Mobiles logo (1580×706 source). Height drives size. */
export function Logo({ href = "/", className, height = 34 }: { href?: string | null; className?: string; height?: number }) {
  const img = (
    <Image
      src="/brand/speed-logo-alt.png"
      alt="Speed Mobiles"
      width={Math.round((height * 1580) / 706)}
      height={height}
      priority
      className={cn("select-none", className)}
    />
  );
  return href ? (
    <Link href={href} className="inline-flex shrink-0 items-center rounded-md outline-none focus-visible:ring-4 focus-visible:ring-ink/10">
      {img}
    </Link>
  ) : (
    img
  );
}
