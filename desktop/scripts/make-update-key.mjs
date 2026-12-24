/**
 * Run once, by the owner:   node desktop/scripts/make-update-key.mjs
 *
 * Makes the key that proves an update really comes from Imaginum. The private half is saved in
 * your user folder and as a secret of the GitHub repository, and is never printed. The public half
 * goes into the app's settings (tauri.release.conf.json), which is safe to commit.
 *
 * Keep a copy of the private file somewhere safe. Installed apps only accept updates signed with
 * it, so without it everyone has to download the next version by hand.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = "Imaginum-org/IFlow";
const key = path.join(homedir(), ".iflow", "windows-update.key");
const config = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src-tauri/tauri.release.conf.json");

if (existsSync(key)) {
  console.log(`Using the key you already have: ${key}`);
} else {
  mkdirSync(path.dirname(key), { recursive: true });
  execSync(`npx --yes @tauri-apps/cli@2.13.1 signer generate --ci -w "${key}"`, { stdio: ["ignore", "ignore", "inherit"] });
}
execSync(`gh secret set TAURI_SIGNING_PRIVATE_KEY -R ${REPO}`, { input: readFileSync(key), stdio: ["pipe", "ignore", "inherit"] });

const release = JSON.parse(readFileSync(config, "utf8"));
release.plugins.updater.pubkey = readFileSync(`${key}.pub`, "utf8").trim();
writeFileSync(config, JSON.stringify(release, null, 2) + "\n");

console.log(`Done.
- Private key: ${key}  (copy it somewhere safe, never share it)
- GitHub secret TAURI_SIGNING_PRIVATE_KEY set on ${REPO}
- Public key written to desktop/src-tauri/tauri.release.conf.json`);
