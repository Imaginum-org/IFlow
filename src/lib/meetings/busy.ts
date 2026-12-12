/**
 * A time slot taken by an event IFlow did not create (read-only in IFlow). Shown to everyone
 * in the workspace only as "Busy": the connected calendar may be a person's own, so its
 * events' titles, people and links never leave the server (see toBusySlots). The detail
 * fields stay in the type, always empty, so the client needs no special case.
 */
export interface CalendarFeedEvent {
  id: string;
  title: string;
  start: string; // ISO
  end: string; // ISO
  meetUrl: string | null;
  htmlLink: string | null;
  organizer: string | null;
  attendeeCount: number;
  recurring: boolean;
}

type TimedEvent = { start?: { dateTime?: string | null } | null; end?: { dateTime?: string | null } | null };

/**
 * Other events on the connected calendar become anonymous "Busy" slots: only the start and
 * end times are kept. No title, organizer, attendees, Meet link, Google link, recurrence or
 * Google event id is passed on (this is what the privacy policy promises).
 */
export function toBusySlots(events: readonly TimedEvent[]): CalendarFeedEvent[] {
  return events
    .filter((ev) => !!ev.start?.dateTime && !!ev.end?.dateTime)
    .map((ev) => ({ start: new Date(ev.start!.dateTime!).toISOString(), end: new Date(ev.end!.dateTime!).toISOString() }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
    .map((slot, i) => ({
      id: `busy-${i}`,
      title: "Busy",
      start: slot.start,
      end: slot.end,
      meetUrl: null,
      htmlLink: null,
      organizer: null,
      attendeeCount: 0,
      recurring: false,
    }));
}
