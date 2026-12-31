import { ObjectId, type Document } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type { SessionUser } from "../../middleware/auth.js";
import {
  actionSchema,
  availabilitySchema,
  bookingCreateSchema,
  locationSchema,
  providerApplicationSchema,
  providerProfileUpdateSchema,
  statusSchema,
} from "./ambulance.validation.js";

function oid(value: unknown) {
  if (!ObjectId.isValid(String(value || ""))) throw new HttpError(400, "Invalid ID");
  return new ObjectId(String(value));
}

function serialize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, item) => {
    if (item instanceof ObjectId) return item.toString();
    if (item instanceof Date) return item.toISOString();
    return item;
  }));
}

async function providerByUser(userId: string) {
  const providers = await dbConnect<Document>(collections.AMBULANCE_PROVIDERS);
  return providers.findOne({ userId: oid(userId) });
}

function assertApproved(provider: Document) {
  if (provider.approvalStatus !== "approved" || provider.moderation?.state === "suspended") {
    throw new HttpError(403, "Provider is not active for dispatch");
  }
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export async function searchAmbulances(raw: Record<string, unknown>) {
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  const radius = Number(raw.radius || 10000);
  const limit = Number(raw.limit || 5);
  const vehicleType = typeof raw.vehicleType === "string" ? raw.vehicleType : undefined;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new HttpError(400, "Invalid location");
  }
  const providers = await dbConnect<Document>(collections.AMBULANCE_PROVIDERS);
  const availabilities = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  const vehicles = await dbConnect<Document>(collections.AMBULANCE_VEHICLES);
  const providerRows = await providers.find({ approvalStatus: "approved" }).toArray();
  const ambulanceRows: Document[] = [];
  for (const provider of providerRows) {
    if (provider.moderation?.state === "suspended") continue;
    const availability = await availabilities.findOne({
      providerId: provider._id,
      isOnline: true,
      dispatchStatus: "idle",
    });
    if (!availability?.vehicleId) continue;
    const vehicle = await vehicles.findOne({ _id: availability.vehicleId, status: "active" });
    if (!vehicle || (vehicleType && vehicle.vehicleType !== vehicleType)) continue;
    const location = availability.currentLocation || provider.baseLocation;
    if (!location?.coordinates) continue;
    const [providerLng, providerLat] = location.coordinates;
    const distanceMeters = haversine(lat, lng, providerLat, providerLng);
    if (distanceMeters > radius) continue;
    ambulanceRows.push({
      providerId: String(provider._id),
      providerName: provider.displayName,
      vehicleId: String(vehicle._id),
      vehicleNumber: vehicle.vehicleNumber,
      vehicleType: vehicle.vehicleType,
      capabilities: vehicle.capabilities,
      dispatchStatus: availability.dispatchStatus,
      distanceMeters,
      location,
      locationSource: availability.currentLocation ? "live" : "base",
      locationFresh: Boolean(availability.currentLocation),
      lastLocationAt: availability.lastLocationAt,
    });
  }
  ambulanceRows.sort((a, b) => Number(a.distanceMeters) - Number(b.distanceMeters));
  const ambulances = ambulanceRows.slice(0, Math.min(Math.max(limit, 1), 10));
  return serialize({ radiusMeters: radius, ambulances, canBookImmediately: ambulances.length > 0 });
}

