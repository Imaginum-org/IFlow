// Local stand-in for Google's API: fictional attendance for the demo workspace. Never touches the network.
const real = globalThis.fetch;
const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
const base = () => { const d = new Date(Date.now() + 5.5 * 36e5); d.setUTCDate(d.getUTCDate() - 6); return d.toISOString().slice(0, 10); };
globalThis.fetch = async (input, init) => {
  const u = String(input?.url ?? input);
  if (!/googleapis\.com/.test(u)) return real(input, init);
  if (/oauth2/.test(u)) return json({ access_token: "demo", expires_in: 3600, scope: "" });
  const t = (h, w = 0) => new Date(new Date(`${base()}T${h}:00+05:30`).getTime() - w * 7 * 864e5).toISOString();
  if (/conferenceRecords\?/.test(u)) return json({ conferenceRecords: [0, 1].map((w) => ({ name: `conferenceRecords/w${w}`, startTime: t("10:00", w), endTime: t("10:30", w) })) });
  const m = u.match(/conferenceRecords\/w(\d)\/participants/);
  if (m) { const w = +m[1]; const p = [["Dev Varma", "10:00", "10:30"], ["Rahul Sharma", "10:01", "10:30"], ["Meera Joshi", "10:03", "10:30"], ...(w ? [["Anika Kapoor", "10:00", "10:28"]] : [])];
    return json({ participants: p.map(([n, a, b], i) => ({ name: `p${i}`, signedinUser: { displayName: n }, earliestStartTime: t(a, w), latestEndTime: t(b, w) })) }); }
  if (/\/events\?/.test(u)) return json({ items: [] });
  return new Response("{}", { status: 503 });
};
