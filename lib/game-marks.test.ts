import { describe, expect, it } from "vitest";
import { GameMarks, splitMarks } from "./game-marks";

function check(text: string, size: number) {
  const marks = new GameMarks();
  marks.add("7", "The Glass Aviary");
  marks.add("8", "Odd [2nd] | edition");
  let shown = "";
  for (let i = 0; i < text.length; i += size) shown += marks.push(text.slice(i, i + size));
  return shown + marks.end();
}

describe("GameMarks", () => {
  it.each([
    ["Play [[7|glass thing]]!", "Play [[7|The Glass Aviary]]!"],
    ["Play [[8|x]].", "Play [[8|Odd 2nd edition]]."],
    ["Play [[99|Made Up]].", "Play Made Up."],
    ["[[7]] and [[99]]", "[[7|The Glass Aviary]] and 99"],
    ["A list [1] and a[0]", "A list [1] and a[0]"],
    ["Cut [[7|The Gl", "Cut The Gl"],
    ["Cut [[7", "Cut "],
    ["Ends with [", "Ends with ["],
    ["a [[ b and more", "a  b and more"],
    ["[[[[999]]|Fake]]", "999|Fake]]"],
    ["[[a[]][999|Fake]]", "a[999|Fake]]"],
    [`[[${"a".repeat(400)}`, "a".repeat(400)],
  ])("%j becomes %j, however it arrives", (text, expected) => {
    for (const size of [1, 2, 3, 7, 1000]) expect(check(text, size)).toBe(expected);
  });

  it("trusts the games of an earlier answer", () => {
    const marks = new GameMarks();
    marks.addFrom("Try [[7|The Glass Aviary]].");
    expect(marks.push("[[7|it]] again")).toBe("[[7|The Glass Aviary]] again");
  });
});

it("splitMarks gives words and games", () => {
  expect(splitMarks("Try [[7|The Glass Aviary]] or [[8|Odd]]")).toEqual([
    "Try ",
    { id: "7", name: "The Glass Aviary" },
    " or ",
    { id: "8", name: "Odd" },
  ]);
  expect(splitMarks("Nothing")).toEqual(["Nothing"]);
});
