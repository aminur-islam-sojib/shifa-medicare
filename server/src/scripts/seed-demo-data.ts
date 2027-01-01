import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { closePostgres, getPg } from "../db/postgres.js";
import type { GeoPoint } from "../db/schema/custom-types.js";
import {
  adminAuditLogs,
  adminSettings,
  ambulanceAvailability,
  ambulanceBookings,
  ambulanceDispatchEvents,
  ambulanceLocationEvents,
  ambulanceProviders,
  ambulanceVehicles,
  appointmentAuditLogs,
  appointments,
  blogs,
  doctorAvailabilities,
  doctors,
  followUps,
  payments,
  supportTickets,
  users,
} from "../db/schema/index.js";

function pt(lng: number, lat: number): GeoPoint {
  return { type: "Point", coordinates: [lng, lat] };
}

function dateOffset(daysFromNow: number, hourUtc = 10, minuteUtc = 0): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  d.setUTCHours(hourUtc, minuteUtc, 0, 0);
  return d;
}

function dateKeyOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}

type UserSeed = {
  email: string;
  fullName: string;
  password: string;
  role: "patient" | "doctor" | "admin" | "ambulance_provider";
  phone: string;
  gender: "male" | "female" | "other";
  age: number;
  city: string;
  street: string;
  zipCode: string;
};

type DoctorSeed = {
  email: string;
  fullName: string;
  phone: string;
  gender: "male" | "female" | "other";
  age: number;
  specialization: string;
  licenseNumber: string;
  experienceYears: number;
  rating: string;
  consultationFee: string;
  approvalStatus: "approved" | "pending";
  city: string;
};

async function upsertUser(seed: UserSeed, passwordHashCache: Map<string, string>) {
  const db = getPg();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, seed.email))
    .limit(1);
  if (existing) return existing.id;

  let hash = passwordHashCache.get(seed.password);
  if (!hash) {
    hash = await bcrypt.hash(seed.password, 10);
    passwordHashCache.set(seed.password, hash);
  }

  const [inserted] = await db
    .insert(users)
    .values({
      fullName: seed.fullName,
      email: seed.email,
      passwordHash: hash,
      role: seed.role,
      provider: "credentials",
      status: "active",
      isVerified: true,
      profileCompleted: true,
      phone: seed.phone,
      gender: seed.gender,
      age: seed.age,
      addressStreet: seed.street,
      addressCity: seed.city,
      addressCountry: "Bangladesh",
      addressZipCode: seed.zipCode,
    })
    .returning({ id: users.id });

  return inserted.id;
}

