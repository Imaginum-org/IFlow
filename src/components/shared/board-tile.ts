/** A steady colour per board (sidebar, board header), so people find boards by colour too. Ink on top. */
const TILES = ["bg-marker", "bg-[#7ad3c4]", "bg-coral", "bg-[#b9b6ff]", "bg-[#9fd0f5]"] as const;

export function boardTile(id: string): string {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return TILES[n % TILES.length]!;
}
