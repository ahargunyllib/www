import { describe, expect, test } from "vite-plus/test";

import type { Experience, Project } from "./content.ts";
import { cardTarget, readIntro } from "./intro.ts";

const experience = (organization: string, role = "Engineer"): Experience => ({
  organization,
  role,
  type: "full-time",
  startDate: "2026-01",
  endDate: null,
  description: "What it was.",
  technologies: [],
  highlights: [],
});

const project = (name: string): Project => ({
  name,
  description: "What it does.",
  techStack: [],
});

const records = {
  experiences: [
    experience("POSGYM DIGITAL ASIA"),
    experience("TEDx", "Lead"),
    experience("TEDx", "Frontend"),
  ],
  projects: [project("Tuntas"), project("Padukan"), project("MarkView")],
  uses: [],
};

const read = (intro: string) => readIntro(intro, records);

describe("readIntro", () => {
  test("splits paragraphs on blank lines and joins wrapped lines", () => {
    expect(read("One\nline.\n\n\nTwo.").paragraphs).toEqual([
      [{ type: "text", text: "One line." }],
      [{ type: "text", text: "Two." }],
    ]);
  });

  test("keeps the text around links", () => {
    expect(read("See [my blog](/writing), or [mail](mailto:a@b.c).")).toEqual({
      paragraphs: [
        [
          { type: "text", text: "See " },
          { type: "link", text: "my blog", href: "/writing" },
          { type: "text", text: ", or " },
          { type: "link", text: "mail", href: "mailto:a@b.c" },
          { type: "text", text: "." },
        ],
      ],
      problems: [],
    });
  });

  test("opens a record's card, and an organization's newest role", () => {
    const target = cardTarget("experience", "POSGYM DIGITAL ASIA");
    expect(target).toBe("experience:posgym-digital-asia");
    const [paragraph] = read(
      `[Posgym](${target})[TEDx](experience:tedx)`
    ).paragraphs;
    expect(paragraph).toEqual([
      {
        type: "card",
        text: "Posgym",
        card: { type: "experience", item: records.experiences[0] },
      },
      {
        type: "card",
        text: "TEDx",
        card: { type: "experience", item: records.experiences[1] },
      },
    ]);
  });

  test("lists and counts the records it doesn't mention", () => {
    const [paragraph] = read(
      "[Tuntas](project:tuntas)[{count} more](project:rest)"
    ).paragraphs;
    expect(paragraph?.[1]).toEqual({
      type: "card",
      text: "two more",
      card: { type: "projects", items: records.projects.slice(1) },
    });
  });

  test.each([
    "[Gone](project:gone)",
    "[tools](uses:all)",
    "[click](javascript:alert`1`)",
    "[a](project:tuntas)[b](project:padukan)[c](project:markview)[d](project:rest)",
  ])("reports a link that leads nowhere: %s", (intro) => {
    expect(read(intro).problems).toHaveLength(1);
  });
});
