import { z } from "zod";
export const providerApplicationSchema = z.object({
    displayName: z.string().trim().min(2).max(120),
    organizationType: z.enum(["hospital", "private", "individual"]),
    contact: z.object({
        phone: z.string().trim().min(5).max(25),
        email: z.string().trim().email(),
        address: z.string().trim().min(5).max(200),
    }),
    serviceArea: z.array(z.string().trim().min(2).max(80)).min(1).max(10),
    baseLocation: z.object({
        type: z.literal("Point"),
        coordinates: z.tuple([z.number(), z.number()])
            .refine(([lng, lat]) => lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90),
    }),
    documents: z.object({
        tradeLicenseNumber: z.string().trim().max(80).optional().nullable(),
        nationalId: z.string().trim().max(80).optional().nullable(),
        vehicleRegistration: z.string().trim().max(80).optional().nullable(),
    }).default({}),
    vehicle: z.object({
        vehicleNumber: z.string().trim().min(2).max(40),
        vehicleType: z.enum(["basic", "icu"]),
        capabilities: z.array(z.string()).default([]),
        driver: z.object({
            name: z.string().trim().min(2).max(80),
            phone: z.string().trim().min(5).max(25),
            licenseNumber: z.string().trim().max(80).optional().nullable(),
        }),
        equipment: z.array(z.string()).default([]),
    }),
});
export const providerProfileUpdateSchema = providerApplicationSchema.omit({ vehicle: true });
export const availabilitySchema = z.object({
    isOnline: z.boolean(),
    vehicleId: z.string().trim().optional().nullable(),
    dispatchStatus: z.enum(["offline", "idle", "reserved", "en_route", "at_pickup", "on_trip", "unavailable"]).optional(),
});
export const locationSchema = z.object({
    currentLocation: z.object({
        type: z.literal("Point"),
        coordinates: z.tuple([z.number(), z.number()])
            .refine(([lng, lat]) => lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90),
    }),
    heading: z.number().min(0).max(360).optional().nullable(),
    speedKph: z.number().min(0).max(250).optional().nullable(),
    accuracyMeters: z.number().min(0).max(5000).optional().nullable(),
    bookingId: z.string().trim().optional().nullable(),
    source: z.enum(["device", "manual"]).default("device"),
});
export const bookingCreateSchema = z.object({
    pickup: z.object({
        address: z.string().trim().min(5).max(200),
        location: z.object({ type: z.literal("Point"), coordinates: z.tuple([z.number(), z.number()]) }),
    }),
    destination: z.object({
        address: z.string().trim().min(5).max(200),
        location: z.object({ type: z.literal("Point"), coordinates: z.tuple([z.number(), z.number()]) }),
    }).optional().nullable(),
    contact: z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().min(5).max(25) }),
    medicalContext: z.object({
        notes: z.string().trim().max(500).optional(),
        requestedVehicleType: z.enum(["basic", "icu"]),
        requiresOxygen: z.boolean().default(false),
        requiresStretcher: z.boolean().default(true),
    }),
    selectedProviderId: z.string().trim().optional().nullable(),
    selectedVehicleId: z.string().trim().optional().nullable(),
});
export const actionSchema = z.object({ note: z.string().trim().max(240).optional() });
export const statusSchema = z.object({
    status: z.enum(["requested", "searching", "offered", "assigned", "provider_en_route", "arrived", "patient_onboard", "completed", "cancelled", "expired"]),
    note: z.string().trim().max(240).optional(),
});
//# sourceMappingURL=ambulance.validation.js.map