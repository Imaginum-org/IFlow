/**
 * Used by .github/workflows/windows-app.yml when a release is made.
 *   check <tag>                     stops the release when something it needs is missing
 *   manifest <owner/repo> <tag> <folder>   writes latest.json, which tells the website and
 *                                   installed copies what the newest version is and where it lives
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const tauri = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src-tauri");
const version = /^version = "([^"]+)"$/m.exec(readFileSync(path.join(tauri, "Cargo.toml"), "utf8"))[1];
const stop = (why) => {
  console.error(`::error::${why}`);
  process.exit(1);
};
const [task, ...args] = process.argv.slice(2);

if (task === "check") {
  if (args[0] !== `windows-v${version}`) stop(`The tag is ${args[0]}, but Cargo.toml says ${version}. They must match.`);
  const release = JSON.parse(readFileSync(path.join(tauri, "tauri.release.conf.json"), "utf8"));
  if (!release.plugins.updater.pubkey) stop("No update key yet. Run: node desktop/scripts/make-update-key.mjs");
  console.log(`Releasing ${version}`);
} else if (task === "manifest") {
  const [repo, tag, folder] = args;
  const files = readdirSync(folder);
  const setup = files.find((f) => f.endsWith("-setup.exe"));
  const signature = files.find((f) => f.endsWith("-setup.exe.sig"));
  if (!setup || !signature) stop(`Expected an installer and its signature, found: ${files.join(", ")}`);
  const manifest = {
    version,
    notes: "",
    pub_date: new Date().toISOString(),
    platforms: {
      "windows-x86_64": {
        signature: readFileSync(path.join(folder, signature), "utf8").trim(),
        url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(setup)}`,
      },
    },
  };
  writeFileSync(path.join(folder, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(manifest.platforms["windows-x86_64"].url);
} else stop(`Unknown task: ${task}`);
