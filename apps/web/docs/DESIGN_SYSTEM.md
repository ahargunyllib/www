# Design system

The site is a note: a few paragraphs in one font and one size, with a lot of empty space. Weight, gray, and space do the work that size and boxes do elsewhere.

The CMS uses the same tokens and font. See [The CMS](#the-cms) for what it adds.

## Where things live

| File | What it holds |
| --- | --- |
| `packages/ui/src/tokens.css` | The tokens, for the site and the CMS |
| `packages/ui/src/prose.css` | Rendered Markdown, on the site and in the CMS's editor and preview |
| `packages/ui/src/tailwind.css` | The tokens under shadcn's names, for the CMS |
| `src/styles/site.css` | The site's base styles, column, links, and cards |
| `src/styles/fonts.ts` | The self-hosted fonts |
| `src/scripts/cards.ts` | How cards open and where they go |

Add a value to `tokens.css` before using it, so the dark set gets one too.

## Type

- **Geist** for everything, in 400 and 500. Headings, names, and `strong` are 500.
- **Geist Mono** for code, at 0.875em, in one color.
- **16px with a line height of 1.6** is the only text size. Cards and tables use 14px and 1.55.
- `font-synthesis: none`, so a missing weight shows up instead of being faked.

A page's `h1` is the same size as its text. On the home page, that's the name.

## Color

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `--color-bg` | `#ffffff` | `#0f0f0f` | The page |
| `--color-text-primary` | `#171717` | `#ededed` | Text |
| `--color-text-secondary` | `#6b6b6b` | `#949494` | Dates, labels, roles |
| `--color-border-strong` | `#d4d4d4` | `#3d3d3d` | A link's underline, and scrollbars |
| `--color-surface` | `#ffffff` | `#1a1a1a` | Cards |
| `--color-border` | 8% black | `#2e2e2e` | Card outlines and table lines |
| `--color-fill` | `#f5f5f5` | `#1c1c1c` | Behind code, and hover fills |

Dark follows the visitor's system through `data-theme="auto"` on `<html>`. There's no toggle. `layout.astro` and `services.astro` repeat `--color-bg` in their `theme-color` tags.

## Layout

One 540px column, centered, with 24px on each side. Blocks on the home page are 1.6em apart, and on other pages 3.2em. A table in a post may be up to 760px wide, centered on the column, and scrolls sideways on a phone.

There's no menu or footer. Every page starts with the name, which links home, and a gray line under it: the role, or on a post a link to Writing.

## Two kinds of underline

- **Thin and solid** is a link to another page.
- **Dotted** opens a card on this page. It turns solid while the card is open.

On a touch screen, both take taps a little outside the word, as far as the lines around it allow.

Never underline anything else.

## Cards

A card shows a job, a project, a list of either, the tools, or a post's contents.

- Hovering opens it after 150ms, so a pointer passing by doesn't. Leaving closes it after 200ms, which is enough time to move the pointer into it.
- For 300ms after a card closes, the next one opens almost at once and without the entrance. Moving between words swaps the cards, so they don't blink.
- Clicking keeps it open, and hovering other words doesn't replace it. Click the word again, click elsewhere, or press Escape to close it.
- The cursor over a dotted word is the plain arrow, since hovering already shows the card. The hand is for links.
- Touch has no hover, so a tap does what a click does.
- One card is open at a time, 8px from its word and inside the column. It goes under the word, or above it when there's more room there. When it fits in neither, it gets as wide as the column, and scrolls if that isn't enough. On a phone it's as wide as the column.

Cards use the `popover` attribute, which handles closing and layering. `cards.ts` opens them, so they need JavaScript. Their words are spans with `role="button"`, because a `<button>` can't break across lines and pushes the comma after a long name onto its own line. The entrance is 160ms and off for the keyboard and for visitors who prefer reduced motion.

## The home page's words

They come from Profile's Intro in the CMS, read by `readIntro` in `packages/contracts/src/intro.ts`:

- `[words](https://example.com)` is a link.
- `[words](project:tuntas)` and `[words](experience:entrefine)` open that record's card. The part after the colon is the record's name in lowercase, with hyphens. An organization's newest role is the one shown.
- `[{count} more](project:rest)` and `[{count} more](experience:rest)` list the records the intro doesn't mention. `{count}` becomes how many.
- `[words](uses:all)` lists the tools.

A card link that matches nothing fails the publish check, which points at the field. While Intro is empty, `src/lib/intro.ts` writes a plainer one from Bio and the records. The contact lines always come from the email and social links.

## Icons and link previews

`public/favicon.svg` is the source: a B in Geist Medium over the dotted line that marks a card. The ICO and PNG icons, and the CMS's `favicon.ico`, are drawn from it in its light colors, so redraw them after changing it. The phone icons have square corners because phones round them.

Link previews are drawn at build time by `src/lib/link-preview.ts`: `/og-image.png` for pages, and `/og/<kind>/<slug>.png` for posts.

## The Services page

`src/pages/services.astro` looks like the other pages but stands alone: it isn't linked from the site, and it has no link back and no analytics. Clients and payment gateway reviewers read it, so prices, terms, and policies stay visible instead of in cards. It has the site's only button, "Email me to start a project", because that's what the page is for.

## The CMS

It's an app, so it adds a few things to the same tokens: filled primary buttons, outlined inputs, 8px corners, 14px as its main size, and 20px page titles. Its column is 680px (`max-w-page`), so forms and the editor have room. Labels over groups are gray, in sentence case, as on the site. It also has its own colors for errors, success, fainter text, and the outline of an input (`--color-control`), which has a contrast of at least 3:1.

On a touch screen its controls take taps over about 44px; the rules are at the end of `tailwind.css`. The ⌘K menu opens without animation, because it's used so often.

## Why it looks like this

Decided in December 2026 from 23 mockups. The Services page and the CMS followed, so there is one look to maintain. What was turned down, and why:

- **An index of lists** showed everything but had little personality.
- **Rows that expand** were easy to scan and grew with the CMS, but read like a table of contents instead of a person.
- **Details under the paragraph** pushed the next paragraph down, and several open at once piled up.
- **Details in the right margin** covered nothing but needed a wide screen, so phones got cards anyway.
- **Details inside the sentence** only worked for very short ones, and moved the text.
- **Hover alone** left out phones and keyboards.
- **A card open from the start** covered the other words.
