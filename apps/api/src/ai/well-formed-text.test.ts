import { describe, expect, it } from "vitest";
import { clipText, toWellFormedText } from "./well-formed-text";

describe("well-formed text", () => {
  it("never cuts an emoji in half", () => {
    const text = "Opening 🔥 new countries";
    const cut = text.indexOf("🔥") + 1; // between the two halves
    expect(text.slice(0, cut).charCodeAt(cut - 1)).toBe(0xd83d); // a lone half
    expect(clipText(text, cut)).toBe("Opening ");
    expect(JSON.parse(JSON.stringify(clipText(text, cut)))).toBe("Opening ");
  });

  it("keeps whole emojis and flags, drops stray halves anywhere", () => {
    expect(toWellFormedText("🇬🇧 🔥 ok")).toBe("🇬🇧 🔥 ok");
    expect(toWellFormedText("a\uDC00b\uD83Dc")).toBe("abc");
  });
});