export async function applyProvider(userId: string, raw: unknown) {
  const parsed = providerApplicationSchema.parse(raw);
  const existing = await providerByUser(userId);
  if (existing) throw new HttpError(409, "Ambulance provider profile already exists");
  const providers = await dbConnect<Document>(collections.AMBULANCE_PROVIDERS);
  const vehicles = await dbConnect<Document>(collections.AMBULANCE_VEHICLES);
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  const now = new Date();
  const providerResult = await providers.insertOne({
    userId: oid(userId),
    displayName: parsed.displayName,
    organizationType: parsed.organizationType,
    approvalStatus: "pending",
    verification: { isEmailVerified: true, isPhoneVerified: false, documentsVerified: false },
    contact: parsed.contact,
    serviceArea: parsed.serviceArea,
    baseLocation: parsed.baseLocation,
    documents: parsed.documents,
    moderation: { state: "none", reason: null, updatedAt: null, updatedBy: null },
    createdAt: now,
    updatedAt: now,
  });
  const vehicleResult = await vehicles.insertOne({
    providerId: providerResult.insertedId,
    vehicleNumber: parsed.vehicle.vehicleNumber,
    vehicleType: parsed.vehicle.vehicleType,
    capabilities: parsed.vehicle.capabilities,
    driver: parsed.vehicle.driver,
    status: "active",
    equipment: parsed.vehicle.equipment,
    createdAt: now,
    updatedAt: now,
  });
  await availability.insertOne({
    providerId: providerResult.insertedId,
    vehicleId: vehicleResult.insertedId,
    isOnline: false,
    dispatchStatus: "offline",
    currentLocation: parsed.baseLocation,
    lastLocationAt: null,
    heading: null,
    speedKph: null,
    accuracyMeters: null,
    heartbeatAt: null,
    updatedAt: now,
  });
  return getProviderProfile(userId);
}

export async function getProviderProfile(userId: string) {
  const provider = await providerByUser(userId);
  if (!provider) throw new HttpError(404, "Ambulance provider profile not found");
  const vehicles = await dbConnect<Document>(collections.AMBULANCE_VEHICLES);
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  const [vehicleRows, availabilityRow] = await Promise.all([
    vehicles.find({ providerId: provider._id }).toArray(),
    availability.findOne({ providerId: provider._id }),
  ]);
  return serialize({ provider, vehicles: vehicleRows, availability: availabilityRow });
}

export async function updateProviderProfile(userId: string, raw: unknown) {
  const parsed = providerProfileUpdateSchema.parse(raw);
  const provider = await providerByUser(userId);
  if (!provider) throw new HttpError(404, "Ambulance provider profile not found");
  const providers = await dbConnect<Document>(collections.AMBULANCE_PROVIDERS);
  await providers.updateOne({ _id: provider._id }, { $set: { ...parsed, updatedAt: new Date() } });
  return getProviderProfile(userId);
}

