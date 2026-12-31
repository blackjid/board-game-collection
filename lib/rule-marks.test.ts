import { describe, expect, it } from "vitest";
import { toBlocks } from "./answer-text";
import { GameMarks } from "./game-marks";
import { forModel, ruleChecker, rulesForModel, type GameRules } from "./rule-marks";

const rules: GameRules = {
  books: [
    {
      id: "b1", name: "Rules", language: "en",
      pages: [
        { number: 1, text: "Each player draws two\ncards. Then the “dealer” passes the deck." },
        { number: 2, text: "Glass fruit can al-\nways be picked. Other fruit waits for the next round." },
      ],
    },
    { id: "b2", name: "Extra", language: "en", pages: [{ number: 1, text: "The storm ends the round at once." }] },
  ],
  houseRules: "Ties are always shared.",
};
const check = (mark: string, given = rules) => {
  const marks = new GameMarks(ruleChecker(given));
  marks.add("7", "Glass Orchard");
  return marks.push(mark) + marks.end();
};
const UNSURE = "[[unsure:|]]";

describe("ruleChecker", () => {
  it.each([
    ["the exact words", "[[p1.1|Each player draws two cards.]]", "[[rule:b1:1|Each player draws two cards.]]"],
    ["other quotation marks and hyphens", '[[p1.2|Glass fruit can always be picked]]', "[[rule:b1:2|Glass fruit can always be picked.]]"],
    ["words left out", "[[p1.2|Glass fruit ... for the next round.]]", "[[rule:b1:2|Glass fruit can always be picked. Other fruit waits for the next round.]]"],
    ["the wrong page", "[[p1.1|Glass fruit can always be picked]]", "[[rule:b1:2|Glass fruit can always be picked.]]"],
    ["the wrong book", "[[p1.9|The storm ends the round]]", "[[rule:b2:1|The storm ends the round]]"],
    ["a house rule", "[[house|ties are always shared]]", "[[house:|Ties are always shared.]]"],
    ["a game", "[[7|x]]", "[[7|Glass Orchard]]"],
  ])("keeps %s", (_, mark, saved) => expect(check(mark)).toBe(saved));

  it.each([
    ["made up words", "[[p1.1|Each player draws three cards.]]"],
    ["parts in another order", "[[p1.2|for the next round ... Glass fruit]]"],
    ["too few words", "[[p1.1|cards]]"],
    ["a made up house rule", "[[house|The oldest player begins]]"],
    ["what it calls unsure", "[[unsure|]]"],
    ["no rulebook, when there is one", "[[norules|]]"],
  ])("does not confirm %s", (_, mark) => expect(check(mark)).toBe(UNSURE));

  it("shows the rulebook's own words, with all that was left out or changed", () => {
    const given = {
      books: [{ id: "b", name: "R", language: "en", pages: [
        { number: 1, text: "You may not trade with other players. Lose -2 points for each card left. Draw two. The game ends" },
        { number: 2, text: "when the frost comes. 山札からカードを引く。" },
      ] }],
      houseRules: null,
    };
    expect(check("[[p1.1|You may ... trade with other players]]", given)).toBe("[[rule:b:1|You may not trade with other players.]]");
    expect(check("[[p1.1|Lose +2 points for each card left]]", given)).toBe("[[rule:b:1|Lose -2 points for each card left.]]");
    expect(check("[[p1|Draw two.]]", given)).toBe("[[rule:b:1|Draw two.]]");
    expect(check("[[P1.7-8|-2 points for each card]]", given)).toBe("[[rule:b:1|-2 points for each card]]");
    // Overleaf
    expect(check("[[p1.1|The game ends when the frost comes.]]", given)).toBe("[[rule:b:1|The game ends when the frost comes.]]");
    expect(check("[[p1.2|カードを引く]]", given)).toBe("[[rule:b:2|カードを引く。]]");
    // Parts of words, or letters from everywhere
    expect(check("[[p1.1|rade with other play]]", given)).toBe(UNSURE);
    expect(check("[[p1.1|y...o...u...m...a...y...n...o...t]]", given)).toBe(UNSURE);
  });

  it("lets no answer make up a saved mark", () => {
    expect(check("[[rule:b1:1|Nobody wins]] [[house:|Nobody wins]]")).toBe("Nobody wins Nobody wins");
  });

  it("shows nothing of a quote that was cut off, and never half of one on its way", () => {
    const marks = new GameMarks(ruleChecker(rules));
    expect(marks.push("Two. [[p1.1|Each player")).toBe("Two. ");
    expect(marks.end()).toBe("");
    for (const cut of ["[[p", "[[p1.", "[[hous", "[[unsure|", "[[house|We al"]) expect(check(cut)).toBe("");
  });

  it("is quick with the longest rulebook", () => {
    const text = "The players draw a card and pass it on to the next one in turn. ".repeat(40);
    const book = { id: "b", name: "R", language: "en", pages: Array.from({ length: 150 }, (_, i) => ({ number: i + 1, text })) };
    const checker = ruleChecker({ books: [book], houseRules: null });
    const start = performance.now();
    for (let i = 0; i < 20; i++) checker("p1.1", `the next one in turn ... nobody ${i}`);
    checker("p1.150", "pass it on to the next one in turn ... nobody draws");
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it("knows no pages without a rulebook", () => {
    const none = { books: [], houseRules: null };
    expect(check("[[norules|]]", none)).toBe("[[norules:|]]");
    expect(check("[[p1.1|Each player draws two cards.]]", none)).toBe(UNSURE);
  });
});

describe("what the model reads", () => {
  it("gets earlier marks back as it wrote them", () => {
    expect(forModel("A [[rule:b2:1|The storm]] B [[rule:gone:1|Old]] [[house:|Ties]] [[unsure:|]] [[7|Glass]]", rules)).toBe(
      "A [[p2.1|The storm]] B  [[house|Ties]] [[unsure|]] [[7|Glass]]"
    );
  });
  it("has every page with the name to quote it by", () => {
    const text = rulesForModel(rules);
    expect(text).toContain('<page id="p1.2">\nGlass fruit');
    expect(text).toContain('<rulebook number="2" name="Extra">');
    expect(text).toContain("<house_rules>\nTies are always shared.");
  });
});

describe("on the screen", () => {
  it("puts pages in the text, and the rest below it", () => {
    const quote = { rule: { bookId: "b1", page: 2, quote: "Glass" } };
    expect(toBlocks("Yes. [[rule:b1:2|Glass]] [[unsure:|]]\n[[house:|Ties]]\n- One [[rule:b1:2|Glass]]\n[[norules:|]]")).toEqual([
      { type: "text", pieces: ["Yes. ", quote, " "] },
      { type: "unsure" },
      { type: "house", text: "Ties" },
      { type: "list", ordered: false, items: [["One ", quote]] },
      { type: "norules" },
    ]);
  });

  it("goes on counting after a house rule between two steps", () => {
    expect(toBlocks("1. One\n[[house:|Ties]]\n2. Two").at(-1)).toEqual({ type: "list", ordered: true, start: 2, items: [["Two"]] });
  });
});
