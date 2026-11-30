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

const fatherNameField = z
  .string()
  .max(200)
  .nullish()
  .transform((v) => (v && v.trim() ? v.trim() : null));

export const updatePersonSchema = z.object({
  ...personFields,
  // answers of the duplicate check when the name changes
  fatherName: fatherNameField,
  confirmNew: z.boolean().optional(),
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

/** "Akar pohon baru" (admins only) with the same duplicate answers as relations. */
export const createRootSchema = createPersonSchema.extend({
  fatherName: fatherNameField,
  confirmNew: z.boolean().optional(),
});

/**
 * Relation payload. The old shape {type, person} still works. `existingPersonId` links an
 * existing person instead of creating one; `confirmNew` answers a duplicate warning;
 * `fatherName` is only used for the duplicate check and never stored.
 */
export const relationSchema = z
  .object({
    type: z.enum(["parent", "sibling", "child", "spouse"]),
    person: createPersonSchema.optional(),
    otherParentId: z.string().min(1).max(100).nullish(),
    existingPersonId: z.string().min(1).max(100).nullish(),
    confirmNew: z.boolean().optional(),
    fatherName: fatherNameField,
  })
  .refine((v) => !!v.person || !!v.existingPersonId, { message: "Data orang wajib diisi", path: ["person"] });

export const duplicatesQuerySchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(200),
  fatherName: fatherNameField,
  gender: z.enum(["L", "P"]).nullish(),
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
