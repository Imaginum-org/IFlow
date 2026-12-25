/**
 * The website's pages are the same finished file for everyone, so they can't know who is signed in.
 * The app leaves a note in this browser, and the website's header then offers "Open IFlow" instead of
 * "Sign in". Only a hint: it opens nothing, and an old one leads to the sign-in page.
 */
const KEY = "iflow-uses";

export function rememberSignedIn(yes: boolean) {
  try {
    if (yes) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the website shows "Sign in".
  }
}

export function seemsSignedIn(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
