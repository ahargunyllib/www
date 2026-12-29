import { readIntro } from "@www/contracts";
import type { Achievement, Experience } from "@www/contracts";
import { describe, expect, test } from "vite-plus/test";

import { defaultIntro } from "./intro.ts";

const experience = (
  organization: string,
  type: Experience["type"]
): Experience => ({
  organization,
  role: "Engineer",
  type,
  startDate: "2026-01",
  endDate: null,
  description: "What it was.",
  technologies: [],
  highlights: [],
});

const achievement = (competition: string): Achievement => ({
  result: "Finalist",
  competition,
  category: "hackathon",
  organizer: "A university",
  year: 2026,
});

const content = (
  records: Partial<Parameters<typeof defaultIntro>[0]>
): Parameters<typeof defaultIntro>[0] => ({
  experiences: [],
  projects: [],
  achievements: [],
  uses: [],
  ...records,
});

describe("defaultIntro", () => {
  test("gives jobs, volunteer roles, and communities their own paragraphs", () => {
    const site = content({
      experiences: [
        experience("Entrefine", "full-time"),
        experience("Posgym", "internship"),
        experience("TEDx", "volunteer"),
        experience("BCC", "community"),
      ],
    });
    expect(defaultIntro(site).split("\n\n").slice(0, 3)).toEqual([
      "I’ve worked at [Entrefine](experience:entrefine) and [Posgym](experience:posgym).",
      "I’ve volunteered at [TEDx](experience:tedx).",
      "I’ve been part of [BCC](experience:bcc).",
    ]);
  });

  test("names three competitions and counts the rest", () => {
    const site = content({
      achievements: ["A", "B", "C", "D", "E"].map(achievement),
    });
    const intro = defaultIntro(site);
    expect(intro).toContain(
      "My competition results include [A](achievement:a), [B](achievement:b), [C](achievement:c), and [{count} more](achievement:rest)."
    );
    expect(readIntro(intro, site).problems).toEqual([]);
  });
});
