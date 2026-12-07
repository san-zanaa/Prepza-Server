import { z } from "zod";

const short = z.string().max(254).optional();
const tiny = z.string().max(40).optional();
const year = z.string().max(4).optional();
const url = z.string().max(512).optional();
const month = z.string().max(7).optional();
const long = z.string().max(5000).optional();
const id = z.string().regex(/^[A-Za-z0-9-]{1,40}$/);
const extra = ["certifications", "awards", "volunteering", "publications", "languages"] as const;

function entries<Fields extends z.ZodType>(fields: Fields, experience = false) {
  return z.array(z.strictObject({
    id,
    fields,
    ...(experience ? { current: z.boolean().optional() } : {}),
  })).max(25).refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
    "Entry identifiers must be unique"
  );
}

const photo = z.string().max(36000).refine((value) => {
  if (!value) return true;
  const prefix = "data:image/jpeg;base64,";
  if (!value.startsWith(prefix)) return false;
  const encoded = value.slice(prefix.length);
  if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false;
  const bytes = Buffer.from(encoded, "base64");
  return bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
}, "Photo must contain a JPEG");

function checkFields(
  fields: Record<string, string | undefined>,
  current: boolean,
  issue: (field: string, message: string) => void
) {
  const digits = (value: string) => value.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
  const selected = (field: string) => fields[field]?.trim() ?? "";
  const email = selected("email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issue("email", "Enter a valid email address");
  for (const field of ["linkedin", "github", "website"]) {
    const value = selected(field);
    if (!value) continue;
    const address = URL.canParse(value) ? new URL(value) : null;
    if (!/^https?:\/\//i.test(value) || !address || address.username || address.password) {
      issue(field, "Enter a public HTTP or HTTPS URL");
    }
  }
  const year = selected("year");
  if (year && !/^[1-9]\d{3}$/.test(digits(year))) issue("year", "Enter a four-digit year");
  const start = selected("start");
  const end = current ? "" : selected("end");
  const month = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;
  if (start && !month.test(start)) issue("start", "Enter a valid year and month");
  if (end && !month.test(end)) issue("end", "Enter a valid year and month");
  if (start && end && month.test(start) && month.test(end) && end < start) {
    issue("end", "End month precedes start month");
  }
  const result = digits(selected("result"));
  const scale = digits(selected("scale"));
  const decimal = /^\d+(\.\d+)?$/;
  if (scale && (!decimal.test(scale) || Number(scale) <= 0)) issue("scale", "Enter a positive scale");
  if (result && ["gpa", "cgpa"].includes(selected("resultType"))) {
    if (!decimal.test(result)) issue("result", "Enter a numeric result");
    else if (decimal.test(scale) && Number(result) > Number(scale)) issue("result", "Result exceeds the scale");
  }
}

const cvSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  personal: z.strictObject({
    fullName: short, professionalTitle: short, email: short, phone: tiny, location: short,
    linkedin: url, github: url, website: url,
  }),
  summary: z.string().max(4000),
  sections: z.strictObject({
    education: entries(z.strictObject({
      level: z.enum(["", "ssc", "hsc", "honors", "masters"]).optional(),
      degree: short, institution: short, board: short, major: short, year,
      resultType: z.enum(["", "gpa", "cgpa", "division", "grade"]).optional(),
      result: tiny, scale: tiny,
    })),
    skills: entries(z.strictObject({
      skill: short, category: z.enum(["", "technical", "soft", "languages", "tools"]).optional(),
    })),
    projects: entries(z.strictObject({
      projectName: short, description: long, technologies: short,
      website: url, github: url, start: month, end: month,
    })),
    experience: entries(z.strictObject({
      jobTitle: short, company: short, location: short, start: month, end: month, achievements: long,
      employment: z.enum(["", "fullTime", "partTime", "internship", "contract", "freelance", "volunteer"]).optional(),
    }), true),
    references: entries(z.strictObject({
      fullName: short, designation: short, organization: short, email: short, phone: tiny, relationship: short,
    })),
    certifications: entries(z.strictObject({ name: short, organization: short, year, website: url })),
    awards: entries(z.strictObject({ name: short, organization: short, year, description: long })),
    volunteering: entries(z.strictObject({ jobTitle: short, organization: short, start: month, end: month, description: long })),
    publications: entries(z.strictObject({ name: short, organization: short, year, website: url })),
    languages: entries(z.strictObject({ name: short, proficiency: short })),
  }),
  extra: z.array(z.enum(extra)).max(extra.length).refine(
    (sections) => new Set(sections).size === sections.length, "Optional sections must be unique"
  ),
  template: z.enum(["classic", "modern", "executive"]),
  language: z.enum(["en", "bn"]),
  photo,
  showPhoto: z.boolean(),
  pageNumbers: z.boolean(),
  manualEducation: z.boolean(),
  referencesOnRequest: z.boolean(),
  sample: z.boolean(),
}).superRefine((cv, context) => {
  checkFields(cv.personal, false, (field, message) => {
    context.addIssue({ code: "custom", path: ["personal", field], message });
  });
  const enabled = ["education", "skills", "projects", "experience", "references", ...cv.extra] as const;
  for (const section of enabled) {
    if (section === "references" && cv.referencesOnRequest) continue;
    cv.sections[section].forEach((entry, index) => {
      checkFields(entry.fields, Boolean(entry.current), (field, message) => {
        context.addIssue({ code: "custom", path: ["sections", section, index, "fields", field], message });
      });
    });
  }
});
const revision = z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1);

export type Cv = z.infer<typeof cvSchema>;
export const createCvSchema = z.strictObject({ cv: cvSchema });
export const updateCvSchema = z.strictObject({ cv: cvSchema, revision });
export const deleteCvSchema = z.strictObject({ revision });
export const cvIdSchema = z.strictObject({ id: z.string().regex(/^[a-f\d]{24}$/i) });
