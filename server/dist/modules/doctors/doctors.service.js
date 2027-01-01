import bcrypt from "bcryptjs";
import { and, count, desc, eq, gte, ilike, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { isMongoObjectId, isUuid } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { appointments, doctorAvailabilities, doctors, users, } from "../../db/schema/index.js";
import { buildUtcDateFromDateKeyAndTime, getUtcDayOfWeek, getUtcTimeSlot, } from "../../lib/appointment-policy.js";
import { generateTimeSlots } from "../../lib/generate-time-slots.js";
import { HttpError } from "../../middleware/error-handler.js";
const PG_OCCUPYING_STATUSES = [
    "pending_payment",
    "approved",
    "confirmed",
    "in_progress",
];
async function resolveDoctorIdOrThrow(rawId, errorMessage = "Invalid doctorId") {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, errorMessage);
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: doctors.id })
        .from(doctors)
        .where(eq(doctors.mongoId, id))
        .limit(1);
    if (!row) {
        throw new HttpError(404, "Doctor not found");
    }
    return row.id;
}
function serializeDoctor(doc, includeEmptyAddress = false) {
    const address = includeEmptyAddress
        ? {
            street: doc.address?.street ?? "",
            city: doc.address?.city ?? "",
            country: doc.address?.country ?? "",
            zipCode: doc.address?.zipCode ?? "",
        }
        : doc.address ?? undefined;
    return {
        _id: doc.id,
        fullName: doc.fullName,
        email: doc.email,
        role: "doctor",
        phone: doc.phone,
        gender: doc.gender,
        age: doc.age,
        address,
        profileImage: typeof doc.profileImage === "string" && doc.profileImage.trim()
            ? doc.profileImage.trim()
            : undefined,
        specialization: doc.specialization,
        licenseNumber: doc.licenseNumber ?? undefined,
        experienceYears: doc.experienceYears ?? undefined,
        rating: doc.rating !== null ? Number(doc.rating) : 0,
        status: doc.status,
        approvalStatus: doc.approvalStatus,
        isVerified: doc.isVerified,
        consultationFee: Number(doc.consultationFee),
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
    };
}
export async function getDoctors(options = {}) {
    const page = Number.isFinite(options.page) && options.page > 0
        ? Math.floor(options.page)
        : 1;
    const limit = Number.isFinite(options.limit) && options.limit > 0
        ? Math.min(Math.floor(options.limit), 100)
        : 10;
    const offset = (page - 1) * limit;
    const conditions = [];
    if (options.specialization) {
        conditions.push(ilike(doctors.specialization, options.specialization.trim()));
    }
    if (typeof options.isVerified === "boolean") {
        conditions.push(eq(doctors.isVerified, options.isVerified));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const db = getPg();
    const [rows, totalRows] = await Promise.all([
        db
            .select()
            .from(doctors)
            .where(whereClause)
            .orderBy(desc(doctors.createdAt))
            .limit(limit)
            .offset(offset),
        db.select({ total: count() }).from(doctors).where(whereClause),
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    return {
        data: rows.map((doc) => serializeDoctor(doc, false)),
        pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        },
    };
}
export async function getDoctorById(doctorId) {
    if (!doctorId) {
        throw new HttpError(400, "Doctor ID is required");
    }
    const normalized = doctorId.trim();
    if (!isUuid(normalized) && !isMongoObjectId(normalized)) {
        throw new HttpError(400, "Invalid Doctor ID format");
    }
    const db = getPg();
    const idFilter = isUuid(normalized)
        ? eq(doctors.id, normalized)
        : eq(doctors.mongoId, normalized);
    const [doctor] = await db.select().from(doctors).where(idFilter).limit(1);
    if (!doctor) {
        throw new HttpError(404, "Doctor not found");
    }
    return serializeDoctor(doctor, true);
}
export async function getDoctorAvailabilityByDoctorId(doctorId) {
    const pgDoctorId = await resolveDoctorIdOrThrow(doctorId, "Invalid doctorId");
    const db = getPg();
    const docs = await db
        .select()
        .from(doctorAvailabilities)
        .where(eq(doctorAvailabilities.doctorId, pgDoctorId));
    return docs.map((doc) => ({
        _id: doc.id,
        doctorId: doc.doctorId,
        dayOfWeek: doc.dayOfWeek,
        startTime: doc.startTime,
        endTime: doc.endTime,
        slotDuration: doc.slotDurationMin,
        isActive: doc.isActive,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
    }));
}
export async function updateDoctorAvailability(user, body) {
    if (user.role !== "doctor") {
        throw new HttpError(401, "Unauthorized");
    }
    if (!body.doctorId) {
        throw new HttpError(400, "Invalid doctorId");
    }
    const targetDoctorId = await resolveDoctorIdOrThrow(body.doctorId, "Invalid doctorId");
    const rawSessionDoctorId = user.doctorId?.toString();
    if (!rawSessionDoctorId) {
        throw new HttpError(403, "Forbidden");
    }
    const sessionDoctorId = await resolveDoctorIdOrThrow(rawSessionDoctorId, "Invalid doctorId");
    if (sessionDoctorId !== targetDoctorId) {
        throw new HttpError(403, "Forbidden");
    }
    const db = getPg();
    const now = new Date();
    const rowsToInsert = (body.availability || []).map((day) => ({
        doctorId: targetDoctorId,
        dayOfWeek: day.dayOfWeek,
        startTime: day.startTime,
        endTime: day.endTime,
        slotDurationMin: day.slotDuration,
        isActive: true,
        createdAt: now,
        updatedAt: now,
    }));
    await db.transaction(async (tx) => {
        await tx
            .delete(doctorAvailabilities)
            .where(eq(doctorAvailabilities.doctorId, targetDoctorId));
        if (rowsToInsert.length > 0) {
            await tx.insert(doctorAvailabilities).values(rowsToInsert);
        }
    });
    return { success: true };
}
export async function checkAvailabilityConflicts(body) {
    const { doctorId, availability = [] } = body;
    if (!doctorId) {
        throw new HttpError(400, "Invalid doctorId");
    }
    const pgDoctorId = await resolveDoctorIdOrThrow(doctorId, "Invalid doctorId");
    const db = getPg();
    const availabilityMap = {};
    for (const day of availability) {
        availabilityMap[day.dayOfWeek] = day;
    }
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const nextWeek = new Date(today);
    nextWeek.setUTCDate(today.getUTCDate() + 6);
    nextWeek.setUTCHours(23, 59, 59, 999);
    const upcoming = await db
        .select({
        appointmentDate: appointments.appointmentDate,
    })
        .from(appointments)
        .where(and(eq(appointments.doctorId, pgDoctorId), gte(appointments.appointmentDate, today), lte(appointments.appointmentDate, nextWeek), inArray(appointments.status, [...PG_OCCUPYING_STATUSES])));
    const grouped = {};
    for (const appt of upcoming) {
        const date = appt.appointmentDate;
        const day = getUtcDayOfWeek(date);
        const time = getUtcTimeSlot(date);
        const config = availabilityMap[day];
        if (!config || !config.enabled) {
            if (!grouped[day])
                grouped[day] = [];
            grouped[day].push(time);
            continue;
        }
        if (time < config.startTime || time > config.endTime) {
            if (!grouped[day])
                grouped[day] = [];
            grouped[day].push(time);
            continue;
        }
        const validSlots = generateTimeSlots(config.startTime, config.endTime, config.slotDuration, date, { useUtc: true });
        if (!validSlots.includes(time)) {
            if (!grouped[day])
                grouped[day] = [];
            grouped[day].push(time);
        }
    }
    const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const conflicts = Object.keys(grouped).map((day) => ({
        dayOfWeek: Number(day),
        dayLabel: dayLabels[Number(day)],
        times: grouped[Number(day)],
    }));
    return { conflicts };
}
export const becomeDoctorSchema = z.object({
    fullName: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(6),
    phone: z.string().min(10),
    gender: z.enum(["male", "female", "other"]),
    age: z.coerce.number().min(18).max(100),
    street: z.string().min(1),
    city: z.string().min(1),
    country: z.string().min(1),
    zipCode: z.string().min(1),
    specialization: z.string().min(1),
    licenseNumber: z.string().min(5),
    consultationFee: z.coerce.number().min(0),
    availableDays: z.array(z.number()).min(1),
    startTime: z.string(),
    endTime: z.string(),
    slotDuration: z.coerce.number().min(15).max(120),
});
export async function submitBecomeDoctorApplication(user, body) {
    if (!user.email) {
        throw new HttpError(401, "Unauthorized");
    }
    const data = becomeDoctorSchema.parse(body);
    const email = data.email.toLowerCase();
    if (email !== user.email.toLowerCase()) {
        throw new HttpError(403, "Email must match signed-in account");
    }
    const normalizedAvailableDays = Array.from(new Set(data.availableDays))
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
        .sort((a, b) => a - b);
    if (normalizedAvailableDays.length === 0) {
        throw new HttpError(400, "At least one valid available day is required");
    }
    const db = getPg();
    const [existingUserRows, existingDoctorRows] = await Promise.all([
        db.select().from(users).where(eq(users.email, email)).limit(1),
        db.select().from(doctors).where(eq(doctors.email, email)).limit(1),
    ]);
    const existingUser = existingUserRows[0] ?? null;
    const existingDoctor = existingDoctorRows[0] ?? null;
    if (existingDoctor?.approvalStatus === "approved") {
        throw new HttpError(409, "This account is already an approved doctor");
    }
    const now = new Date();
    const hashedPassword = !existingUser || !existingUser.passwordHash
        ? await bcrypt.hash(data.password, 12)
        : null;
    const doctorId = await db.transaction(async (tx) => {
        const doctorFields = {
            userId: existingUser?.id ?? null,
            fullName: data.fullName,
            email,
            phone: data.phone,
            gender: data.gender,
            age: data.age,
            address: {
                street: data.street,
                city: data.city,
                country: data.country,
                zipCode: data.zipCode,
            },
            specialization: data.specialization,
            licenseNumber: data.licenseNumber,
            consultationFee: data.consultationFee.toFixed(2),
            approvalStatus: "pending",
            status: "active",
            isVerified: false,
            updatedAt: now,
        };
        let targetDoctorId;
        if (existingDoctor) {
            await tx
                .update(doctors)
                .set(doctorFields)
                .where(eq(doctors.id, existingDoctor.id));
            targetDoctorId = existingDoctor.id;
            await tx
                .delete(doctorAvailabilities)
                .where(eq(doctorAvailabilities.doctorId, targetDoctorId));
        }
        else {
            const [inserted] = await tx
                .insert(doctors)
                .values({
                ...doctorFields,
                profileImage: existingUser?.profileImage ?? null,
                createdAt: now,
            })
                .returning({ id: doctors.id });
            targetDoctorId = inserted.id;
        }
        if (existingUser) {
            await tx
                .update(users)
                .set({
                fullName: data.fullName,
                phone: data.phone,
                gender: data.gender,
                age: data.age,
                addressStreet: data.street,
                addressCity: data.city,
                addressCountry: data.country,
                addressZipCode: data.zipCode,
                profileCompleted: true,
                ...(hashedPassword ? { passwordHash: hashedPassword } : {}),
                updatedAt: now,
            })
                .where(eq(users.id, existingUser.id));
        }
        await tx.insert(doctorAvailabilities).values(normalizedAvailableDays.map((dayOfWeek) => ({
            doctorId: targetDoctorId,
            dayOfWeek,
            startTime: data.startTime,
            endTime: data.endTime,
            slotDurationMin: data.slotDuration,
            isActive: true,
            createdAt: now,
            updatedAt: now,
        })));
        return targetDoctorId;
    });
    return {
        success: true,
        message: existingDoctor
            ? "Application updated successfully! Your profile is pending admin approval."
            : "Application submitted successfully! Your profile is now pending admin approval.",
        data: {
            doctorId,
            email: data.email,
            status: "pending",
        },
    };
}
export async function getDoctorSlots(doctorId, date) {
    if (!date) {
        throw new HttpError(400, "Date is required");
    }
    const pgDoctorId = await resolveDoctorIdOrThrow(doctorId, "Invalid doctorId");
    const selectedDate = new Date(`${date}T00:00:00.000Z`);
    selectedDate.setUTCHours(0, 0, 0, 0);
    if (Number.isNaN(selectedDate.getTime())) {
        throw new HttpError(400, "Invalid date");
    }
    const dayOfWeek = getUtcDayOfWeek(selectedDate);
    const db = getPg();
    const [availability] = await db
        .select()
        .from(doctorAvailabilities)
        .where(and(eq(doctorAvailabilities.doctorId, pgDoctorId), eq(doctorAvailabilities.dayOfWeek, dayOfWeek), eq(doctorAvailabilities.isActive, true)))
        .limit(1);
    if (!availability) {
        return { offDay: true, slots: [] };
    }
    let slots = generateTimeSlots(availability.startTime, availability.endTime, availability.slotDurationMin, selectedDate, { useUtc: true });
    const bookedAppointments = await db
        .select({
        appointmentDate: appointments.appointmentDate,
        timeSlot: appointments.timeSlot,
    })
        .from(appointments)
        .where(and(eq(appointments.doctorId, pgDoctorId), eq(appointments.dateKey, date), inArray(appointments.status, [...PG_OCCUPYING_STATUSES])));
    const bookedTimes = bookedAppointments.map((appt) => appt.timeSlot || getUtcTimeSlot(appt.appointmentDate));
    const now = new Date();
    slots = slots.filter((slot) => {
        const slotDate = buildUtcDateFromDateKeyAndTime(date, slot);
        return slotDate && slotDate > now;
    });
    return {
        offDay: false,
        slots: slots.map((slot) => ({
            time: slot,
            isBooked: bookedTimes.includes(slot),
        })),
    };
}
//# sourceMappingURL=doctors.service.js.map