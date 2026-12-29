import { describe, expect, test } from "vite-plus/test";

import type { Achievement, Experience, Project } from "./content.ts";
import { cardTarget, readIntro } from "./intro.ts";

const experience = (
  organization: string,
  role = "Engineer",
  type: Experience["type"] = "full-time"
): Experience => ({
  organization,
  role,
  type,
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

const achievement = (competition: string, year = 2026): Achievement => ({
  result: "Finalist",
  competition,
  category: "hackathon",
  organizer: "A university",
  year,
});

const records = {
  experiences: [
    experience("POSGYM DIGITAL ASIA"),
    experience("TEDx", "Lead"),
    experience("TEDx", "Frontend"),
    experience("HOLOGY", "Backend", "volunteer"),
    experience("BCC", "Frontend", "community"),
  ],
  projects: [project("Tuntas"), project("Padukan"), project("MarkView")],
  achievements: [
    achievement("Hackvidia"),
    achievement("Technoscape", 2025),
    achievement("Technoscape", 2024),
  ],
  uses: [],
};

const read = (intro: string) => readIntro(intro, records);

/** The organizations a list link shows. */
const listed = (target: string) => {
  const [paragraph] = read(`[x](${target})`).paragraphs;
  const card = paragraph?.[0]?.type === "card" ? paragraph[0].card : null;
  return card?.type === "experiences"
    ? card.items.map((item) => item.organization)
    : [];
};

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

  test("opens a competition's newest result, and lists the rest", () => {
    const [paragraph] = read(
      "[Technoscape](achievement:technoscape)[{count} more](achievement:rest)"
    ).paragraphs;
    expect(paragraph).toEqual([
      {
        type: "card",
        text: "Technoscape",
        card: { type: "achievement", item: records.achievements[1] },
      },
      {
        type: "card",
        text: "two more",
        card: {
          type: "achievements",
          items: [records.achievements[0], records.achievements[2]],
        },
      },
    ]);
  });

  test("lists jobs, volunteer roles, and communities apart", () => {
    expect(listed("experience:rest")).toEqual([
      "POSGYM DIGITAL ASIA",
      "TEDx",
      "TEDx",
    ]);
    expect(listed("volunteer:rest")).toEqual(["HOLOGY"]);
    expect(listed("community:rest")).toEqual(["BCC"]);
  });

  test.each([
    "[Gone](project:gone)",
    "[tools](uses:all)",
    "[Gone](achievement:gone)",
    "[h](volunteer:rest)[h](experience:hology)",
    "[click](javascript:alert`1`)",
    "[a](project:tuntas)[b](project:padukan)[c](project:markview)[d](project:rest)",
  ])("reports a link that leads nowhere: %s", (intro) => {
    expect(read(intro).problems).toHaveLength(1);
  });
});
