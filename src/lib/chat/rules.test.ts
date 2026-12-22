import { test } from "node:test";
import assert from "node:assert/strict";
import {
  channelNameProblem,
  continuesGroup,
  dayLabel,
  decodeCursor,
  dmKeyOf,
  dmMembersOf,
  encodeCursor,
  isChatEmoji,
  isUnread,
  mentionsEveryone,
  issueKeysIn,
  normalizeChannelName,
  peopleLabel,
  titleFromMessage,
} from "./rules";

test("channel names are made valid and checked like the database does", () => {
  assert.equal(normalizeChannelName("Design Team!"), "design-team");
  assert.equal(normalizeChannelName("#Launch  Q1.2027"), "launch-q1-2027");
  assert.equal(normalizeChannelName("--hello--"), "hello");
  assert.equal(normalizeChannelName("x".repeat(60)).length, 40);
  assert.equal(channelNameProblem("design-team"), null);
  assert.equal(channelNameProblem(""), "Give the channel a name");
  assert.equal(channelNameProblem("a"), "Channel names need at least 2 characters");
  assert.ok(channelNameProblem("-bad"));
  assert.ok(channelNameProblem("Bad"));
});

test("a group of people has one DM key, whatever the order", () => {
  assert.equal(dmKeyOf(["b", "a", "c"]), "a:b:c");
  assert.equal(dmKeyOf(["a", "b", "a"]), "a:b");
  assert.deepEqual(dmMembersOf("a:b:c"), ["a", "b", "c"]);
});

test("issue keys are found once each, not inside words or URLs", () => {
  assert.deepEqual(issueKeysIn("Fixed DEV-42 and DEV-7, see DEV-42 again"), ["DEV-42", "DEV-7"]);
  assert.deepEqual(issueKeysIn("(OPS-3) at start; trailing WEB-10."), ["OPS-3", "WEB-10"]);
  assert.deepEqual(issueKeysIn("not xDEV-42, not DEV-0, not https://x.io/DEV-9"), []);
  assert.deepEqual(issueKeysIn("A-1 is too short; UTF-8 counts as a key shape"), ["UTF-8"]);
  assert.equal(issueKeysIn("K1-1 K2-2 K3-3 K4-4 K5-5 K6-6").length, 5);
});

test("an issue title comes from the first line with words", () => {
  assert.equal(titleFromMessage("![shot](https://res.cloudinary.com/x/image/upload/a.png)\nLogin button is broken\nmore"), "Login button is broken");
  assert.equal(titleFromMessage("   "), "Issue from chat");
  assert.equal(titleFromMessage("x".repeat(200)).length, 120);
});

test("messages group by author within five minutes on the same day", () => {
  const a = { authorId: "u1", kind: "USER", createdAt: "2026-12-13T10:00:00Z" };
  assert.equal(continuesGroup(a, { ...a, createdAt: "2026-12-13T10:04:00Z" }), true);
  assert.equal(continuesGroup(a, { ...a, createdAt: "2026-12-13T10:06:00Z" }), false);
  assert.equal(continuesGroup(a, { ...a, authorId: "u2" }), false);
  assert.equal(continuesGroup(a, { ...a, kind: "ISSUE_EVENT" }), false);
  assert.equal(continuesGroup(undefined, a), false);
});

test("day labels and unread state", () => {
  const now = new Date(2026, 11, 13, 15, 0);
  assert.equal(dayLabel(new Date(2026, 11, 13, 9).toISOString(), now), "Today");
  assert.equal(dayLabel(new Date(2026, 11, 12, 23).toISOString(), now), "Yesterday");
  assert.match(dayLabel(new Date(2026, 11, 9, 9).toISOString(), now), /9 Dec/);
  assert.match(dayLabel(new Date(2025, 0, 2, 9).toISOString(), now), /2025/);
  assert.equal(isUnread("2026-12-13T10:00:01Z", "2026-12-13T10:00:00Z"), true);
  assert.equal(isUnread("2026-12-13T10:00:00Z", "2026-12-13T10:00:00Z"), false);
});

test("people labels, emoji and cursors", () => {
  assert.equal(peopleLabel(["Asha"]), "Asha");
  assert.equal(peopleLabel(["Asha", "Ravi"]), "Asha and Ravi");
  assert.equal(peopleLabel(["A", "B", "C", "D"]), "A, B and 2 others");
  assert.equal(isChatEmoji("👍"), true);
  assert.equal(isChatEmoji("<script>"), false);
  const c = encodeCursor("2026-12-13T10:00:00.000Z", "clxyz1234567890");
  assert.deepEqual(decodeCursor(c), { createdAt: new Date("2026-12-13T10:00:00.000Z"), id: "clxyz1234567890" });
  assert.equal(decodeCursor("garbage"), null);
  assert.equal(decodeCursor("2026-12-13T10:00:00Z|../x"), null);
});

test("days are counted in the company's time zone, not the server's", () => {
  // 20:00 UTC on 12 Dec is already 13 Dec (01:30) in India.
  const now = new Date("2026-12-13T06:00:00Z");
  const late = "2026-12-12T20:00:00Z";
  assert.equal(dayLabel(late, now, "Asia/Kolkata"), "Today");
  assert.equal(dayLabel(late, now, "UTC"), "Yesterday");
  // Two messages a minute apart either side of midnight in India start a new group there only.
  const a = { authorId: "u1", kind: "USER", createdAt: "2026-12-12T18:29:30Z" };
  const b = { authorId: "u1", kind: "USER", createdAt: "2026-12-12T18:30:30Z" };
  assert.equal(continuesGroup(a, b, "Asia/Kolkata"), false);
  assert.equal(continuesGroup(a, b, "UTC"), true);
});

test("@channel and @everyone reach the whole channel; look-alikes don't", () => {
  for (const s of ["@channel standup", "hi @everyone!", "(@channel)", "*@channel*"]) assert.ok(mentionsEveryone(s), s);
  for (const s of ["channel", "me@channel.com", "@channels", "@channel_x", "@every"]) assert.ok(!mentionsEveryone(s), s);
});
