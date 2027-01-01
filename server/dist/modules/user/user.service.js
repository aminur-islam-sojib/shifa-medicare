import { and, eq } from "drizzle-orm";
import { isMongoObjectId, isUuid } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { users } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
function normalizeGender(value) {
    if (value === "male" || value === "female" || value === "other") {
        return value;
    }
    return null;
}
function toPatientProfile(user) {
    return {
        fullName: user.fullName ?? null,
        email: user.email,
        phone: user.phone ?? null,
        gender: normalizeGender(user.gender),
        age: user.age ?? null,
        address: {
            street: user.addressStreet ?? null,
            city: user.addressCity ?? null,
            country: user.addressCountry ?? null,
            zipCode: user.addressZipCode ?? null,
        },
        profileImage: user.profileImage ?? null,
        profileCompleted: Boolean(user.profileCompleted),
    };
}
function canMarkProfileComplete(profile) {
    return Boolean(profile.fullName &&
        profile.phone &&
        profile.gender &&
        profile.age &&
        profile.address.street &&
        profile.address.city);
}
function parseNullableAge(value) {
    if (value === null || value === undefined || value === "")
        return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 150)
        return null;
    return Math.floor(parsed);
}
function parseNullableString(value) {
    if (value === null || value === undefined)
        return null;
    const str = String(value).trim();
    return str.length > 0 ? str : null;
}
async function getPatientOrThrow(userId) {
    const normalizedId = userId?.trim();
    if (!normalizedId || (!isUuid(normalizedId) && !isMongoObjectId(normalizedId))) {
        throw new HttpError(400, "Invalid user id in session");
    }
    const db = getPg();
    const idFilter = isUuid(normalizedId)
        ? eq(users.id, normalizedId)
        : eq(users.mongoId, normalizedId);
    const [user] = await db.select().from(users).where(idFilter).limit(1);
    if (!user) {
        throw new HttpError(404, "User not found");
    }
    if (user.role !== "patient") {
        throw new HttpError(403, "Only patients can access this profile endpoint");
    }
    return user;
}
export async function getPatientProfile(userId) {
    const user = await getPatientOrThrow(userId);
    return toPatientProfile(user);
}
export async function updatePatientProfile(userId, data) {
    const existingUser = await getPatientOrThrow(userId);
    const now = new Date();
    const nextValues = {
        updatedAt: now,
    };
    if (Object.prototype.hasOwnProperty.call(data, "fullName")) {
        nextValues.fullName = data.fullName ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(data, "phone")) {
        nextValues.phone = data.phone ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(data, "gender")) {
        nextValues.gender = data.gender ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(data, "age")) {
        nextValues.age = data.age ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(data, "profileImage")) {
        nextValues.profileImage = data.profileImage ?? null;
    }
    if (data.address) {
        if (Object.prototype.hasOwnProperty.call(data.address, "street")) {
            nextValues.addressStreet = data.address.street ?? null;
        }
        if (Object.prototype.hasOwnProperty.call(data.address, "city")) {
            nextValues.addressCity = data.address.city ?? null;
        }
        if (Object.prototype.hasOwnProperty.call(data.address, "country")) {
            nextValues.addressCountry = data.address.country ?? null;
        }
        if (Object.prototype.hasOwnProperty.call(data.address, "zipCode")) {
            nextValues.addressZipCode = data.address.zipCode ?? null;
        }
    }
    const mergedRow = {
        ...existingUser,
        ...nextValues,
        fullName: nextValues.fullName !== undefined
            ? nextValues.fullName
            : existingUser.fullName,
        phone: nextValues.phone !== undefined ? nextValues.phone : existingUser.phone,
        gender: nextValues.gender !== undefined ? nextValues.gender : existingUser.gender,
        age: nextValues.age !== undefined ? nextValues.age : existingUser.age,
        profileImage: nextValues.profileImage !== undefined
            ? nextValues.profileImage
            : existingUser.profileImage,
        addressStreet: nextValues.addressStreet !== undefined
            ? nextValues.addressStreet
            : existingUser.addressStreet,
        addressCity: nextValues.addressCity !== undefined
            ? nextValues.addressCity
            : existingUser.addressCity,
        addressCountry: nextValues.addressCountry !== undefined
            ? nextValues.addressCountry
            : existingUser.addressCountry,
        addressZipCode: nextValues.addressZipCode !== undefined
            ? nextValues.addressZipCode
            : existingUser.addressZipCode,
    };
    nextValues.profileCompleted = canMarkProfileComplete(toPatientProfile(mergedRow));
    const db = getPg();
    const [updatedUser] = await db
        .update(users)
        .set(nextValues)
        .where(and(eq(users.id, existingUser.id), eq(users.updatedAt, existingUser.updatedAt)))
        .returning();
    if (!updatedUser) {
        throw new HttpError(409, "Profile was updated by another request. Please refresh and try again.");
    }
    return toPatientProfile(updatedUser);
}
export async function getLoggedInUserProfile(email) {
    const normalizedEmail = email.trim().toLowerCase();
    const db = getPg();
    const [user] = await db
        .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        role: users.role,
        provider: users.provider,
        status: users.status,
        isVerified: users.isVerified,
        profileCompleted: users.profileCompleted,
        phone: users.phone,
        gender: users.gender,
        age: users.age,
        addressStreet: users.addressStreet,
        addressCity: users.addressCity,
        addressCountry: users.addressCountry,
        addressZipCode: users.addressZipCode,
        profileImage: users.profileImage,
        mfaEnabled: users.mfaEnabled,
        preferences: users.preferences,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
    })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
    if (!user)
        return null;
    return {
        _id: user.id,
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        provider: user.provider,
        status: user.status,
        isVerified: user.isVerified,
        profileCompleted: user.profileCompleted,
        phone: user.phone,
        gender: user.gender,
        age: user.age,
        address: {
            street: user.addressStreet ?? null,
            city: user.addressCity ?? null,
            country: user.addressCountry ?? null,
            zipCode: user.addressZipCode ?? null,
        },
        profileImage: user.profileImage,
        mfaEnabled: user.mfaEnabled,
        preferences: user.preferences,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
    };
}
export async function updateLoggedInUserProfile(email, body) {
    const normalizedEmail = email.trim().toLowerCase();
    const db = getPg();
    const updateValues = {
        updatedAt: new Date(),
    };
    if (Object.prototype.hasOwnProperty.call(body, "fullName")) {
        updateValues.fullName = parseNullableString(body.fullName);
    }
    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
        updateValues.phone = parseNullableString(body.phone);
    }
    if (Object.prototype.hasOwnProperty.call(body, "gender")) {
        updateValues.gender = parseNullableString(body.gender);
    }
    if (Object.prototype.hasOwnProperty.call(body, "age")) {
        updateValues.age = parseNullableAge(body.age);
    }
    if (Object.prototype.hasOwnProperty.call(body, "street")) {
        updateValues.addressStreet = parseNullableString(body.street);
    }
    if (Object.prototype.hasOwnProperty.call(body, "city")) {
        updateValues.addressCity = parseNullableString(body.city);
    }
    if (Object.prototype.hasOwnProperty.call(body, "country")) {
        updateValues.addressCountry = parseNullableString(body.country);
    }
    if (Object.prototype.hasOwnProperty.call(body, "zipCode")) {
        updateValues.addressZipCode = parseNullableString(body.zipCode);
    }
    await db
        .update(users)
        .set(updateValues)
        .where(eq(users.email, normalizedEmail));
    return { success: true };
}
//# sourceMappingURL=user.service.js.map