// Opens IFlow as soon as it can be reached. Shown first at every start, and again when a page
// can't load (src-tauri/src/web_errors.rs sends the app here with ?offline=1&next=/the/page).
(() => {
  const site = window.__IFLOW_DESKTOP__.site;
  const query = new URLSearchParams(location.search);
  const asked = query.get("next") || "";
  const next = /^\/(?![/\\])/.test(asked) ? asked : "/overview";
  const opening = document.getElementById("opening");
  const offline = document.getElementById("offline");
  const again = document.getElementById("again");
  const RETRY_MS = 5000;
  let trying = false;

  const showOffline = () => {
    opening.hidden = true;
    offline.hidden = false;
  };

  async function open() {
    if (trying) return;
    trying = true;
    again.disabled = true;
    again.textContent = "Trying…";
    try {
      // Any answer at all means IFlow can be reached.
      await fetch(`${site}/favicon.ico`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(8000) });
      location.replace(site + next);
      return;
    } catch {
      showOffline();
    }
    trying = false;
    again.disabled = false;
    again.textContent = "Try again";
  }

  again.addEventListener("click", open);
  window.addEventListener("online", open);
  setInterval(open, RETRY_MS);
  if (query.has("offline")) showOffline(); // it just failed: wait a moment before the next try
  else open();
})();
