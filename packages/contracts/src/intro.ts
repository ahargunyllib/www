import { SiteContent } from "./content.ts";
import type {
  Achievement,
  Experience,
  ExperienceType,
  Project,
} from "./content.ts";

// The home page's paragraphs, as written in Profile's Intro. Markdown-style links, where a target
// such as project:tuntas opens a card with that record's details instead of another page.

/** What a card shows. The lists hold the records the intro doesn't mention by name. */
export type IntroCard =
  | { type: "experience"; item: Experience }
  | { type: "project"; item: Project }
  | { type: "achievement"; item: Achievement }
  | { type: "experiences"; items: Experience[] }
  | { type: "projects"; items: Project[] }
  | { type: "achievements"; items: Achievement[] }
  | { type: "uses" };

export type IntroPart =
  | { type: "text"; text: string }
  | { type: "link"; text: string; href: string }
  | { type: "card"; text: string; card: IntroCard };

export interface Intro {
  paragraphs: IntroPart[][];
  /** Links that lead nowhere. Any of them fails the site build. */
  problems: string[];
}

type IntroRecords = Pick<
  SiteContent,
  "experiences" | "projects" | "achievements" | "uses"
>;

/** Jobs are work. Volunteer roles and communities get sentences and lists of their own. */
export type ExperienceGroup = "work" | "volunteer" | "community";

export const experienceGroup = (type: ExperienceType): ExperienceGroup =>
  type === "volunteer" || type === "community" ? type : "work";

/** The link target that lists a group's records the intro doesn't mention. */
export const restTarget = (
  group: ExperienceGroup | "project" | "achievement"
): string => `${group === "work" ? "experience" : group}:rest`;

const LINK = /\[(?<text>[^\]]+)\]\((?<target>[^()\s]+)\)/gu;
const PAGE_LINK = /^(?:https?:\/\/|mailto:|\/)/u;
const REST = "rest";
const NUMBER_WORDS =
  "zero one two three four five six seven eight nine ten".split(" ");

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

/** The link target that opens a record's card, such as project:tuntas or achievement:hackvidia. */
export const cardTarget = (
  type: "experience" | "project" | "achievement",
  name: string
): string => `${type}:${slugOf(name)}`;

const targetsIn = (intro: string) =>
  new Set(
    Array.from(intro.matchAll(LINK), (match) => match.groups?.target ?? "")
  );

/** The first record of each name, so an organization's newest role, or a competition's newest result, gets the card. */
const byTarget = <T>(items: T[], targetOf: (item: T) => string) => {
  const found = new Map<string, T>();
  for (const item of items) {
    const target = targetOf(item);
    if (!found.has(target)) {
      found.set(target, item);
    }
  }
  return found;
};

/** Reads the intro, matching each card link to its record. */
export const readIntro = (intro: string, records: IntroRecords): Intro => {
  const experiences = byTarget(records.experiences, (item) =>
    cardTarget("experience", item.organization)
  );
  const projects = byTarget(records.projects, (item) =>
    cardTarget("project", item.name)
  );
  const achievements = byTarget(records.achievements, (item) =>
    cardTarget("achievement", item.competition)
  );
  const mentioned = targetsIn(intro);
  const shown = new Set<unknown>(
    [...experiences, ...projects, ...achievements]
      .filter(([target]) => mentioned.has(target))
      .map(([, item]) => item)
  );
  const unmentioned = <T>(items: T[]) =>
    items.filter((item) => !shown.has(item));

  const listFor = (target: string): IntroCard | undefined => {
    for (const group of ["work", "volunteer", "community"] as const) {
      if (target === restTarget(group)) {
        const items = unmentioned(
          records.experiences.filter(
            (item) => experienceGroup(item.type) === group
          )
        );
        return items.length > 0 ? { type: "experiences", items } : undefined;
      }
    }
    if (target === restTarget("project")) {
      const items = unmentioned(records.projects);
      return items.length > 0 ? { type: "projects", items } : undefined;
    }
    if (target === restTarget("achievement")) {
      const items = unmentioned(records.achievements);
      return items.length > 0 ? { type: "achievements", items } : undefined;
    }
    return undefined;
  };

  const cardFor = (target: string): IntroCard | undefined => {
    if (target.endsWith(`:${REST}`)) {
      return listFor(target);
    }
    if (target === "uses:all") {
      return records.uses.length > 0 ? { type: "uses" } : undefined;
    }
    const experience = experiences.get(target);
    if (experience) {
      return { type: "experience", item: experience };
    }
    const project = projects.get(target);
    if (project) {
      return { type: "project", item: project };
    }
    const achievement = achievements.get(target);
    return achievement && { type: "achievement", item: achievement };
  };

  const problems: string[] = [];

  const readLink = (text: string, target: string): IntroPart => {
    if (PAGE_LINK.test(target)) {
      return { type: "link", text, href: target };
    }
    const card = cardFor(target);
    if (card === undefined) {
      problems.push(`"${text}" links to ${target}, which has nothing to show`);
      return { type: "text", text };
    }
    const count = "items" in card ? card.items.length : 1;
    return {
      type: "card",
      text: text.replaceAll("{count}", NUMBER_WORDS[count] ?? String(count)),
      card,
    };
  };

  const readParagraph = (paragraph: string): IntroPart[] => {
    const parts: IntroPart[] = [];
    let end = 0;
    for (const match of paragraph.matchAll(LINK)) {
      if (match.index > end) {
        parts.push({ type: "text", text: paragraph.slice(end, match.index) });
      }
      parts.push(
        readLink(match.groups?.text ?? "", match.groups?.target ?? "")
      );
      end = match.index + match[0].length;
    }
    if (end < paragraph.length) {
      parts.push({ type: "text", text: paragraph.slice(end) });
    }
    return parts;
  };

  const paragraphs = intro
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim().replaceAll(/\s*\n\s*/gu, " "))
    .filter((paragraph) => paragraph !== "")
    .map(readParagraph);

  return { paragraphs, problems };
};

/** SiteContent, plus the checks that need more than one record. */
export const CheckedSiteContent = SiteContent.superRefine(
  (content, context) => {
    const { problems } = readIntro(content.profile.intro ?? "", content);
    for (const message of problems) {
      context.addIssue({ code: "custom", path: ["profile", "intro"], message });
    }
    // Cloudflare follows the first rule for a path, so a second link with the same slug would
    // never be reached.
    const seen = new Set<string>();
    for (const [index, link] of content.shortLinks.entries()) {
      if (seen.has(link.slug)) {
        context.addIssue({
          code: "custom",
          path: ["shortLinks", index, "slug"],
          message: `Another short link already uses /l/${link.slug}`,
        });
      }
      seen.add(link.slug);
    }
  }
);
