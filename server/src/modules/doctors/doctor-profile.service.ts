import { eq } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { doctors, users } from "../../db/schema/index.js";
import type { SessionUser } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/error-handler.js";
import type {
  DoctorProfilePatchInput,
  DoctorProfileResponse,
} from "./doctor-profile.validation.js";

type DoctorRow = typeof doctors.$inferSelect;

function normalizeGender(
  value: string | null | undefined,
): "male" | "female" | "other" | null {
  if (value === "male" || value === "female" || value === "other") {
    return value;
  }
  return null;
}

function normalizeAddress(
  address:
    | {
        street?: string | null;
        city?: string | null;
        country?: string | null;
        zipCode?: string | null;
      }
    | null
    | undefined,
) {
  return {
    street: address?.street ?? null,
    city: address?.city ?? null,
    country: address?.country ?? null,
    zipCode: address?.zipCode ?? null,
  };
}

function computeProfileCompleted(doctor: {
  fullName: string | null;
  phone: string | null;
  gender: string | null;
  age: number | null;
  address: { street: string | null; city: string | null };
  specialization: string | null;
  consultationFee: number | null;
}) {
  return Boolean(
    doctor.fullName &&
      doctor.phone &&
      doctor.gender &&
      doctor.age &&
      doctor.address.street &&
      doctor.address.city &&
      doctor.specialization &&
      typeof doctor.consultationFee === "number",
  );
}

function toDoctorProfile(doctor: DoctorRow): DoctorProfileResponse {
  const address = normalizeAddress(doctor.address);
  const fee =
    doctor.consultationFee !== null && doctor.consultationFee !== undefined
      ? Number(doctor.consultationFee)
      : null;

  const profileCompleted = computeProfileCompleted({
    fullName: doctor.fullName ?? null,
    phone: doctor.phone ?? null,
    gender: doctor.gender ?? null,
    age: doctor.age ?? null,
    address,
    specialization: doctor.specialization ?? null,
    consultationFee: fee,
  });

  return {
    fullName: doctor.fullName ?? null,
    email: doctor.email,
    phone: doctor.phone ?? null,
    gender: normalizeGender(doctor.gender),
    age: doctor.age ?? null,
    address,
    profileImage: doctor.profileImage ?? null,
    profileCompleted,
    specialization: doctor.specialization ?? null,
    licenseNumber: doctor.licenseNumber ?? null,
    experienceYears: doctor.experienceYears ?? null,
    consultationFee: fee,
    isVerified: Boolean(doctor.isVerified),
    status: doctor.status,
    approvalStatus: doctor.approvalStatus,
    updatedAt: doctor.updatedAt.toISOString(),
  };
}

async function getDoctorDocOrThrow(
  sessionUser: SessionUser,
): Promise<DoctorRow> {
  if (sessionUser?.role !== "doctor") {
    throw new HttpError(403, "Only doctors can access this profile endpoint");
  }

  const db = getPg();

  const candidateDoctorId = sessionUser.doctorId?.trim();
  if (candidateDoctorId) {
    if (isUuid(candidateDoctorId)) {
      const [row] = await db
        .select()
        .from(doctors)
        .where(eq(doctors.id, candidateDoctorId))
        .limit(1);
      if (row) return row;
    } else if (isMongoObjectId(candidateDoctorId)) {
      const [row] = await db
        .select()
        .from(doctors)
        .where(eq(doctors.mongoId, candidateDoctorId))
        .limit(1);
      if (row) return row;
    }
  }

  const pgUserId = await resolvePgUserId({
    id: sessionUser.id,
    email: sessionUser.email,
  });
  if (pgUserId) {
    const [byUser] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.userId, pgUserId))
      .limit(1);
    if (byUser) return byUser;
  }

  const email = String(sessionUser?.email || "")
    .trim()
    .toLowerCase();
  if (email) {
    const [byEmail] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.email, email))
      .limit(1);
    if (byEmail) return byEmail;
  }

  throw new HttpError(404, "Doctor profile not found");
}

export async function getDoctorProfile(sessionUser: SessionUser) {
  const doctor = await getDoctorDocOrThrow(sessionUser);
  return toDoctorProfile(doctor);
}

export async function updateDoctorProfile(
  sessionUser: SessionUser,
  data: DoctorProfilePatchInput,
) {
  const existingDoctor = await getDoctorDocOrThrow(sessionUser);
  const now = new Date();

  const updateValues: Partial<typeof doctors.$inferInsert> = {
    updatedAt: now,
  };

  if (Object.prototype.hasOwnProperty.call(data, "fullName") && data.fullName) {
    updateValues.fullName = data.fullName;
  }
  if (Object.prototype.hasOwnProperty.call(data, "phone")) {
    updateValues.phone = data.phone ?? null;
  }
  if (Object.prototype.hasOwnProperty.call(data, "gender")) {
    updateValues.gender = data.gender ?? null;
  }
  if (Object.prototype.hasOwnProperty.call(data, "age")) {
    updateValues.age = data.age ?? null;
  }
  if (Object.prototype.hasOwnProperty.call(data, "profileImage")) {
    updateValues.profileImage = data.profileImage ?? null;
  }
  if (
    Object.prototype.hasOwnProperty.call(data, "specialization") &&
    data.specialization
  ) {
    updateValues.specialization = data.specialization;
  }
  if (
    Object.prototype.hasOwnProperty.call(data, "consultationFee") &&
    typeof data.consultationFee === "number"
  ) {
    updateValues.consultationFee = data.consultationFee.toFixed(2);
  }
  if (Object.prototype.hasOwnProperty.call(data, "experienceYears")) {
    updateValues.experienceYears = data.experienceYears ?? null;
  }

  if (data.address) {
    const current = normalizeAddress(existingDoctor.address);
    updateValues.address = {
      street: Object.prototype.hasOwnProperty.call(data.address, "street")
        ? (data.address.street ?? undefined)
        : (current.street ?? undefined),
      city: Object.prototype.hasOwnProperty.call(data.address, "city")
        ? (data.address.city ?? undefined)
        : (current.city ?? undefined),
      country: Object.prototype.hasOwnProperty.call(data.address, "country")
        ? (data.address.country ?? undefined)
        : (current.country ?? undefined),
      zipCode: Object.prototype.hasOwnProperty.call(data.address, "zipCode")
        ? (data.address.zipCode ?? undefined)
        : (current.zipCode ?? undefined),
    };
  }

  const db = getPg();
  const updatedDoctor = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(doctors)
      .set(updateValues)
      .where(eq(doctors.id, existingDoctor.id))
      .returning();

    if (!updated) {
      throw new HttpError(404, "Doctor profile not found after update");
    }

    const profile = toDoctorProfile(updated);
    const targetUserId = updated.userId;

    const userSync: Partial<typeof users.$inferInsert> = {
      fullName: updated.fullName,
      phone: updated.phone,
      gender: updated.gender,
      age: updated.age,
      addressStreet: profile.address.street,
      addressCity: profile.address.city,
      addressCountry: profile.address.country,
      addressZipCode: profile.address.zipCode,
      profileImage: updated.profileImage,
      profileCompleted: profile.profileCompleted,
      updatedAt: now,
    };

    if (targetUserId) {
      await tx.update(users).set(userSync).where(eq(users.id, targetUserId));
    } else {
      const email = String(sessionUser?.email || "")
        .trim()
        .toLowerCase();
      if (email) {
        await tx.update(users).set(userSync).where(eq(users.email, email));
      }
    }

    return updated;
  });

  return toDoctorProfile(updatedDoctor);
}