async function seed() {
  const db = getPg();
  const now = new Date();
  const hashCache = new Map<string, string>();
  const userIds = new Map<string, string>();

  // 1. Users (matches all 4 quick-login demo buttons in src/app/(auth)/login/page.jsx)
  const userSeeds: UserSeed[] = [
    // Primary quick-login demo accounts
    {
      email: "patient@email.com",
      fullName: "Demo Patient",
      password: "Doctor.12",
      role: "patient",
      phone: "+8801711000001",
      gender: "male",
      age: 31,
      city: "Dhaka",
      street: "House 14, Road 7, Dhanmondi",
      zipCode: "1209",
    },
    {
      email: "doctor@email.com",
      fullName: "Dr. Farhana Rahman",
      password: "Doctor.12",
      role: "doctor",
      phone: "+8801711000002",
      gender: "female",
      age: 38,
      city: "Dhaka",
      street: "Plot 22, Gulshan Avenue",
      zipCode: "1212",
    },
    {
      email: "ambulacnce.provider@mail.com",
      fullName: "RapidCare Ambulance Dhaka",
      password: "Doctor.12",
      role: "ambulance_provider",
      phone: "+8801711000003",
      gender: "male",
      age: 35,
      city: "Dhaka",
      street: "House 9, Road 11, Banani",
      zipCode: "1213",
    },
    {
      email: "admin@mail.com",
      fullName: "Shifa Platform Admin",
      password: "Admin.12",
      role: "admin",
      phone: "+8801711000004",
      gender: "male",
      age: 34,
      city: "Dhaka",
      street: "Level 6, Shifa Tower, Kawran Bazar",
      zipCode: "1215",
    },
    // Additional patients
    {
      email: "nusrat.jahan@demo.shifa",
      fullName: "Nusrat Jahan",
      password: "Doctor.12",
      role: "patient",
      phone: "+8801711000011",
      gender: "female",
      age: 27,
      city: "Dhaka",
      street: "Sector 7, Uttara",
      zipCode: "1230",
    },
    {
      email: "tanvir.ahmed@demo.shifa",
      fullName: "Tanvir Ahmed",
      password: "Doctor.12",
      role: "patient",
      phone: "+8801711000012",
      gender: "male",
      age: 42,
      city: "Dhaka",
      street: "Mirpur DOHS",
      zipCode: "1216",
    },
    {
      email: "mehedi.hasan@demo.shifa",
      fullName: "Mehedi Hasan",
      password: "Doctor.12",
      role: "patient",
      phone: "+8801711000013",
      gender: "male",
      age: 24,
      city: "Chattogram",
      street: "Nasirabad Housing Society",
      zipCode: "4209",
    },
    {
      email: "sadia.islam@demo.shifa",
      fullName: "Sadia Islam",
      password: "Doctor.12",
      role: "patient",
      phone: "+8801711000014",
      gender: "female",
      age: 36,
      city: "Sylhet",
      street: "Zindabazar",
      zipCode: "3100",
    },
    // Additional doctors
    {
      email: "dr.karim@demo.shifa",
      fullName: "Dr. Mahbub Karim",
      password: "Doctor.12",
      role: "doctor",
      phone: "+8801711000021",
      gender: "male",
      age: 45,
      city: "Dhaka",
      street: "Dhanmondi 27",
      zipCode: "1209",
    },
    {
      email: "dr.tania@demo.shifa",
      fullName: "Dr. Tania Chowdhury",
      password: "Doctor.12",
      role: "doctor",
      phone: "+8801711000022",
      gender: "female",
      age: 35,
      city: "Dhaka",
      street: "Banani Block E",
      zipCode: "1213",
    },
    {
      email: "dr.arif@demo.shifa",
      fullName: "Dr. Arif Hossain",
      password: "Doctor.12",
      role: "doctor",
      phone: "+8801711000023",
      gender: "male",
      age: 49,
      city: "Dhaka",
      street: "Gulshan 2",
      zipCode: "1212",
    },
    {
      email: "dr.sumaiya@demo.shifa",
      fullName: "Dr. Sumaiya Akter",
      password: "Doctor.12",
      role: "doctor",
      phone: "+8801711000024",
      gender: "female",
      age: 33,
      city: "Dhaka",
      street: "Sector 11, Uttara",
      zipCode: "1230",
    },
    {
      email: "dr.rafiq@demo.shifa",
      fullName: "Dr. Rafiqul Islam",
      password: "Doctor.12",
      role: "doctor",
      phone: "+8801711000025",
      gender: "male",
      age: 41,
      city: "Dhaka",
      street: "Mirpur 10",
      zipCode: "1216",
    },
    {
      email: "dr.pending@demo.shifa",
      fullName: "Dr. Imtiaz Uddin",
      password: "Doctor.12",
      role: "patient",
      phone: "+8801711000026",
      gender: "male",
      age: 30,
      city: "Dhaka",
      street: "Mohammadpur",
      zipCode: "1207",
    },
    // Additional ambulance providers
    {
      email: "lifeline.amb@demo.shifa",
      fullName: "LifeLine Emergency Service",
      password: "Doctor.12",
      role: "ambulance_provider",
      phone: "+8801711000031",
      gender: "male",
      age: 40,
      city: "Dhaka",
      street: "Dhanmondi 32",
      zipCode: "1209",
    },
    {
      email: "carefast.amb@demo.shifa",
      fullName: "CareFast ICU Fleet",
      password: "Doctor.12",
      role: "ambulance_provider",
      phone: "+8801711000032",
      gender: "male",
      age: 37,
      city: "Dhaka",
      street: "Uttara Sector 4",
      zipCode: "1230",
    },
    {
      email: "pending.amb@demo.shifa",
      fullName: "MetroMed Ambulance (Pending)",
      password: "Doctor.12",
      role: "ambulance_provider",
      phone: "+8801711000033",
      gender: "male",
      age: 32,
      city: "Dhaka",
      street: "Mirpur 1",
      zipCode: "1216",
    },
  ];

  for (const s of userSeeds) {
    const id = await upsertUser(s, hashCache);
    userIds.set(s.email, id);
  }

  // 2. Doctors & weekly availabilities
  const doctorSeeds: DoctorSeed[] = [
    {
      email: "doctor@email.com",
      fullName: "Dr. Farhana Rahman",
      phone: "+8801711000002",
      gender: "female",
      age: 38,
      specialization: "Cardiology",
      licenseNumber: "BMDC-A-48210",
      experienceYears: 12,
      rating: "4.90",
      consultationFee: "1200.00",
      approvalStatus: "approved",
      city: "Dhaka",
    },
    {
      email: "dr.karim@demo.shifa",
      fullName: "Dr. Mahbub Karim",
      phone: "+8801711000021",
      gender: "male",
      age: 45,
      specialization: "Neurology",
      licenseNumber: "BMDC-A-39104",
      experienceYears: 17,
      rating: "4.80",
      consultationFee: "1500.00",
      approvalStatus: "approved",
      city: "Dhaka",
    },
    {
      email: "dr.tania@demo.shifa",
      fullName: "Dr. Tania Chowdhury",
      phone: "+8801711000022",
      gender: "female",
      age: 35,
      specialization: "Pediatrics",
      licenseNumber: "BMDC-A-55291",
      experienceYears: 9,
      rating: "4.85",
      consultationFee: "800.00",
      approvalStatus: "approved",
      city: "Dhaka",
    },
    {
      email: "dr.arif@demo.shifa",
      fullName: "Dr. Arif Hossain",
      phone: "+8801711000023",
      gender: "male",
      age: 49,
      specialization: "Orthopedics",
      licenseNumber: "BMDC-A-31882",
      experienceYears: 20,
      rating: "4.75",
      consultationFee: "1300.00",
      approvalStatus: "approved",
      city: "Dhaka",
    },
    {
      email: "dr.sumaiya@demo.shifa",
      fullName: "Dr. Sumaiya Akter",
      phone: "+8801711000024",
      gender: "female",
      age: 33,
      specialization: "Dermatology",
      licenseNumber: "BMDC-A-61042",
      experienceYears: 7,
      rating: "4.70",
      consultationFee: "900.00",
      approvalStatus: "approved",
      city: "Dhaka",
    },
    {
      email: "dr.rafiq@demo.shifa",
      fullName: "Dr. Rafiqul Islam",
      phone: "+8801711000025",
      gender: "male",
      age: 41,
      specialization: "Gynecology",
      licenseNumber: "BMDC-A-44019",
      experienceYears: 14,
      rating: "4.65",
      consultationFee: "1000.00",
      approvalStatus: "approved",
      city: "Dhaka",
    },
    {
      email: "dr.pending@demo.shifa",
      fullName: "Dr. Imtiaz Uddin",
      phone: "+8801711000026",
      gender: "male",
      age: 30,
      specialization: "General Medicine",
      licenseNumber: "BMDC-A-71209",
      experienceYears: 4,
      rating: "0.00",
      consultationFee: "600.00",
      approvalStatus: "pending",
      city: "Dhaka",
    },
  ];

  const doctorIds = new Map<string, string>();
  for (const ds of doctorSeeds) {
    const uid = userIds.get(ds.email)!;
    const [existing] = await db
      .select({ id: doctors.id })
      .from(doctors)
      .where(eq(doctors.email, ds.email))
      .limit(1);

    let doctorId = existing?.id;
    if (!doctorId) {
      const [inserted] = await db
        .insert(doctors)
        .values({
          userId: uid,
          fullName: ds.fullName,
          email: ds.email,
          phone: ds.phone,
          gender: ds.gender,
          age: ds.age,
          address: { city: ds.city, country: "Bangladesh" },
          specialization: ds.specialization,
          licenseNumber: ds.licenseNumber,
          experienceYears: ds.experienceYears,
          rating: ds.rating,
          consultationFee: ds.consultationFee,
          approvalStatus: ds.approvalStatus,
          status: "active",
          isVerified: ds.approvalStatus === "approved",
          moderation: { state: "none" },
        })
        .returning({ id: doctors.id });
      doctorId = inserted.id;
    }
    doctorIds.set(ds.email, doctorId);

    if (ds.approvalStatus === "approved") {
      // Sun (0) through Thu (4) + Sat (6)
      for (const day of [0, 1, 2, 3, 4, 6]) {
        await db
          .insert(doctorAvailabilities)
          .values({
            doctorId,
            dayOfWeek: day,
            startTime: "09:00",
            endTime: "17:00",
            slotDurationMin: 30,
            isActive: true,
          })
          .onConflictDoNothing();
      }
    }
  }

  // 3. Appointments, Payments, Audit Logs & Follow-ups (covers all 8 statuses)
  const adminId = userIds.get("admin@mail.com")!;
  const demoPatientId = userIds.get("patient@email.com")!;
  const demoDoctorId = doctorIds.get("doctor@email.com")!;

  const apptSeeds: Array<{
    code: string;
    patientEmail: string;
    doctorEmail: string;
    date: Date;
    timeSlot: string;
    status:
      | "pending_payment"
      | "approved"
      | "confirmed"
      | "in_progress"
      | "completed"
      | "cancelled"
      | "no_show"
      | "expired";
    consultationType: "video" | "in_person";
    paymentStatus: "unpaid" | "paid" | "refunded";
    paymentRecordStatus?: "pending" | "completed" | "failed" | "refunded";
    amount: string;
    symptoms: string;
    followUp?: {
      priority: "routine" | "important" | "urgent";
      instructions: string;
      notes: string;
    };
  }> = [
    {
      code: "SHF-DEMO-0001",
      patientEmail: "patient@email.com",
      doctorEmail: "doctor@email.com",
      date: dateOffset(-7, 9),
      timeSlot: "09:00-09:30",
      status: "completed",
      consultationType: "video",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1200.00",
      symptoms: "Mild chest tightness after climbing stairs",
      followUp: {
        priority: "important",
        instructions: "Continue daily morning walk and monitor BP twice daily.",
        notes: "ECG normal; review lipid panel on next visit.",
      },
    },
    {
      code: "SHF-DEMO-0002",
      patientEmail: "patient@email.com",
      doctorEmail: "doctor@email.com",
      date: dateOffset(1, 10),
      timeSlot: "10:00-10:30",
      status: "confirmed",
      consultationType: "video",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1200.00",
      symptoms: "Follow-up blood pressure and lipid profile review",
    },
    {
      code: "SHF-DEMO-0003",
      patientEmail: "patient@email.com",
      doctorEmail: "dr.karim@demo.shifa",
      date: dateOffset(2, 11),
      timeSlot: "11:00-11:30",
      status: "approved",
      consultationType: "in_person",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1500.00",
      symptoms: "Recurring migraine headaches over 2 weeks",
    },
    {
      code: "SHF-DEMO-0004",
      patientEmail: "patient@email.com",
      doctorEmail: "dr.sumaiya@demo.shifa",
      date: dateOffset(3, 14),
      timeSlot: "14:00-14:30",
      status: "pending_payment",
      consultationType: "video",
      paymentStatus: "unpaid",
      paymentRecordStatus: "pending",
      amount: "900.00",
      symptoms: "Seasonal skin rash on forearms",
    },
    {
      code: "SHF-DEMO-0005",
      patientEmail: "nusrat.jahan@demo.shifa",
      doctorEmail: "doctor@email.com",
      date: dateOffset(0, 12),
      timeSlot: "12:00-12:30",
      status: "in_progress",
      consultationType: "video",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1200.00",
      symptoms: "Occasional palpitations in the evening",
    },
    {
      code: "SHF-DEMO-0006",
      patientEmail: "tanvir.ahmed@demo.shifa",
      doctorEmail: "doctor@email.com",
      date: dateOffset(-3, 15),
      timeSlot: "15:00-15:30",
      status: "completed",
      consultationType: "in_person",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1200.00",
      symptoms: "Routine annual cardiac checkup",
      followUp: {
        priority: "routine",
        instructions: "Maintain low-sodium diet and return in 6 months.",
        notes: "Vitals stable.",
      },
    },
    {
      code: "SHF-DEMO-0007",
      patientEmail: "mehedi.hasan@demo.shifa",
      doctorEmail: "dr.tania@demo.shifa",
      date: dateOffset(-5, 10),
      timeSlot: "10:30-11:00",
      status: "cancelled",
      consultationType: "video",
      paymentStatus: "refunded",
      paymentRecordStatus: "refunded",
      amount: "800.00",
      symptoms: "Childhood fever follow-up (rescheduled)",
    },
    {
      code: "SHF-DEMO-0008",
      patientEmail: "sadia.islam@demo.shifa",
      doctorEmail: "dr.arif@demo.shifa",
      date: dateOffset(-2, 13),
      timeSlot: "13:00-13:30",
      status: "no_show",
      consultationType: "video",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1300.00",
      symptoms: "Persistent knee stiffness after jogging",
    },
    {
      code: "SHF-DEMO-0009",
      patientEmail: "nusrat.jahan@demo.shifa",
      doctorEmail: "dr.rafiq@demo.shifa",
      date: dateOffset(-1, 16),
      timeSlot: "16:00-16:30",
      status: "expired",
      consultationType: "video",
      paymentStatus: "unpaid",
      paymentRecordStatus: "failed",
      amount: "1000.00",
      symptoms: "General consultation (payment timed out)",
    },
    {
      code: "SHF-DEMO-0010",
      patientEmail: "tanvir.ahmed@demo.shifa",
      doctorEmail: "dr.karim@demo.shifa",
      date: dateOffset(-10, 9),
      timeSlot: "09:30-10:00",
      status: "completed",
      consultationType: "video",
      paymentStatus: "paid",
      paymentRecordStatus: "completed",
      amount: "1500.00",
      symptoms: "Dizziness and sleep disturbance",
      followUp: {
        priority: "urgent",
        instructions: "Book MRI within 7 days and avoid late-night caffeine.",
        notes: "Referred for brain MRI scan.",
      },
    },
  ];

  for (const a of apptSeeds) {
    const [existing] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(eq(appointments.appointmentCode, a.code))
      .limit(1);
    if (existing) continue;

    const patientId = userIds.get(a.patientEmail)!;
    const doctorId = doctorIds.get(a.doctorEmail)!;
    const numericAmount = Number(a.amount);
    const doctorAmount = (numericAmount * 0.8).toFixed(2);
    const platformAmount = (numericAmount * 0.2).toFixed(2);

    const [appt] = await db
      .insert(appointments)
      .values({
        appointmentCode: a.code,
        patientId,
        doctorId,
        appointmentDate: a.date,
        dateKey: dateKeyOf(a.date),
        timeSlot: a.timeSlot,
        status: a.status,
        consultationType: a.consultationType,
        symptoms: a.symptoms,
        paymentStatus: a.paymentStatus,
        videoProvider: "stream",
        videoCallId: a.consultationType === "video" ? `call-${a.code.toLowerCase()}` : null,
        consultationSummary:
          a.status === "completed"
            ? {
                medicines: "Paracetamol 500mg, Vitamin D3 1000 IU",
                notes: "Patient advised hydration and scheduled follow-up.",
                submittedAt: now.toISOString(),
                submittedBy: a.doctorEmail,
              }
            : null,
        createdAt: a.date,
        updatedAt: now,
      })
      .returning({ id: appointments.id });

    if (a.paymentRecordStatus) {
      await db
        .insert(payments)
        .values({
          appointmentId: appt.id,
          transactionId: `TXN-${a.code}`,
          gateway: "sslcommerz",
          status: a.paymentRecordStatus,
          amount: a.amount,
          currency: "BDT",
          doctorRate: "0.8000",
          platformRate: "0.2000",
          doctorAmount,
          platformAmount,
          valId: a.paymentRecordStatus === "completed" ? `VAL-${a.code}` : null,
          gatewayStatus: a.paymentRecordStatus === "completed" ? "VALID" : a.paymentRecordStatus.toUpperCase(),
          customerSnapshot: {
            email: a.patientEmail,
          },
          initiatedAt: a.date,
          completedAt: a.paymentRecordStatus === "completed" ? a.date : null,
          createdAt: a.date,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }

    await db.insert(appointmentAuditLogs).values({
      appointmentId: appt.id,
      action: `Status set to ${a.status}`,
      performedBy: "Seed Script",
      fromStatus: "pending_payment",
      toStatus: a.status,
      createdAt: a.date,
    });

    if (a.followUp) {
      await db.insert(followUps).values({
        appointmentId: appt.id,
        doctorId,
        patientId,
        instructions: a.followUp.instructions,
        notes: a.followUp.notes,
        priority: a.followUp.priority,
        nextVisitAt: dateOffset(14, 10),
        createdByUserId: userIds.get(a.doctorEmail)!,
      });
    }
  }

  // 4. Ambulance providers, vehicles, PostGIS availability, bookings & events
  const providerSeeds = [
    {
      email: "ambulacnce.provider@mail.com",
      displayName: "RapidCare Ambulance Dhaka",
      orgType: "private",
      approvalStatus: "approved" as const,
      zones: ["Banani", "Gulshan", "Mohakhali"],
      location: pt(90.4043, 23.7937), // Banani
      vehicleNumber: "DHAKA-METRO-AM-1001",
      vehicleType: "icu",
      capabilities: ["oxygen", "ventilator", "cardiac_monitor", "paramedic"],
      isOnline: true,
      dispatchStatus: "idle" as const,
    },
    {
      email: "lifeline.amb@demo.shifa",
      displayName: "LifeLine Emergency Service",
      orgType: "hospital",
      approvalStatus: "approved" as const,
      zones: ["Dhanmondi", "Kalabagan", "Panthapath"],
      location: pt(90.376, 23.7461), // Dhanmondi
      vehicleNumber: "DHAKA-METRO-AM-1002",
      vehicleType: "ac",
      capabilities: ["oxygen", "stretcher", "first_aid"],
      isOnline: true,
      dispatchStatus: "dispatched" as const,
    },
    {
      email: "carefast.amb@demo.shifa",
      displayName: "CareFast ICU Fleet",
      orgType: "private",
      approvalStatus: "approved" as const,
      zones: ["Uttara", "Airport", "Khilkhet"],
      location: pt(90.3995, 23.8759), // Uttara
      vehicleNumber: "DHAKA-METRO-AM-1003",
      vehicleType: "neonatal",
      capabilities: ["incubator", "oxygen", "paramedic"],
      isOnline: true,
      dispatchStatus: "idle" as const,
    },
    {
      email: "pending.amb@demo.shifa",
      displayName: "MetroMed Ambulance (Pending)",
      orgType: "individual",
      approvalStatus: "pending" as const,
      zones: ["Mirpur"],
      location: pt(90.3654, 23.8042), // Mirpur
      vehicleNumber: "DHAKA-METRO-AM-1004",
      vehicleType: "basic",
      capabilities: ["stretcher", "first_aid"],
      isOnline: false,
      dispatchStatus: "offline" as const,
    },
  ];

  const providerMap = new Map<string, { providerId: string; vehicleId: string }>();
  for (const ps of providerSeeds) {
    const uid = userIds.get(ps.email)!;
    const [existingProv] = await db
      .select({ id: ambulanceProviders.id })
      .from(ambulanceProviders)
      .where(eq(ambulanceProviders.userId, uid))
      .limit(1);

    let providerId = existingProv?.id;
    if (!providerId) {
      const [inserted] = await db
        .insert(ambulanceProviders)
        .values({
          userId: uid,
          displayName: ps.displayName,
          organizationType: ps.orgType,
          approvalStatus: ps.approvalStatus,
          verification: {
            isEmailVerified: true,
            isPhoneVerified: true,
            documentsVerified: ps.approvalStatus === "approved",
          },
          contact: { email: ps.email, phone: "+8801711000099", address: "Dhaka, Bangladesh" },
          serviceArea: { zones: ps.zones },
          baseLocation: ps.location,
          documents: { tradeLicenseNumber: `TL-${ps.vehicleNumber}` },
          moderation: { state: "none" },
        })
        .returning({ id: ambulanceProviders.id });
      providerId = inserted.id;
    }

    const [existingVeh] = await db
      .select({ id: ambulanceVehicles.id })
      .from(ambulanceVehicles)
      .where(eq(ambulanceVehicles.vehicleNumber, ps.vehicleNumber))
      .limit(1);

    let vehicleId = existingVeh?.id;
    if (!vehicleId) {
      const [inserted] = await db
        .insert(ambulanceVehicles)
        .values({
          providerId,
          vehicleNumber: ps.vehicleNumber,
          vehicleType: ps.vehicleType,
          capabilities: ps.capabilities,
          driver: { name: `${ps.displayName} Driver`, phone: "+8801711000088" },
          equipment: { items: ps.capabilities },
          status: "active",
        })
        .returning({ id: ambulanceVehicles.id });
      vehicleId = inserted.id;
    }

    await db
      .insert(ambulanceAvailability)
      .values({
        providerId,
        vehicleId,
        isOnline: ps.isOnline,
        dispatchStatus: ps.dispatchStatus,
        currentLocation: ps.location,
        lastLocationAt: now,
        heartbeatAt: now,
      })
      .onConflictDoNothing();

    providerMap.set(ps.email, { providerId, vehicleId });
  }

  // Seed ambulance bookings only if none exist for demo patient
  const existingAmbBookings = await db
    .select({ id: ambulanceBookings.id })
    .from(ambulanceBookings)
    .where(eq(ambulanceBookings.patientId, demoPatientId))
    .limit(1);

  if (existingAmbBookings.length === 0) {
    const rapid = providerMap.get("ambulacnce.provider@mail.com")!;
    const lifeline = providerMap.get("lifeline.amb@demo.shifa")!;
    const bookingSeeds = [
      {
        patientId: demoPatientId,
        providerId: rapid.providerId,
        vehicleId: rapid.vehicleId,
        status: "completed" as const,
        pickup: pt(90.376, 23.7461),
        pickupAddress: "Road 7, Dhanmondi, Dhaka",
        dest: pt(90.4152, 23.8103),
        destAddress: "United Hospital, Gulshan 2",
        notes: "Completed transfer smoothly.",
      },
      {
        patientId: demoPatientId,
        providerId: rapid.providerId,
        vehicleId: rapid.vehicleId,
        status: "requested" as const,
        pickup: pt(90.4043, 23.7937),
        pickupAddress: "Road 11, Banani, Dhaka",
        dest: pt(90.3995, 23.8141),
        destAddress: "Square Hospital, Panthapath",
        notes: "Needs oxygen support.",
      },
      {
        patientId: userIds.get("tanvir.ahmed@demo.shifa")!,
        providerId: lifeline.providerId,
        vehicleId: lifeline.vehicleId,
        status: "en_route" as const,
        pickup: pt(90.3654, 23.8042),
        pickupAddress: "Mirpur DOHS, Dhaka",
        dest: pt(90.3821, 23.7516),
        destAddress: "Labaid Specialized Hospital, Dhanmondi",
        notes: "Driver currently en route.",
      },
    ];

    for (const b of bookingSeeds) {
      const [inserted] = await db
        .insert(ambulanceBookings)
        .values({
          patientId: b.patientId,
          assignedProviderId: b.providerId,
          assignedVehicleId: b.vehicleId,
          status: b.status,
          pickupLocation: b.pickup,
          pickupAddress: b.pickupAddress,
          destinationLocation: b.dest,
          destinationAddress: b.destAddress,
          lastProviderLocation: b.pickup,
          lastLocationAt: now,
          notes: b.notes,
        })
        .returning({ id: ambulanceBookings.id });

      await db.insert(ambulanceDispatchEvents).values({
        bookingId: inserted.id,
        actorUserId: adminId,
        eventType: "booking_seeded",
        fromStatus: "requested",
        toStatus: b.status,
        metadata: { seeded: true },
      });

      await db.insert(ambulanceLocationEvents).values({
        providerId: b.providerId,
        vehicleId: b.vehicleId,
        bookingId: inserted.id,
        location: b.pickup,
        source: "gps",
        accuracyMeters: 12.5,
        capturedAt: now,
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      });
    }
  }

  // 5. Published Blogs
  const blogSeeds = [
    {
      slug: "understanding-blood-pressure-numbers",
      title: "Understanding Your Blood Pressure Numbers",
      category: "Cardiology",
      author: "Dr. Farhana Rahman",
      summary: "A simple guide to systolic vs diastolic readings and when to see a cardiologist.",
      content: "Blood pressure measures the force of blood pushing against artery walls...",
      tags: ["heart", "blood-pressure", "prevention"],
    },
    {
      slug: "preparing-for-video-teleconsultation",
      title: "How to Prepare for Your First Video Consultation",
      category: "Telemedicine",
      author: "Shifa Care Team",
      summary: "Checklist for lighting, medication lists, and internet stability before joining.",
      content: "Keep your current prescriptions and recent lab reports handy before joining...",
      tags: ["telehealth", "guide", "patients"],
    },
    {
      slug: "seasonal-allergies-in-dhaka",
      title: "Managing Seasonal Allergies and Dust in Dhaka",
      category: "General Health",
      author: "Dr. Sumaiya Akter",
      summary: "Practical steps to reduce respiratory flare-ups during dry winter months.",
      content: "Indoor air quality and regular nasal saline rinses help significantly...",
      tags: ["allergy", "dhaka", "wellness"],
    },
    {
      slug: "child-fever-when-to-visit-er",
      title: "Child Fever: Home Care vs. When to Visit the ER",
      category: "Pediatrics",
      author: "Dr. Tania Chowdhury",
      summary: "Key red-flag symptoms every parent should recognize quickly.",
      content: "Most mild fevers resolve safely with hydration and rest, but watch for...",
      tags: ["pediatrics", "fever", "emergency"],
    },
    {
      slug: "emergency-ambulance-checklist",
      title: "What to Keep Ready While Waiting for an Ambulance",
      category: "Emergency",
      author: "RapidCare Team",
      summary: "Save critical minutes with ID, medical history, and clear gate access.",
      content: "Assign one person to guide the driver from the main road and unlock the entrance...",
      tags: ["ambulance", "emergency", "first-aid"],
    },
    {
      slug: "migraine-triggers-and-relief",
      title: "Common Migraine Triggers and Practical Relief",
      category: "Neurology",
      author: "Dr. Mahbub Karim",
      summary: "How sleep, hydration, and screen breaks reduce weekly migraine frequency.",
      content: "Keeping a simple headache diary for 30 days helps identify personal triggers...",
      tags: ["migraine", "neurology", "sleep"],
    },
  ];

  for (const post of blogSeeds) {
    await db
      .insert(blogs)
      .values({
        slug: post.slug,
        title: post.title,
        category: post.category,
        author: post.author,
        summary: post.summary,
        content: post.content,
        tags: post.tags,
        publishedAt: dateOffset(-5, 8),
      })
      .onConflictDoNothing();
  }

  // 6. Support Tickets (all 4 statuses)
  const existingTickets = await db.select({ id: supportTickets.id }).from(supportTickets).limit(1);
  if (existingTickets.length === 0) {
    await db.insert(supportTickets).values([
      {
        userId: demoPatientId,
        name: "Demo Patient",
        email: "patient@email.com",
        subject: "Unable to download prescription PDF",
        message: "The download button spins after my completed video visit SHF-DEMO-0001.",
        status: "open",
      },
      {
        userId: userIds.get("nusrat.jahan@demo.shifa")!,
        name: "Nusrat Jahan",
        email: "nusrat.jahan@demo.shifa",
        subject: "Refund status for cancelled appointment",
        message: "Checking when the SSLCommerz refund reflects on my card.",
        status: "in_progress",
      },
      {
        userId: userIds.get("doctor@email.com")!,
        name: "Dr. Farhana Rahman",
        email: "doctor@email.com",
        subject: "Updating Thursday clinic hours",
        message: "Please confirm my new 9 AM – 5 PM schedule is visible to patients.",
        status: "resolved",
      },
      {
        userId: null,
        name: "Karim Uddin",
        email: "karim.guest@example.com",
        subject: "Corporate wellness partnership inquiry",
        message: "Interested in onboarding 120 employees to Shifa Medicare.",
        status: "closed",
      },
    ]);
  }

  // 7. Admin Settings
  await db
    .insert(adminSettings)
    .values({
      key: "platform",
      version: 1,
      featureFlags: {
        videoConsultations: true,
        ambulanceDispatch: true,
        aiSymptomChecker: true,
      },
      moderationPolicy: {
        requireLicenseForDoctors: true,
        autoFlagFailedPayments: true,
      },
      securityPrivacy: {
        sessionTimeoutMinutes: 60,
        mfaRecommendedForAdmins: true,
      },
      updatedBy: adminId,
    })
    .onConflictDoNothing();

  // 8. Admin Audit Logs
  const existingAudit = await db.select({ id: adminAuditLogs.id }).from(adminAuditLogs).limit(1);
  if (existingAudit.length === 0) {
    await db.insert(adminAuditLogs).values([
      {
        actorId: adminId,
        entityType: "doctor",
        entityId: demoDoctorId,
        action: "approve_doctor",
        reason: "BMDC license verified during demo seed",
        metadata: { seeded: true },
      },
      {
        actorId: adminId,
        entityType: "ambulance_provider",
        entityId: providerMap.get("ambulacnce.provider@mail.com")!.providerId,
        action: "approve_provider",
        reason: "Trade license and vehicle registration verified",
        metadata: { seeded: true },
      },
      {
        actorId: adminId,
        entityType: "settings",
        entityId: adminId,
        action: "update_platform_settings",
        reason: "Initial platform flags configured",
        metadata: { version: 1, seeded: true },
      },
    ]);
  }

  console.log("✅ Demo seed complete!");
  console.log("   Quick-login accounts:");
  console.log("   - Patient:            patient@email.com / Doctor.12");
  console.log("   - Doctor:             doctor@email.com / Doctor.12");
  console.log("   - Ambulance Provider: ambulacnce.provider@mail.com / Doctor.12");
  console.log("   - Admin:              admin@mail.com / Admin.12");
}

seed()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePostgres().catch(() => undefined);
  });
