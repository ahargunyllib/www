import { cardTarget } from "@www/contracts";
import type { SiteContent, SocialLink } from "@www/contracts";

// The home page's words when Profile's Intro is empty, and the contact lines after it.

const NAMED = 3;

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** "[A](project:a), [B](project:b), and [two more](project:rest)" */
const cardLinks = (
  type: "experience" | "project",
  names: string[],
  total: number
) => {
  const links = names.map((name) => `[${name}](${cardTarget(type, name)})`);
  return list.format(
    total > names.length ? [...links, `[{count} more](${type}:rest)`] : links
  );
};

/** An intro made from the records, in the format readIntro reads. */
export const defaultIntro = ({
  experiences,
  projects,
  uses,
}: SiteContent): string => {
  const organizations = [
    ...new Set(experiences.map((item) => item.organization)),
  ].slice(0, NAMED);
  // Projects ticked Featured in the CMS lead. Until any is, the first ones do.
  const featured = projects.filter((project) => project.featured === true);
  const named = (featured.length > 0 ? featured : projects)
    .slice(0, NAMED)
    .map((project) => project.name);

  return [
    organizations.length > 0 &&
      `I’ve worked at ${cardLinks("experience", organizations, experiences.length)}.`,
    named.length > 0 &&
      `I’ve made ${cardLinks("project", named, projects.length)}.`,
    [
      "I write about what I learn on [the writing page](/writing).",
      uses.length > 0 && "Here are [the tools I use](uses:all).",
    ]
      .filter((sentence) => sentence !== false)
      .join(" "),
  ]
    .filter((paragraph) => paragraph !== false)
    .join("\n\n");
};

const profileLinks = (links: SocialLink[]) =>
  list.format(links.map((link) => `[${link.platform}](${link.url})`));

/** How to reach me, in the format readIntro reads. */
export const contactIntro = (email: string, links: SocialLink[]): string => {
  const main = links.filter((link) => link.category === "development");
  const others = links.filter((link) => link.category !== "development");
  return [
    `You can reach me by [email](mailto:${email})${main.length > 0 ? `, or find me on ${profileLinks(main)}` : ""}.`,
    others.length > 0 && `I’m also on ${profileLinks(others)}.`,
  ]
    .filter((sentence) => sentence !== false)
    .join(" ");
};
