import type { Config } from "tailwindcss";

const config: Config = {
  // Every dark theme (not only .dark) must activate `dark:` variants. Same specificity
  // as the old ["class"] mode (one class), so the cascade is unchanged.
  darkMode: ["variant", "&:is(:is(.dark, .ocean, .dracula, .monokai, .onedark, .forest, .sunset) *)"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "ui-sans-serif", "system-ui", "sans-serif"],
        marker: ["var(--font-marker)", "Comic Sans MS", "cursive"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        // shadcn/ui CSS-variable mapped colors
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        // Brand
        accent: {
          DEFAULT: "hsl(var(--primary))",
          hover: "hsl(var(--primary))",
          foreground: "hsl(var(--accent-foreground))",
        },
        // The marigold marker ("you are here", highlights) and its ink. Never text on white.
        marker: { DEFAULT: "hsl(var(--marker) / <alpha-value>)", ink: "hsl(var(--marker-ink) / <alpha-value>)" },
        coral: "hsl(var(--coral) / <alpha-value>)",
        // The petrol frame around the work (sidebar, top bar).
        chrome: {
          DEFAULT: "hsl(var(--chrome) / <alpha-value>)",
          active: "hsl(var(--chrome-active) / <alpha-value>)",
          "active-fg": "hsl(var(--chrome-active-fg) / <alpha-value>)",
        },
        // Department colors
        dept: {
          dev: "#5B5FEF",
          design: "#EC6A52",
          marketing: "#1EAE7C",
          general: "#9AA1AE",
        },
        // Priority colors
        priority: {
          low: "#5B6270",
          medium: "#C79A3D",
          high: "#D9713C",
          urgent: "#D1495B",
        },
        // Theming Surfaces & Text
        surface: {
          base: "hsl(var(--surface-base))",
          elevated: "hsl(var(--surface-elevated))",
          border: "hsl(var(--surface-border))",
          hover: "hsl(var(--surface-hover))",
        },
        text: {
          primary: "hsl(var(--text-primary))",
          secondary: "hsl(var(--text-secondary))",
        },
        // Quieter than muted-foreground but still >= 4.5:1 (replaces muted-foreground/50-70).
        tertiary: "hsl(var(--text-tertiary) / <alpha-value>)",
        // Status text colours per theme (>= 4.5:1). Always paired with an icon or a word.
        danger: "hsl(var(--danger-text) / <alpha-value>)",
        warning: "hsl(var(--warning-text) / <alpha-value>)",
        success: "hsl(var(--success-text) / <alpha-value>)",
        // Public website (src/styles/site.css). The --site-* variables only exist inside .site,
        // so these utilities are for website markup only.
        site: Object.fromEntries(
          [
            "paper", "paper-raised", "paper-sunken", "line", "line-soft", "line-strong", "ink", "ink-2", "ink-3",
            "indigo", "indigo-deep", "indigo-brand", "indigo-glow", "lilac", "lilac-2", "indigo-tint",
            "midnight", "midnight-raised", "midnight-line", "on-mid", "on-mid-2", "indigo-on-mid",
            "ok", "ok-fill", "ok-tint", "warn", "warn-fill", "warn-tint", "bad", "bad-fill", "bad-tint",
          ].map((k) => [k, `rgb(var(--site-${k}) / <alpha-value>)`]),
        ),
      },

      // Type scale in px (the root is 14px, so rem sizes would land on half pixels).
      // 11px is the floor. Display sizes (26px and up) stay explicit where they're used.
      fontSize: {
        "2xs": "11px",
        xs: "12px",
        sm: "13px",
        base: "14px",
        md: "15px",
        lg: "16px",
        xl: "18px",
        "2xl": "20px",
        "3xl": "22px",
        "4xl": "24px",
      },

      // Stacking order, lowest to highest. Local stacking (z-10/z-20 inside a card) stays numeric.
      zIndex: {
        sticky: "30", // sticky top bars
        dropdown: "50", // menus, popovers
        overlay: "50", // sheets, the phone nav drawer
        modal: "60", // dialogs (above sheets)
        palette: "90", // command palette
        lightbox: "95", // full-screen image viewer
        skip: "100", // skip link
      },

      boxShadow: {
        // Crisp, low elevation. Shadows describe layering, not decoration. Tinted with the
        // petrol ink so they sit on paper the way the site's frames do.
        sm: "0 1px 2px hsl(196 60% 14% / 0.05)",
        DEFAULT: "0 1px 2px hsl(196 60% 14% / 0.06), 0 1px 1px hsl(196 60% 14% / 0.03)",
        md: "0 4px 10px -3px hsl(196 60% 14% / 0.10), 0 2px 4px -2px hsl(196 60% 14% / 0.05)",
        lg: "0 12px 24px -8px hsl(196 60% 14% / 0.16), 0 4px 8px -4px hsl(196 60% 14% / 0.06)",
        xl: "0 20px 40px -12px hsl(196 60% 14% / 0.24), 0 6px 12px -6px hsl(196 60% 14% / 0.08)",
        "2xl": "0 28px 64px -16px hsl(196 60% 14% / 0.34)",
        card: "0 1px 1px hsl(196 60% 14% / 0.03)",
        // A card sitting on a lane (board cards, backlog rows when dragged): a hairline from the
        // theme's own border colour, so it shows on dark themes too, plus a soft drop.
        raised: "0 0 0 1px hsl(var(--surface-border) / 0.7), 0 1px 1px hsl(196 60% 14% / 0.06), 0 1px 3px -1px hsl(196 60% 14% / 0.10)",
        "raised-hover": "0 0 0 1px hsl(var(--foreground) / 0.14), 0 6px 14px -6px hsl(196 60% 14% / 0.22), 0 2px 4px -2px hsl(196 60% 14% / 0.08)",
        // The app's main white frame on paper (a softer take on the site's sh-2).
        frame: "0 1px 2px hsl(196 60% 14% / 0.05), 0 10px 28px -16px hsl(196 60% 14% / 0.16)",
        // White chip on paper, as the site's module chips and secondary buttons (sh-1).
        // The white sheet lying on the petrol frame.
        sheet: "0 0 0 1px hsl(196 60% 6% / 0.16), 0 10px 30px -12px hsl(196 60% 4% / 0.5)",
        chip: "0 1px 2px hsl(196 60% 14% / 0.06), 0 1px 1px hsl(196 60% 14% / 0.04)",
        pop: "0 0 0 1px hsl(var(--surface-border)), 0 12px 32px -8px hsl(196 60% 14% / 0.22), 0 4px 8px -4px hsl(196 60% 14% / 0.08)",
        ring: "0 0 0 3px hsl(var(--primary) / 0.14)",
        // Keyboard focus: a solid ring with a background-coloured gap (>= 3:1 on every theme).
        focus: "0 0 0 2px hsl(var(--background)), 0 0 0 4px hsl(var(--ring))",
        // Pressable highlight for filled buttons.
        btn: "inset 0 1px 0 hsl(0 0% 100% / 0.16), 0 1px 2px hsl(196 60% 14% / 0.16)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "slide-in-from-right": {
          "0%": { transform: "translateX(100%)", opacity: "0" },
          "100%": { transform: "translateX(0)", opacity: "1" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "slide-in-right": "slide-in-from-right 0.25s ease-out",
        "fade-in": "fade-in 0.28s cubic-bezier(0.16, 1, 0.3, 1)",
        shimmer: "shimmer 1.6s linear infinite",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    require("@tailwindcss/typography")
  ],
};

export default config;
