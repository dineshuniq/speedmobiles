import { Plus } from "lucide-react";

/**
 * Friendly on the surface, careful underneath: every answer sets an expectation
 * that matches the printed job-sheet terms (src/lib/terms.ts).
 */
export const FAQS = [
  {
    q: "How much will my repair cost?",
    a: "We'll check your phone at the counter and tell you the price before we start. If we open it up and find another problem, we'll call you first. Nothing extra gets done unless you say yes.",
  },
  {
    q: "Is there a charge if I decide not to repair?",
    a: "Some problems, like no power, water damage or board faults, take time to track down. If you decide not to go ahead after we've done that work, there may be a small diagnosis charge. You'll know about it before we start, not after.",
  },
  {
    q: "How long will it take?",
    a: "Screen and battery jobs are often ready the same day if we have the part in stock. Water damage and board repairs need more time. We write the expected date on your job sheet, and you can scan its QR code anytime to see how it's going.",
  },
  {
    q: "Will I lose my photos and data?",
    a: "Most repairs don't touch your data at all. Still, nobody can fully guarantee it, especially with water damage or board problems. So please back up to iCloud or your computer before you come in. If you can't, just tell us and we'll be extra careful.",
  },
  {
    q: "Why do you ask for my passcode?",
    a: "So we can properly test your phone before and after the repair: Face ID, cameras, calls and charging. Only your technician can see it, it's stored encrypted, and we delete it 5 days after you collect your phone. If you'd rather not share it, that's okay. We'll test what we can and note it on your job sheet.",
  },
  {
    q: "What does the warranty cover?",
    a: "Up to 6 months on the part we replaced and the work we did. Your exact warranty period is printed on your job sheet. It doesn't cover new drops, water damage, or a phone someone else has opened after us. If something isn't right, bring your job sheet and we'll take a look.",
  },
  {
    q: "What parts do you use?",
    a: "Before we start, we'll tell you which part we're fitting and how much it costs. If there's more than one option, you choose.",
  },
  {
    q: "My phone got wet. Can you save it?",
    a: "Often, yes. Bring it in as soon as you can. Switch it off and don't try to charge it. (And skip the rice, it doesn't really help.) Water damage is unpredictable though. A phone can work fine after cleaning and still develop problems later, so these repairs are at your own risk and come with limited warranty. We'll be honest with you about the chances.",
  },
  {
    q: "My iPhone is still under Apple warranty. Should I come to you?",
    a: "Check with Apple first. We're an independent repair shop, and a repair done outside Apple may affect your Apple warranty or AppleCare. If it's out of warranty, or you just need it fixed quickly, come see us.",
  },
  {
    q: "I can't collect it right away. Is that okay?",
    a: "No problem, just let us know and we'll keep it safe. If a device stays with us more than 30 days after it's ready, there's a small storage charge. After 90 days we may have to dispose of it, so please don't forget about it!",
  },
  {
    q: "Can someone else collect my device?",
    a: "Yes, if they bring your job sheet. Without it, we can only hand the device to the person whose mobile number is on the job sheet, and they'll need to show ID. It's just to keep your phone safe.",
  },
  {
    q: "How do I check on my repair?",
    a: "Scan the QR code on your job sheet. Or tap \"Know your Service status\" at the top of this page and enter your job sheet number and the last 4 digits of your mobile number.",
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
