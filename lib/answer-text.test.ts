import { describe, expect, it } from "vitest";
import { toBlocks } from "./answer-text";

const catan = { id: "13", name: "Catan" };

describe("toBlocks", () => {
  it("shows games with a line each as cards, with why they are there", () => {
    expect(toBlocks("Two fit.\n\n- [[13|Catan]]: quick, like [[7|Azul]].\n- **[[7|Azul]]** – calm\n- [[13|Catan]]\n\nEnjoy!")).toEqual([
      { type: "text", pieces: ["Two fit."] },
      {
        type: "games",
        items: [
          { ...catan, why: ["Quick, like ", { id: "7", name: "Azul" }, "."] },
          { id: "7", name: "Azul", why: ["Calm"] },
          { ...catan, why: [] },
        ],
      },
      { type: "text", pieces: ["Enjoy!"] },
    ]);
  });

  it("keeps other lists and games within a sentence as they are", () => {
    expect(toBlocks("1. Ask Mia\n2) Play [[13|Catan]]\n* Or not")).toEqual([
      { type: "list", ordered: true, items: [["Ask Mia"], ["Play ", catan]] },
      { type: "list", ordered: false, items: [["Or not"]] },
    ]);
    expect(toBlocks("[[13|Catan]] is lent.\nMia has it.")).toEqual([
      { type: "text", pieces: [catan, " is lent.", "\n", "Mia has it."] },
    ]);
  });

  it("does not show marks of a markup, nor makes links of any", () => {
    expect(toBlocks("## So\n**Yes**, and [this](https://example.com) **half")).toEqual([
      { type: "text", pieces: ["So", "\n", { strong: "Yes" }, ", and [this](https://example.com) half"] },
    ]);
  });

  it("does not take a number or a dash for a list", () => {
    expect(toBlocks("2026 was good\n-5 points\n3.5 stars").map(({ type }) => type)).toEqual(["text"]);
  });

  it("never changes what it showed while the answer comes in", () => {
    const text = "Two fit.\n- [[13|Catan]]: quick\n- [[7|Azul]]: calm\n1. One\n";
    const kinds = new Set<string>();
    for (const cut of [9, 11, 24, 26, 32, 33, 35, 47, 55, 57, 60]) {
      kinds.add(toBlocks(text.slice(0, cut)).map(({ type }) => type).join());
    }
    expect([...kinds].every((kind) => "text,games,list".startsWith(kind))).toBe(true);
    expect(toBlocks("- ")).toEqual([]);
  });
});
