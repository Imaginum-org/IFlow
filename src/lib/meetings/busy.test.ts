import { test } from "node:test";
import assert from "node:assert/strict";
import { toBusySlots } from "./busy";

test("other calendar events become anonymous Busy slots", () => {
  const google = [
    {
      id: "secret-event-id",
      summary: "Doctor appointment",
      start: { dateTime: "2026-12-14T10:00:00+05:30" },
      end: { dateTime: "2026-12-14T11:00:00+05:30" },
      hangoutLink: "https://meet.google.com/abc-defg-hij",
      htmlLink: "https://calendar.google.com/event?eid=xyz",
      organizer: { email: "someone@example.com", displayName: "Someone" },
      attendees: [{ email: "a@example.com" }, { email: "b@example.com" }],
      recurringEventId: "series-1",
    },
    { start: { dateTime: "2026-12-13T09:00:00Z" }, end: { dateTime: "2026-12-13T09:30:00Z" } },
  ];
  const slots = toBusySlots(google);
  assert.equal(slots.length, 2);
  // Sorted by start time, numbered by position.
  assert.deepEqual(slots[0], {
    id: "busy-0", title: "Busy", start: "2026-12-13T09:00:00.000Z", end: "2026-12-13T09:30:00.000Z",
    meetUrl: null, htmlLink: null, organizer: null, attendeeCount: 0, recurring: false,
  });
  assert.equal(slots[1].start, "2026-12-14T04:30:00.000Z");
  // Nothing of the original event survives except its times.
  const text = JSON.stringify(slots);
  for (const leak of ["Doctor", "secret-event-id", "meet.google.com", "calendar.google.com", "someone@example.com", "Someone", "series-1"]) {
    assert.ok(!text.includes(leak), `leaked ${leak}`);
  }
});

test("all-day events (no dateTime) are left out", () => {
  assert.deepEqual(toBusySlots([{ start: { dateTime: null }, end: { dateTime: null } }, {}]), []);
});
