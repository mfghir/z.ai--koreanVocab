/** Shared search normalization — used by the cards-page search and the AI-page word lookup. */

/** Case-insensitive, tone-insensitive (pinyin diacritics stripped) and
 *  Persian/Arabic letter variants unified (ي→ی, ك→ک). */
export function normText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics: nǐ → ni, á → a, ü → u
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .trim();
}

/** normText + separators removed — lets a plain "nihao" query match "nǐ hǎo". */
export function compactText(s: string): string {
  return normText(s).replace(/[\s'’‐-]+/g, "");
}

/** Loose substring match: direct, or space-free so pinyin typed without tones/spaces hits. */
export function matchesQuery(field: string | undefined | null, q: string, qCompact: string): boolean {
  if (!field) return false;
  if (normText(field).includes(q)) return true;
  if (!qCompact) return false;
  return compactText(field).includes(qCompact);
}
