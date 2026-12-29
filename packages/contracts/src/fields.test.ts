import { describe, expect, test } from "vite-plus/test";

import { collections, Experience, Services, SocialLink } from "./content.ts";
import { describeFields, emptyValue, fieldTitle } from "./fields.ts";

describe("describeFields", () => {
  test("reads titles, widgets, and options from the schema", () => {
    const fields = describeFields(Experience);
    const byName = Object.fromEntries(
      fields.map((field) => [field.name, field])
    );

    expect(byName.role).toMatchObject({
      title: "Role",
      widget: "text",
      optional: false,
    });
    expect(byName.type).toMatchObject({
      widget: "select",
      options: [
        "full-time",
        "internship",
        "contract",
        "volunteer",
        "community",
      ],
    });
    expect(byName.description?.widget).toBe("textarea");
    expect(byName.technologies?.widget).toBe("list");
  });

  test("keeps the inner field's metadata through nullable and optional", () => {
    const endDate = describeFields(Experience).find(
      (field) => field.name === "endDate"
    );
    expect(endDate).toMatchObject({
      title: "End",
      widget: "month",
      optional: true,
      nullable: true,
    });

    const phone = describeFields(Services).find(
      (field) => field.name === "phone"
    );
    expect(phone).toMatchObject({
      title: "Phone",
      optional: true,
      nullable: false,
    });
  });

  test("shows a boolean as an optional switch", () => {
    const hidden = describeFields(SocialLink).find(
      (field) => field.name === "hidden"
    );
    expect(hidden).toMatchObject({
      title: "Hidden",
      widget: "switch",
      optional: true,
    });
    expect(hidden && emptyValue(hidden)).toBeUndefined();
  });

  test("describes every collection the CMS edits", () => {
    for (const { schema } of Object.values(collections)) {
      expect(() => describeFields(schema)).not.toThrow();
    }
  });
});

describe("emptyValue", () => {
  test("starts a new record from values the form can show", () => {
    const values = Object.fromEntries(
      describeFields(Experience).map((field) => [field.name, emptyValue(field)])
    );
    expect(values).toEqual({
      role: "",
      organization: "",
      type: "full-time",
      startDate: "",
      endDate: null,
      description: "",
      technologies: [],
      highlights: [],
    });
  });
});

describe("fieldTitle", () => {
  test("names the field a validation path points at", () => {
    expect(fieldTitle(Experience, ["role"])).toBe("Role");
    expect(fieldTitle(Experience, ["endDate"])).toBe(
      describeFields(Experience).find((field) => field.name === "endDate")
        ?.title
    );
  });

  test("keeps the list's title for an item in it", () => {
    expect(fieldTitle(Experience, ["technologies", 2])).toBe(
      describeFields(Experience).find((field) => field.name === "technologies")
        ?.title
    );
  });

  test("returns nothing for a path outside the schema", () => {
    expect(fieldTitle(Experience, [])).toBeUndefined();
    expect(fieldTitle(Experience, ["missing"])).toBeUndefined();
  });
});
