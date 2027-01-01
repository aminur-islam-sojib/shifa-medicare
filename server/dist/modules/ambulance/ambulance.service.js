import { and, asc, desc, eq, sql } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { ambulanceAvailability, ambulanceBookings, ambulanceDispatchEvents, ambulanceLocationEvents, ambulanceProviders, ambulanceVehicles, users, } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
import { actionSchema, availabilitySchema, bookingCreateSchema, locationSchema, providerApplicationSchema, providerProfileUpdateSchema, statusSchema, } from "./ambulance.validation.js";
function toPoint(value) {
    const [lng, lat] = value.coordinates;
    return sql `ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
}
function normalizeDispatchStatus(raw) {
    switch (raw) {
        case "idle":
            return "idle";
        case "reserved":
        case "en_route":
        case "at_pickup":
        case "dispatched":
            return "dispatched";
        case "on_trip":
        case "busy":
            return "busy";
        default:
            return "offline";
    }
}
function normalizeBookingStatus(raw) {
    switch (raw) {
        case "assigned":
        case "accepted":
            return "accepted";
        case "provider_en_route":
        case "patient_onboard":
        case "en_route":
            return "en_route";
        case "arrived":
            return "arrived";
        case "completed":
            return "completed";
        case "rejected":
            return "rejected";
        case "cancelled":
        case "expired":
            return "cancelled";
        default:
            return "requested";
    }
}
async function resolveProviderIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid ID");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: ambulanceProviders.id })
        .from(ambulanceProviders)
        .where(eq(ambulanceProviders.mongoId, id))
        .limit(1);
    if (!row)
        throw new HttpError(404, "Provider not found");
    return row.id;
}
async function resolveBookingIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid ID");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: ambulanceBookings.id })
        .from(ambulanceBookings)
        .where(eq(ambulanceBookings.mongoId, id))
        .limit(1);
    if (!row)
        throw new HttpError(404, "Booking not found");
    return row.id;
}
async function providerByUser(userId) {
    const pgUserId = await resolvePgUserId({ id: userId });
    if (!pgUserId)
        return null;
    const db = getPg();
    const [provider] = await db
        .select()
        .from(ambulanceProviders)
        .where(eq(ambulanceProviders.userId, pgUserId))
        .limit(1);
    return provider ?? null;
}
function assertApproved(provider) {
    if (provider.approvalStatus !== "approved" ||
        provider.moderation?.state === "suspended") {
        throw new HttpError(403, "Provider is not active for dispatch");
    }
}
/**
 * PostGIS spatial search replacing the legacy N+1 Haversine loop.
 * Uses ST_DWithin on geography(Point, 4326) GiST indexes and ST_Distance for exact meters.
 */
export async function searchAmbulances(raw) {
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    const radius = Math.min(Math.max(Number(raw.radius || 10000), 100), 100_000);
    const limit = Math.min(Math.max(Number(raw.limit || 5), 1), 10);
    const vehicleType = typeof raw.vehicleType === "string" && raw.vehicleType.trim()
        ? raw.vehicleType.trim()
        : undefined;
    if (!Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180) {
        throw new HttpError(400, "Invalid location");
    }
    const db = getPg();
    const originPoint = sql `ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
    const effectiveLoc = sql `COALESCE(${ambulanceAvailability.currentLocation}, ${ambulanceProviders.baseLocation})`;
    const conditions = [
        eq(ambulanceProviders.approvalStatus, "approved"),
        eq(ambulanceAvailability.isOnline, true),
        eq(ambulanceAvailability.dispatchStatus, "idle"),
        eq(ambulanceVehicles.status, "active"),
        sql `COALESCE(${ambulanceProviders.moderation}->>'state', 'none') <> 'suspended'`,
        sql `ST_DWithin(${effectiveLoc}, ${originPoint}, ${radius})`,
    ];
    if (vehicleType) {
        conditions.push(eq(ambulanceVehicles.vehicleType, vehicleType));
    }
    const rows = await db
        .select({
        providerId: ambulanceProviders.id,
        providerName: ambulanceProviders.displayName,
        vehicleId: ambulanceVehicles.id,
        vehicleNumber: ambulanceVehicles.vehicleNumber,
        vehicleType: ambulanceVehicles.vehicleType,
        capabilities: ambulanceVehicles.capabilities,
        dispatchStatus: ambulanceAvailability.dispatchStatus,
        distanceMeters: sql `ROUND(ST_Distance(${effectiveLoc}, ${originPoint}))::int`,
        locationLng: sql `ST_X(${effectiveLoc}::geometry)::double precision`,
        locationLat: sql `ST_Y(${effectiveLoc}::geometry)::double precision`,
        hasLiveLocation: sql `${ambulanceAvailability.currentLocation} IS NOT NULL`,
        lastLocationAt: ambulanceAvailability.lastLocationAt,
    })
        .from(ambulanceProviders)
        .innerJoin(ambulanceAvailability, eq(ambulanceAvailability.providerId, ambulanceProviders.id))
        .innerJoin(ambulanceVehicles, eq(ambulanceVehicles.id, ambulanceAvailability.vehicleId))
        .where(and(...conditions))
        .orderBy(sql `ST_Distance(${effectiveLoc}, ${originPoint}) ASC`)
        .limit(limit);
    const ambulances = rows.map((row) => ({
        providerId: row.providerId,
        providerName: row.providerName,
        vehicleId: row.vehicleId,
        vehicleNumber: row.vehicleNumber,
        vehicleType: row.vehicleType,
        capabilities: row.capabilities,
        dispatchStatus: row.dispatchStatus,
        distanceMeters: Number(row.distanceMeters),
        location: {
            type: "Point",
            coordinates: [Number(row.locationLng), Number(row.locationLat)],
        },
        locationSource: row.hasLiveLocation ? "live" : "base",
        locationFresh: row.hasLiveLocation,
        lastLocationAt: row.lastLocationAt?.toISOString() ?? null,
    }));
    return {
        radiusMeters: radius,
        ambulances,
        canBookImmediately: ambulances.length > 0,
    };
}
export async function applyProvider(userId, raw) {
    const parsed = providerApplicationSchema.parse(raw);
    const pgUserId = await resolvePgUserId({ id: userId });
    if (!pgUserId)
        throw new HttpError(401, "Unauthorized");
    const existing = await providerByUser(pgUserId);
    if (existing) {
        throw new HttpError(409, "Ambulance provider profile already exists");
    }
    const db = getPg();
    const now = new Date();
    const basePoint = parsed.baseLocation;
    await db.transaction(async (tx) => {
        const [provider] = await tx
            .insert(ambulanceProviders)
            .values({
            userId: pgUserId,
            displayName: parsed.displayName,
            organizationType: parsed.organizationType,
            approvalStatus: "pending",
            verification: {
                isEmailVerified: true,
                isPhoneVerified: false,
                documentsVerified: false,
            },
            contact: parsed.contact,
            serviceArea: { zones: parsed.serviceArea },
            baseLocation: toPoint(basePoint),
            documents: parsed.documents,
            moderation: {
                state: "none",
                reason: null,
                updatedAt: null,
                updatedBy: null,
            },
            createdAt: now,
            updatedAt: now,
        })
            .returning({ id: ambulanceProviders.id });
        const [vehicle] = await tx
            .insert(ambulanceVehicles)
            .values({
            providerId: provider.id,
            vehicleNumber: parsed.vehicle.vehicleNumber,
            vehicleType: parsed.vehicle.vehicleType,
            capabilities: parsed.vehicle.capabilities,
            driver: parsed.vehicle.driver,
            equipment: { items: parsed.vehicle.equipment },
            status: "active",
            createdAt: now,
            updatedAt: now,
        })
            .returning({ id: ambulanceVehicles.id });
        await tx.insert(ambulanceAvailability).values({
            providerId: provider.id,
            vehicleId: vehicle.id,
            isOnline: false,
            dispatchStatus: "offline",
            currentLocation: toPoint(basePoint),
            updatedAt: now,
        });
    });
    return getProviderProfile(pgUserId);
}
export async function getProviderProfile(userId) {
    const provider = await providerByUser(userId);
    if (!provider) {
        throw new HttpError(404, "Ambulance provider profile not found");
    }
    const db = getPg();
    const [vehicleRows, [availabilityRow]] = await Promise.all([
        db
            .select()
            .from(ambulanceVehicles)
            .where(eq(ambulanceVehicles.providerId, provider.id)),
        db
            .select()
            .from(ambulanceAvailability)
            .where(eq(ambulanceAvailability.providerId, provider.id))
            .limit(1),
    ]);
    return {
        provider: { ...provider, _id: provider.id },
        vehicles: vehicleRows.map((v) => ({ ...v, _id: v.id })),
        availability: availabilityRow
            ? { ...availabilityRow, _id: availabilityRow.id }
            : null,
    };
}
export async function updateProviderProfile(userId, raw) {
    const parsed = providerProfileUpdateSchema.parse(raw);
    const provider = await providerByUser(userId);
    if (!provider) {
        throw new HttpError(404, "Ambulance provider profile not found");
    }
    const db = getPg();
    const updates = {
        updatedAt: new Date(),
    };
    if (parsed.displayName !== undefined)
        updates.displayName = parsed.displayName;
    if (parsed.organizationType !== undefined) {
        updates.organizationType = parsed.organizationType;
    }
    if (parsed.contact !== undefined)
        updates.contact = parsed.contact;
    if (parsed.serviceArea !== undefined)
        updates.serviceArea = { zones: parsed.serviceArea };
    if (parsed.documents !== undefined)
        updates.documents = parsed.documents;
    if (parsed.baseLocation !== undefined) {
        updates.baseLocation = parsed.baseLocation;
    }
    await db
        .update(ambulanceProviders)
        .set(updates)
        .where(eq(ambulanceProviders.id, provider.id));
    return getProviderProfile(userId);
}
export async function updateAvailability(userId, raw) {
    const parsed = availabilitySchema.parse(raw);
    const provider = await providerByUser(userId);
    if (!provider) {
        throw new HttpError(404, "Ambulance provider profile not found");
    }
    assertApproved(provider);
    const db = getPg();
    const [vehicle] = parsed.vehicleId
        ? await db
            .select()
            .from(ambulanceVehicles)
            .where(and(eq(ambulanceVehicles.id, parsed.vehicleId), eq(ambulanceVehicles.providerId, provider.id)))
            .limit(1)
        : await db
            .select()
            .from(ambulanceVehicles)
            .where(and(eq(ambulanceVehicles.providerId, provider.id), eq(ambulanceVehicles.status, "active")))
            .limit(1);
    if (!vehicle) {
        throw new HttpError(400, "An active vehicle is required before going online");
    }
    if (vehicle.status !== "active") {
        throw new HttpError(400, "Selected vehicle is not active for dispatch");
    }
    const dispatchStatus = parsed.isOnline
        ? normalizeDispatchStatus(parsed.dispatchStatus || "idle")
        : "offline";
    const [row] = await db
        .insert(ambulanceAvailability)
        .values({
        providerId: provider.id,
        vehicleId: vehicle.id,
        isOnline: parsed.isOnline,
        dispatchStatus,
        updatedAt: new Date(),
    })
        .onConflictDoUpdate({
        target: ambulanceAvailability.providerId,
        set: {
            vehicleId: vehicle.id,
            isOnline: parsed.isOnline,
            dispatchStatus,
            updatedAt: new Date(),
        },
    })
        .returning();
    return { ...row, _id: row.id };
}
export async function updateLocation(userId, raw) {
    const parsed = locationSchema.parse(raw);
    const provider = await providerByUser(userId);
    if (!provider) {
        throw new HttpError(404, "Ambulance provider profile not found");
    }
    assertApproved(provider);
    const db = getPg();
    const [current] = await db
        .select()
        .from(ambulanceAvailability)
        .where(eq(ambulanceAvailability.providerId, provider.id))
        .limit(1);
    if (!current?.isOnline) {
        throw new HttpError(400, "Provider must be online before sending location");
    }
    const now = new Date();
    const pointExpr = toPoint(parsed.currentLocation);
    const updatedAvailability = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(ambulanceAvailability)
            .set({
            currentLocation: pointExpr,
            lastLocationAt: now,
            heading: parsed.heading ?? null,
            speedKph: parsed.speedKph ?? null,
            accuracyMeters: parsed.accuracyMeters ?? null,
            heartbeatAt: now,
            updatedAt: now,
        })
            .where(eq(ambulanceAvailability.providerId, provider.id))
            .returning();
        let pgBookingId = null;
        if (parsed.bookingId) {
            pgBookingId = await resolveBookingIdOrThrow(parsed.bookingId);
            const updatedBooking = await tx
                .update(ambulanceBookings)
                .set({
                lastProviderLocation: pointExpr,
                lastLocationAt: now,
                updatedAt: now,
            })
                .where(and(eq(ambulanceBookings.id, pgBookingId), eq(ambulanceBookings.assignedProviderId, provider.id)))
                .returning({ id: ambulanceBookings.id });
            if (updatedBooking.length === 0) {
                throw new HttpError(403, "Booking is not assigned to this provider");
            }
        }
        await tx.insert(ambulanceLocationEvents).values({
            providerId: provider.id,
            vehicleId: current.vehicleId,
            bookingId: pgBookingId,
            location: pointExpr,
            capturedAt: now,
            source: parsed.source,
            accuracyMeters: parsed.accuracyMeters ?? null,
            expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        });
        return row;
    });
    return { ...updatedAvailability, _id: updatedAvailability.id };
}
export async function listBookings(user) {
    const db = getPg();
    if (user.role === "patient") {
        const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
        if (!pgUserId)
            return [];
        const rows = await db
            .select()
            .from(ambulanceBookings)
            .where(eq(ambulanceBookings.patientId, pgUserId))
            .orderBy(desc(ambulanceBookings.createdAt));
        return rows.map((r) => ({ ...r, _id: r.id }));
    }
    if (user.role === "ambulance_provider") {
        const provider = await providerByUser(user.id);
        if (!provider)
            return [];
        const rows = await db
            .select()
            .from(ambulanceBookings)
            .where(eq(ambulanceBookings.assignedProviderId, provider.id))
            .orderBy(desc(ambulanceBookings.createdAt));
        return rows.map((r) => ({ ...r, _id: r.id }));
    }
    const rows = await db
        .select()
        .from(ambulanceBookings)
        .orderBy(desc(ambulanceBookings.createdAt));
    return rows.map((r) => ({ ...r, _id: r.id }));
}
export async function createBooking(user, raw) {
    const parsed = bookingCreateSchema.parse(raw);
    const pgPatientId = await resolvePgUserId({ id: user.id, email: user.email });
    if (!pgPatientId)
        throw new HttpError(401, "Unauthorized");
    const nearby = await searchAmbulances({
        lat: parsed.pickup.location.coordinates[1],
        lng: parsed.pickup.location.coordinates[0],
        vehicleType: parsed.medicalContext.requestedVehicleType,
        limit: 5,
    });
    if (!nearby.ambulances.length) {
        throw new HttpError(404, "No nearby ambulances are currently available");
    }
    const first = nearby.ambulances[0];
    const db = getPg();
    const now = new Date();
    const pickupPoint = parsed.pickup.location;
    const destPoint = parsed.destination?.location;
    const booking = await db.transaction(async (tx) => {
        const [inserted] = await tx
            .insert(ambulanceBookings)
            .values({
            patientId: pgPatientId,
            assignedProviderId: first.providerId,
            assignedVehicleId: first.vehicleId,
            status: "requested",
            pickupLocation: toPoint(pickupPoint),
            pickupAddress: parsed.pickup.address ?? null,
            destinationLocation: destPoint
                ? toPoint(destPoint)
                : null,
            destinationAddress: parsed.destination?.address ?? null,
            notes: parsed.medicalContext?.notes ?? null,
            createdAt: now,
            updatedAt: now,
        })
            .returning();
        await tx.insert(ambulanceDispatchEvents).values([
            {
                bookingId: inserted.id,
                actorUserId: pgPatientId,
                eventType: "booking.requested",
                fromStatus: null,
                toStatus: "requested",
                metadata: { radiusMeters: nearby.radiusMeters },
                createdAt: now,
            },
            {
                bookingId: inserted.id,
                actorUserId: null,
                eventType: "booking.offered",
                fromStatus: "requested",
                toStatus: "requested",
                metadata: {
                    providerId: first.providerId,
                    vehicleId: first.vehicleId,
                    distanceMeters: first.distanceMeters,
                },
                createdAt: now,
            },
        ]);
        await tx
            .update(ambulanceAvailability)
            .set({ dispatchStatus: "dispatched", updatedAt: now })
            .where(eq(ambulanceAvailability.providerId, first.providerId));
        return inserted;
    });
    return { ...booking, _id: booking.id };
}
export async function getBooking(user, id) {
    const pgBookingId = await resolveBookingIdOrThrow(id);
    const db = getPg();
    const [booking] = await db
        .select()
        .from(ambulanceBookings)
        .where(eq(ambulanceBookings.id, pgBookingId))
        .limit(1);
    if (!booking)
        throw new HttpError(404, "Booking not found");
    if (user.role === "patient") {
        const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
        if (!pgUserId || booking.patientId !== pgUserId) {
            throw new HttpError(403, "Forbidden");
        }
    }
    if (user.role === "ambulance_provider") {
        const provider = await providerByUser(user.id);
        if (!provider || booking.assignedProviderId !== provider.id) {
            throw new HttpError(403, "Forbidden");
        }
    }
    const timeline = await db
        .select()
        .from(ambulanceDispatchEvents)
        .where(eq(ambulanceDispatchEvents.bookingId, booking.id))
        .orderBy(asc(ambulanceDispatchEvents.createdAt));
    return { ...booking, _id: booking.id, timeline };
}
export async function getTracking(user, id) {
    const booking = await getBooking(user, id);
    return {
        bookingId: booking.id,
        status: booking.status,
        assignedProviderId: booking.assignedProviderId,
        assignedVehicleId: booking.assignedVehicleId,
        tracking: {
            lastProviderLocation: booking.lastProviderLocation,
            lastLocationAt: booking.lastLocationAt?.toISOString() ?? null,
        },
        updatedAt: booking.updatedAt.toISOString(),
    };
}
export async function acceptBooking(user, id, raw) {
    const parsed = actionSchema.parse(raw);
    const provider = await providerByUser(user.id);
    if (!provider)
        throw new HttpError(404, "Provider profile not found");
    assertApproved(provider);
    const pgBookingId = await resolveBookingIdOrThrow(id);
    const db = getPg();
    const [booking] = await db
        .select()
        .from(ambulanceBookings)
        .where(eq(ambulanceBookings.id, pgBookingId))
        .limit(1);
    if (!booking ||
        booking.status !== "requested" ||
        booking.assignedProviderId !== provider.id) {
        throw new HttpError(409, "This booking is no longer assigned to you");
    }
    const now = new Date();
    const actorUserId = await resolvePgUserId({ id: user.id, email: user.email });
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(ambulanceBookings)
            .set({ status: "accepted", updatedAt: now })
            .where(eq(ambulanceBookings.id, booking.id))
            .returning();
        await tx.insert(ambulanceDispatchEvents).values({
            bookingId: booking.id,
            actorUserId,
            eventType: "booking.accepted",
            fromStatus: booking.status,
            toStatus: "accepted",
            metadata: { note: parsed.note || null },
            createdAt: now,
        });
        await tx
            .update(ambulanceAvailability)
            .set({ dispatchStatus: "dispatched", updatedAt: now })
            .where(eq(ambulanceAvailability.providerId, provider.id));
        return row;
    });
    return { ...updated, _id: updated.id };
}
export async function rejectBooking(user, id, raw) {
    const parsed = actionSchema.parse(raw);
    const provider = await providerByUser(user.id);
    if (!provider)
        throw new HttpError(404, "Provider profile not found");
    assertApproved(provider);
    const pgBookingId = await resolveBookingIdOrThrow(id);
    const db = getPg();
    const [booking] = await db
        .select()
        .from(ambulanceBookings)
        .where(eq(ambulanceBookings.id, pgBookingId))
        .limit(1);
    if (!booking ||
        booking.status !== "requested" ||
        booking.assignedProviderId !== provider.id) {
        throw new HttpError(409, "This booking is no longer assigned to you");
    }
    const now = new Date();
    const actorUserId = await resolvePgUserId({ id: user.id, email: user.email });
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(ambulanceBookings)
            .set({
            status: "rejected",
            assignedProviderId: null,
            assignedVehicleId: null,
            updatedAt: now,
        })
            .where(eq(ambulanceBookings.id, booking.id))
            .returning();
        await tx.insert(ambulanceDispatchEvents).values({
            bookingId: booking.id,
            actorUserId,
            eventType: "booking.rejected",
            fromStatus: booking.status,
            toStatus: "rejected",
            metadata: { note: parsed.note || null },
            createdAt: now,
        });
        await tx
            .update(ambulanceAvailability)
            .set({ dispatchStatus: "idle", updatedAt: now })
            .where(eq(ambulanceAvailability.providerId, provider.id));
        return row;
    });
    return { ...updated, _id: updated.id };
}
export async function cancelBooking(user, id, raw) {
    const parsed = actionSchema.parse(raw);
    const pgBookingId = await resolveBookingIdOrThrow(id);
    const db = getPg();
    const [booking] = await db
        .select()
        .from(ambulanceBookings)
        .where(eq(ambulanceBookings.id, pgBookingId))
        .limit(1);
    if (!booking)
        throw new HttpError(404, "Booking not found");
    const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
    const owner = user.role === "patient" && pgUserId === booking.patientId;
    if (!owner && user.role !== "admin") {
        throw new HttpError(403, "You cannot cancel this booking");
    }
    const now = new Date();
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(ambulanceBookings)
            .set({ status: "cancelled", updatedAt: now })
            .where(eq(ambulanceBookings.id, booking.id))
            .returning();
        await tx.insert(ambulanceDispatchEvents).values({
            bookingId: booking.id,
            actorUserId: pgUserId,
            eventType: "booking.cancelled",
            fromStatus: booking.status,
            toStatus: "cancelled",
            metadata: { note: parsed.note || null },
            createdAt: now,
        });
        if (booking.assignedProviderId) {
            await tx
                .update(ambulanceAvailability)
                .set({ dispatchStatus: "idle", updatedAt: now })
                .where(eq(ambulanceAvailability.providerId, booking.assignedProviderId));
        }
        return row;
    });
    return { ...updated, _id: updated.id };
}
export async function updateStatus(user, id, raw) {
    const parsed = statusSchema.parse(raw);
    if (!["admin", "ambulance_provider"].includes(user.role)) {
        throw new HttpError(403, "Forbidden");
    }
    const pgBookingId = await resolveBookingIdOrThrow(id);
    const db = getPg();
    const [booking] = await db
        .select()
        .from(ambulanceBookings)
        .where(eq(ambulanceBookings.id, pgBookingId))
        .limit(1);
    if (!booking)
        throw new HttpError(404, "Booking not found");
    const nextStatus = normalizeBookingStatus(parsed.status);
    const allowed = {
        requested: ["accepted", "rejected", "cancelled"],
        accepted: ["en_route", "cancelled"],
        en_route: ["arrived", "completed", "cancelled"],
        arrived: ["en_route", "completed", "cancelled"],
        completed: [],
        rejected: [],
        cancelled: [],
    };
    if (!allowed[booking.status]?.includes(nextStatus)) {
        throw new HttpError(409, `Cannot transition booking from ${booking.status} to ${nextStatus}`);
    }
    if (user.role === "ambulance_provider") {
        const provider = await providerByUser(user.id);
        if (!provider)
            throw new HttpError(404, "Provider profile not found");
        assertApproved(provider);
        if (booking.assignedProviderId !== provider.id) {
            throw new HttpError(403, "Booking is not assigned to this provider");
        }
    }
    const now = new Date();
    const actorUserId = await resolvePgUserId({ id: user.id, email: user.email });
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(ambulanceBookings)
            .set({ status: nextStatus, updatedAt: now })
            .where(eq(ambulanceBookings.id, booking.id))
            .returning();
        await tx.insert(ambulanceDispatchEvents).values({
            bookingId: booking.id,
            actorUserId,
            eventType: `booking.${nextStatus}`,
            fromStatus: booking.status,
            toStatus: nextStatus,
            metadata: { note: parsed.note || null },
            createdAt: now,
        });
        if (booking.assignedProviderId) {
            const dispatchStatus = nextStatus === "en_route" || nextStatus === "arrived"
                ? "busy"
                : nextStatus === "completed" || nextStatus === "cancelled"
                    ? "idle"
                    : undefined;
            if (dispatchStatus) {
                await tx
                    .update(ambulanceAvailability)
                    .set({ dispatchStatus, updatedAt: now })
                    .where(eq(ambulanceAvailability.providerId, booking.assignedProviderId));
            }
        }
        return row;
    });
    return { ...updated, _id: updated.id };
}
export async function listAdminProviders(status) {
    const db = getPg();
    const validStatus = status === "pending" || status === "approved" || status === "rejected"
        ? status
        : undefined;
    const rows = validStatus
        ? await db
            .select()
            .from(ambulanceProviders)
            .where(eq(ambulanceProviders.approvalStatus, validStatus))
            .orderBy(desc(ambulanceProviders.createdAt))
        : await db
            .select()
            .from(ambulanceProviders)
            .orderBy(desc(ambulanceProviders.createdAt));
    return rows.map((r) => ({ ...r, _id: r.id }));
}
export async function moderateProvider(providerId, adminId, raw) {
    const parsed = raw;
    if (!["pending", "approved", "rejected", "suspended"].includes(parsed.action)) {
        throw new HttpError(400, "Invalid action");
    }
    const pgProviderId = await resolveProviderIdOrThrow(providerId);
    const pgAdminId = await resolvePgUserId({ id: adminId });
    const db = getPg();
    const [provider] = await db
        .select()
        .from(ambulanceProviders)
        .where(eq(ambulanceProviders.id, pgProviderId))
        .limit(1);
    if (!provider)
        throw new HttpError(404, "Provider not found");
    const now = new Date();
    const approvalStatus = parsed.action === "suspended" ? provider.approvalStatus : parsed.action;
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(ambulanceProviders)
            .set({
            approvalStatus,
            moderation: {
                state: parsed.action === "suspended" ? "suspended" : "none",
                reason: parsed.reason || null,
                updatedAt: now.toISOString(),
                updatedBy: pgAdminId,
            },
            verification: {
                ...(provider.verification || {}),
                documentsVerified: parsed.action === "approved",
            },
            updatedAt: now,
        })
            .where(eq(ambulanceProviders.id, provider.id))
            .returning();
        await tx
            .update(users)
            .set({
            role: parsed.action === "approved" ? "ambulance_provider" : "patient",
            updatedAt: now,
        })
            .where(eq(users.id, provider.userId));
        if (parsed.action === "rejected" || parsed.action === "suspended") {
            await tx
                .update(ambulanceAvailability)
                .set({
                isOnline: false,
                dispatchStatus: "offline",
                heartbeatAt: null,
                updatedAt: now,
            })
                .where(eq(ambulanceAvailability.providerId, provider.id));
        }
        return row;
    });
    return { ...updated, _id: updated.id };
}
//# sourceMappingURL=ambulance.service.js.map