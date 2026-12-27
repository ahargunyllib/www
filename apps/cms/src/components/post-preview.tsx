import DOMPurify from "dompurify";
import { marked } from "marked";
import { useDeferredValue, useMemo } from "react";

const longDate = (date: string) => {
  const time = new Date(date);
  return Number.isNaN(time.getTime())
    ? date
    : time.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
};

/**
 * A post laid out as its page on the site: title, date, then the body in the
 * site's prose styles. Markdown is rendered with marked rather than the site's
 * own pipeline. Raw HTML is sanitized, since a body can come from an agent and
 * this page holds the admin session.
 */
export const PostPreview = ({
  title,
  date,
  body,
}: {
  title: string;
  date: string;
  body: string;
}) => {
  // Rendering waits for typing to pause, so long posts don't slow the editor.
  const markdown = useDeferredValue(body);
  const html = useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(markdown, { async: false, gfm: true })),
    [markdown]
  );

  return (
    <article className="min-h-[60vh] rounded-lg border bg-(--site-bg) px-6 py-10 font-(family-name:--site-font) leading-(--site-leading) text-(--site-text) *:mx-auto *:max-w-(--site-column)">
      <header className="mb-[3.2em]">
        <h1 className="font-medium text-balance">{title || "Untitled post"}</h1>
        <time dateTime={date} className="text-(--site-muted)">
          {longDate(date)}
        </time>
      </header>
      <div
        className="prose"
        // oxlint-disable-next-line react/no-danger -- sanitized above with DOMPurify
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  );
};
