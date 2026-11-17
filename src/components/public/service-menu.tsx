import { Laptop, Phone, Smartphone, Tablet, Watch } from "lucide-react";

/** Full service menu — mirrors the client's own service list, one column per device. */
const MENU = [
  {
    icon: Smartphone,
    device: "iPhone",
    items: [
      "Screen replacement — every model & type",
      "Battery replacement — every model",
      "Water damage repair",
      "Charging port repair",
      "Camera & sensor repair",
      "Speaker & microphone fix",
      "Software & iOS troubleshooting",
      "Back glass replacement",
      "Diagnostic & performance check",
    ],
  },
  {
    icon: Tablet,
    device: "iPad",
    items: [
      "Screen & digitizer replacement",
      "Battery replacement",
      "Water damage repair",
      "Charging & power issues",
      "Camera repair",
      "Speaker & audio fix",
      "Software & iPadOS updates",
      "Home / volume button repair",
      "Diagnostic & performance check",
    ],
  },
  {
    icon: Watch,
    device: "Apple Watch",
    items: [
      "Screen replacement",
      "Battery replacement",
      "Water damage repair",
      "Strap & band replacement",
      "Sensor & button repair",
      "Charging & connectivity issues",
      "Software troubleshooting",
      "Diagnostic & performance check",
    ],
  },
  {
    icon: Laptop,
    device: "MacBook",
    items: [
      "Screen / Retina display repair",
      "Battery replacement",
      "Keyboard & trackpad repair",
      "Water damage / liquid spill repair",
      "Charging port & power issues",
      "Logic board & component repair",
      "macOS troubleshooting & updates",
      "Storage / SSD upgrades",
      "Diagnostic & performance check",
    ],
  },
];

export function ServiceMenu({ callHref }: { callHref?: string }) {
  return (
    <>
      <div className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-line/80 bg-line/80 sm:grid-cols-2 lg:grid-cols-4">
        {MENU.map(({ icon: Icon, device, items }) => (
          <div key={device} className="flex flex-col bg-surface p-7">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-canvas">
                <Icon className="size-[18px] text-ink-2" strokeWidth={1.7} />
              </span>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em]">{device}</h3>
            </div>
            <ul className="mt-6 flex flex-col gap-2.5 text-[14px] text-ink-2">
              {items.map((it) => (
                <li key={it} className="flex gap-2.5">
                  <span className="mt-[8px] size-1 shrink-0 rounded-full bg-accent" />
                  {it}
                </li>
              ))}
            </ul>
            <a
              href={callHref ?? "#branches"}
              className="mt-auto pt-6 text-[13px] font-medium text-ink underline-offset-4 hover:underline"
            >
              Problem not listed? Talk to us →
            </a>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line/80 bg-canvas/50 px-7 py-5">
        <p className="flex items-center gap-3 text-[14px] text-ink-2">
          <Smartphone className="size-[18px] shrink-0 text-ink-2" strokeWidth={1.7} />
          <span>
            <span className="font-semibold text-ink">Android phones too</span> — Samsung, OnePlus, Xiaomi, Vivo, Oppo, Realme and
            more: screens, batteries, charging and board-level repairs.
          </span>
        </p>
        {callHref && (
          <a href={callHref} className="inline-flex items-center gap-2 text-[13px] font-medium text-ink hover:underline">
            <Phone className="size-3.5" /> Ask about your model
          </a>
        )}
      </div>
    </>
  );
}
