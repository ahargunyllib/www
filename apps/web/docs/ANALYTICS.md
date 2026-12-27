# Analytics

The site counts visits with [Umami Cloud](https://umami.is). The dashboard is public at `/analytics`, which redirects to Umami's share page (`astro.config.mjs`). No page links to it.

## Privacy

Umami sets no cookies and stores no personal data: it doesn't keep IP addresses, and it can't follow a visitor across sites. That's why the site has no consent banner.

The script also skips visitors whose browser sends Do Not Track (`data-do-not-track="true"`).

It counts only on `ahargunyllib.dev` and `www.ahargunyllib.dev` (`data-domains`), so `astro dev` and previews send nothing.

## Where it lives

`src/components/umami.astro` loads the script, and `layout.astro` includes it on every page. The Services page has its own head and no analytics.

## What it records

**Automatically, from Umami:** page views, referrers, browser, device, and country.

**Custom events**, set with `data-umami-event` attributes, which Umami's script sends on click:

| Event | Properties | Where |
| --- | --- | --- |
| `content-click` | `type` (`blog`, `writeup`, `solution`), `title`, `tags`, `location` (`list`) | The post links on the Writing page (`src/pages/writing.astro`) |
| `outbound-link-click` | `url` | Every link to another site. `umami.astro` tags them when the page loads, and skips links that already have an event. |

Titles and tags are public content, so nothing personal goes into an event.

## Adding an event

Put the event name and its properties on the element as `data-umami-event` and `data-umami-event-<property>` attributes:

```astro
<a href="/resume.pdf" data-umami-event="resume-download" data-umami-event-location="hero">
  Résumé
</a>
```

Keep event names in kebab-case, and add the event to the table above.
