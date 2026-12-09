"use client";

import { Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DevicePicker } from "@/components/desk/device-picker";
import { linkItemToDevice } from "@/server/actions/inventory";

/** "File under a device" for a part that isn't linked to the device catalogue yet. */
export function LinkDevice({ itemId, hint }: { itemId: string; hint?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-2 hover:text-ink">
        <Link2 className="size-3.5" /> Link to device
      </button>
    );
  return (
    <div className="w-full">
      <DevicePicker
        name="linkDevice"
        autoFocus
        initialQuery={hint?.split(",")[0]?.trim() ?? ""}
        value={{ id: null, brand: "", deviceType: "", model: "" }}
        onChange={(d) =>
          d.id &&
          start(async () => {
            const r = await linkItemToDevice(itemId, d.id!);
            setMsg(r.message);
            if (r.ok) router.refresh();
          })
        }
      />
      <div className="mt-1 flex items-center gap-3 text-[12px]">
        {pending ? <span className="text-muted">Saving…</span> : msg && <span className="text-muted">{msg}</span>}
        <button type="button" onClick={() => setOpen(false)} className="text-muted hover:text-ink">Cancel</button>
      </div>
    </div>
  );
}
