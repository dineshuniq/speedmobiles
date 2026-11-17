import {
  PUBLIC_STATUS_LABEL,
  STAGE_LABEL,
  STAGE_TO_PUBLIC,
  type PublicStatus,
  type TicketStage,
} from "@/lib/job-sheet";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "info" | "warn" | "ok" | "done" | "muted" | "bad";

const tones: Record<Tone, string> = {
  neutral: "bg-black/[0.05] text-ink-2",
  info: "bg-info-soft text-info",
  warn: "bg-warn-soft text-warn",
  ok: "bg-ok-soft text-ok",
  done: "bg-ink text-white",
  muted: "bg-black/[0.04] text-muted",
  bad: "bg-bad-soft text-bad",
};

const publicTone: Record<PublicStatus, Tone> = {
  received: "neutral",
  in_process: "info",
  awaiting_approval: "warn",
  done: "ok",
  delivered: "done",
  returned: "muted",
  cancelled: "muted",
};

const stageTone: Record<TicketStage, Tone> = {
  received: "neutral",
  diagnosing: "info",
  awaiting_approval: "warn",
  awaiting_parts: "warn",
  in_repair: "info",
  quality_check: "info",
  done: "ok",
  delivered: "done",
  returned: "muted",
  cancelled: "muted",
};

export function Pill({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StagePill({ stage, className }: { stage: TicketStage; className?: string }) {
  return (
    <Pill tone={stageTone[stage]} className={className}>
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {STAGE_LABEL[stage]}
    </Pill>
  );
}

export function PublicStatusPill({ stage, className }: { stage: TicketStage; className?: string }) {
  const s = STAGE_TO_PUBLIC[stage];
  return (
    <Pill tone={publicTone[s]} className={className}>
      {PUBLIC_STATUS_LABEL[s]}
    </Pill>
  );
}
