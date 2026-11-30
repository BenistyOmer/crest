// The bar's search remembers what was run in it, as lumabar's "Asked lately": the last few texts, newest first, each once. Kept in
// the bar window's own storage on this PC; pure here, so the rules run under the tests.

/** One text run from the search, and whether the AI ran it. */
export interface Recent {
  text: string;
  ai: boolean;
}

export const RECENT_MAX = 5;
export const RECENT_KEY = "crest:search-recent";

/** `run` on top, its older copy gone (the same text whatever its case or spaces), the list cut to RECENT_MAX; a blank text changes nothing. */
export function remember(list: Recent[], run: Recent): Recent[] {
  const text = run.text.trim();
  if (!text) return list;
  const same = (r: Recent) => r.text.trim().toLowerCase() === text.toLowerCase();
  return [{ text, ai: run.ai }, ...list.filter((r) => !same(r))].slice(0, RECENT_MAX);
}

/** The saved list, or none for anything that is not one. */
export function readRecent(raw: string | null): Recent[] {
  try {
    const v: unknown = JSON.parse(raw ?? "");
    if (!Array.isArray(v) || !v.every((r) => typeof r?.text === "string" && typeof r?.ai === "boolean")) return [];
    return (v as Recent[]).slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}
