# IFlow website v2: "Where are we?"

> **Changed 2026-12-24:** colours, fonts and drawings now follow [../look-v3.md](../look-v3.md) (petrol field, white sheet,
> marker). The indigo and lilac values and the ribbon below are history; layout, spacing and behaviour still apply.

> **Changed 2026-12-22:** the serif and Inter are replaced by one family, Figtree, on the website and for the app's page
> titles (the app's other text stays Inter). The static product miniatures on the homepage and Product page are now
> video clips, the hero search can be typed in, and signed-in people get a "Welcome back" section at `/`. Where this
> document says otherwise, the code is right.

Design spec for the public website (header, footer, home, product, pricing, contact, security, privacy, terms, 404) and the visual shell of the auth pages. Written for the engineer who will build it.

**Visual source of truth.** These prototypes match this spec. Open them straight from disk in a browser.

| File | What it shows |
|---|---|
| `prototype/index.html` | The homepage at full fidelity: desktop, tablet, phone, the mobile menu, every animation and its reduced-motion fallback. |
| `prototype/pricing.html` | The pricing page: team-size estimator, plan cards, the comparison table with a plan picker on phones, FAQ. |
| `prototype/auth.html` | The auth shell. The dark switcher at the bottom shows four states (sign in, create workspace, reset sent, invite). The switcher is only for the prototype and must not be built. |

If this document and a prototype disagree, this document wins. Report the mismatch.

Units: every size here is in **px**. The app sets `html { font-size: 14px }`, so Tailwind's rem utilities on this site would come out about 12% small. Use px (arbitrary values such as `p-[24px]`, or the classes in `site.css`).

---

## 1. Concept

**Name: "Where are we?"**

Teams ask one question all day: *where are we on this?* The ticket, the page that has to ship, the meeting, the doc. IFlow exists so that question has one place to be answered. The site is built around that question.

- **The hero answers it live.** The hero shows a working miniature of IFlow's real ⌘K command palette instead of a screenshot. It types a query (`checkout`, `release`, `meera`, `safari`), shows real result groups, and opens an answer card: a Page Tracker page with its three sign-offs, a wiki page being edited live, a person's workload, an issue with a comment. A visitor can take a chip and run a query themselves. Everything in the demo is something the product really does (checked against `CommandPalette.tsx`, the Prisma enums and the nav config).
- **Questions are the headings.** Story chapters are set as questions people really ask, in big italic Instrument Serif with curly quotes hung into the margin, for example *"Can the checkout page ship?"*. The answer underneath is a plain sentence with real status pills inside it.
- **A colour-blocked rhythm instead of a dark page with glows.** The page has three surfaces. **Paper** (a cool, very light lavender-grey) is for reading. **Indigo slabs** (large rounded fields in the logo's colour, with fine grain) mark moments: the hero, the closing call to action, the auth panel. **Midnight** (a deep blue-black) is for the "built for companies" material and the footer. Scrolling down the page moves through these colour fields.
- **A brand graphic taken from the logo.** The IFlow mark is a folded ribbon. Its geometry, scaled up and rotated −34°, becomes the large translucent fold behind every slab. Nothing else on the site is ornament.

**Why it fits.** IFlow's real advantage is that status is *answerable*: Page Tracker sign-offs, attendance taken from Meet, workload numbers. A site that literally answers questions shows this better than claims or feature grids. It also gives truthful content a strong shape without any social proof.

**What it deliberately avoids:** the dark SaaS page with one glowing accent (the current site); bento grids of feature cards; centred hero text over a screenshot; all-caps eyebrows above headings; fade-up-on-scroll for every section; arrows inside buttons; customer logos, testimonials and counters.

---

## 2. Theme and scoping (the one structural change)

The website becomes a **light** site. Today `Providers.tsx` forces `"dark"` on marketing routes. Change it to force `"light"`, and force it on the auth routes too:

```ts
// src/components/Providers.tsx
const MARKETING_PATHS = new Set(["/", "/features", "/pricing", "/security", "/contact", "/terms", "/privacy"]);
const AUTH_PATHS = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/change-password", "/invite/"];
const SITE_THEME = "light";
const isSitePath = (p: string) => MARKETING_PATHS.has(p) || AUTH_PATHS.some((a) => p === a || (a.endsWith("/") && p.startsWith(a)));
// forcedTheme = isSitePath(pathname) ? SITE_THEME : undefined;
```

This is needed because the ui-kit form controls (`Field`, `Input`, `Select`, `Textarea`, `PasswordInput`, `Button`) and a few `dark:` variants follow the theme class on `<html>`. With light forced, the contact form and the auth forms render light without any changes to the ui kit. `forcedTheme` does not overwrite a user's saved theme, so the app keeps whatever theme they chose.

Everything else on the site uses its **own tokens**, independent of the theme class:

- All website tokens are CSS custom properties named `--site-*`, declared on a `.site` wrapper (§3.9). No existing token value in `globals.css` or `tailwind.config.ts` changes.
- All website classes are prefixed `site-` and live in one stylesheet, `src/styles/site.css`. This file is imported by `(marketing)/layout.tsx` and `(auth)/layout.tsx`. App Router keeps global CSS loaded after a client-side navigation into the app, so namespacing is what stops it from leaking into the product.
- `.site { color-scheme: light; }` keeps scrollbars and native controls light. This also covers the marketing 404, which renders on unknown paths that can't be forced (§6.9).
- Remove the `.marketing-surface` rules from `globals.css` (`--primary-text` and the `.bg-primary` overrides). They were tuned for the dark site and become dead code.

---

## 3. Design tokens

### 3.1 Colour

| Token (`--site-…`) | Hex | Role |
|---|---|---|
| `paper` | `#F5F5FA` | Page background |
| `paper-raised` | `#FFFFFF` | Cards, product frames, inputs, palette |
| `paper-sunken` | `#ECECF4` | Stages behind product visuals, segmented controls |
| `line` | `#DADBE8` | Hairlines, dividers, table rules |
| `line-soft` | `#E7E7F0` | Lines inside white frames |
| `line-strong` | `#8A8BA6` | Form field borders, "not included" dash (3:1 non-text) |
| `ink` | `#16162E` | Headings, body on paper |
| `ink-2` | `#53546E` | Secondary text, leads |
| `ink-3` | `#6A6B85` | Captions, hints, group labels (paper and white only) |
| `indigo` | `#4A4DE0` | Primary action, links, slab base, focus ring |
| `indigo-deep` | `#3B3DC4` | Primary hover, text on tints, text on white buttons on indigo |
| `indigo-brand` | `#5B5FEF` | The logo colour. Logo and avatars only, never small text |
| `indigo-glow` | `#6466F4` | Radial light inside slabs |
| `lilac` | `#E4E5FF` | Body text on indigo |
| `lilac-2` | `#C9CBFF` | Large or decorative text on indigo only; heatmap level 1 |
| `indigo-tint` | `#E9E9FF` | Selected rows, indigo pills, mentions |
| `midnight` | `#111233` | Company band, footer |
| `midnight-raised` | `#1A1B45` | Panels on midnight |
| `midnight-line` | `#2C2D5E` | Lines on midnight |
| `on-mid` | `#F2F2FF` | Text on midnight |
| `on-mid-2` | `#A9AAD0` | Secondary text on midnight |
| `indigo-on-mid` | `#A9ABFF` | Links and icons on midnight |
| `ok` / `ok-fill` / `ok-tint` | `#0F7A55` / `#1EAE7C` / `#E3F5EE` | Approved, passed, done |
| `warn` / `warn-fill` / `warn-tint` | `#9A5800` / `#F2A93B` / `#FDF0DC` | In progress, over WIP limit |
| `bad` / `bad-fill` / `bad-tint` | `#C42B4A` / `#E5484D` / `#FBE6EA` | Blocked, failed, errors, didn't join |
| avatars | `#5B5FEF` `#EC6A52` `#1EAE7C` `#D9713C` `#9B59B6` | Initials avatars in miniatures (white 9.5px/600 text) |

`*-fill` colours are for dots, bars and icons, never text. `*-text` pairs: `ok`, `warn`, `bad` on their tints or on white.

### 3.2 Contrast (WCAG 2.1, computed)

| Pair | Ratio | Use |
|---|---|---|
| ink on paper / white | 16.3 / 17.6 | Body, headings |
| ink-2 on paper / white / sunken | 6.75 / 7.34 / 6.25 | Leads, secondary |
| ink-3 on paper / white | 4.77 / 5.18 | Captions, hints. **Not on `paper-sunken` (4.41): use ink-2 there.** |
| indigo on paper / white | 5.64 / 6.12 | Links, active states |
| indigo-deep on white / indigo-tint / lilac | 7.92 / 6.63 / 6.40 | Text on light tints, paper button label |
| white on indigo | 6.12 | Text in slabs, primary buttons |
| lilac on indigo | 4.94 | Body text in slabs |
| lilac-2 on indigo | 3.93 | Large text (≥24px) or decorative only |
| white on indigo-glow | 4.42 | **Don't put small text over the glow's hot spot.** Keep glows behind non-text areas (corners, behind the demo) |
| on-mid on midnight | 16.3 | Text on midnight |
| on-mid-2 on midnight / raised | 8.07 / 7.27 | Secondary on midnight |
| indigo-on-mid on midnight | 8.60 | Links on midnight |
| ok / warn / bad on their tints | 4.72 / 4.95 / 4.64 | Status pills |
| ok / warn / bad on white | 5.34 / 5.57 / 5.54 | Inline status text |
| line-strong on paper / white | 3.06 / 3.32 | Field borders, table dash (non-text 3:1) |
| indigo-brand on paper / midnight | 4.46 / 3.74 | Logo only |

Focus ring: 2px solid `indigo`, offset 3px (≥3:1 against paper and white). On indigo or midnight it becomes 2px solid white (`.site-on-indigo`, `.site-on-midnight` set this).

### 3.3 Surfaces

| Surface | Background | Text | Used for |
|---|---|---|---|
| Paper | `paper` | ink / ink-2 | Most sections |
| Indigo slab | indigo + two radial glows + grain + ribbon | white / lilac | Home hero, closing CTA on every page, pricing "Recommended" card, auth panel |
| Midnight band | `midnight` | on-mid / on-mid-2 | Home "built for companies", security layers, footer |
| Stage | `paper-sunken`, radius 24 | — | Behind product miniatures |
| Frame | white, 1px `line-soft`, radius 16, `sh-2` | ink | Product miniatures |

Slab background, exact values:
```css
background:
  radial-gradient(900px 560px at 88% -12%, #6466F4 0%, rgba(100,102,244,0) 62%),
  radial-gradient(760px 520px at -8% 112%, #3A3CC6 0%, rgba(58,60,198,0) 64%),
  #4A4DE0;
/* ::after grain: SVG feTurbulence (baseFrequency .85, 2 octaves) as a data URI,
   opacity .09, mix-blend-mode overlay, pointer-events none. Copy it from the prototype's .slab::after. */
```

### 3.4 Borders, radii, shadows

| Radius | px | For |
|---|---|---|
| `kbd` | 6 | Keycaps, small pills, badges |
| `chip` | 8 | Module chips |
| `field` | 10 | Inputs, small buttons (`btn-sm`) |
| `btn` | 12 | Buttons, menu button |
| `card` | 14 | Small cards, layer rows |
| `frame` | 20 | Plan cards, form cards, estimator (16 for product frames) |
| `stage` | 24 | Stages, panels; slabs on phones |
| `slab` | 32 | Indigo slabs on ≥640px |
| `pill` | 999 | "Try" chips, FAQ plus |

Lines are always 1px. The only 2px lines are the active-nav underline, the comparison table's header rule (1px ink) and focus rings.

| Shadow | Value | For |
|---|---|---|
| `sh-1` | `0 1px 2px rgba(22,22,46,.06), 0 1px 1px rgba(22,22,46,.04)` | Secondary buttons, chips |
| `sh-2` | `0 14px 34px -14px rgba(22,22,46,.22), 0 3px 8px -3px rgba(22,22,46,.07)` | Frames, estimator, cards that float |
| `sh-float` | `0 44px 90px -28px rgba(9,9,70,.6), 0 14px 28px -14px rgba(9,9,70,.4)` | Palette and answer card on indigo |

No glows, no coloured blur shadows on paper.

### 3.5 Spacing

Use this scale (px) and nothing in between: **4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 88, 96, 112, 128.**

| Thing | Desktop ≥1024 | Tablet 640–1023 | Phone <640 |
|---|---|---|---|
| Section padding (`site-band`) | 128 top/bottom | 96 | 72 |
| Tight section (`site-band-tight`) | 88 | 72 | 56 |
| Heading → lead | 20–28 | 20 | 20 |
| Lead → content | 40–48 | 40 | 32 |
| Column gap in two-column sections | 72 | stacked, 32–48 | stacked |
| Container side padding | 24 | 24 | 20 |
| Slab inner padding | 88 / 64 sides (hero) | 64 / 40 | 44 / 24 |

### 3.6 Type

Fonts stay as they are, loaded by `next/font` in `src/app/layout.tsx`: **Instrument Serif** (`--font-display`, 400 roman and italic), **Inter** (`--font-sans`) and **JetBrains Mono** (`--font-jetbrains-mono`). No new fonts. Instrument Serif's condensed, high-contrast letterforms carry the questions. Inter does all the work. Mono is only for IDs, keys and env values (`WEB-36`, `API_URL`).

On `.site`, set `font-feature-settings: "cv11" 1, "ss01" 1, "ss03" 1; letter-spacing: -0.006em; -webkit-font-smoothing: antialiased;`.

| Style | Family | Size / line-height / tracking | Use |
|---|---|---|---|
| `display-1` | Serif 400 | `clamp(54px, 7.4vw, 112px)` / .94 / −.022em. Phones: `clamp(48px, 15.5vw, 64px)` | Home hero, CTA slab (`clamp(48px, 6.4vw, 96px)`), page titles (`clamp(48px, 6vw, 92px)`) |
| `display-2` | Serif 400 | `clamp(40px, 5vw, 72px)` / 1 / −.016em | Section headings |
| `display-3` | Serif 400 *italic* | `clamp(32px, 3.3vw, 46px)` / 1.06 / −.01em | Questions (story chapters) |
| `display-4` | Serif 400 | `clamp(28px, 2.6vw, 36px)` / 1.1 / −.008em | Small statements ("Most teams stitch four tools together…") |
| `title` | Inter 600 | 22 / 1.3 / −.02em | Panel titles |
| `h-sans` | Inter 600 | 18–19 / 1.35–1.4 / −.015em | Item titles |
| `lead` | Inter 400 | 19 / 1.55 (17 on phones), max 34em | Intros |
| `body` | Inter 400 | 16 / 1.6 | Default |
| `small` | Inter 400–500 | 14–15 / 1.5 | Lists, footer, nav |
| `caption` | Inter 400 | 13 / 1.45, ink-3 | Tax notes, fine print |
| `ui` | Inter 400–600 | 11.5–13.5 | Inside product miniatures only |
| `mono` | JetBrains Mono 400–500 | 12 / 1.4, tabular | IDs and keys only |

Rules:
- Headings are sentence case, left-aligned and serif. No eyebrows or all-caps labels. Don't highlight one word inside a heading.
- A heading that is a question someone would really ask is set in italic with curly quotes. The opening quote hangs into the margin (`margin-left: -.4em`, `-.3em` on phones) so the letters align with the text below. Only questions get quotes.
- Numbers in prices and stats use `font-variant-numeric: tabular-nums`.
- Line length stays under ~75 characters (leads max 34em, legal text 68ch).
- Copy style: no middle-dot strings in running text (`·` is allowed only inside product UI, where the real app uses it, e.g. "Checkout · payment step"), no `→` in links or buttons, and no em-dash fragments.

### 3.7 Grid, containers, breakpoints

| Container | Rule |
|---|---|
| `site-wrap` | `max-width: 1248px; padding: 0 24px` (1200px content). Phones: 20px padding |
| Slab | `width: calc(100% - 32px); max-width: 1408px; margin: 8px auto 0`. Phones: `calc(100% - 16px)`, radius 24, top margin 4 |
| Slab content | `max-width: 1360px; padding: 88px 64px 72px` |
| Reading column | `max-width: 68ch` (legal), `34em` (leads) |
| Grid | 12 columns, expressed as `minmax(0, Nfr)` splits: 5/7 (story, keys, FAQ), 4/8 (swap), 6/6 (company), 7/5 (pricing head) |

Always use `minmax(0, …)` tracks. Plain `1fr` lets long product text push columns wider on phones.

| Breakpoint | Width | What changes |
|---|---|---|
| Phone | < 640 | One column; slab 8px inset; hero CTAs split 50/50; mobile palette sizes |
| Tablet | 640–1023 | Mobile header (menu button); story and ⌘K become stacked lists; FAQ stacks |
| Desktop | ≥ 1024 | Full nav; sticky story stage; ⌘K tabs + sticky panel |
| Wide | ≥ 1280 | Pricing cards 4-up (2-up below). The prototype uses 1180px. Use Tailwind `xl` (1280) |

Tailwind: `sm` (640), `lg` (1024) and `xl` (1280) cover everything. `md` isn't used.

### 3.8 Icons

`lucide-react` (already a dependency), 2px stroke, round caps. Sizes 16 (UI), 18 (list items), 20 (feature and practice icons). Colour `indigo` on paper, `indigo-on-mid` on midnight, `ink-3` for inactive rows. Icons are `aria-hidden` unless they are the only label.

### 3.9 Implementing the tokens

```css
/* src/styles/site.css (imported by (marketing)/layout.tsx and (auth)/layout.tsx) */
.site {
  --site-paper: 245 245 250;        --site-paper-raised: 255 255 255;  --site-paper-sunken: 236 236 244;
  --site-line: 218 219 232;         --site-line-soft: 231 231 240;     --site-line-strong: 138 139 166;
  --site-ink: 22 22 46;             --site-ink-2: 83 84 110;           --site-ink-3: 106 107 133;
  --site-indigo: 74 77 224;         --site-indigo-deep: 59 61 196;     --site-indigo-brand: 91 95 239;
  --site-indigo-glow: 100 102 244;  --site-lilac: 228 229 255;         --site-lilac-2: 201 203 255;
  --site-indigo-tint: 233 233 255;
  --site-midnight: 17 18 51;        --site-midnight-raised: 26 27 69;  --site-midnight-line: 44 45 94;
  --site-on-mid: 242 242 255;       --site-on-mid-2: 169 170 208;      --site-indigo-on-mid: 169 171 255;
  --site-ok: 15 122 85;             --site-ok-fill: 30 174 124;        --site-ok-tint: 227 245 238;
  --site-warn: 154 88 0;            --site-warn-fill: 242 169 59;      --site-warn-tint: 253 240 220;
  --site-bad: 196 43 74;            --site-bad-fill: 229 72 77;        --site-bad-tint: 251 230 234;
  --site-ease-out: cubic-bezier(.16, 1, .3, 1);
  --site-ease-in-out: cubic-bezier(.65, 0, .35, 1);
  --site-header-h: 68px;
  color-scheme: light;
  background: rgb(var(--site-paper)); color: rgb(var(--site-ink));
  font: 400 16px/1.6 var(--font-sans);
}
```

```ts
// tailwind.config.ts → theme.extend.colors (ADD only; nothing existing changes)
site: Object.fromEntries(
  ["paper","paper-raised","paper-sunken","line","line-soft","line-strong","ink","ink-2","ink-3",
   "indigo","indigo-deep","indigo-brand","indigo-glow","lilac","lilac-2","indigo-tint",
   "midnight","midnight-raised","midnight-line","on-mid","on-mid-2","indigo-on-mid",
   "ok","ok-fill","ok-tint","warn","warn-fill","warn-tint","bad","bad-fill","bad-tint"]
  .map((k) => [k, `rgb(var(--site-${k}) / <alpha-value>)`])
),
```

This gives utilities such as `bg-site-paper`, `text-site-ink-2` and `border-site-line/60`. Component CSS (slab, ribbon, palette demo, type styles, buttons, pills) goes in `site.css` as `site-*` classes. Layout can use Tailwind with px arbitrary values. Port prototype class names by adding the prefix (`.pill` → `.site-pill`). Give the prototype's one-letter classes real names: `.q` → `.site-question`, `.a` → `.site-answer`, `.n` → `.site-layer-num`/`.site-stage-name`, `.t` → `.site-pt-label`.

---

## 4. Motion

A visitor should notice one orchestrated moment (the hero search) and one guided scroll (the story). Everything else is a small response to an action. **No fade-up-on-scroll entrances on sections.**

| Name | What moves | Duration and easing | Trigger | Reduced motion |
|---|---|---|---|---|
| `search-demo` | Hero palette: query types 90ms/char after a 600ms pause → spinner 380ms → results (rows rise 4px + fade, 280ms, 30ms stagger) → hold 900ms → answer card fades (260ms) and rises 18px with scale .985→1 (500ms) while the palette lifts 6px → hold 5.2s → next query. | `ease-out` | Page load. **The first paint is query 1, fully resolved** (also the server-rendered and no-JS state). Autoplay starts after a 4.5s hold. | No autoplay; pause button hidden; caret hidden; chips switch answers instantly. |
| `demo-hold` | — | — | Autoplay pauses while the pointer is over the demo, keyboard focus is inside the demo or its chips, the demo is < 20% visible (IntersectionObserver), or the tab is hidden. Clicking a chip stops autoplay and runs that query. The pause button toggles autoplay (meets WCAG 2.2.2). | — |
| `story-crossfade` | Sticky stage views: opacity 360ms, translateY 14→0 over 520ms. | `ease-out` | IntersectionObserver on chapters with `rootMargin: -48% 0px -48% 0px` (the chapter crossing the middle of the viewport). | Instant swap. |
| `header-tint` | Header background `paper/0` → `paper/.86` + 14px backdrop blur + 1px line. | 200ms | `scrollY > 8` | Instant. |
| `menu-sheet` | Sheet fades 200ms; links rise 8px and fade, 320ms, 30ms stagger. | `ease-out` | Menu button | Instant. |
| `faq-plus` | Plus rotates 45° and fills ink. | 250ms `ease-out` | `<details>` toggle | Instant (content opens natively either way). |
| `press` | Buttons drop 1px. | 160ms | `:active` | Kept (no movement concern). |
| `hover` | Colour and border changes only. | 160ms | Hover | Kept. |

Durations: 160 (micro), 200–360 (fades), 500–520 (movement). Easings: `--site-ease-out` for everything that arrives, `--site-ease-in-out` for anything that travels and returns.

Reduced motion: wrap all motion in `@media (prefers-reduced-motion: no-preference)`, or add the prototype's global override (`animation/transition-duration: .01ms !important`) inside `.site`. The JS islands also read `matchMedia("(prefers-reduced-motion: reduce)")` and switch to the instant paths above.

framer-motion is **not** needed. Every animation above is CSS transitions and keyframes driven by a `data-state` attribute or class.

---

## 5. Components

Server components unless marked **client island**. File paths are suggestions; see §7.

### 5.1 `SiteHeader` (client island: scroll state + mobile menu)

- **Anatomy:** logo (`/logo-large.png`, 24px tall) + "IFlow" (19px/600, −.02em) → nav **Product** `/features`, **Pricing**, **Security**, **Contact** (15px ink-2; hover ink; active = ink + 2px indigo underline flush with the link bottom, set via `aria-current="page"`) → right: **Sign in** (text button 15px ink-2, hover bg ink/5%) and **Get started free** (`btn-primary btn-sm`) → `/signup`.
- **Behaviour:** `position: sticky; top: 0; height: 68px; z-index: 40`. Transparent at the top; tinted after 8px of scroll (`header-tint`). On the homepage the hero slab starts 8px below it.
- **< 1024px:** the nav and the two actions hide. Show **Get started** (`btn-sm`) and a 44×44 menu button (`aria-expanded`, `aria-controls="site-menu"`, `aria-label` "Open menu" / "Close menu", icon swaps between menu and X).
- **Mobile menu sheet:** `position: fixed; inset: 68px 0 0 0`, paper background, `role="dialog" aria-modal="true" aria-label="Menu"`. Four links, each with a serif 36px label and a 14px ink-3 descriptor, 18px vertical padding, hairline between them:
  - Product: "Boards, Page Tracker, Meetings and Wiki"
  - Pricing: "Free for up to 10 people"
  - Security: "How each company's data stays separate"
  - Contact: "Book a demo or ask us anything"
  At the bottom, **Sign in** (secondary) and **Get started free** (primary), 50/50, with `env(safe-area-inset-bottom)` padding.
- **Menu a11y:** opening moves focus to the first link. Tab cycles through the menu button and the sheet only. Esc closes. Body scroll locks. Closing returns focus to the menu button. The menu also closes on route change (`usePathname` effect) and when the viewport reaches ≥ 1024.
- Skip link "Skip to content" before the header: hidden until focused, then an ink pill at top-left.

### 5.2 `SiteFooter`

Midnight background, on-mid-2 text. Grid `1.5fr 1fr 1fr 1fr`, gap 40, padding 72/56. Column 1: logo, "IFlow" in on-mid, tagline "Plan the work, track every page to done, and keep the team on the same page." (14.5px, max 280px). Columns **Product**, **Company** and **Legal** keep today's links and hrefs (`MarketingFooter.tsx` COLUMNS). Headings are 14px/600 on-mid; links are 14.5px and turn on-mid on hover. The base row has a 1px midnight-line top border: "© {year} Imaginum. All rights reserved." and "IFlow by Imaginum", 13px. Tablet: brand spans the full width above three columns. Phone: two columns, and the base row stacks.

### 5.3 `Slab` + `Ribbon`

- `<Slab>` renders a `<section>` with the slab background (§3.3), `isolation: isolate; overflow: hidden; border-radius: 32px` (24 on phones) and white text. Add the class `site-on-indigo` so focus rings turn white.
- `<Ribbon>`: an inline SVG (`viewBox="0 0 420 800"`) with three paths: two front faces and the darker back face of the fold, plus a 1.5px white/22% crease line. It uses two linear gradients (`rb-front`: white 22%→6% opacity; `rb-back`: indigo-deep 55%→10%). Copy the `<symbol id="ribbon">` and its gradients from the prototype. Render it once per page in a hidden sprite or inline per slab. It is `aria-hidden`, `pointer-events: none`, `z-index: -1`, `rotate(-34deg)`.

| Placement | Width | Position |
|---|---|---|
| Home hero | 760 | right −150, top −330 |
| CTA slab | 620 | right −60, top −260 |
| Auth panel | 640 | right −170, top −200 |

### 5.4 Buttons and links

| Variant | Look | Hover | Where |
|---|---|---|---|
| `primary` | indigo bg, white text, inset top highlight `rgba(255,255,255,.18)` + `0 1px 2px rgba(22,22,46,.2)` | indigo-deep | Paper surfaces |
| `secondary` | white bg, ink text, 1px `#D4D5E3`, `sh-1` | border line-strong | Paper surfaces |
| `paper` | white bg, indigo-deep text | lilac bg | On indigo (the main CTA in slabs) |
| `outline-light` | transparent, white text, 1px white/55% | white/10% bg, white border | On indigo or midnight (second action) |

Sizes: **md** 48px tall, padding 0 22, radius 12, 16px/500. **sm** 38px, padding 0 15, radius 10, 14.5px. `:active` moves 1px down. Disabled: opacity .5, no pointer events. Labels are verbs in sentence case with no icons or arrows: "Get started free", "Book a demo", "Talk to sales", "Start 14-day trial", "Send", "Continue". On phones a pair of buttons in a slab splits 50/50.

Export a server-safe class helper (`siteButton(variant, size)` in `src/components/site/button.ts`) so `next/link` can look like a button, the same pattern as `buttonStyles()` in the ui kit.

**Text link** `site-link`: indigo, 500, 1px underline offset 4px in indigo/40%, full indigo on hover. On midnight: indigo-on-mid with underline at 45%.

### 5.5 Section heading

`<SectionHead title lead? as="h2">`: serif `display-2`, left-aligned, lead below (gap 20). There is no eyebrow prop. When a section needs a side action (for example "Compare plans" next to the pricing strip), put the heading and the link in a flex row aligned to the baseline, and stack them on phones.

### 5.6 Product miniatures (server; decorative)

Small, static recreations of real IFlow screens. They are always `aria-hidden="true"`, and the surrounding text carries the information.

- **Frame:** white, radius 16, 1px line-soft, `sh-2`. A 44px top bar holds the 16px logo, a 12.5px ink-3 breadcrumb with the last crumb in ink/500 ("Website relaunch / Page Tracker"), and an avatar stack on the right.
- **Pill:** 22px tall, radius 6, 12.5px/500, 6px dot in `currentColor`. Tones: `ok` (Approved, Done, Pass), `warn` (In progress), `bad` (Blocked, Fail), `indigo` (Ready for review), `plain` (Not started, no dot).
- **Avatar:** 22px circle (18 inside board cards), white initials 9.5px/600, avatar colours from §3.1.
- **Kbd:** 20px, radius 6, 1px line, paper bg, 11px/500 ink-3.
- **Column ring:** 13px circle for column meaning: todo = dashed grey, in progress = half-filled warn, in review = ¾ indigo, done = solid ok.

**Truth rules for miniatures:**
- Use the app's real labels only: statuses (`Not started`, `In progress`, `Blocked`, `Ready for review`, `Changes requested`, `Done`), workstreams (Design, Development, Testing), test results (pass, fail, not run), bug severities (Low, Medium, High, Critical), nav names (My Tasks, Page Tracker · Reviews, People, Reports, Environments, GitHub Tracker, Project Expenses, Admin), roles (Admin, Manager, Member).
- Attendance shows join and leave times and "Didn't join". It never says "late", because the app doesn't compute lateness.
- People and data are fictional and stay consistent across the site: **Anika** (AK, coral, design), **Rahul** (RS, indigo, development), **Meera Joshi** (MJ, green, testing), **Dev** (DV, plum, lead and reviewer). Project "Website relaunch", board "Engineering", issue `WEB-36` "Fix Safari date picker", pages Home / Pricing / Checkout · payment step / Account settings / Order history / Help centre. The auth invite example uses "Acme Studio". Never use a real company name.

### 5.7 `HeroSearchDemo` (client island; the signature moment)

- **Palette** (white, radius 16, `sh-float`):
  - Input row: 56px; search icon (a spinner while `searching`); query 17px; 2×21px indigo caret blinking (1.05s, steps(1)); placeholder "Search issues, people, wiki, pages…"; `esc` keycap.
  - List: fixed **276px** height so nothing jumps. Group labels 12.5px/500 ink-3 ("Go to", "Page Tracker", "Issues", "Wiki", "People"). Rows 40px, radius 10, 15px, icon ink-3, hint at the right in 12.5px ink-3 (board name for issues, `@username` for people). The active row has bg `#EFEFF7`, an indigo icon and a ↵ glyph, and turns `indigo-tint` when the answer opens.
  - Footer: 38px, "↑ ↓ to move", "↵ to open" with keycaps.
- **Answer card** (white, radius 16, `sh-float`): absolutely positioned at `top: 300px; left: 24px; right: -24px` (≤1180: right −8), overlapping the bottom of the palette. Reserve 200px under the palette (`padding-bottom`).
- **Four answers.** Copy the content verbatim from the prototype's `.answer` blocks and its `QUERIES` constant:
  1. `checkout` → Page Tracker card "Checkout · payment step" (In progress). Three workstream cells: Design / Anika / Approved, Development / Rahul / Ready for review, Testing / Meera / Blocked. Test-case bar "18 of 24 passed". Red line "2 open bugs block completion".
  2. `release` → Wiki page "How we release" (crumb "Wiki / Engineering"). Three numbered steps, live cursors labelled Anika and Rahul inside the text, and the live line "2 people editing, all changes saved".
  3. `meera` → Person: Meera Joshi, "@meera, Development", "Active now". Stats 4 Open / 15 Done this month / 93% On time. 26-column activity heatmap.
  4. `safari` → Issue `WEB-36` "Fix Safari date picker" (In Progress). Meta: a "Bug" label, "High priority", "Due Thu", assignee RS. A comment from Rahul, "2 min ago": "Fix is up. @Meera can you retest on iPhone before the release?"
- **Try row** under the demo: label "Try" (lilac), four chips (34px, radius 999, white/32% border; `aria-pressed`; pressed = white bg, indigo-deep text), and a 34px round pause/play button at the right (`aria-pressed`, `aria-label` "Pause the example" / "Play the example").
- **A11y:** the palette and cards are `aria-hidden`. The chips and pause button are real buttons. A visually hidden `aria-live="polite"` paragraph is filled **only after a chip click** with that query's `say` sentence (in `QUERIES`), so autoplay never chatters at screen readers.
- **Phones (< 640):** the input row is 52px; the list is 252px with 38px rows; the palette footer is hidden. The answer card is positioned `top: 290px; left: 10px; right: 10px`, and the demo reserves `padding-bottom: 236px` so switching answers never shifts the page. Workstream cells become rows (`96px | 1fr | auto`) showing avatar initials only. The Try row scrolls sideways with edge masks.
- **Implementation:** render the four answer cards server-side as children (static markup) and pass them to the client island, which only toggles `data-state` on the wrapper and `data-shown` on cards. The island needs no data fetching. Use a single `async` loop with a cancellation token, as in the prototype's `run()`.

### 5.8 `StoryStage` (client island for IntersectionObserver only)

- **Desktop ≥ 1024:** grid `5fr | 7fr`, gap 72. The left column holds the chapters (each `min-height: 72vh`, content vertically centred). The right column holds a sticky stage (`top: 68 + 28px; height: min(640px, 100vh − 124px); min-height: 520px`, paper-sunken, radius 24, padding 22) containing one Frame. Its breadcrumb and view change with the active chapter (`story-crossfade`).
- **Chapter anatomy:** module chip (30px, radius 8, white, 1px line, `sh-1`, 15px indigo icon + 13.5px/500 ink-2 label) → question (`display-3`, italic, hanging quote) → answer (19px/1.65 ink, max 30em, with inline pills) → three facts (15px ink-2, 7px indigo rounded-square bullets).
- **Views:** Board (four columns with rings, WIP "3/3" shown in warn when at the limit, the focused card has an indigo ring and a comment bubble), Page Tracker (page list + detail with a Stage / Owner / Reviewer / Status table, test-case and bug cards; owner and reviewer are avatar-only with `title` "Owner: X" / "Reviewer: X"), Meetings (sprint planning; two sessions with join–leave times and "Didn't join"; next session line), Wiki (doc with live cursors and an ordered list).
- **< 1024:** the stage is hidden. Each chapter renders its own view in a paper-sunken box (radius 20, padding 14) **below** the facts. Render the view component twice on the server (stage + inline) and show one with CSS. Don't clone with JS. On phones, the board shows only its two middle columns, and the tracker hides the page list.

### 5.9 `ShortcutTabs` (client island)

- **Desktop:** grid `5fr | 7fr`. Left: heading, lead, two 56px keycaps (`⌘` `K`; show `Ctrl` `K` when `navigator.platform` isn't Mac), then a white panel listing **Go to** items as a vertical `role="tablist"` (`aria-orientation="vertical"`). Each tab is 44px with an icon, a label and a right hint. Right: a sticky `tabpanel` (paper-sunken, radius 24, padding 28, min-height 520) with a mini Frame, an h3 (22px/600) and a description (16px ink-2).
- **Keyboard:** roving tabindex. ↑ ↓ / Home / End move focus, and selection follows focus. On pointer devices ≥ 1024 selection also follows hover (like the real palette). Click selects.
- **< 1024:** a plain list (no tabs) with an icon, a bold label and the one-line description. No panels.
- **Items** (label, hint, description; all from the real nav and features page):

| Label | Hint | Panel description |
|---|---|---|
| My Tasks | Your work, across projects | Everything assigned to you across projects, grouped by status, board or due date. |
| Page Tracker · Reviews | Waiting for your sign-off | Design, development and testing work waiting for your sign-off, in one queue. Approve it or ask for changes. |
| People | Workload and presence | What each person has open, what they finished this month and how often they deliver on time, so leads can rebalance work early. |
| Reports | Throughput and on-time delivery | Throughput, on-time delivery and workload by person and board. |
| Environments | Encrypted project variables | Project environment variables, encrypted at rest, with separate read and write access. |
| GitHub Tracker | Commits and contributors | Recent commits, contributors and activity for each project's repository. |
| Project Expenses | Shared costs, split | Log shared team costs and split them between people. |
| Admin | Roles and board access | Invite people by email, set roles (Admin, Manager, Member) and choose who can open each board. |

### 5.10 `LayersDiagram` (server)

Used on midnight (home "built for companies" and security). It is a `<figure>` on midnight-raised (radius 24, padding 32, 1px midnight-line) with a caption (14px on-mid-2) and a request marker (an indigo-on-mid dot with a 4px halo, then text). Below it, an `<ol>` of three layer rows (radius 14, 1px midnight-line, faint white gradient). Rows step in by 12px each, joined by a 2px vertical line fading from indigo-on-mid, with short horizontal connectors. Layer number badge: 28px, radius 8, indigo-on-mid at 14% bg, mono 13px. The third layer gets an indigo-on-mid/40% border (the database is the last wall). Phones: no step-in. The numbers are justified because a request passes the layers in order.

### 5.11 Pricing components

- **`PriceStrip`** (home): a 4-column strip on paper with a 1px ink rule on top and hairline column dividers (2×2 on phones). Each column: plan name (15px/600), price (serif 48px, 40 on phones; "Free" / `formatPrice(249)` / `formatPrice(449)` / "Custom"), per line (blurb for Free and Enterprise, "per person / month" for paid), seats (ink-3). Team's price is indigo with a small "Recommended" tint badge. All values come from `PLANS`.
- **`PlanCards`** (pricing page): 4-up at ≥ 1280, 2-up at 640–1279, 1-up on phones. Each card is a **subgrid** spanning 7 rows (name, blurb, price, seats, estimate, CTA, features) so prices, buttons and lists line up across cards. White, 1px line, radius 20, padding 28/24.
  - **Team** (the `highlighted` plan) is an indigo card: radial glow kept to the top-right corner (`300px 220px at 100% 0%`, glow at 85%), white text, lilac secondary text, a white "Recommended" badge in indigo-deep and a `paper` CTA. Feature checks are 6×10 rotated borders in indigo (white on Team). The first feature ("Everything in …") is ink/500.
- **`TeamSizeEstimator`** (client island; optional, see §9): a white card (radius 20, `sh-2`, padding 24). Label "How many people will use IFlow?", then a range input and a number input (1–5000). The slider has four equal segments, one per plan band (1–10, 11–100, 101–500, 501–1000), so small teams get as much travel as big ones. Under it, a four-cell band legend (Free 1 to 10, Team 11 to 100, Business 101 to 500, Enterprise 500+), with the current band in indigo-deep and a 2px top rule. Output (`aria-live="polite"`):
  - Free band: "**N people** fits the Free plan. Need Meetings, Reports or reviews in Page Tracker? Team is ₹X a month."
  - Team/Business band: "**N people** on Team: ₹249 × N = **₹X** a month, before taxes."
  - Enterprise band: "For **N people**, Enterprise pricing is set with you. Talk to us"
  - It also fills each card's estimate row: "✓ ₹X a month for N people", "✓ Free for N people", "Fits up to 10 people" (muted when the team is over the limit), "For teams of more than 500" / "✓ Priced with you for N people".
  - Use `formatPrice()` (en-IN grouping). Default: 40 people. Prices and limits come from `PLANS` (add a numeric `maxPeople` next to `seats`, see §7).
- **`ComparisonTable`** (server + tiny client picker): rows are derived **mechanically** from `PLANS.features`. Drop each "Everything in X" line; a plan includes its own features plus every earlier plan's. A feature ending in "(on the roadmap)" shows its name without the suffix and an "On the roadmap" grey tag instead of a check. Add two rows on top: "Workspace size" (from `seats`) and "Price per person / month". Group rows with serif 28px group headings, using a small map in the pricing page:

| Group | Features |
|---|---|
| People | Workspace size, Price per person / month |
| Plan and track | Boards, My Tasks and Overview · Unlimited projects and boards · Reports and workload views |
| Deliver | Page Tracker and team wiki · Page Tracker with reviews, bugs and test cases · Meetings with Google Calendar and Meet attendance |
| Work together | Comments, mentions and notifications · Invite by email, roles and board access |
| Admin and security | Audit log · Environments with access control · Dedicated database option · SSO |
| Support and billing | Email support · Priority support and onboarding call · Custom contract and invoicing |

  - Cells: included = 22px indigo circle with a white check plus visually hidden text "Included". Not included = 12×2 `line-strong` dash plus hidden "Not included". The Team column gets a 6% indigo wash. The header row is sticky under the site header (blurred paper) with a 1px ink rule. Real `<table>`, `<caption class="sr-only">`, `scope="col"`, `scope="row"` and `scope="colgroup"` on group rows.
  - **Phones:** the header row is hidden. A sticky segmented control (`role="radiogroup"`, four `role="radio"` buttons, arrow keys move) picks which plan column shows (default Team). Only feature + one plan column remain.
- If any feature string in `content.ts` changes, the table follows automatically. Only the group map needs care.

### 5.12 `Faq`

Grid `5fr | 7fr` (stacked < 1024). Left: heading. Right: native `<details>`/`<summary>` list with hairlines. The summary is 17px/500 (16 on phones), padding 22 0, with a 28px round plus button at the right (1px line) that rotates 45° and fills ink when open. Answers are 16px/1.65 ink-2, max 34em. Content comes from `FAQ` in `content.ts`. The security answer's "See the Security page for details." may become a `site-link` to `/security` without changing the words.

### 5.13 `CtaSlab`

An indigo slab, content grid `1fr auto` aligned to the bottom (stacked < 1024). Left: `display-1` at `clamp(48px, 6.4vw, 96px)`. Right: `paper` + `outline-light` buttons. Padding 112/64/104 (88/40/80 tablet, 64/20/56 phone). It sits inside a wrapper whose background is `linear-gradient(paper 0 50%, midnight 50% 100%)`, so the slab rests across the seam into the midnight footer. Every page except auth ends this way.

| Page | Title | Sub | Buttons |
|---|---|---|---|
| Home, Product, Pricing | Plan the work. / Ship every page. | Free for up to 10 people. Set up in five minutes. | Get started free (`/signup`) · Talk to sales (`/contact`) |
| Security | Questions about security? (existing) | We'll walk your IT team through how IFlow handles your data. (existing) | Talk to us (`/contact`) · Get started free |
| Contact, legal | none: footer only | | |

### 5.14 Forms (contact, auth)

The ui-kit components stay (forced light theme, §2). Restyle the control box with a scoped wrapper `.site-form` in `site.css` (specificity beats single Tailwind utilities):

- Inputs, selects: 46px tall, radius 10, 1px `line-strong` border, white bg, 16px text (16px also stops iOS zoom), padding 0 14. Textarea: min-height 140, padding 12 14.
- Hover: border ink-3. Focus: border indigo + `0 0 0 3px rgba(74,77,224,.2)`, no outline. Invalid (`aria-invalid="true"`): border bad, focus halo `rgba(196,43,74,.18)`.
- Labels 14px/500 ink, gap 7. Hints 13.5px ink-3. Errors 13.5px bad with a 15px alert icon. If the ui-kit `Field` markup can't be targeted cleanly, keep its label/hint/error styling and restyle only the controls.
- The submit button is the site `primary` md (48px), full width in auth, auto width in contact.
- The password reveal is a 38×38 ghost button inside the input on the right, `aria-label` "Show password" / "Hide password" (already in `PasswordInput`; restyle only).

### 5.15 `LegalLayout`

Paper. The header row has the H1 in serif `display-2` (existing text) and "Last updated {UPDATED}" (14px ink-3). Body grid `240px | minmax(0, 68ch)`, gap 72:
- The left is a sticky table of contents (`top: 68 + 32`) titled "On this page" (14px/600), listing the section headings (14px ink-2, 6px vertical padding; the current one is ink with a 2px indigo bar at the left). Scroll spy is a small optional client island; the TOC works without it.
- The right is the existing text. Section H2s are sans 20px/600, −.015em, 56px top margin, with existing numbering kept ("1. Who we are"). Paragraphs are **16px/1.7 in ink** (long reading needs full contrast). Lists use 6px indigo dots. Links are `site-link`.
- `< 1024`: the TOC becomes a `<details>` "On this page" box (white, radius 14, 1px line) above the text.
- Section ids are slugified headings, so the TOC can link to them.

### 5.16 `AuthShell` (restyled; same props `{ children }`)

- **Layout:** flex row, full viewport height. The left form column is `flex: 1 1 46%`, padding 0 56. Top bar is 84px: logo + "IFlow" on the left, "Back to the website" (14px ink-2) on the right. Main is centred; the content column is **max 380px**. Footer is 64px: "© {year} Imaginum" and Terms / Privacy, 13px ink-3.
- **Right panel** (≥ 1024 only, `aria-hidden`): `flex: 0 0 54%; max-width: 780px; padding: 12px`, **sticky full height**. Inside is an indigo slab (radius 32) with the ribbon, padding 56, contents spaced between top and bottom:
  - top: "IFlow by Imaginum" (14px lilac), statement **"Ship every page, / with a name on it."** (serif `clamp(52px, 4.6vw, 72px)`/.98 white; existing copy), lead "Boards for the day-to-day, a page-by-page tracker for delivery, and a wiki the team keeps current, in one place." (17px lilac, max 26em)
  - bottom: the Page Tracker answer card from the hero (Design Approved / Development Ready for review / Testing Not started, "Design approved by Dev, 2 hours ago"), with a translucent white sheet peeking 14px above it
- **Page content inside the shell:** H1 serif 44px/1.02 (38 on phones), sub 15.5px/1.55 ink-2 (12px gap), form 32px below with 20px between fields, then the alternative-path paragraph separated by a 1px line (32px above, 24px padding).
- **"Check your email" states** (forgot password, verify email): a 48px ok-tint rounded square (radius 14) with a 20px mail icon in `ok` sits above the H1.
- **Phones:** the form starts at the top (no vertical centring), 20px side padding, top bar 68px.
- **Copy:** all titles, subtitles, labels, hints, errors and notices stay exactly as in the existing auth pages. Only typography changes (for example `text-[24px] font-semibold` → `site-auth-title`).

---

## 6. Page blueprints

"Keep" means the text stays word for word. The source file is given for each section.

### 6.1 Home `/`, `(marketing)/page.tsx`

Metadata: keep the current `metadata` export unchanged.

| # | Section | Surface | Desktop | Phone |
|---|---|---|---|---|
| 1 | **Hero** | Indigo slab | Grid `1fr / 1.06fr`, gap 56. Left: H1 **“Where are we / on this?”** (`display-1`, white, hanging quote, line break after "we"). Lead: "IFlow keeps your boards, page-by-page delivery tracking, meetings and team wiki in one workspace, so the answer is always one search away." CTAs **Get started free** (`paper`, `/signup`) and **Book a demo** (`outline-light`, `/contact`). Note: "Free for up to 10 people. 14-day Team trial, no card needed." (14px lilac; build the 14 from `TRIAL_DAYS`). Right: `HeroSearchDemo` + Try row. | One column: copy, then demo. H1 48–64px. CTAs 50/50. |
| 2 | **Swap** | Paper, tight band | Grid `4fr / 8fr`. Left: `display-4` "Most teams stitch four tools together. IFlow is one workspace." Right: 2×2 hairline grid. Each cell has "Instead of …" (14.5px ink-3) above the IFlow answer (19px/600 ink with an 18px indigo icon). | One column list. |
| 3 | **Story** | Paper | Heading "The answer lives with the work." Lead: "Each part of IFlow answers its own version of the question, so nobody has to chase a status update." Then `StoryStage` with 4 chapters (below). | Chapters stacked, visual under each. |
| 4 | **⌘K** | Paper | `ShortcutTabs`. Heading "Everything else is one shortcut away." Lead: "Press ⌘K, or Ctrl K on Windows, anywhere in IFlow to jump to a page, board or project, or to search issues, people, the wiki and the Page Tracker." | Plain list. |
| 5 | **Built for companies** | Midnight | Grid `6/6`. Left: heading "Ready for a team of 50 on day one." + three items (40px midnight-raised icon tile + title + body). Right: `LayersDiagram` (caption "How a request stays inside your workspace", marker "A request from your workspace", three layers, link "Read how IFlow keeps data separate" → `/security`). | Stacked. |
| 6 | **Pricing strip** | Paper | Heading "Free for small teams. / Simple per-person pricing as you grow." with link "Compare plans" → `/pricing`. `PriceStrip`. Note: "Every paid plan begins with a 14-day trial, no card needed. Prices are per active person per month and exclude applicable taxes." | 2×2. |
| 7 | **FAQ** | Paper | `Faq` with heading "Questions teams ask us". | Stacked. |
| 8 | **CTA** | Indigo slab across the footer seam | `CtaSlab` (home copy). | |

**Swap items** (was → now, with icon):
1. Instead of a ticket tracker for tasks and sprints → **Boards, My Tasks and Reports** (kanban)
2. Instead of a chat app to ask who's doing what → **Comments, mentions and notifications** (message)
3. Instead of a docs tool for specs and how-tos → **A live team wiki** (book)
4. Instead of a spreadsheet to track pages and QA → **Page Tracker, with reviews and test cases** (layers)

**Story chapters** (module chip / question / answer / facts):

1. **Boards**, *“Who has the payment step?”* "Rahul, due Thursday. It's In Progress on the Engineering board, and a comment on the ticket asks Meera to run the card tests."
   - Priorities, due dates, labels and several assignees per ticket
   - WIP limits that flag overloaded columns
   - Name columns your way, and reports still know what "done" means
2. **Page Tracker**, *“Can the checkout page ship?”* "Not yet. Design is [Approved], development is [Ready for review], and testing is [Blocked] by two open bugs."
   - Design, development and testing, each with an owner and a reviewer
   - Test cases with pass or fail, and bugs that block completion
   - Mirrored to board tickets, with a full history of who changed what
3. **Meetings**, *“Who made it to sprint planning?”* "Rahul, Meera and Dev joined. Anika didn't. IFlow took the attendance from Google Meet, so nobody had to."
   - Invites and Meet links go out through Google Calendar
   - One-off and recurring meetings, and you can move or cancel a single date
   - Who joined and when, kept for every meeting
4. **Wiki**, *“Where's the release checklist?”* "In the Engineering wiki. Anika and Rahul are editing it right now, and everyone sees each change as it's typed."
   - Live collaborative editing
   - One wiki per project, next to the work it describes
   - Headings, lists, quotes and code blocks

**Built-for-companies items:**
- **Invite by email**: "Admins invite people in bulk, set roles (Admin, Manager, Member) and see every seat in use." (The invite modal takes up to 50 emails at once and shows seats left.)
- **Your data stays yours**: "Every workspace is separated in the app and in the database itself."
- **An audit log of admin actions**: "Invites, joins, role changes, deactivations and workspace changes are recorded with who did them and when." (Matches the `audit()` actions in code.)

**Layers** (shortened from the security page; the full text stays on `/security`):
1. Every query is scoped to your workspace. "The app adds your workspace to every read and write."
2. New records always land in your workspace. "Whatever a request contains, records are stamped with yours."
3. The database itself refuses cross-company links. "PostgreSQL triggers reject them, even if app code had a bug."

The homepage drops these current sections: PILLARS, SPLIT, the alternating FeatureRows and the old CtaBand. They are replaced by the sections above.

### 6.2 Product `/features`, `(marketing)/features/page.tsx`

Metadata: keep.

1. **Page head** (paper, padding 88/56): H1 "Everything your team needs to ship, in one workspace." (keep; `display-1` at `clamp(48px, 6vw, 92px)`, max 12em). Lead: keep the existing intro ("IFlow combines the planning of a tracker…").
2. **Section nav** (client island, sticky at `top: 68px`, blurred paper, 1px line bottom): links Boards, Page Tracker, Meetings, Wiki, People, And more, pointing at the existing ids (`#boards`, `#page-tracker`, `#meetings`, `#wiki`, `#people`, `#more`). Active link: ink + 2px indigo underline, `aria-current="location"`, from an IntersectionObserver scroll spy. Phones: a horizontal scroller with edge masks.
3. **Five module spreads**, one per existing FeatureRow, in the same order and with the same ids. Spread anatomy:
   - Header row, grid `5fr / 7fr`. Left: module chip (as in the story) + H2 (`display-2`, existing title). Right: existing body (19px ink-2) + existing points as a fact list.
   - Below: a full-width stage (paper-sunken, radius 24, padding 40, 20 on phones) with a **large** miniature built from the same view components as the home story, at about 1.4× the frame size.
   - Pinned to the visual: 2–3 annotations (12.5px/500 ink in a white pill with a 1px line, joined to the UI element by a 1px indigo leader with a 5px dot). Text comes from that row's points. On phones and tablets the annotations hide, because the points list already covers them.
   - **Page Tracker** sits inside an indigo slab instead of paper (it's the feature only IFlow has). Its header text turns white/lilac, and the stage turns white/10%.
   - Spread order and visuals: Boards (board view), Page Tracker (tracker view), Meetings (meeting view), Wiki (wiki view), People (person card + 26-week heatmap + stats, from the hero's `meera` answer at full size).
4. **And more** `#more` (paper): H2 "The small things that save hours." (keep). A 3×2 hairline grid (no cards; 1px line between cells, 32 padding). Each cell: 20px indigo icon, title 18px/600, body 15px ink-2. Content from `MORE` (keep bodies). **Copy change:** rename "GitHub overview" → "GitHub Tracker" and "Expenses" → "Project Expenses" to match the app's nav. Below the grid: the roadmap note, verbatim, 15px ink-2, with "On the roadmap:" in ink/600.
5. **CTA slab** (home copy).

**Copy correction (truthfulness):** the Meetings point "Joined, late and missed, per person" claims lateness, which the app doesn't compute. Replace it with **"Who joined, when, and who didn't"**.

### 6.3 Pricing `/pricing`, `(marketing)/pricing/page.tsx`

Metadata: keep. See `prototype/pricing.html`.

1. **Head** (paper, padding 88/56): grid `7fr / 5fr`, aligned to the bottom. Left: H1 "Simple pricing that grows with your team." (keep; `clamp(48px, 6vw, 92px)`, max 9.5em) and lead "Start free. Every paid plan begins with a 14-day trial, no card needed." (keep). Right: `TeamSizeEstimator`. Stacked under 1024.
2. **Plan cards** (`PlanCards`), then the tax note "Prices are per active person per month and exclude applicable taxes." (keep, caption).
3. **Compare every plan** (`display-2`) + `ComparisonTable`.
4. **Frequently asked questions** (`Faq`, same `FAQ` data).
5. **CTA slab** (home copy).

Copy change: the **"Most popular"** pill becomes **"Recommended"**. We have no data showing which plan is most popular.

### 6.4 Contact `/contact`, `(marketing)/contact/page.tsx` + `ContactForm.tsx`

Metadata, server action (`submitContact`), honeypot field, validation, `SIZES`, the `?plan=` preset and the success state: **all unchanged**.

- Paper, padding 88/96. Grid `5fr / 7fr`, gap 72 (stacked under 1024, form second).
- Left: H1 "Let's get your team set up." (keep; `display-1` at `clamp(48px, 5.4vw, 84px)`), intro (keep, lead). Then the existing three items (A 30-minute demo / Hands-on onboarding / A real person to ask) as a list with hairlines and 20px indigo icons. The email address is a `site-link` (`mailto:`).
- Right: form card (white, radius 20, 1px line-soft, `sh-2`, padding 32, 24 on phones) wrapped in `.site-form`. Fields as today. Name + email and company + team size pair up in two columns on ≥ 640. The submit button "Send" is `primary` md. With a `?plan=` preset, a small indigo-tint badge above the form reads "Business plan" / "Enterprise plan" (the plan name from `PLANS`).
- Success state: same words; the H2 becomes serif 44px, with the ok-tint icon square from §5.16 above it.
- No CTA slab; the footer follows.

### 6.5 Security `/security`, `(marketing)/security/page.tsx`

**Wording unchanged.** Restyle only.

1. Head (paper): H1 "Your company's data stays your company's." (`display-1` page size), intro (keep, lead, max 34em).
2. **Midnight band:** `LayersDiagram` at full width with the **full** `LAYERS` titles and bodies. Titles keep their "1." / "2." / "3." exactly as written, so on this page the layer rows have no separate number badge. The caption "How a request stays inside your workspace" and the marker "A request from your workspace" are the only new words. Drop them if the lead wants zero additions.
3. Paper band: H2 "How we protect accounts and data" (keep). `PRACTICES` as a 3×2 hairline grid (as on the Product page's "And more"), with icons kept.
4. Disclosure callout (keep text): white, radius 20, 1px line, padding 28, a 20px shield icon in indigo on the left, `site-link` for the email.
5. CTA slab: "Questions about security?" / "We'll walk your IT team through how IFlow handles your data." (keep).

### 6.6 Privacy `/privacy` and 6.7 Terms `/terms`

**Wording unchanged.** Keep `export const dynamic = "force-static"` and the metadata. Both use `LegalLayout` (§5.15). Privacy's `Section` component and Terms' `SECTIONS` array provide the TOC entries. The "9. Contact" block in Terms becomes the last TOC entry.

### 6.8 Auth pages, `(auth)/*`

The pages are listed in §5.16. Only `AuthShell` and the typography classes change. Form components, server actions, redirects, rate-limit messages, `signupsOpen` handling, `TRIAL_DAYS`, the invite token flow, the "signed in as" branches and `SignOutButton` all stay untouched. `(auth)/layout.tsx` adds the `site.css` import, and `AuthShell` gets the `.site` class (the `TopLoader` stays).

### 6.9 404, `(marketing)/not-found.tsx`

Paper, padding 96/112. H1 "That page isn't on our site." (keep, `display-2`) and the lead (keep). Below, a white palette Frame (max 560px, `sh-2`) with a static input row showing the search icon and the placeholder "Search issues, people, wiki, pages…" in ink-3, a "Go to" group label, and **real links** as 44px rows with icon, label and ink-3 hint:
- Home: "The IFlow homepage"
- Product: "Boards, Page Tracker, Meetings and Wiki"
- Pricing: "Free for up to 10 people"
- Sign in: "Go to your workspace"

Rows are a `<nav aria-label="Suggested pages">` list of links, with hover/focus = `#EFEFF7` bg and indigo icon. It's not a fake combobox. This page can't be theme-forced (unknown path), which is why the site tokens don't depend on the theme (§2).

---

## 7. Implementation notes

**Create**

| Path | Kind | Notes |
|---|---|---|
| `src/styles/site.css` | CSS | Tokens (§3.9), type styles, buttons, pills, slab/ribbon, palette demo, story, tabs, pricing, FAQ, legal, auth, forms, reduced-motion block. Everything is `.site`/`site-` scoped. |
| `src/components/site/SiteHeader.tsx` | client | Header + mobile menu (§5.1) |
| `src/components/site/SiteFooter.tsx` | server | §5.2 |
| `src/components/site/Slab.tsx` | server | `Slab`, `Ribbon`, `RibbonDefs` |
| `src/components/site/button.ts` | server-safe | `siteButton()` class helper |
| `src/components/site/SectionHead.tsx` | server | §5.5 |
| `src/components/site/mini/*` | server | `Frame`, `Pill`, `Avatar`, `Kbd`, `Ring` and the views `BoardView`, `TrackerView`, `MeetingView`, `WikiView`, `PersonCard`, `IssueCard`, plus the ⌘K panel minis |
| `src/components/site/HeroSearchDemo.tsx` | client | Receives the four answer cards as `children`/props |
| `src/components/site/StoryStage.tsx` | client | IntersectionObserver + active view only |
| `src/components/site/ShortcutTabs.tsx` | client | Tabs; mobile list renders server-side |
| `src/components/site/LayersDiagram.tsx` | server | |
| `src/components/site/PriceStrip.tsx`, `PlanCards.tsx`, `ComparisonTable.tsx` | server | Read `PLANS` |
| `src/components/site/TeamSizeEstimator.tsx`, `ComparePicker.tsx` | client | Optional estimator; phone column picker |
| `src/components/site/Faq.tsx`, `CtaSlab.tsx` | server | |
| `src/components/site/SectionNav.tsx` | client | Product page scroll spy |
| `src/components/site/LegalLayout.tsx` (+ optional `LegalToc.tsx` client) | server | |

**Replace** (keep every `metadata`/`generateMetadata` export, `dynamic`/`revalidate` export, data constant and server action; change only JSX and classes)
- `src/app/(marketing)/layout.tsx`: `<div className="site min-h-[100dvh] flex flex-col">`, skip link, `SiteHeader`, `<main id="main" className="flex-1">`, `SiteFooter`. Remove `marketing-surface`.
- `src/app/(marketing)/page.tsx`, `features/page.tsx`, `pricing/page.tsx`, `contact/page.tsx` (+ `ContactForm.tsx` markup classes only), `security/page.tsx`, `privacy/page.tsx`, `terms/page.tsx`, `not-found.tsx`.
- `src/components/shared/AuthShell.tsx` (same export and props) and the title/subtitle classes inside the auth pages and forms.
- `src/app/(auth)/layout.tsx`: add `import "@/styles/site.css"`.

**Modify**
- `src/components/Providers.tsx`: the light forcing and auth paths (§2). This is the only change outside the website files.
- `tailwind.config.ts`: add `colors.site` (§3.9). Nothing else.
- `src/app/globals.css`: delete the `.marketing-surface` blocks once nothing uses them.
- `src/lib/marketing/content.ts` (optional): add `maxPeople: 10 | 100 | 500 | null` to `Plan`, mirroring `seats`, for the estimator. No price, limit or feature text changes.

**Delete after migration** (check with grep that nothing else imports them): `src/components/marketing/MarketingHeader.tsx`, `MarketingFooter.tsx`, `ProductMock.tsx`, `blocks.tsx`, `visuals.tsx`.

**Must not change:** form logic, validation, server actions (`submitContact`, auth actions), honeypot, redirects, `safe-redirect` usage, auth flows and error branches, `signupsOpen`/`TRIAL_DAYS`, metadata and SEO exports, `sitemap.ts`/`robots.ts`, legal and security wording, prices, limits and plan features.

**Performance**
- All pages stay server-rendered and static. The client islands are small (header, demo, story observer, tabs, estimator, compare picker, section nav, optional legal TOC), use no libraries and do no data fetching.
- No images besides `/logo-large.png`. Product visuals are HTML/CSS; the ribbon is a ~1 KB SVG; the grain is an inline data-URI SVG.
- Fonts are already self-hosted by `next/font`; drop the prototype's Google Fonts link.
- framer-motion is unused on the site. **No new dependencies.**

**Accessibility checklist**
- One `h1` per page; sections are `<section aria-labelledby>`; landmarks are header/nav/main/footer; the skip link targets `#main`.
- Visible focus everywhere (§3.2), never removed without a replacement.
- The mobile menu is a modal dialog with a focus trap, Esc and focus return.
- The demo has pause/play and an `aria-live` summary only after user action. Decorative visuals are `aria-hidden`.
- Tabs follow the APG vertical-tabs pattern; the comparison picker follows the radiogroup pattern; the FAQ is native `details`.
- Every animation has a reduced-motion path (§4).
- Targets meet WCAG 2.5.8 (≥ 24px) everywhere. The main touch targets are ≥ 44px: buttons 48, menu button 44, mobile menu links about 80, FAQ rows about 68. The 34px chips are spaced 8px apart.
- Status colour is always paired with text (pills have words; table cells have hidden text).

---

## 8. QA checklist (before review)

1. Compare each page against the prototypes at **1440×900, 1024×768, 390×844** (Chrome device toolbar). The layout should match; text differences only where this spec says.
2. Check that the hero's first paint shows the `checkout` answer with JS disabled.
3. Set `prefers-reduced-motion: reduce` in DevTools: no autoplay, no movement, chips still switch answers, the play button is hidden.
4. Keyboard only: skip link → header → menu (phone width) → demo chips → pause → ⌘K tabs (arrows) → FAQ → footer. Focus is visible on every stop, including on indigo and midnight.
5. Navigate from the website into the app (sign in): the app shows the user's own theme, the site styles don't leak, and the theme toggle still works.
6. Auth pages in a browser whose saved theme is dark: they render light, and the forms work (login, signup, forgot, reset, verify, invite, change password).
7. Run axe (or Lighthouse a11y) on every page: no colour-contrast or ARIA errors.
8. Every number shown matches `content.ts` (prices, seat limits, trial days).

---

## 9. Decisions for the lead

1. **Switch the website (and auth pages) from forced dark to forced light** in `Providers.tsx`. This reverses the earlier "marketing site forced to dark brand theme" decision. The concept depends on it: light paper is what makes the indigo slabs and midnight bands read as distinct moments. The dark side of the brand is still present in the midnight bands and footer.
2. **"Most popular" → "Recommended"** on the Team plan. We have no data showing which plan is most popular.
3. **Team-size estimator** on the pricing page (optional, small client island). It only multiplies `PLANS` prices; if adopted, add a numeric `maxPeople` to `PLANS`.
4. **Two copy corrections on the Product page:** "Joined, late and missed, per person" → "Who joined, when, and who didn't" (the app doesn't compute lateness); "GitHub overview" / "Expenses" → "GitHub Tracker" / "Project Expenses" (the app's nav names).
5. **Security page additions:** the diagram caption "How a request stays inside your workspace" and marker "A request from your workspace" are the only new words there. Keep them or drop them.
6. **No new dependencies.** Everything is CSS plus small vanilla-React client islands; framer-motion isn't needed on the site.

---

## 10. The app follows the site (added 2026-12-12)

The owner asked for the product to look like the website. This supersedes the "no existing token value
in `globals.css` changes" rule in §2 for the app's own themes:

- **Light ("IFlow Paper") is the default theme** (`Providers.tsx`) and uses the §3.1 palette: paper
  behind (sidebar), a white main frame (radius 16, `shadow-frame`), ink text, indigo actions, the site's
  ok / warn / bad as status text. People who chose another theme keep it.
- **Dark is "Midnight"**: the site's midnight band (`#111233` family) instead of neutral graphite. The
  other named themes (Night Owl, Dracula, Monokai, One Dark) are unchanged.
- **Overview** opens with an indigo slab (`.brand-slab` in `globals.css`, the site's `<Ribbon>`): the
  question "Where are we this week?" in italic serif with a hanging quote, a plain-sentence answer built
  from the viewer's real numbers with status pills (`.brand-pill-*`), and the site's search palette made
  real (it opens ⌘K and lists the viewer's next issues). The key numbers use the price-strip pattern
  (§5.11); section titles are serif.
- **Page titles** across the app use `.page-title` (Instrument Serif 34px, 30px on phones).
- The active sidebar item is the site's module chip (white, 1px line, `shadow-chip`, indigo icon).

Everything inside the slab uses fixed brand colours, so it looks the same in every theme. Text colours
were contrast-checked: ink-2 ≥ 6.4:1 and ink-3 ≥ 4.5:1 on every Paper surface; Midnight's secondary
text ≥ 6.5:1 and tertiary ≥ 4.9:1. Midnight's indigo keeps the old dark theme's compromise (about
4:1 on buttons, 4.4:1 as text).