export async function updateAvailability(userId: string, raw: unknown) {
  const parsed = availabilitySchema.parse(raw);
  const provider = await providerByUser(userId);
  if (!provider) throw new HttpError(404, "Ambulance provider profile not found");
  assertApproved(provider);
  const vehicles = await dbConnect<Document>(collections.AMBULANCE_VEHICLES);
  const vehicle = parsed.vehicleId
    ? await vehicles.findOne({ _id: oid(parsed.vehicleId), providerId: provider._id })
    : await vehicles.findOne({ providerId: provider._id, status: "active" });
  if (!vehicle) throw new HttpError(400, "An active vehicle is required before going online");
  if (vehicle.status !== "active") throw new HttpError(400, "Selected vehicle is not active for dispatch");
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  const row = await availability.findOneAndUpdate(
    { providerId: provider._id },
    {
      $set: {
        vehicleId: vehicle._id,
        isOnline: parsed.isOnline,
        dispatchStatus: parsed.isOnline ? parsed.dispatchStatus || "idle" : "offline",
        updatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  return serialize(row);
}

export async function updateLocation(userId: string, raw: unknown) {
  const parsed = locationSchema.parse(raw);
  const provider = await providerByUser(userId);
  if (!provider) throw new HttpError(404, "Ambulance provider profile not found");
  assertApproved(provider);
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  const current = await availability.findOne({ providerId: provider._id });
  if (!current?.isOnline) throw new HttpError(400, "Provider must be online before sending location");
  const now = new Date();
  const row = await availability.findOneAndUpdate(
    { providerId: provider._id },
    { $set: {
      currentLocation: parsed.currentLocation,
      lastLocationAt: now,
      heading: parsed.heading ?? null,
      speedKph: parsed.speedKph ?? null,
      accuracyMeters: parsed.accuracyMeters ?? null,
      heartbeatAt: now,
      updatedAt: now,
    } },
    { returnDocument: "after" },
  );
  if (parsed.bookingId) {
    const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
    const bookingUpdate = await bookings.updateOne(
      { _id: oid(parsed.bookingId), assignedProviderId: provider._id },
      { $set: { tracking: { lastProviderLocation: parsed.currentLocation, lastLocationAt: now }, updatedAt: now } },
    );
    if (bookingUpdate.matchedCount === 0) {
      throw new HttpError(403, "Booking is not assigned to this provider");
    }
  }
  const events = await dbConnect<Document>(collections.AMBULANCE_LOCATION_EVENTS);
  await events.insertOne({
    providerId: provider._id,
    vehicleId: current.vehicleId,
    bookingId: parsed.bookingId ? oid(parsed.bookingId) : null,
    location: parsed.currentLocation,
    capturedAt: now,
    source: parsed.source,
    accuracyMeters: parsed.accuracyMeters ?? null,
    expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
  });
  return serialize(row);
}

export async function listBookings(user: SessionUser) {
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  if (user.role === "patient") {
    return serialize(await bookings.find({ patientId: oid(user.id) }).sort({ createdAt: -1 }).toArray());
  }
  if (user.role === "ambulance_provider") {
    const provider = await providerByUser(user.id);
    if (!provider) return [];
    return serialize(await bookings.find({ assignedProviderId: provider._id }).sort({ createdAt: -1 }).toArray());
  }
  return serialize(await bookings.find({}).sort({ createdAt: -1 }).toArray());
}

export async function createBooking(user: SessionUser, raw: unknown) {
  const parsed = bookingCreateSchema.parse(raw);
  const nearby = await searchAmbulances({
    lat: parsed.pickup.location.coordinates[1],
    lng: parsed.pickup.location.coordinates[0],
    vehicleType: parsed.medicalContext.requestedVehicleType,
    limit: 5,
  });
  if (!nearby.ambulances.length) throw new HttpError(404, "No nearby ambulances are currently available");
  const now = new Date();
  const candidates = nearby.ambulances.map((item: Document, index: number) => ({
    providerId: oid(item.providerId),
    vehicleId: oid(item.vehicleId),
    distanceMeters: item.distanceMeters,
    rank: index + 1,
    status: "offered",
    offeredAt: now,
    respondedAt: null,
    expiresAt: new Date(now.getTime() + 45_000),
  }));
  const first = candidates[0];
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  const result = await bookings.insertOne({
    bookingCode: `AMB-${Date.now().toString().slice(-8)}-${Math.floor(Math.random() * 900 + 100)}`,
    patientId: oid(user.id),
    status: "offered",
    pickup: parsed.pickup,
    destination: parsed.destination || null,
    contact: parsed.contact,
    medicalContext: parsed.medicalContext,
    candidateProviders: candidates,
    assignedProviderId: first.providerId,
    assignedVehicleId: first.vehicleId,
    dispatch: { searchRadiusMeters: nearby.radiusMeters, offerExpiresAt: candidates[0].expiresAt, reservedAt: now, assignedAt: null },
    tracking: { lastProviderLocation: null, lastLocationAt: null },
    timeline: [{ type: "booking.requested", at: now, actorId: oid(user.id) }, { type: "booking.offered", at: now, actorId: first.providerId }],
    createdAt: now,
    updatedAt: now,
  });
  const booking = await bookings.findOne({ _id: result.insertedId });
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  await availability.updateOne(
    { providerId: first.providerId },
    { $set: { dispatchStatus: "reserved", updatedAt: now } },
  );
  return serialize(booking);
}

export async function getBooking(user: SessionUser, id: string) {
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  const booking = await bookings.findOne({ _id: oid(id) });
  if (!booking) throw new HttpError(404, "Booking not found");
  if (user.role === "patient" && String(booking.patientId) !== user.id) {
    throw new HttpError(403, "Forbidden");
  }
  if (user.role === "ambulance_provider") {
    const provider = await providerByUser(user.id);
    if (!provider || String(booking.assignedProviderId) !== String(provider._id)) {
      throw new HttpError(403, "Forbidden");
    }
  }
  return serialize(booking);
}

export async function getTracking(user: SessionUser, id: string) {
  const booking = await getBooking(user, id) as Document;
  return serialize({
    bookingId: String(booking._id),
    bookingCode: booking.bookingCode,
    status: booking.status,
    assignedProviderId: booking.assignedProviderId,
    assignedVehicleId: booking.assignedVehicleId,
    tracking: booking.tracking,
    updatedAt: booking.updatedAt,
  });
}

export async function acceptBooking(user: SessionUser, id: string, raw: unknown) {
  const parsed = actionSchema.parse(raw);
  const provider = await providerByUser(user.id);
  if (!provider) throw new HttpError(404, "Provider profile not found");
  assertApproved(provider);
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  const booking = await bookings.findOne({ _id: oid(id) });
  if (!booking || booking.status !== "offered" || String(booking.assignedProviderId) !== String(provider._id)) {
    throw new HttpError(409, "This booking is no longer assigned to you");
  }
  const now = new Date();
  const result = await bookings.findOneAndUpdate(
    { _id: booking._id },
    { $set: {
      status: "assigned",
      dispatch: { ...booking.dispatch, assignedAt: now, offerExpiresAt: null },
      timeline: [...booking.timeline, { type: "booking.accepted", at: now, actorId: provider._id, note: parsed.note || null }],
      updatedAt: now,
    } },
    { returnDocument: "after" },
  );
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  await availability.updateOne({ providerId: provider._id }, { $set: { dispatchStatus: "en_route", updatedAt: now } });
  return serialize(result);
}

export async function rejectBooking(user: SessionUser, id: string, raw: unknown) {
  const parsed = actionSchema.parse(raw);
  const provider = await providerByUser(user.id);
  if (!provider) throw new HttpError(404, "Provider profile not found");
  assertApproved(provider);
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  const booking = await bookings.findOne({ _id: oid(id) });
  if (!booking || booking.status !== "offered" || String(booking.assignedProviderId) !== String(provider._id)) {
    throw new HttpError(409, "This booking is no longer assigned to you");
  }
  const now = new Date();
  const result = await bookings.findOneAndUpdate(
    { _id: booking._id },
    { $set: {
      status: "expired",
      assignedProviderId: null,
      assignedVehicleId: null,
      dispatch: { ...booking.dispatch, offerExpiresAt: null },
      timeline: [...booking.timeline, { type: "booking.rejected", at: now, actorId: provider._id, note: parsed.note || null }, { type: "booking.expired", at: now, actorId: null }],
      updatedAt: now,
    } },
    { returnDocument: "after" },
  );
  const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
  await availability.updateOne({ providerId: provider._id }, { $set: { dispatchStatus: "idle", updatedAt: now } });
  return serialize(result);
}

export async function cancelBooking(user: SessionUser, id: string, raw: unknown) {
  const parsed = actionSchema.parse(raw);
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  const booking = await bookings.findOne({ _id: oid(id) });
  if (!booking) throw new HttpError(404, "Booking not found");
  const owner = user.role === "patient" && String(booking.patientId) === user.id;
  if (!owner && user.role !== "admin") throw new HttpError(403, "You cannot cancel this booking");
  const now = new Date();
  const result = await bookings.findOneAndUpdate(
    { _id: booking._id },
    { $set: {
      status: "cancelled",
      dispatch: { ...booking.dispatch, offerExpiresAt: null },
      timeline: [...booking.timeline, { type: "booking.cancelled", at: now, actorId: oid(user.id), note: parsed.note || null }],
      updatedAt: now,
    } },
    { returnDocument: "after" },
  );
  if (booking.assignedProviderId) {
    const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
    await availability.updateOne({ providerId: booking.assignedProviderId }, { $set: { dispatchStatus: "idle", updatedAt: now } });
  }
  return serialize(result);
}

export async function updateStatus(user: SessionUser, id: string, raw: unknown) {
  const parsed = statusSchema.parse(raw);
  if (!["admin", "ambulance_provider"].includes(user.role)) throw new HttpError(403, "Forbidden");
  const bookings = await dbConnect<Document>(collections.AMBULANCE_BOOKINGS);
  const booking = await bookings.findOne({ _id: oid(id) });
  if (!booking) throw new HttpError(404, "Booking not found");
  const allowed: Record<string, string[]> = {
    requested: ["searching", "cancelled", "expired"],
    searching: ["offered", "expired", "cancelled"],
    offered: ["assigned", "searching", "expired", "cancelled"],
    assigned: ["provider_en_route", "cancelled"],
    provider_en_route: ["arrived", "cancelled"],
    arrived: ["patient_onboard", "cancelled"],
    patient_onboard: ["completed", "cancelled"],
  };
  if (!allowed[String(booking.status)]?.includes(parsed.status)) {
    throw new HttpError(409, `Cannot transition booking from ${booking.status} to ${parsed.status}`);
  }
  if (user.role === "ambulance_provider") {
    const provider = await providerByUser(user.id);
    if (!provider) throw new HttpError(404, "Provider profile not found");
    assertApproved(provider);
  }
  const now = new Date();
  const result = await bookings.findOneAndUpdate(
    { _id: booking._id },
    { $set: {
      status: parsed.status,
      timeline: [...booking.timeline, { type: `booking.${parsed.status}`, at: now, actorId: oid(user.id), note: parsed.note || null }],
      updatedAt: now,
    } },
    { returnDocument: "after" },
  );
  if (booking.assignedProviderId) {
    const dispatchStatus = parsed.status === "provider_en_route" ? "en_route"
      : parsed.status === "arrived" ? "at_pickup"
      : parsed.status === "patient_onboard" ? "on_trip"
      : ["completed", "cancelled"].includes(parsed.status) ? "idle" : undefined;
    if (dispatchStatus) {
      const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
      await availability.updateOne({ providerId: booking.assignedProviderId }, { $set: { dispatchStatus, updatedAt: now } });
    }
  }
  return serialize(result);
}

export async function listAdminProviders(status?: string) {
  const providers = await dbConnect<Document>(collections.AMBULANCE_PROVIDERS);
  const filter = status ? { approvalStatus: status } : {};
  return serialize(await providers.find(filter).sort({ createdAt: -1 }).toArray());
}

export async function moderateProvider(providerId: string, adminId: string, raw: unknown) {
  const parsed = raw as { action: "pending" | "approved" | "rejected" | "suspended"; reason?: string };
  if (!["pending", "approved", "rejected", "suspended"].includes(parsed.action)) throw new HttpError(400, "Invalid action");
  const providers = await dbConnect<Document>(collections.AMBULANCE_PROVIDERS);
  const provider = await providers.findOne({ _id: oid(providerId) });
  if (!provider) throw new HttpError(404, "Provider not found");
  const now = new Date();
  await providers.updateOne(
    { _id: provider._id },
    { $set: {
      approvalStatus: parsed.action,
      moderation: { state: parsed.action === "suspended" ? "suspended" : "none", reason: parsed.reason || null, updatedAt: now, updatedBy: oid(adminId) },
      verification: { ...provider.verification, documentsVerified: parsed.action === "approved" },
      updatedAt: now,
    } },
  );
  const users = await dbConnect<Document>(collections.USERS);
  await users.updateOne(
    { _id: provider.userId },
    { $set: { role: parsed.action === "approved" ? "ambulance_provider" : "patient", updatedAt: now } },
  );
  if (["rejected", "suspended"].includes(parsed.action)) {
    const availability = await dbConnect<Document>(collections.AMBULANCE_AVAILABILITY);
    await availability.updateOne({ providerId: provider._id }, { $set: { isOnline: false, dispatchStatus: "offline", heartbeatAt: null, updatedAt: now } });
  }
  return serialize(await providers.findOne({ _id: provider._id }));
}
