import { Plus } from "lucide-react";

/**
 * Friendly on the surface, careful underneath: every answer sets an expectation
 * that matches the printed job-sheet terms (src/lib/terms.ts).
 */
export const FAQS = [
  {
    q: "How much will my repair cost?",
    a: "You’ll get a clear estimate at the counter before we touch anything. If we open it up and find something else, we call you first — nothing extra happens without your OK.",
  },
  {
    q: "Is there a charge if I decide not to repair?",
    a: "Some faults — no power, water damage, board issues — need detailed diagnosis to pin down. If you choose not to go ahead after that, a small diagnosis charge may apply. We always tell you before we start, never after.",
  },
  {
    q: "How long will it take?",
    a: "Many screen and battery jobs are ready the same day when the part is in stock. Board-level and water-damage repairs take longer. Your expected delivery date is printed on your job sheet, and you can follow progress any time with the QR code.",
  },
  {
    q: "Will I lose my photos and data?",
    a: "Most repairs never touch your data — but no repair shop can promise that, especially with water damage or board faults. Please back up to iCloud or your computer before you come in. Can’t back up? Tell us, and we’ll take extra care.",
  },
  {
    q: "Why do you ask for my passcode?",
    a: "So we can test everything properly — Face ID, cameras, calls, charging — before and after the repair. It’s stored encrypted, only your technician sees it, and it’s erased 5 days after you collect. Rather not share it? That’s fine — we’ll test what we can and note it on your job sheet.",
  },
  {
    q: "What does the warranty cover?",
    a: "Up to 6 months on the part we replaced and the work we did — the exact period is printed on your job sheet. It doesn’t cover new drops, liquid damage, or a device opened elsewhere after us. Something not right? Bring your job sheet and we’ll sort it out.",
  },
  {
    q: "What parts do you use?",
    a: "We tell you exactly which part we’re fitting and what it costs before we begin. Where there’s a choice of part grades, you choose — and the price on your estimate is the price you pay.",
  },
  {
    q: "My phone got wet. Can you save it?",
    a: "Often, yes — and the sooner, the better. Switch it off, don’t charge it, and skip the rice. Water damage can be unpredictable: a phone may work after cleaning and develop new faults later, so these repairs are done at owner’s risk with limited warranty. We’ll be upfront about the odds.",
  },
  {
    q: "My iPhone is still under Apple warranty. Should I come to you?",
    a: "Check with Apple first. Speed Mobiles is an independent repair service, and a repair by any independent shop may affect your Apple warranty or AppleCare coverage. Out of warranty — or just want it fixed today? We’re here.",
  },
  {
    q: "I can’t collect it right away. Is that okay?",
    a: "Of course — just let us know and we’ll keep it safe. Devices left more than 30 days after we tell you it’s ready attract a small storage fee, and after 90 days we may have to dispose of them. So please don’t forget us!",
  },
  {
    q: "Can someone else collect my device?",
    a: "Yes, if they bring your job sheet. Without it, we hand over only to the registered mobile number holder with valid ID — it’s how we keep your device safe.",
  },
  {
    q: "How do I check on my repair?",
    a: "Scan the QR code on your job sheet, or tap “Know your Service status” at the top of this page and enter your job sheet number with the last 4 digits of your mobile.",
  },
];

export function Faq() {
  return (
    <div className="divide-y divide-line rounded-3xl border border-line/80 bg-surface">
      {FAQS.map(({ q, a }) => (
        <details key={q} className="group px-6 sm:px-7 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[15.5px] font-medium tracking-[-0.01em] outline-none focus-visible:underline">
            {q}
            <Plus className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-45" />
          </summary>
          <p className="-mt-1 max-w-2xl pb-6 text-[14.5px] leading-relaxed text-muted">{a}</p>
        </details>
      ))}
    </div>
  );
}

/** schema.org FAQPage for search results. */
export function faqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}
