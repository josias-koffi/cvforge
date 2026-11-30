/**
 * Half of an emoji: a UTF-16 surrogate without its pair. `JSON.stringify`
 * escapes it as "\ud83d", which Anthropic, OpenAI and Azure all reject as an
 * invalid JSON body — production lost four CV generations on 2026-11-30 to an
 * offer cut by `.slice(0, 2000)` in the middle of a 🔥.
 */
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Drops unpaired surrogates, so the text always serialises to valid JSON. */
export function toWellFormedText(text: string): string {
  return text.replace(LONE_SURROGATE, "");
}

/** `text.slice(0, max)` that never leaves half an emoji at the cut. */
export function clipText(text: string, max: number): string {
  return toWellFormedText(text.slice(0, max));
}
