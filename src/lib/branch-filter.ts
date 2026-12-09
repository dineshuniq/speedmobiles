/**
 * Branch filter shared by every branch-scoped page: ?branch=<id>,<id>…
 * Only branches the viewer may see survive; none (or all) left = no filter.
 */
export function chosenBranches(raw: string | string[] | undefined, allowed: { id: string }[]): string[] | null {
  const ids = (Array.isArray(raw) ? raw.join(",") : (raw ?? "")).split(",").map((s) => s.trim()).filter(Boolean);
  const ok = [...new Set(ids)].filter((id) => allowed.some((b) => b.id === id));
  return ok.length && ok.length < allowed.length ? ok : null;
}

/** The query scope to use: the chosen branches, else everything the viewer may see (null = all). */
export const branchScope = (chosen: string[] | null, actorScope: string[] | null) => chosen ?? actorScope;
