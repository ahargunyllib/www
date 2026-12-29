import { cardTarget, experienceGroup, restTarget } from "@www/contracts";
import type {
  Experience,
  ExperienceGroup,
  SiteContent,
  SocialLink,
} from "@www/contracts";

// The home page's words when Profile's Intro is empty, and the contact lines after it.

const NAMED = 3;

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** "[A](project:a), [B](project:b), and [two more](project:rest)" */
const cardLinks = (
  type: "experience" | "project" | "achievement",
  names: string[],
  total: number,
  rest: string
) => {
  const links = names.map((name) => `[${name}](${cardTarget(type, name)})`);
  return list.format(
    total > names.length ? [...links, `[{count} more](${rest})`] : links
  );
};

const groupSentence: Record<ExperienceGroup, string> = {
  work: "I’ve worked at",
  volunteer: "I’ve volunteered at",
  community: "I’ve been part of",
};

/** "I’ve worked at [A](experience:a) and [B](experience:b)." for one group, or false when it's empty. */
const experienceSentence = (
  experiences: Experience[],
  group: ExperienceGroup
) => {
  const items = experiences.filter(
    (item) => experienceGroup(item.type) === group
  );
  const organizations = [
    ...new Set(items.map((item) => item.organization)),
  ].slice(0, NAMED);
  return (
    organizations.length > 0 &&
    `${groupSentence[group]} ${cardLinks("experience", organizations, items.length, restTarget(group))}.`
  );
};

const sentences = (...parts: (string | false)[]) =>
  parts.filter((part) => part !== false).join(" ");

/** An intro made from the records, in the format readIntro reads. */
export const defaultIntro = ({
  experiences,
  projects,
  achievements,
  uses,
}: Pick<
  SiteContent,
  "experiences" | "projects" | "achievements" | "uses"
>): string => {
  // Projects ticked Featured in the CMS lead. Until any is, the first ones do.
  const featured = projects.filter((project) => project.featured === true);
  const named = (featured.length > 0 ? featured : projects)
    .slice(0, NAMED)
    .map((project) => project.name);
  const competitions = [
    ...new Set(achievements.map((item) => item.competition)),
  ].slice(0, NAMED);

  return [
    experienceSentence(experiences, "work"),
    experienceSentence(experiences, "volunteer"),
    experienceSentence(experiences, "community"),
    sentences(
      named.length > 0 &&
        `I’ve made ${cardLinks("project", named, projects.length, restTarget("project"))}.`,
      competitions.length > 0 &&
        `My competition results include ${cardLinks("achievement", competitions, achievements.length, restTarget("achievement"))}.`
    ),
    sentences(
      "I write about what I learn on [the writing page](/writing).",
      uses.length > 0 && "Here are [the tools I use](uses:all)."
    ),
  ]
    .filter((paragraph) => paragraph !== false && paragraph !== "")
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
