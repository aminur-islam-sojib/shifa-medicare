import { ObjectId } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type {
  PatientProfilePatchInput,
  PatientProfileResponse,
} from "./user.validation.js";

function normalizeAddress(address: Record<string, unknown> | undefined | null) {
  return {
    street: (address?.street as string | null) ?? null,
    city: (address?.city as string | null) ?? null,
    country: (address?.country as string | null) ?? null,
    zipCode: (address?.zipCode as string | null) ?? null,
  };
}

function toPatientProfile(user: Record<string, any>): PatientProfileResponse {
  return {
    fullName: user?.fullName ?? null,
    email: user?.email ?? "",
    phone: user?.phone ?? null,
    gender: user?.gender ?? null,
    age: user?.age ?? null,
    address: normalizeAddress(user?.address),
    profileImage: user?.profileImage ?? null,
    profileCompleted: Boolean(user?.profileCompleted),
  };
}

function canMarkProfileComplete(profile: PatientProfileResponse) {
  return Boolean(
    profile.fullName &&
      profile.phone &&
      profile.gender &&
      profile.age &&
      profile.address.street &&
      profile.address.city,
  );
}

async function getPatientOrThrow(userId: string) {
  if (!ObjectId.isValid(userId)) {
    throw new HttpError(400, "Invalid user id in session");
  }

  const usersCollection = await dbConnect(collections.USERS);
  const user = await usersCollection.findOne({ _id: new ObjectId(userId) });

  if (!user) {
    throw new HttpError(404, "User not found");
  }

  if (user.role !== "patient") {
    throw new HttpError(403, "Only patients can access this profile endpoint");
  }

  return user;
}

export async function getPatientProfile(userId: string) {
  const user = await getPatientOrThrow(userId);
  return toPatientProfile(user);
}

export async function updatePatientProfile(
  userId: string,
  data: PatientProfilePatchInput,
) {
  const existingUser = await getPatientOrThrow(userId);

  const updatePayload: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  for (const key of [
    "fullName",
    "phone",
    "gender",
    "age",
    "profileImage",
  ] as const) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      updatePayload[key] = data[key] ?? null;
    }
  }

  if (data.address) {
    const currentAddress = normalizeAddress(existingUser.address);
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

  const mergedProfile = toPatientProfile({
    ...existingUser,
    ...updatePayload,
    address:
      (updatePayload.address as Record<string, unknown>) ??
      existingUser.address,
  });

  updatePayload.profileCompleted = canMarkProfileComplete(mergedProfile);

  const usersCollection = await dbConnect(collections.USERS);
  const filter: Record<string, unknown> = { _id: new ObjectId(userId) };
  if (existingUser.updatedAt) {
    filter.updatedAt = existingUser.updatedAt;
  }

  const updatedUser = await usersCollection.findOneAndUpdate(
    filter,
    { $set: updatePayload },
    { returnDocument: "after" },
  );

  if (!updatedUser) {
    throw new HttpError(
      409,
      "Profile was updated by another request. Please refresh and try again.",
    );
  }

  return toPatientProfile(updatedUser);
}

export async function getLoggedInUserProfile(email: string) {
  const usersCollection = await dbConnect(collections.USERS);
  const user = await usersCollection.findOne(
    { email },
    { projection: { password: 0 } },
  );

  if (!user) return null;

  return {
    ...user,
    _id: user._id?.toString?.() ?? null,
  };
}

export async function updateLoggedInUserProfile(
  email: string,
  body: Record<string, unknown>,
) {
  const usersCollection = await dbConnect(collections.USERS);
  const updateDoc = {
    fullName: body.fullName ?? "",
    phone: body.phone ?? "",
    gender: body.gender ?? "",
    age: body.age ?? "",
    address: {
      street: body.street ?? "",
      city: body.city ?? "",
      country: body.country ?? "",
      zipCode: body.zipCode ?? "",
    },
    updatedAt: new Date(),
  };

  await usersCollection.updateOne({ email }, { $set: updateDoc });
  return { success: true };
}
