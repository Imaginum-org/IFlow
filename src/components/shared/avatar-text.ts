/**
 * Text colour for initials on a coloured avatar. White fails AA on light
 * fills (emerald, amber, sky: ~2.2-3.7:1), so pick whichever of white or black
 * contrasts more with the fill. One of the two always reaches at least 4.58:1.
 * Anything that isn't #rgb / #rrggbb keeps white.
 */
export function avatarTextColor(background: string | null | undefined): string {
  const hex = (background ?? "").trim().replace(/^#/, "");
  const full = /^[0-9a-f]{3}$/i.test(hex) ? hex.split("").map((c) => c + c).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return "#FFFFFF";
  const channel = (i: number) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  const onWhite = 1.05 / (l + 0.05);
  const onBlack = (l + 0.05) / 0.05;
  return onWhite >= onBlack ? "#FFFFFF" : "#000000";
}
