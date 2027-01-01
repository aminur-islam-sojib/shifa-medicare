import { z } from "zod";

export const initializePaymentSchema = z.object({
  appointmentId: z.string().min(1),
});
