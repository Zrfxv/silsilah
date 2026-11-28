import { z } from "zod";

const optionalDate = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Tanggal tidak valid" });
      return z.NEVER;
    }
    return d;
  });

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim() : null));

export const personFields = {
  fullName: z.string().trim().min(1, "Nama wajib diisi").max(200),
  gender: z.enum(["L", "P"], { message: "Jenis kelamin wajib dipilih" }),
  birthDate: optionalDate,
  deathDate: optionalDate,
  phone: optionalText(40),
  notes: optionalText(2000),
  familyId: optionalText(100),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Email tidak valid")
    .nullish()
    .or(z.literal("").transform(() => null)),
};

export const createPersonSchema = z.object(personFields);

export const updatePersonSchema = z.object({
  ...personFields,
  email: z.undefined().optional(),
  // undefined leaves the family unchanged; null or "" clears it (admins only)
  familyId: z
    .string()
    .max(100)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v && v.trim() ? v.trim() : null)),
});

export const resendSetupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email tidak valid").nullish(),
});

export const relationSchema = z.object({
  type: z.enum(["parent", "sibling", "child"]),
  person: createPersonSchema,
});

export const marriageSchema = z.object({
  spouseId: z.string().min(1),
  startDate: optionalDate,
  endDate: optionalDate,
  status: z.enum(["married", "divorced", "widowed"]).default("married"),
});

export const verifySchema = z.object({
  action: z.enum(["approve", "reject"]),
  note: optionalText(500),
});
