import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections, dbConnect } from "../../db/mongo.js";
import {
  buildUtcDateFromDateKeyAndTime,
  getUtcDayOfWeek,
  getUtcTimeSlot,
  OCCUPYING_APPOINTMENT_STATUSES,
} from "../../lib/appointment-policy.js";
import { generateTimeSlots } from "../../lib/generate-time-slots.js";
import type { SessionUser } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/error-handler.js";

export interface GetDoctorsOptions {
  page?: number;
  limit?: number;
  specialization?: string;
  isVerified?: boolean;
}

export async function getDoctors(options: GetDoctorsOptions = {}) {
  const { page = 1, limit = 10, specialization, isVerified } = options;
  const doctorsCollection = await dbConnect(collections.DOCTORS);

  const query: Record<string, unknown> = {};
  if (specialization) query.specialization = specialization;
  if (typeof isVerified === "boolean") query.isVerified = isVerified;

  const skip = (page - 1) * limit;

  const [doctors, total] = await Promise.all([
    doctorsCollection
      .find(query, {
        projection: {
          password: 0,
          internalNotes: 0,
        },
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    doctorsCollection.countDocuments(query),
  ]);

  const serializedDoctors = doctors.map((doc) => ({
    _id: doc._id.toString(),
    fullName: doc.fullName,
    email: doc.email,
    role: doc.role,
    phone: doc.phone,
    gender: doc.gender,
    age: doc.age,
    address: doc.address,
    profileImage:
      typeof doc.profileImage === "string" && doc.profileImage.trim()
        ? doc.profileImage.trim()
        : undefined,
    specialization: doc.specialization,
    licenseNumber: doc.licenseNumber,
    experienceYears: doc.experienceYears,
    status: doc.status,
    isVerified: doc.isVerified,
    consultationFee:
      typeof doc.consultationFee === "number" ? doc.consultationFee : undefined,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : doc.createdAt,
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : doc.updatedAt,
  }));

  return {
    data: serializedDoctors,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getDoctorById(doctorId: string) {
  if (!doctorId) {
    throw new HttpError(400, "Doctor ID is required");
  }

  if (!ObjectId.isValid(doctorId)) {
    throw new HttpError(400, "Invalid Doctor ID format");
  }

  const doctorsCollection = await dbConnect(collections.DOCTORS);

  const doctor = await doctorsCollection.findOne(
    { _id: new ObjectId(doctorId) },
    {
      projection: {
        fullName: 1,
        email: 1,
        role: 1,
        phone: 1,
        gender: 1,
        age: 1,
        address: 1,
        profileImage: 1,
        specialization: 1,
        licenseNumber: 1,
        experienceYears: 1,
        status: 1,
        isVerified: 1,
        consultationFee: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    },
  );

  if (!doctor) {
    throw new HttpError(404, "Doctor not found");
  }

  return {
    _id: doctor._id.toString(),
    fullName: doctor.fullName,
    email: doctor.email,
    role: doctor.role,
    phone: doctor.phone,
    gender: doctor.gender,
    age: doctor.age,
    address: {
      street: doctor.address?.street ?? "",
      city: doctor.address?.city ?? "",
      country: doctor.address?.country ?? "",
      zipCode: doctor.address?.zipCode ?? "",
    },
    profileImage:
      typeof doctor.profileImage === "string" && doctor.profileImage.trim()
        ? doctor.profileImage.trim()
        : undefined,
    specialization: doctor.specialization ?? undefined,
    licenseNumber: doctor.licenseNumber ?? undefined,
    experienceYears: doctor.experienceYears ?? undefined,
    status: doctor.status,
    isVerified: doctor.isVerified ?? false,
    consultationFee:
      typeof doctor.consultationFee === "number"
        ? doctor.consultationFee
        : undefined,
    createdAt: doctor.createdAt instanceof Date ? doctor.createdAt.toISOString() : "",
    updatedAt: doctor.updatedAt instanceof Date ? doctor.updatedAt.toISOString() : "",
  };
}

export async function getDoctorAvailabilityByDoctorId(doctorId: string) {
  if (!doctorId || !ObjectId.isValid(doctorId)) {
    throw new HttpError(400, "Invalid doctorId");
  }

  const availabilityCollection = await dbConnect(
    collections.DOCTOR_AVAILABILITIES,
  );
  const docs = await availabilityCollection
    .find({ doctorId: new ObjectId(doctorId) })
    .toArray();

  return docs.map((doc) => ({
    ...doc,
    _id: doc._id.toString(),
    doctorId: doc.doctorId.toString(),
    createdAt:
      doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt:
      doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  }));
}

export async function updateDoctorAvailability(
  user: SessionUser,
  body: {
    doctorId?: string;
    availability?: Array<{
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      slotDuration: number;
    }>;
  },
) {
  if (user.role !== "doctor") {
    throw new HttpError(401, "Unauthorized");
  }

  if (!body.doctorId || !ObjectId.isValid(body.doctorId)) {
    throw new HttpError(400, "Invalid doctorId");
  }

  const sessionDoctorId = user.doctorId?.toString();
  if (!sessionDoctorId || sessionDoctorId !== String(body.doctorId)) {
    throw new HttpError(403, "Forbidden");
  }

  const doctorId = new ObjectId(body.doctorId);
  const availabilityCollection = await dbConnect(
    collections.DOCTOR_AVAILABILITIES,
  );

  await availabilityCollection.deleteMany({ doctorId });

  const now = new Date();
  const docs = (body.availability || []).map((day) => ({
    doctorId,
    dayOfWeek: day.dayOfWeek,
    startTime: day.startTime,
    endTime: day.endTime,
    slotDuration: day.slotDuration,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  }));

  if (docs.length > 0) {
    await availabilityCollection.insertMany(docs);
  }

  return { success: true };
}

export async function checkAvailabilityConflicts(body: {
  doctorId?: string;
  availability?: Array<{
    dayOfWeek: number;
    enabled?: boolean;
    startTime: string;
    endTime: string;
    slotDuration: number;
  }>;
}) {
  const { doctorId, availability = [] } = body;
  if (!doctorId || !ObjectId.isValid(doctorId)) {
    throw new HttpError(400, "Invalid doctorId");
  }

  const appointmentCollection = await dbConnect(collections.APPOINTMENTS);
  const availabilityMap: Record<
    number,
    {
      dayOfWeek: number;
      enabled?: boolean;
      startTime: string;
      endTime: string;
      slotDuration: number;
    }
  > = {};

  for (const day of availability) {
    availabilityMap[day.dayOfWeek] = day;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 6);

  const appointments = await appointmentCollection
    .find({
      doctor: new ObjectId(doctorId),
      appointmentDate: {
        $gte: today,
        $lte: nextWeek,
      },
      status: {
        $in: [...OCCUPYING_APPOINTMENT_STATUSES],
      },
    })
    .toArray();

  const grouped: Record<number, string[]> = {};

  for (const appt of appointments) {
    const date = new Date(appt.appointmentDate);
    const day = date.getDay();
    const time = getUtcTimeSlot(date);
    const config = availabilityMap[day];
    const appointmentSlot = appt.slotDuration;

    if (!config || !config.enabled) {
      if (!grouped[day]) grouped[day] = [];
      grouped[day].push(time);
      continue;
    }

    if (time < config.startTime || time > config.endTime) {
      if (!grouped[day]) grouped[day] = [];
      grouped[day].push(time);
      continue;
    }

    const validSlots = generateTimeSlots(
      config.startTime,
      config.endTime,
      config.slotDuration,
      date,
      { useUtc: true },
    );

    if (!validSlots.includes(time)) {
      if (!grouped[day]) grouped[day] = [];
      grouped[day].push(time);
      continue;
    }

    if (appointmentSlot && appointmentSlot !== config.slotDuration) {
      if (!grouped[day]) grouped[day] = [];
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

export async function submitBecomeDoctorApplication(
  user: SessionUser,
  body: unknown,
) {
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

  const usersCollection = await dbConnect(collections.USERS);
  const doctorsCollection = await dbConnect(collections.DOCTORS);
  const doctorAvailabilitiesCollection = await dbConnect(
    collections.DOCTOR_AVAILABILITIES,
  );

  const [existingUser, existingDoctor] = await Promise.all([
    usersCollection.findOne({ email }),
    doctorsCollection.findOne({ email }),
  ]);

  if (existingDoctor?.approvalStatus === "approved") {
    throw new HttpError(409, "This account is already an approved doctor");
  }

  const now = new Date();
  const hashedPassword =
    !existingUser || !existingUser.password
      ? await bcrypt.hash(data.password, 12)
      : null;

  const doctorPayload = {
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
    consultationFee: data.consultationFee,
    availableDays: normalizedAvailableDays,
    startTime: data.startTime,
    endTime: data.endTime,
    slotDuration: data.slotDuration,
    role: "doctor",
    provider: existingUser?.provider || "credentials",
    isVerified: false,
    status: "pending",
    profileCompleted: true,
    approvalStatus: "pending",
    approvedBy: null,
    approvalReason: null,
    approvedAt: null,
    updatedAt: now,
  };

  let doctorId: ObjectId;

  if (existingDoctor) {
    const updatePayload: Record<string, unknown> = { ...doctorPayload };
    if (hashedPassword) {
      updatePayload.password = hashedPassword;
    } else if (existingDoctor.password) {
      updatePayload.password = existingDoctor.password;
    }

    await doctorsCollection.updateOne(
      { _id: existingDoctor._id },
      {
        $set: updatePayload,
        $setOnInsert: { createdAt: now, profileImage: null },
      },
    );

    doctorId = existingDoctor._id;
    await doctorAvailabilitiesCollection.deleteMany({ doctorId });
  } else {
    const doctorResult = await doctorsCollection.insertOne({
      ...doctorPayload,
      password: hashedPassword,
      profileImage: existingUser?.profileImage || null,
      createdAt: now,
    });
    doctorId = doctorResult.insertedId;
  }

  const userUpdatePayload: Record<string, unknown> = {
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
    role: existingUser?.role || "patient",
    provider: existingUser?.provider || "credentials",
    isVerified: false,
    status: "active",
    profileCompleted: true,
    doctorId,
    approvalStatus: "pending",
    updatedAt: now,
  };

  if (hashedPassword) {
    userUpdatePayload.password = hashedPassword;
  }

  await usersCollection.updateOne(
    { email },
    {
      $set: userUpdatePayload,
      $setOnInsert: {
        createdAt: now,
        profileImage: existingUser?.profileImage || null,
      },
    },
    { upsert: false },
  );

  try {
    const availabilityDocs = normalizedAvailableDays.map((dayOfWeek) => ({
      doctorId,
      dayOfWeek,
      startTime: data.startTime,
      endTime: data.endTime,
      slotDuration: data.slotDuration,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }));
    await doctorAvailabilitiesCollection.insertMany(availabilityDocs);
  } catch (err) {
    if (!existingDoctor) {
      await doctorsCollection.deleteOne({ _id: doctorId });
    }
    throw err;
  }

  return {
    success: true,
    message: existingDoctor
      ? "Application updated successfully! Your profile is pending admin approval."
      : "Application submitted successfully! Your profile is now pending admin approval.",
    data: {
      doctorId: doctorId.toString(),
      email: data.email,
      status: "pending",
    },
  };
}

export async function getDoctorSlots(doctorId: string, date: string | null) {
  if (!date) {
    throw new HttpError(400, "Date is required");
  }

  if (!doctorId || !ObjectId.isValid(doctorId)) {
    throw new HttpError(400, "Invalid doctorId");
  }

  const selectedDate = new Date(`${date}T00:00:00.000Z`);
  selectedDate.setUTCHours(0, 0, 0, 0);

  if (Number.isNaN(selectedDate.getTime())) {
    throw new HttpError(400, "Invalid date");
  }

  const dayOfWeek = getUtcDayOfWeek(selectedDate);
  const availabilityCollection = await dbConnect(
    collections.DOCTOR_AVAILABILITIES,
  );

  const availability = await availabilityCollection.findOne({
    doctorId: new ObjectId(doctorId),
    dayOfWeek,
    isActive: true,
  });

  if (!availability) {
    return { offDay: true, slots: [] };
  }

  let slots = generateTimeSlots(
    availability.startTime,
    availability.endTime,
    availability.slotDuration,
    selectedDate,
    { useUtc: true },
  );

  const appointmentCollection = await dbConnect(collections.APPOINTMENTS);
  const bookedAppointments = await appointmentCollection
    .find({
      doctor: new ObjectId(doctorId),
      dateKey: date,
      status: { $in: [...OCCUPYING_APPOINTMENT_STATUSES] },
    })
    .toArray();

  const bookedTimes = bookedAppointments.map((appt) =>
    getUtcTimeSlot(new Date(appt.appointmentDate)),
  );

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
