import * as z from "zod";

// Every piece of content on the site. The CMS builds its forms from these schemas: each field's
// `title`, `description`, and `widget` come from `.meta()`. See fields.ts.

const MONTH_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const DAY_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const text = (title: string, description?: string) =>
  z.string().trim().min(1, `${title} is required`).meta({ title, description });

const longText = (title: string, description?: string) =>
  text(title, description).meta({ title, description, widget: "textarea" });

const optionalUrl = (title: string) =>
  z.url().optional().meta({ title, widget: "url" });

const list = (title: string, description?: string) =>
  z
    .array(z.string().trim().min(1))
    .meta({ title, description, widget: "list" });

const month = (title: string, description?: string) =>
  z
    .string()
    .regex(MONTH_PATTERN, `${title} must look like 2026-01`)
    .meta({ title, description, widget: "month" });

const day = (title: string) =>
  z
    .string()
    .regex(DAY_PATTERN, `${title} must look like 2026-01-31`)
    .meta({ title, widget: "date" });

const slug = (title: string, description?: string) =>
  z
    .string()
    .regex(SLUG_PATTERN, "Use lowercase letters, numbers, and single dashes")
    .meta({ title, description });

const difficulty = z.enum(["easy", "medium", "hard"]);

// Singletons: one record each.

export const Profile = z.object({
  name: text("Name"),
  role: text("Role"),
  intro: z.string().trim().optional().meta({
    title: "Intro",
    description:
      "The home page's paragraphs, with a blank line between them. [words](https://example.com) is a link. [words](project:tuntas), [words](experience:entrefine), and [words](achievement:hackvidia) open a card with that record's details. project:rest, achievement:rest, experience:rest (jobs), volunteer:rest, and community:rest list the ones you don't mention, and {count} in their words becomes how many. uses:all lists your tools. Leave empty to have the page write itself from Bio, Experience, Projects, and Achievements.",
    widget: "textarea",
  }),
  bio: longText("Bio", "Opens the home page while Intro is empty."),
  metaDescription: longText(
    "Meta description",
    "Shown in search results and link previews."
  ),
  location: text("Location"),
  email: z.email().meta({ title: "Email" }),
});
export type Profile = z.infer<typeof Profile>;

export const Services = z.object({
  title: text("Title"),
  tagline: longText("Tagline"),
  description: longText("Description"),
  pricingNote: longText("Pricing note"),
  paymentTerms: list("Payment terms"),
  policiesLastUpdated: day("Policies last updated"),
  phone: z
    .string()
    .trim()
    .optional()
    .meta({ title: "Phone", description: "Leave empty to hide it." }),
  responseTime: text("Response time"),
  featuredProjects: list(
    "Featured projects",
    "Project names, exactly as in Projects."
  ),
});
export type Services = z.infer<typeof Services>;

// Collections: ordered lists of records.

export const ExperienceType = z.enum([
  "full-time",
  "internship",
  "contract",
  "volunteer",
  "community",
]);
export type ExperienceType = z.infer<typeof ExperienceType>;

export const Experience = z.object({
  role: text("Role"),
  organization: text("Organization"),
  type: ExperienceType.meta({
    title: "Type",
    description:
      "Volunteer is unpaid work for an event or a cause. Community is a club or society you belong to, such as a student organization.",
  }),
  startDate: month("Start"),
  endDate: month("End", "Leave empty while it is ongoing.").nullable(),
  description: longText("Description"),
  technologies: list("Technologies"),
  highlights: list("Highlights"),
});
export type Experience = z.infer<typeof Experience>;

export const Project = z.object({
  name: text("Name"),
  description: longText("Description"),
  techStack: list("Tech stack"),
  githubUrl: optionalUrl("GitHub URL"),
  liveUrl: optionalUrl("Live URL"),
  image: z.url().optional().meta({
    title: "Image",
    description:
      "A screenshot, shown on featured projects. Upload it in Media and paste its URL.",
    widget: "url",
  }),
  featured: z.boolean().optional().meta({
    title: "Featured",
    description:
      "Featured projects lead the Projects section; the rest sit under More projects. While none is featured, the first four lead.",
  }),
});
export type Project = z.infer<typeof Project>;

export const AchievementCategory = z.enum([
  "hackathon",
  "ctf",
  "competitive-programming",
  "other",
]);
export type AchievementCategory = z.infer<typeof AchievementCategory>;

