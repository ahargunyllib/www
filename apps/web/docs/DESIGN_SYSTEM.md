# Design system

The site is a note: a few paragraphs in one font and one size, with a lot of empty space. Weight, gray, and space do the work that size and boxes do elsewhere.

The Services page (`src/pages/services.astro`) is the exception. It's a separate page for clients, so it keeps the older editorial look, shared with the CMS. See [Services and the CMS](#services-and-the-cms).

## Where things live

| File | What it holds |
| --- | --- |
| `packages/ui/src/site.css` | The site's tokens, all named `--site-*` |
| `packages/ui/src/prose.css` | Rendered Markdown, on the site and in the CMS's editor and preview |
| `src/styles/site.css` | Base styles, links, and cards |
| `src/styles/fonts.ts` | The self-hosted fonts |
| `src/scripts/cards.ts` | How cards open and where they go |
| `packages/ui/src/tokens.css`, `src/styles/services.css`, `src/styles/services-fonts.ts` | The Services page. `tokens.css` is also the CMS's. |

Add a value to `packages/ui/src/site.css` before using it, so the dark set gets one too.

## Type

- **Geist** for everything, in 400 and 500. Headings, names, and `strong` are 500.
- **Geist Mono** for code, at 0.875em, in one color.
- **16px with a line height of 1.6** is the only text size. Cards and tables use 14px and 1.55.
- `font-synthesis: none`, so a missing weight shows up instead of being faked.

A page's `h1` is the same size as its text. On the home page, that's the name.

## Color

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `--site-bg` | `#ffffff` | `#0f0f0f` | The page |
| `--site-text` | `#171717` | `#ededed` | Text |
| `--site-muted` | `#6b6b6b` | `#949494` | Dates, labels, roles |
| `--site-line` | `#d4d4d4` | `#3d3d3d` | A link's underline |
| `--site-card` | `#ffffff` | `#1a1a1a` | Cards |
| `--site-edge` | 8% black | `#2e2e2e` | Card outlines and table lines |
| `--site-code` | `#f5f5f5` | `#1c1c1c` | Behind code |

Dark follows the visitor's system through `data-theme="auto"` on `<html>`. There's no toggle. `layout.astro` repeats `--site-bg` in its `theme-color` tags.

## Layout

One 540px column, centered, with 24px on each side. Blocks on the home page are 1.6em apart, and on other pages 3.2em. A table in a post may be up to 760px wide, centered on the column, and scrolls sideways on a phone.

There's no menu or footer. Every page starts with the name, which links home, and a gray line under it: the role, or on a post a link to Writing.

## Two kinds of underline

- **Thin and solid** is a link to another page.
- **Dotted** opens a card on this page. It turns solid while the card is open.

Never underline anything else.

## Cards

A card shows a job, a project, a list of either, the tools, or a post's contents.

- Hovering opens it after 90ms, and leaving closes it after 200ms, which is enough time to move the pointer into it.
- Clicking keeps it open. Click the word again, click elsewhere, or press Escape to close it.
- Touch has no hover, so a tap does what a click does.
- One card is open at a time, 8px under its word and inside the column. On a phone it's as wide as the column.

Cards use the `popover` attribute, which handles closing, layering, and keyboard order. Without JavaScript they still open on click, in the middle of the page. The entrance is 160ms and off for visitors who prefer reduced motion.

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

## Services and the CMS

Both use `packages/ui/src/tokens.css`: Cormorant for titles, Plus Jakarta Sans for text, and Fira Code for code, on `#fafafa`. The CMS maps those tokens to shadcn's names in `tailwind.css`. It's an app, so it also has filled buttons, 8px corners, and visible input borders. The one part of the CMS that looks like the site is a post's body, in the editor and the preview.

## Why it looks like this

Decided in December 2026 from 23 mockups. What was turned down, and why:

- **An index of lists** showed everything but had little personality.
- **Rows that expand** were easy to scan and grew with the CMS, but read like a table of contents instead of a person.
- **Details under the paragraph** pushed the next paragraph down, and several open at once piled up.
- **Details in the right margin** covered nothing but needed a wide screen, so phones got cards anyway.
- **Details inside the sentence** only worked for very short ones, and moved the text.
- **Hover alone** left out phones and keyboards.
- **A card open from the start** covered the other words.
