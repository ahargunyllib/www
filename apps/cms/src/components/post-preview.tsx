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
 * A post laid out as its page on the site: title, date, tags, then the body in
 * the site's prose styles. Markdown is rendered with marked rather than the
 * site's own pipeline, so code highlighting can differ. Raw HTML is sanitized,
 * since a body can come from an agent and this page holds the admin session.
 */
export const PostPreview = ({
  title,
  date,
  tags,
  body,
}: {
  title: string;
  date: string;
  tags: string[];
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
    <article className="bg-card min-h-[60vh] rounded-lg border px-6 py-8 md:px-10">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="text-title font-serif leading-tight font-semibold tracking-[-0.01em] text-balance">
          {title || "Untitled post"}
        </h1>
        <div className="text-faint flex flex-col gap-1 font-mono text-sm">
          <time dateTime={date}>{longDate(date)}</time>
          {tags.length > 0 && <span>{tags.join(" · ")}</span>}
        </div>
      </header>
      <div
        className="prose"
        // oxlint-disable-next-line react/no-danger -- sanitized above with DOMPurify
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  );
};