/** A competition result or award. */
export const Achievement = z.object({
  result: text("Result", "Such as 3rd place, Finalist, or 6th of 35."),
  competition: text("Competition", "The event's name, such as Hackvidia."),
  category: AchievementCategory.meta({ title: "Category" }),
  format: z.string().trim().optional().meta({
    title: "Format",
    description: "Such as 24-hour hackathon, or Jeopardy and boot2root.",
  }),
  organizer: text("Organizer", "Who held it, such as Arkavidia ITB."),
  year: z
    .number({ error: "Year is required" })
    .int("Year must be a whole number")
    .min(2000, "Year must be 2000 or later")
    .max(2100, "Year must be 2100 or earlier")
    .meta({ title: "Year" }),
  description: z.string().trim().optional().meta({
    title: "Description",
    description: "What you built or solved there.",
    widget: "textarea",
  }),
  url: z.url().optional().meta({
    title: "URL",
    description: "A certificate, an announcement, or the project.",
    widget: "url",
  }),
});
export type Achievement = z.infer<typeof Achievement>;

export const SocialCategory = z.enum([
  "development",
  "security",
  "competitive",
]);
export type SocialCategory = z.infer<typeof SocialCategory>;

export const SocialLink = z.object({
  platform: text("Platform"),
  url: z.url().meta({ title: "URL", widget: "url" }),
  category: SocialCategory.meta({ title: "Category" }),
  hidden: z.boolean().optional().meta({
    title: "Hidden",
    description: "Keeps the link here but leaves it off the site.",
  }),
});
export type SocialLink = z.infer<typeof SocialLink>;

export const UsesCategory = z.enum(["hardware", "os", "software"]);
export type UsesCategory = z.infer<typeof UsesCategory>;

export const UseItem = z.object({
  name: text("Name"),
  description: longText("Description"),
  category: UsesCategory.meta({ title: "Category" }),
  url: optionalUrl("URL"),
});
export type UseItem = z.infer<typeof UseItem>;

export const ServiceBillingUnit = z.enum(["project", "month"]);
export type ServiceBillingUnit = z.infer<typeof ServiceBillingUnit>;

export const ServicePackage = z.object({
  slug: slug("Slug", "Used as the page anchor."),
  name: text("Name"),
  summary: longText("Summary"),
  startingPrice: z
    .number()
    .int()
    .nonnegative()
    .meta({ title: "Starting price (IDR)" }),
  billingUnit: ServiceBillingUnit.meta({ title: "Billed per" }),
  timeline: text("Timeline"),
  includes: list("Includes"),
});
export type ServicePackage = z.infer<typeof ServicePackage>;

export const ServiceProcessStep = z.object({
  title: text("Title"),
  description: longText("Description"),
});
export type ServiceProcessStep = z.infer<typeof ServiceProcessStep>;

export const ServicePolicy = z.object({
  slug: slug("Slug", "Used as the page anchor, for example /services#refund."),
  title: text("Title"),
  items: list("Items"),
});
export type ServicePolicy = z.infer<typeof ServicePolicy>;

/** ahargunyllib.dev/l/<slug> redirects to `url`. The site build writes them as Cloudflare redirects. */
export const ShortLink = z.object({
  slug: slug(
    "Slug",
    "The short address: ahargunyllib.dev/l/<slug>. Changing it breaks links already shared."
  ),
  url: z
    .url({
      protocol: /^https?$/u,
      error: "URL must be a full http:// or https:// address",
    })
    .meta({ title: "URL", description: "Where the link goes.", widget: "url" }),
});
export type ShortLink = z.infer<typeof ShortLink>;

// Posts: Markdown documents with a kind-specific set of extra fields.

/** Drafts stay off the site. Scheduled posts become published at `publishAt`, and the site rebuilds. */
export const PostStatus = z.enum(["draft", "scheduled", "published"]);
export type PostStatus = z.infer<typeof PostStatus>;

const postFields = {
  slug: slug("Slug", "The last part of the URL."),
  title: text("Title"),
  date: day("Date"),
  tags: list("Tags"),
  status: PostStatus.meta({
    title: "Status",
    description:
      "Drafts stay off the site. Scheduled posts go live on their own at their time.",
  }),
  publishAt: z.iso
    .datetime({ offset: true, error: "Publish at must be a date and time" })
    .optional()
    .meta({
      title: "Publish at",
      description:
        "For a scheduled post: when it goes live. The site rebuilds within a few minutes of it.",
      widget: "datetime",
    }),
  body: z.string().meta({ title: "Body", widget: "markdown" }),
};

export const BlogMeta = z.object({
  excerpt: longText("Excerpt"),
});

const optionalExcerpt = z.string().trim().optional().meta({
  title: "Excerpt",
  description: "Shown under the title on the Writing page.",
  widget: "textarea",
});

export const SolutionMeta = z.object({
  excerpt: optionalExcerpt,
  platform: z
    .enum(["codeforces", "leetcode", "atcoder", "tlx", "other"])
    .meta({ title: "Platform" }),
  problemUrl: z.url().meta({ title: "Problem URL", widget: "url" }),
  difficulty: difficulty.meta({ title: "Difficulty" }),
});

