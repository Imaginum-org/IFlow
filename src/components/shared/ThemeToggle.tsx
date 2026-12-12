"use client";

import { useTheme } from "next-themes";
import { Sun, Moon, Waves, Crown, Zap, CircleDot, Palette, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Menu, MenuItem, MenuLabel } from "@/components/ui";

const THEMES = [
  { id: "light", name: "Light", icon: Sun, dot: "#4A4DE0", blurb: "Paper and ink, like the website" },
  { id: "dark", name: "Midnight", icon: Moon, dot: "#111233", blurb: "Deep blue, like the website's footer" },
  { id: "ocean", name: "Night Owl", icon: Waves, dot: "#00E5FF", blurb: "Deep navy" },
  { id: "dracula", name: "Dracula", icon: Crown, dot: "#BD93F9", blurb: "Plum pop" },
  { id: "monokai", name: "Monokai", icon: Zap, dot: "#FFD866", blurb: "Warm amber" },
  { id: "onedark", name: "One Dark", icon: CircleDot, dot: "#61AFEF", blurb: "Atom slate" },
];

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <div className="h-8 w-8 flex items-center justify-center text-muted-foreground" aria-hidden="true">
        <Palette size={16} strokeWidth={1.75} />
      </div>
    );
  }

  // Graceful fallback: legacy stored values (forest/sunset) map to new palette.
  // Prefer resolvedTheme so system/default choices render the right icon.
  const legacyMap: Record<string, string> = { forest: "dracula", sunset: "monokai" };
  const effectiveId = legacyMap[theme ?? ""] ?? theme ?? legacyMap[resolvedTheme ?? ""] ?? resolvedTheme;
  const currentTheme = THEMES.find((t) => t.id === effectiveId) || THEMES[0];
  const Icon = currentTheme.icon;

  return (
    <Menu
      label="Theme"
      className="w-56"
      trigger={(props) => (
        <button
          {...props}
          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors flex items-center justify-center focus-visible:outline-none focus-visible:shadow-focus"
          aria-label={`Theme: ${currentTheme.name}`}
        >
          <Icon size={16} strokeWidth={1.75} />
        </button>
      )}
    >
      <MenuLabel>Theme</MenuLabel>
      {THEMES.map((t) => {
        const isActive = effectiveId === t.id;
        return (
          <MenuItem key={t.id} type="radio" checked={isActive} onSelect={() => setTheme(t.id)}>
            <span className="w-3.5 h-3.5 rounded-full flex-shrink-0 ring-1 ring-black/15" style={{ background: t.dot }} aria-hidden="true" />
            <span className="flex-1">
              {t.name}
              <span className="block text-2xs text-muted-foreground">{t.blurb}</span>
            </span>
            {isActive && <Check size={14} className="text-primary flex-shrink-0" aria-hidden="true" />}
          </MenuItem>
        );
      })}
    </Menu>
  );
}
