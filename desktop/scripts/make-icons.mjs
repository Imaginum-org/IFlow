/**
 * Draws every picture the Windows app needs from the IFlow mark: the app icon, the icon near the
 * clock, the taskbar number and the two installer pictures. Run after changing the mark:
 *   node desktop/scripts/make-icons.mjs        (uses the website's copy of sharp)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.join(here, "../../package.json"))("sharp");
const tauri = path.join(here, "../src-tauri");
mkdirSync(path.join(tauri, "icons/badges"), { recursive: true });
mkdirSync(path.join(tauri, "installer"), { recursive: true });

const PETROL = "#0B3440";
const MARIGOLD = "#FFC53D";
const CORAL = "#D8442F"; // the look's coral, dark enough for white numbers

// The same three shapes as src/components/shared/LogoMark.tsx (176 × 366).
const mark = (x, y, h, fold = 0.55) => `
  <g transform="translate(${x} ${y}) scale(${h / 366})" fill="#fff">
    <path d="M22 5h134q17 0 17 17v60q0 9-8 13l-84 40-28 18q-6 4-1 8L12 129q-7-4-7-12V22Q5 5 22 5Z"/>
    <path d="M81 135q-30 8-31 24 0 10 10 15l60 45 42-20q9-4 5-11z" opacity="${fold}"/>
    <path d="M173 188v160q0 17-17 17H22q-17 0-17-17v-66q0-9 8-13l108-50 42-20q9-4 10-11Z"/>
  </g>`;
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);

/** Small sizes get a bigger mark and squarer corners, so they stay readable. */
function tile(size, dot = false) {
  const small = size <= 32;
  const inset = small ? 0 : size * 0.04;
  const side = size - inset * 2;
  const h = size * (small ? 0.78 : 0.62);
  const w = (h * 176) / 366;
  return svg(size, size, `
    <rect x="${inset}" y="${inset}" width="${side}" height="${side}" rx="${side * (small ? 0.2 : 0.23)}" fill="${PETROL}"/>
    ${mark((size - w) / 2, (size - h) / 2, h, small ? 0.7 : 0.55)}
    ${dot ? `<circle cx="${size * 0.76}" cy="${size * 0.24}" r="${size * 0.24}" fill="${MARIGOLD}" stroke="${PETROL}" stroke-width="${size * 0.05}"/>` : ""}`);
}
const png = (buffer) => sharp(buffer).png({ compressionLevel: 9 }).toBuffer();
const save = (name, data) => writeFileSync(path.join(tauri, name), data);

const at = Object.fromEntries(await Promise.all([16, 20, 24, 32, 40, 48, 64, 128, 256, 512].map(async (s) => [s, await png(tile(s))])));
save("icons/32x32.png", at[32]);
save("icons/128x128.png", at[128]);
save("icons/128x128@2x.png", at[256]);
save("icons/icon.png", at[512]);
save("icons/tray.png", at[32]);
save("icons/tray-unread.png", await png(tile(32, true)));

// .ico: a small header, one 16-byte entry per size, then the PNGs themselves.
const sizes = [16, 20, 24, 32, 40, 48, 64, 256];
const head = Buffer.alloc(6 + sizes.length * 16);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + i * 16;
  head.writeUInt8(s % 256, e);
  head.writeUInt8(s % 256, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(at[s].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += at[s].length;
});
save("icons/icon.ico", Buffer.concat([head, ...sizes.map((s) => at[s])]));

for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, "9plus"]) {
  const label = n === "9plus" ? "9+" : String(n);
  save(`icons/badges/${n}.png`, await png(svg(32, 32, `
    <circle cx="16" cy="16" r="16" fill="${CORAL}"/>
    <text x="16" y="${label.length > 1 ? 22.5 : 24}" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${label.length > 1 ? 18 : 23}" fill="#fff" text-anchor="middle">${label}</text>`)));
}

/** NSIS wants plain 24-bit bitmaps, stored bottom row first and padded to 4 bytes. */
async function bmp(name, w, h, body) {
  const { data } = await sharp(svg(w, h, body)).flatten({ background: "#fff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const row = Math.ceil((w * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * h);
  out.write("BM");
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(w, 18);
  out.writeInt32LE(h, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = (y * w + x) * 3;
      const to = 54 + (h - 1 - y) * row + x * 3;
      out[to] = data[from + 2];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from];
    }
  save(`installer/${name}`, out);
}
await bmp("sidebar.bmp", 164, 314, `<rect width="164" height="314" fill="${PETROL}"/>${mark(55, 78, 112)}
  <path d="M46 214q34-9 70-4" stroke="${MARIGOLD}" stroke-width="6" stroke-linecap="round" fill="none"/>`);
await bmp("header.bmp", 150, 57, `<rect width="150" height="57" fill="#fff"/><rect x="104" y="9" width="38" height="38" rx="9" fill="${PETROL}"/>${mark(116.5, 14.5, 27)}`);
console.log("icons, badges and installer pictures written");
