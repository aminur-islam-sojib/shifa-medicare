import { ObjectId } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import type { SessionUser } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/error-handler.js";
import type {
  DoctorProfilePatchInput,
  DoctorProfileResponse,
} from "./doctor-profile.validation.js";

function normalizeAddress(address: Record<string, unknown> | undefined | null) {
  return {
    street: (address?.street as string | null) ?? null,
    city: (address?.city as string | null) ?? null,
    country: (address?.country as string | null) ?? null,
    zipCode: (address?.zipCode as string | null) ?? null,
  };
}

function toDoctorProfile(doctor: Record<string, any>): DoctorProfileResponse {
  return {
    fullName: doctor?.fullName ?? null,
    email: doctor?.email ?? "",
    phone: doctor?.phone ?? null,
    gender: doctor?.gender ?? null,
    age: doctor?.age ?? null,
    address: normalizeAddress(doctor?.address),
    profileImage: doctor?.profileImage ?? null,
    profileCompleted: Boolean(doctor?.profileCompleted),
    specialization: doctor?.specialization ?? null,
    licenseNumber: doctor?.licenseNumber ?? null,
    experienceYears: doctor?.experienceYears ?? null,
    consultationFee:
      typeof doctor?.consultationFee === "number"
        ? doctor.consultationFee
        : null,
    isVerified: Boolean(doctor?.isVerified),
    status: String(doctor?.status || "pending"),
    approvalStatus: String(doctor?.approvalStatus || "pending"),
    updatedAt:
      doctor?.updatedAt instanceof Date
        ? doctor.updatedAt.toISOString()
        : (doctor?.updatedAt ?? null),
  };
}

function canMarkProfileComplete(profile: DoctorProfileResponse) {
  return Boolean(
    profile.fullName &&
      profile.phone &&
      profile.gender &&
      profile.age &&
      profile.address.street &&
      profile.address.city &&
      profile.specialization &&
      typeof profile.consultationFee === "number",
  );
}

function resolveDoctorObjectIds(sessionUser: SessionUser) {
  return [sessionUser?.doctorId, sessionUser?.id]
    .filter((v): v is string => typeof v === "string" && ObjectId.isValid(v))
    .map((v) => new ObjectId(v));
}

async function getDoctorDocOrThrow(sessionUser: SessionUser) {
  if (sessionUser?.role !== "doctor") {
    throw new HttpError(403, "Only doctors can access this profile endpoint");
  }

  const doctorsCollection = await dbConnect(collections.DOCTORS);
  const doctorObjectIds = resolveDoctorObjectIds(sessionUser);

  if (doctorObjectIds.length > 0) {
    const doctor = await doctorsCollection.findOne({
      _id: { $in: doctorObjectIds },
    });
    if (doctor) return doctor;
  }

  const email = String(sessionUser?.email || "")
    .trim()
    .toLowerCase();
  if (email) {
    const doctor = await doctorsCollection.findOne({ email });
    if (doctor) return doctor;
  }

  throw new HttpError(404, "Doctor profile not found");
}

async function syncDoctorSnapshotToUser(
  sessionUser: SessionUser,
  doctor: Record<string, any>,
) {
  const usersCollection = await dbConnect(collections.USERS);
  const setPayload: Record<string, unknown> = {
    fullName: doctor?.fullName ?? null,
    phone: doctor?.phone ?? null,
    gender: doctor?.gender ?? null,
    age: doctor?.age ?? null,
    address: normalizeAddress(doctor?.address),
    profileImage: doctor?.profileImage ?? null,
    profileCompleted: Boolean(doctor?.profileCompleted),
    doctorId: doctor?._id ?? null,
    updatedAt: new Date(),
  };

  if (sessionUser?.id && ObjectId.isValid(String(sessionUser.id))) {
    await usersCollection.updateOne(
      { _id: new ObjectId(String(sessionUser.id)) },
      { $set: setPayload },
    );
    return;
  }

  const email = String(sessionUser?.email || "")
    .trim()
    .toLowerCase();
  if (email) {
    await usersCollection.updateOne({ email }, { $set: setPayload });
  }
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
  const doctorId = existingDoctor?._id;
  if (!doctorId) {
    throw new HttpError(404, "Doctor profile not found");
  }

  const updatePayload: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  for (const key of [
    "fullName",
    "phone",
    "gender",
    "age",
    "profileImage",
    "specialization",
    "consultationFee",
    "experienceYears",
  ] as const) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      updatePayload[key] = data[key] ?? null;
    }
  }

  if (data.address) {
    const currentAddress = normalizeAddress(existingDoctor.address);
    updatePayload.address = {
      street: Object.prototype.hasOwnProperty.call(data.address, "street")
        ? (data.address.street ?? null)
        : currentAddress.street,
      city: Object.prototype.hasOwnProperty.call(data.address, "city")
        ? (data.address.city ?? null)
        : currentAddress.city,
      country: Object.prototype.hasOwnProperty.call(data.address, "country")
        ? (data.address.country ?? null)
        : currentAddress.country,
      zipCode: Object.prototype.hasOwnProperty.call(data.address, "zipCode")
        ? (data.address.zipCode ?? null)
        : currentAddress.zipCode,
    };
  }

  const mergedProfile = toDoctorProfile({
    ...existingDoctor,
    ...updatePayload,
    address:
      (updatePayload.address as Record<string, unknown>) ??
      existingDoctor.address,
  });

  updatePayload.profileCompleted = canMarkProfileComplete(mergedProfile);

  const doctorsCollection = await dbConnect(collections.DOCTORS);
  await doctorsCollection.updateOne({ _id: doctorId }, { $set: updatePayload });
  const updatedDoctor = await doctorsCollection.findOne({ _id: doctorId });

  if (!updatedDoctor) {
    throw new HttpError(404, "Doctor profile not found after update");
  }

  await syncDoctorSnapshotToUser(sessionUser, updatedDoctor);
  return toDoctorProfile(updatedDoctor);
}
