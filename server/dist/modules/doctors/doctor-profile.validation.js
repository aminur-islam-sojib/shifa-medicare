import { z } from "zod";
const GENDER_VALUES = ["male", "female", "other"];
const PHONE_REGEX = /^\+?[0-9()\-\s]{7,20}$/;
function sanitizeString(value) {
    return value.replace(/\s+/g, " ").trim();
}
function nullableSanitizedString(max) {
    return z
        .union([z.string(), z.null(), z.undefined()])
        .transform((value) => {
        if (value === null || value === undefined)
            return undefined;
        const normalized = sanitizeString(value);
        return normalized.length ? normalized : null;
    })
        .refine((value) => value === undefined || value === null || value.length <= max, `Must be at most ${max} characters`);
}
const ageFieldSchema = z
    .preprocess((value) => {
    if (value === "" || value === null || value === undefined)
        return undefined;
    if (typeof value === "string")
        return Number(value);
    return value;
}, z
    .number()
    .int()
    .min(18, "Age must be at least 18")
    .max(100, "Age must be at most 100"))
    .optional();
const phoneFieldSchema = nullableSanitizedString(20).refine((value) => value === undefined || value === null || PHONE_REGEX.test(value), "Invalid phone number format");
const feeFieldSchema = z
    .preprocess((value) => {
    if (value === "" || value === null || value === undefined)
        return undefined;
    if (typeof value === "string")
        return Number(value);
    return value;
}, z.number().min(0, "Consultation fee must be at least 0").max(200000))
    .optional();
const experienceYearsSchema = z
    .preprocess((value) => {
    if (value === "" || value === null || value === undefined)
        return undefined;
    if (typeof value === "string")
        return Number(value);
    return value;
}, z.number().int().min(0).max(80))
    .optional();
const addressPatchSchema = z
    .object({
    street: nullableSanitizedString(120).optional(),
    city: nullableSanitizedString(80).optional(),
    country: nullableSanitizedString(80).optional(),
    zipCode: nullableSanitizedString(20).optional(),
})
    .strict()
    .optional();
export const doctorProfilePatchSchema = z
    .object({
    fullName: nullableSanitizedString(80).optional(),
    phone: phoneFieldSchema.optional(),
    gender: z.union([z.enum(GENDER_VALUES), z.null(), z.undefined()]).optional(),
    age: ageFieldSchema,
    profileImage: nullableSanitizedString(500)
        .refine((value) => {
        if (value === undefined || value === null)
            return true;
        return /^https?:\/\//i.test(value);
    }, "Profile image must be a valid URL")
        .optional(),
    specialization: nullableSanitizedString(100).optional(),
    consultationFee: feeFieldSchema,
    experienceYears: experienceYearsSchema,
    address: addressPatchSchema,
})
    .strict();
export function mapZodErrors(error) {
    return error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
    }));
}
//# sourceMappingURL=doctor-profile.validation.js.map