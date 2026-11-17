/**
 * Default job-sheet Terms & Conditions — generic repair-shop boilerplate.
 * A branch can override this in Admin → Branches (one condition per line).
 */
export const DEFAULT_TERMS = [
  "The estimate is approximate. Final charges may change after diagnosis; we will contact you for approval before carrying out any additional work.",
  "Please back up your data before handing over the device. We are not responsible for loss of data, software or settings during diagnosis or repair.",
  "Devices with liquid damage, prior tampering, bent or cracked boards may develop further faults during or after repair. Such devices are repaired at the owner's risk.",
  "Warranty applies only to the replaced part / repaired fault mentioned on this job sheet, for the stated period. It does not cover physical damage, liquid damage, tampering or software issues.",
  "Devices not collected within 30 days of being marked ready will attract a storage fee. Devices not collected within 90 days may be disposed of to recover costs.",
  "The device will be delivered only on presentation of this job sheet, or to the registered mobile number holder with valid ID.",
  "Replaced parts are not returned unless requested at the time of handing over the device.",
  "A diagnosis charge may apply if the estimate is declined or the device cannot be repaired.",
  "Device passwords are used only for testing, are stored securely, and are erased 5 days after delivery.",
];

export function termsFor(branchTerms: string | null | undefined): string[] {
  const custom = branchTerms
    ?.split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim())
    .filter(Boolean);
  return custom?.length ? custom : DEFAULT_TERMS;
}
