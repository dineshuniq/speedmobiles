/**
 * Problems and device condition are entered as separate blocks ("Screen cracked",
 * "Back glass scratched") and stored one per line in the existing text columns.
 */
export const splitIssues = (text: string | null | undefined) =>
  (text ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

/** One line for lists, labels and notifications: "Screen cracked · Battery drains fast". */
export const inlineIssues = (text: string | null | undefined) => splitIssues(text).join(" · ");