export const WriteupMeta = z.object({
  excerpt: optionalExcerpt,
  competition: text("Competition"),
  category: list("Categories"),
  difficulty: difficulty.optional().meta({ title: "Difficulty" }),
});

export const PostInput = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("blog"), ...postFields, meta: BlogMeta }),
    z.object({
      kind: z.literal("solution"),
      ...postFields,
      meta: SolutionMeta,
    }),
    z.object({ kind: z.literal("writeup"), ...postFields, meta: WriteupMeta }),
  ])
  .superRefine((post, context) => {
    if (post.status === "scheduled" && post.publishAt === undefined) {
      context.addIssue({
        code: "custom",
        path: ["publishAt"],
        message: "Pick when a scheduled post goes live",
      });
    }
  });
export type PostInput = z.infer<typeof PostInput>;

export const PostKind = z.enum(["blog", "solution", "writeup"]);
export type PostKind = z.infer<typeof PostKind>;

// The registries the API and the CMS work from. Adding a section to the site starts here.

export const SingletonKey = z.enum(["profile", "services"]);
export type SingletonKey = z.infer<typeof SingletonKey>;

export const singletons = {
  profile: { label: "Profile", schema: Profile },
  services: { label: "Services page", schema: Services },
} as const satisfies Record<
  SingletonKey,
  { label: string; schema: z.ZodObject }
>;

export const CollectionKey = z.enum([
  "experiences",
  "projects",
  "achievements",
  "socialLinks",
  "uses",
  "servicePackages",
  "serviceProcess",
  "servicePolicies",
  "shortLinks",
]);
export type CollectionKey = z.infer<typeof CollectionKey>;

export const collections = {
  experiences: {
    label: "Experience",
    schema: Experience,
    titleField: "role",
    subtitleField: "organization",
  },
  projects: {
    label: "Projects",
    schema: Project,
    titleField: "name",
    subtitleField: "description",
  },
  achievements: {
    label: "Achievements",
    schema: Achievement,
    titleField: "competition",
    subtitleField: "result",
  },
  socialLinks: {
    label: "Social links",
    schema: SocialLink,
    titleField: "platform",
    subtitleField: "url",
  },
  uses: {
    label: "Uses",
    schema: UseItem,
    titleField: "name",
    subtitleField: "category",
  },
  servicePackages: {
    label: "Service packages",
    schema: ServicePackage,
    titleField: "name",
    subtitleField: "timeline",
  },
  serviceProcess: {
    label: "Service process",
    schema: ServiceProcessStep,
    titleField: "title",
    subtitleField: "description",
  },
  servicePolicies: {
    label: "Service policies",
    schema: ServicePolicy,
    titleField: "title",
    subtitleField: "slug",
  },
  shortLinks: {
    label: "Short links",
    schema: ShortLink,
    titleField: "slug",
    subtitleField: "url",
  },
} as const satisfies Record<
  CollectionKey,
  {
    label: string;
    schema: z.ZodObject;
    titleField: string;
    subtitleField: string;
  }
>;

export type CollectionItem<K extends CollectionKey> = z.infer<
  (typeof collections)[K]["schema"]
>;

export const postKinds = {
  blog: { label: "Blog", meta: BlogMeta, path: "blogs" },
  solution: { label: "Solutions", meta: SolutionMeta, path: "solutions" },
  writeup: { label: "Writeups", meta: WriteupMeta, path: "writeups" },
} as const;

// Everything the site needs for one build.

const publishedPost = <K extends PostKind, M extends z.ZodType>(
  kind: K,
  meta: M
) =>
  z.object({
    kind: z.literal(kind),
    slug: z.string(),
    title: z.string(),
    date: z.string(),
    tags: z.array(z.string()),
    body: z.string(),
    meta,
  });

export const PublishedPost = z.discriminatedUnion("kind", [
  publishedPost("blog", BlogMeta),
  publishedPost("solution", SolutionMeta),
  publishedPost("writeup", WriteupMeta),
]);
export type PublishedPost = z.infer<typeof PublishedPost>;

export const SiteContent = z.object({
  profile: Profile,
  services: Services,
  experiences: z.array(Experience),
  projects: z.array(Project),
  achievements: z.array(Achievement),
  socialLinks: z.array(SocialLink),
  uses: z.array(UseItem),
  servicePackages: z.array(ServicePackage),
  serviceProcess: z.array(ServiceProcessStep),
  servicePolicies: z.array(ServicePolicy),
  shortLinks: z.array(ShortLink),
  posts: z.array(PublishedPost),
});
export type SiteContent = z.infer<typeof SiteContent>;
