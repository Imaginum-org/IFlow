/**
 * Checks the installed app for real: opens it, looks inside through the web engine's debugging
 * port, and proves the rules that matter. Only for GitHub's Windows machine
 * (.github/workflows/windows-app.yml), because it changes the hosts file and the registry:
 *   node desktop/test/smoke.mjs "C:\path\to\iflow.exe" screenshots-folder
 */
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

if (process.env.GITHUB_ACTIONS !== "true") throw new Error("This changes Windows settings. Let GitHub run it.");

const [exe, shots] = process.argv.slice(2);
const SITE = "https://iflow2.imaginum.in";
const PORT = 9333;
const HOSTS = path.join(process.env.SystemRoot, "System32/drivers/etc/hosts");
mkdirSync(shots, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === "" ? "" : `  (${typeof detail === "string" ? detail : JSON.stringify(detail)})`}`);
};
async function until(what, ms = 30_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await what();
      if (last) return last;
    } catch (e) {
      last = undefined;
    }
    await wait(300);
  }
  return last;
}
const ps = (script) => execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim();
const running = () => Number(ps("@(Get-Process iflow -ErrorAction SilentlyContinue).Count"));
/** The title of the window a person sees, or "". ("…-siw" is the invisible helper that keeps IFlow to one copy.) */
const windowShown = () =>
  ps("(Get-Process iflow -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowTitle").replace(/^.*-siw$/, "");
/** The notifications Windows has from IFlow, even when "do not disturb" keeps them off the screen. */
const notifications = () =>
  ps(`[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime] | Out-Null; [Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('in.imaginum.iflow') | ForEach-Object { $_.Content.InnerText }`);
function screenshot(name) {
  const file = path.resolve(shots, `${name}.png`);
  ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${file}')`);
}

const pages = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === "page");
/** Runs code in the first app page whose address matches, and returns its value. */
async function run(code, match = () => true) {
  const page = (await pages()).find((p) => match(p.url));
  if (!page) throw new Error("no page");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((socket.onopen = ok), (socket.onerror = no)));
  try {
    const reply = new Promise((ok) => (socket.onmessage = (m) => ok(JSON.parse(m.data))));
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true, userGesture: true } }));
    const { result } = await Promise.race([reply, wait(15_000).then(() => { throw new Error("no answer"); })]);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "page error");
    return result.result.value;
  } finally {
    socket.close();
  }
}
const address = () => run("location.href");
const invoke = (cmd, args) => run(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(() => "ok", (e) => "refused: " + e)`);

const start = (...args) => spawn(exe, args, { detached: true, stdio: "ignore" }).unref();

// Opens the debugging port. GitHub runs everything as administrator, and then WebView2 ignores the
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS variable and only listens to the machine's registry.
execFileSync("reg", ["add", "HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments", "/v", path.basename(exe), "/d", `--remote-debugging-port=${PORT}`, "/f"]);

// 1. Opens IFlow, which sends a signed-out person to the sign-in page.
start();
const first = await until(async () => {
  const url = await address();
  return url.startsWith(`${SITE}/login`) && url;
}, 60_000);
check("opens IFlow's sign-in page", !!first, first ?? (await pages().catch(() => "no window")));
await wait(2500);
check("the window has IFlow's title", /IFlow/i.test(windowShown()), windowShown());
screenshot("1-sign-in");
if (!first) {
  console.log(ps("Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object CommandLine -notmatch '--type=' | ForEach-Object CommandLine"));
  process.exit(1); // nothing below can work
}
check("the website can tell it is in the app", /^\d+\.\d+\.\d+/.test(await run("window.__IFLOW_DESKTOP__?.version ?? ''")), await run("window.__IFLOW_DESKTOP__?.version ?? ''"));

// 2. The website may use exactly two Windows features.
check("may set the unread mark", (await invoke("set_unread", { count: 3 })) === "ok");
check("may show a notification", (await invoke("notify", { title: "Test", body: "From the check", path: "/overview" })) === "ok");
const got = await until(() => /From the check/.test(notifications()) && notifications(), 10_000);
check("Windows received the notification", !!got, got || notifications());
screenshot("2-unread-and-notification");
for (const [cmd, args] of [
  ["plugin:window|close", { label: "main" }],
  ["plugin:webview|create_webview_window", { options: { label: "x", url: "https://example.com" } }],
  ["plugin:autostart|enable", {}],
  ["plugin:updater|check", {}],
  ["plugin:path|resolve_directory", { directory: 1 }],
])
  check(`may not call ${cmd}`, (await invoke(cmd, args)).startsWith("refused"));

// 3. Links.
await run(`location.href = "https://example.com/"; 1`);
await wait(2500);
check("a link to another site doesn't replace IFlow", (await address()).startsWith(SITE), await address());
await run(`const a = document.createElement("a"); a.href = "/pricing"; a.target = "_blank"; document.body.append(a); a.click(); 1`);
const second = await until(async () => (await pages()).find((p) => p.url.startsWith(`${SITE}/pricing`)), 20_000);
check("an IFlow link for a new tab opens a second window", !!second);
const isPricing = (u) => u.startsWith(`${SITE}/pricing`);
check("a second window can't use Windows features", (await run(`window.__TAURI_INTERNALS__.invoke("set_unread", { count: 9 }).then(() => "ok", () => "refused")`, isPricing)) === "refused");
await run("window.close(); 1", isPricing).catch(() => {});
await until(() => !/Pricing/.test(windowShown()), 5000);
check("a page that closes itself takes its window along", !/Pricing/.test(windowShown()), windowShown());

// 4. Opening it again doesn't start a second copy.
start();
await wait(3000);
check("opening IFlow twice keeps one copy", running() === 1, running());

// 5. Offline: our own page, then back to where the person was.
const online = readFileSync(HOSTS, "utf8");
appendFileSync(HOSTS, `\r\n127.0.0.1 iflow2.imaginum.in\r\n::1 iflow2.imaginum.in\r\n`);
ps("ipconfig /flushdns | Out-Null");
// Ends the connections that are already open, as losing the internet does. The engine restarts this part itself.
ps("Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object CommandLine -match 'network.mojom.NetworkService' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }");
await wait(1500);
await run(`location.href = "/security?from=test"; 1`).catch(() => {});
const offline = await until(async () => {
  const url = await address();
  return url.startsWith("http://tauri.localhost/") && url;
}, 45_000);
check("shows its own page when IFlow can't be reached", !!offline, offline || (await address().catch(() => "")));
await until(() => run(`!document.getElementById("offline").hidden`), 5000);
await wait(500);
screenshot("3-offline");
writeFileSync(HOSTS, online);
ps("ipconfig /flushdns | Out-Null");
const back = await until(async () => {
  const url = await address();
  return url === `${SITE}/security?from=test` && url;
}, 75_000);
check("goes back to the same page by itself", !!back, back || (await address().catch(() => "")));

// 6. Closing the window keeps the app running near the clock.
ps("Get-Process iflow | ForEach-Object { $_.CloseMainWindow() } | Out-Null");
await wait(2500);
check("closing the window keeps IFlow running", running() === 1 && windowShown() === "", `${running()} running, window "${windowShown()}"`);
check("a closed window counts as not visible", (await run("document.visibilityState")) === "hidden", await run("document.visibilityState"));
check("says once that it is still running", /still running/.test(notifications()), notifications());
screenshot("4-closed-to-tray");
start();
await wait(2500);
check("opening it again brings the window back", windowShown() !== "" && (await run("document.visibilityState")) === "visible", windowShown());

ps("Stop-Process -Name iflow -Force -ErrorAction SilentlyContinue");
console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
