import { test } from "node:test";
import assert from "node:assert/strict";
import { fromSegments, insertIntoSegments, joinImages, parseImageText, splitImages, toSegments } from "./image-text";

const img = (n: string) => `![${n}](https://res.cloudinary.com/demo/image/upload/v1/iflow/org/attachments/${n}.png)`;
const A = img("a");
const B = img("b");

test("only Cloudinary images count as images", () => {
  assert.equal(splitImages("![x](https://evil.example/x.png)").images.length, 0);
  assert.equal(splitImages(`see ${A}`).images[0]!.alt, "a");
  assert.deepEqual(parseImageText("plain"), [{ kind: "text", text: "plain" }]);
});

test("message text never contains the image's address, and typing round-trips exactly", () => {
  const { images } = splitImages(`${A}\n${B}`);
  assert.equal(images.length, 2);
  for (const text of ["", "hi", "hi ", "hi\n", "\n", "a\n\nb\n\n", "  "]) {
    const back = splitImages(joinImages(text, images));
    assert.equal(back.text, text, JSON.stringify(text));
    assert.deepEqual(back.images, images);
  }
  assert.equal(joinImages("hi", []), "hi");
  assert.equal(splitImages(`one\n${A}\ntwo`).text, "one\ntwo");
});

test("longer fields keep images between paragraphs", () => {
  const s = toSegments(`step 1\n${A}\nstep 2\n${B}`);
  assert.deepEqual(s.texts, ["step 1", "step 2", ""]);
  assert.deepEqual(s.groups.map((g) => g.length), [1, 1]);
  assert.deepEqual(toSegments("plain\n"), { texts: ["plain\n"], groups: [] });
  assert.deepEqual(toSegments(`${A}\n${B}`).groups.map((g) => g.length), [2]);
  const images = [toSegments(A).groups[0]!, toSegments(B).groups[0]!];
  for (const texts of [["a", "b", "c"], ["", "b", ""], ["a\n", "\n", "c\n"], ["\n", " x ", "\n"]]) {
    assert.deepEqual(toSegments(fromSegments({ texts, groups: images })).texts, texts, JSON.stringify(texts));
  }
  for (const v of [`x\n${A}\ny`, A, `${A}\n${B}\nz`, `x\n${A}\ny\n${B}`]) assert.equal(fromSegments(toSegments(v)), v);
});

test("a pasted image lands at the cursor", () => {
  assert.deepEqual(insertIntoSegments("", 0, 0, 0, A), { next: A, focus: 1 });
  assert.deepEqual(insertIntoSegments("onetwo", 0, 3, 3, A), { next: `one\n${A}\ntwo`, focus: 1 });
  assert.deepEqual(insertIntoSegments(A, 1, 0, 0, B), { next: `${A}\n${B}`, focus: 1 });
  assert.deepEqual(insertIntoSegments(`x\n${A}\ny`, 1, 1, 1, B), { next: `x\n${A}\ny\n${B}`, focus: 2 });
  assert.equal(insertIntoSegments("keep DROP", 0, 5, 9, A).next, `keep \n${A}`);
});
