import { z } from "zod";
export const createAppointmentSchema = z.object({
    doctor: z.string().min(1),
    appointmentDate: z.string().min(1),
    consultationType: z.string().min(1),
    symptoms: z.string().optional().default(""),
    amount: z.union([z.number(), z.string()]).optional(),
});
export const appointmentStatusSchema = z.object({
    newStatus: z.string().min(1),
});
export const completeAppointmentSchema = z
    .object({
    medicines: z.string().optional(),
    notes: z.string().optional(),
})
    .refine((value) => Boolean(String(value.medicines || "").trim()) ||
    Boolean(String(value.notes || "").trim()), { message: "Please provide medicines or notes before completing call" });
export const followUpSchema = z.object({
    instructions: z.string().optional().default(""),
    notes: z.string().optional().default(""),
    priority: z.enum(["routine", "important", "urgent"]).default("routine"),
    nextVisitAt: z.string().optional().nullable(),
});
//# sourceMappingURL=appointments.validation.js.map