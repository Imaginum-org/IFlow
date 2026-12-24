import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

type Call = [string, unknown];
let calls: Call[] = [];
let focused = false;
const store = new Map<string, string>();
const target = new EventTarget();

const g = globalThis as Record<string, unknown>;
function browser(desktop: boolean) {
  g.window = Object.assign(target, {
    __IFLOW_DESKTOP__: desktop ? { version: "1.0.0" } : undefined,
    __TAURI_INTERNALS__: { invoke: async (cmd: string, args: unknown) => void calls.push([cmd, args]) },
  });
  g.document = { hasFocus: () => focused };
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
}
const load = () => import("./bridge");
/** Like the app: true means nobody handled it, so the app loads the address itself. */
const click = (path: unknown) => target.dispatchEvent(new CustomEvent("iflow:open", { cancelable: true, detail: path }));

beforeEach(() => {
  calls = [];
  focused = false;
  store.clear();
});

test("a normal browser never talks to Windows", async () => {
  browser(false);
  const b = await load();
  b.notifyDesktop({ title: "Hi", path: "/chat/1" });
  b.setDesktopUnread("chat", 3);
  assert.equal(b.isDesktopApp(), false);
  assert.deepEqual(calls, []);
});

test("notifies only when the person isn't looking at IFlow", async () => {
  browser(true);
  const b = await load();
  focused = true;
  b.notifyDesktop({ title: "Hi", path: "/chat/1" });
  assert.deepEqual(calls, []);
  focused = false;
  b.notifyDesktop({ title: "Hi", body: "There", path: "/chat/1" });
  assert.deepEqual(calls, [["notify", { title: "Hi", body: "There", path: "/chat/1" }]]);
});

test("a clicked notification runs its own action once, else opens its path", async () => {
  browser(true);
  const b = await load();
  const went: string[] = [];
  const stop = b.listenForDesktopClicks((p) => went.push(p));
  b.notifyDesktop({ title: "Issue", path: "/board/1?ticket=2", onOpen: () => went.push("own action") });
  assert.equal(click("/board/1?ticket=2"), false, "handled by the page");
  assert.equal(click("/board/1?ticket=2"), false);
  assert.deepEqual(went, ["own action", "/board/1?ticket=2"]);
  assert.equal(click("https://example.com"), true, "not a path");
  assert.equal(click(5), true);
  stop();
  assert.equal(click("/chat/1"), true, "nobody is listening any more");
  assert.equal(went.length, 2);
});

test("the unread number adds up and is only sent when it changes", async () => {
  browser(true);
  const b = await load();
  b.setDesktopUnread("chat", 2);
  b.setDesktopUnread("notifications", 3);
  b.setDesktopUnread("notifications", 3);
  b.setDesktopUnread("chat", 0);
  assert.deepEqual(calls.map(([, a]) => (a as { count: number }).count), [2, 5, 3]);
});

test("remembers what Windows was already told, also after a restart", async () => {
  browser(true);
  const b = await load();
  assert.deepEqual([...b.notYetNotified(["a", "b"])], ["a", "b"]);
  assert.deepEqual([...b.notYetNotified(["b", "c"])], ["c"]);
  store.set("iflow-desktop-notified", "{broken");
  assert.deepEqual([...b.notYetNotified(["a"])], ["a"]);
});
