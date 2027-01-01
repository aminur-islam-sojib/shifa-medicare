import { MongoClient } from "mongodb";
import { Pool } from "pg";
const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const VERIFY_ONLY = args.has("--verify");
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017";
const DB_NAME = process.env.DB_NAME || "shifa_medicare";
const DATABASE_URL = process.env.DATABASE_URL ||
    "postgresql://shifa:shifa_dev_password@127.0.0.1:5432/shifa_medicare";
function toDate(value, fallback = null) {
    if (!value)
        return fallback;
    const d = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(d.getTime()) ? fallback : d;
}
function toNum(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
function normalizeUserRole(value) {
    const s = String(value || "patient").toLowerCase().trim();
    if (s === "doctor" || s === "admin" || s === "ambulance_provider")
        return s;
    return "patient";
}
function normalizeAccountStatus(value) {
    const s = String(value || "active").toLowerCase().trim();
    if (s === "inactive" || s === "suspended" || s === "banned")
        return s;
    return "active";
}
function normalizeApprovalStatus(value) {
    const s = String(value || "pending").toLowerCase().trim();
    if (s === "approved" || s === "rejected")
        return s;
    return "pending";
}
function normalizeAppointmentStatus(value) {
    const s = String(value || "pending_payment").toLowerCase().trim();
    if (s === "pendingpayment" || s === "pending_payment" || s === "scheduled")
        return "pending_payment";
    if (s === "approved")
        return "approved";
    if (s === "confirmed")
        return "confirmed";
    if (s === "in-progress" || s === "in_progress")
        return "in_progress";
    if (s === "completed" || s === "complete")
        return "completed";
    if (s === "cancelled" || s === "canceled")
        return "cancelled";
    if (s === "no-show" || s === "no_show")
        return "no_show";
    if (s === "expired")
        return "expired";
    return "pending_payment";
}
function normalizeConsultationType(value) {
    const s = String(value || "video").toLowerCase().trim();
    if (s === "in-person" || s === "in_person" || s === "inperson" || s === "clinic") {
        return "in_person";
    }
    return "video";
}
function normalizePaymentStatus(value) {
    const s = String(value || "unpaid").toLowerCase().trim();
    if (s === "paid" || s === "refunded")
        return s;
    return "unpaid";
}
function normalizePaymentRecordStatus(value) {
    const s = String(value || "pending").toLowerCase().trim();
    if (s === "completed" || s === "paid" || s === "failed" || s === "refunded") {
        return s === "paid" ? "completed" : s;
    }
    return "pending";
}
function normalizeDispatchStatus(value) {
    const s = String(value || "offline").toLowerCase().trim();
    if (s === "idle" || s === "dispatched" || s === "busy")
        return s;
    return "offline";
}
function normalizeBookingStatus(value) {
    const s = String(value || "requested").toLowerCase().trim();
    if (s === "accepted" || s === "en_route" || s === "arrived" || s === "completed" || s === "rejected" || s === "cancelled") {
        return s;
    }
    if (s === "en-route")
        return "en_route";
    return "requested";
}
function extractPointWkt(value) {
    if (!value || typeof value !== "object")
        return null;
    const coords = value.coordinates;
    if (!Array.isArray(coords) || coords.length < 2)
        return null;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat))
        return null;
    return `SRID=4326;POINT(${lng} ${lat})`;
}
async function runVerify(mongoDb, pg) {
    const pairs = [
        ["users", "users"],
        ["doctors", "doctors"],
        ["doctorAvailabilities", "doctor_availabilities"],
        ["appointments", "appointments"],
        ["followUps", "follow_ups"],
        ["ambulanceProviders", "ambulance_providers"],
        ["ambulanceVehicles", "ambulance_vehicles"],
        ["ambulanceAvailability", "ambulance_availability"],
        ["ambulanceBookings", "ambulance_bookings"],
        ["adminSettings", "admin_settings"],
        ["blogs", "blogs"],
        ["SupportTickets", "support_tickets"],
    ];
    console.log("\n=== Row Count Parity (MongoDB vs PostgreSQL) ===");
    let allMatch = true;
    for (const [mongoCol, pgTable] of pairs) {
        const mongoCount = await mongoDb.collection(mongoCol).countDocuments();
        const pgRes = await pg.query(`SELECT COUNT(*)::int AS c FROM ${pgTable}`);
        const pgCount = Number(pgRes.rows[0]?.c || 0);
        const ok = mongoCount === pgCount;
        if (!ok)
            allMatch = false;
        console.log(`${ok ? "OK  " : "DIFF"} ${mongoCol.padEnd(24)} mongo=${String(mongoCount).padStart(6)}  pg=${String(pgCount).padStart(6)}`);
    }
    const mongoRevAgg = await mongoDb
        .collection("appointments")
        .aggregate([
        { $match: { paymentStatus: "paid" } },
        { $group: { _id: null, total: { $sum: { $ifNull: ["$payment.amount", 0] } } } },
    ])
        .toArray();
    const mongoRev = Number(toNum(mongoRevAgg[0]?.total).toFixed(2));
    const pgRevRes = await pg.query(`SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS total FROM payments WHERE status = 'completed'`);
    const pgRev = Number(toNum(pgRevRes.rows[0]?.total).toFixed(2));
    const revOk = Math.abs(mongoRev - pgRev) < 0.01;
    if (!revOk)
        allMatch = false;
    console.log(`\n=== Paid Revenue Parity ===`);
    console.log(`${revOk ? "OK  " : "DIFF"} mongo=${mongoRev.toFixed(2)} BDT  pg=${pgRev.toFixed(2)} BDT`);
    if (!allMatch) {
        process.exitCode = 1;
    }
}
async function main() {
    const mongo = new MongoClient(MONGO_URI);
    const pg = new Pool({ connectionString: DATABASE_URL });
    try {
        await mongo.connect();
        const db = mongo.db(DB_NAME);
        console.log(`Connected: Mongo=${DB_NAME}, mode=${VERIFY_ONLY ? "verify" : DRY_RUN ? "dry-run" : "copy"}`);
        if (VERIFY_ONLY) {
            await runVerify(db, pg);
            return;
        }
        const userMap = new Map();
        const doctorMap = new Map();
        const apptMap = new Map();
        const providerMap = new Map();
        const vehicleMap = new Map();
        // 1. users
        const users = await db.collection("users").find({}).toArray();
        for (const u of users) {
            const mongoId = u._id.toString();
            const email = String(u.email || `${mongoId}@unknown.local`).toLowerCase().trim();
            if (DRY_RUN) {
                userMap.set(mongoId, mongoId);
                continue;
            }
            const res = await pg.query(`INSERT INTO users (
          mongo_id, full_name, email, password_hash, role, provider, status,
          is_verified, profile_completed, phone, gender, age,
          address_street, address_city, address_country, address_zip_code,
          profile_image, mfa_enabled, preferences, moderation,
          login_attempts, lock_until, reset_password_token_hash, reset_password_expires_at,
          created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26
        )
        ON CONFLICT (email) DO UPDATE SET mongo_id = COALESCE(users.mongo_id, EXCLUDED.mongo_id)
        RETURNING id`, [
                mongoId,
                u.fullName || null,
                email,
                u.password || null,
                normalizeUserRole(u.role),
                u.provider === "google" ? "google" : "credentials",
                normalizeAccountStatus(u.status),
                Boolean(u.isVerified),
                Boolean(u.profileCompleted),
                u.phone || null,
                u.gender || null,
                typeof u.age === "number" ? u.age : null,
                u.address?.street || null,
                u.address?.city || null,
                u.address?.country || null,
                u.address?.zipCode || null,
                u.profileImage || null,
                Boolean(u.security?.mfaEnabled),
                u.preferences ? JSON.stringify(u.preferences) : null,
                u.moderation ? JSON.stringify(u.moderation) : null,
                toNum(u.loginAttempts, 0),
                toDate(u.lockUntil),
                u.resetPasswordToken || null,
                toDate(u.resetPasswordExpires),
                toDate(u.createdAt, new Date()),
                toDate(u.updatedAt, new Date()),
            ]);
            userMap.set(mongoId, res.rows[0].id);
        }
        console.log(`users: processed ${users.length}`);
        // 2. doctors
        const doctors = await db.collection("doctors").find({}).toArray();
        for (const d of doctors) {
            const mongoId = d._id.toString();
            const email = String(d.email || `${mongoId}@doctor.local`).toLowerCase().trim();
            const linkedUserId = d.userId ? userMap.get(String(d.userId)) || null : null;
            if (DRY_RUN) {
                doctorMap.set(mongoId, mongoId);
                continue;
            }
            const res = await pg.query(`INSERT INTO doctors (
          mongo_id, user_id, full_name, email, phone, gender, age, address,
          profile_image, specialization, license_number, experience_years,
          rating, consultation_fee, approval_status, status, is_verified,
          moderation, created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20
        )
        ON CONFLICT (email) DO UPDATE SET mongo_id = COALESCE(doctors.mongo_id, EXCLUDED.mongo_id)
        RETURNING id`, [
                mongoId,
                linkedUserId,
                d.fullName || "Unnamed Doctor",
                email,
                d.phone || null,
                d.gender || null,
                typeof d.age === "number" ? d.age : null,
                d.address ? JSON.stringify(d.address) : null,
                d.profileImage || null,
                d.specialization || "general",
                d.licenseNumber || null,
                typeof d.experienceYears === "number" ? d.experienceYears : null,
                toNum(d.rating, 0).toFixed(2),
                toNum(d.consultationFee, 500).toFixed(2),
                normalizeApprovalStatus(d.approvalStatus),
                normalizeAccountStatus(d.status),
                Boolean(d.isVerified),
                d.moderation ? JSON.stringify(d.moderation) : null,
                toDate(d.createdAt, new Date()),
                toDate(d.updatedAt, new Date()),
            ]);
            doctorMap.set(mongoId, res.rows[0].id);
        }
        console.log(`doctors: processed ${doctors.length}`);
        // 3. doctor_availabilities
        const availRows = await db.collection("doctorAvailabilities").find({}).toArray();
        for (const a of availRows) {
            const doctorId = doctorMap.get(String(a.doctorId));
            if (!doctorId || DRY_RUN)
                continue;
            await pg.query(`INSERT INTO doctor_availabilities (
          mongo_id, doctor_id, day_of_week, start_time, end_time,
          slot_duration_min, is_active, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (doctor_id, day_of_week) DO NOTHING`, [
                a._id.toString(),
                doctorId,
                toNum(a.dayOfWeek, 0),
                String(a.startTime || "09:00"),
                String(a.endTime || "17:00"),
                toNum(a.slotDuration, 30),
                a.isActive !== false,
                toDate(a.createdAt, new Date()),
                toDate(a.updatedAt, new Date()),
            ]);
        }
        console.log(`doctorAvailabilities: processed ${availRows.length}`);
        // 4. appointments + payments + appointment_audit_logs
        const appts = await db.collection("appointments").find({}).toArray();
        for (const a of appts) {
            const mongoId = a._id.toString();
            const patientId = userMap.get(String(a.patient));
            const doctorId = doctorMap.get(String(a.doctor));
            if (!patientId || !doctorId)
                continue;
            if (DRY_RUN) {
                apptMap.set(mongoId, mongoId);
                continue;
            }
            const apptDate = toDate(a.appointmentDate, new Date());
            const dateKey = typeof a.dateKey === "string" ? a.dateKey : apptDate.toISOString().slice(0, 10);
            const timeSlot = typeof a.timeSlot === "string" ? a.timeSlot : apptDate.toISOString().slice(11, 16);
            const code = String(a.appointmentId || `SHF-MIG-${mongoId.slice(-8)}`);
            const inserted = await pg.query(`INSERT INTO appointments (
          mongo_id, appointment_code, patient_id, doctor_id, appointment_date,
          date_key, time_slot, status, consultation_type, symptoms,
          payment_status, consultation_summary, video_provider, video_call_id,
          video_meeting_link, video_join_from, video_join_until,
          video_started_at, video_ended_at, video_duration_seconds,
          video_recording_url, created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23
        )
        ON CONFLICT (mongo_id) DO NOTHING
        RETURNING id`, [
                mongoId,
                code,
                patientId,
                doctorId,
                apptDate,
                dateKey,
                timeSlot,
                normalizeAppointmentStatus(a.status),
                normalizeConsultationType(a.consultationType),
                String(a.symptoms || ""),
                normalizePaymentStatus(a.paymentStatus),
                a.consultationSummary ? JSON.stringify(a.consultationSummary) : null,
                String(a.videoSession?.provider || "stream"),
                a.videoSession?.callId || null,
                a.videoSession?.meetingLink || null,
                toDate(a.videoSession?.joinFrom),
                toDate(a.videoSession?.joinUntil),
                toDate(a.videoSession?.startedAt),
                toDate(a.videoSession?.endedAt),
                typeof a.videoSession?.durationSeconds === "number" ? a.videoSession.durationSeconds : null,
                a.videoSession?.recordingUrl || null,
                toDate(a.createdAt, new Date()),
                toDate(a.updatedAt, new Date()),
            ]);
            let pgApptId = inserted.rows[0]?.id;
            const wasInserted = Boolean(pgApptId);
            if (!pgApptId) {
                const existing = await pg.query(`SELECT id FROM appointments WHERE mongo_id = $1`, [mongoId]);
                pgApptId = existing.rows[0]?.id;
            }
            if (!pgApptId)
                continue;
            apptMap.set(mongoId, pgApptId);
            // Copy embedded payment
            if (a.payment && (a.payment.transactionId || a.paymentStatus === "paid")) {
                const amount = toNum(a.payment.amount, 500);
                const doctorRate = toNum(a.payment.distribution?.doctorRate, 0.8);
                const platformRate = toNum(a.payment.distribution?.platformRate, 0.2);
                const doctorAmount = toNum(a.payment.distribution?.doctorAmount, Number((amount * doctorRate).toFixed(2)));
                const platformAmount = toNum(a.payment.distribution?.platformAmount, Number((amount * platformRate).toFixed(2)));
                const tranId = String(a.payment.transactionId || `mig-${mongoId}`);
                await pg.query(`INSERT INTO payments (
            mongo_id, appointment_id, transaction_id, gateway, status,
            amount, currency, doctor_rate, platform_rate, doctor_amount, platform_amount,
            val_id, gateway_status, customer_snapshot, initiated_at, completed_at,
            created_at, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18
          )
          ON CONFLICT (transaction_id) DO NOTHING`, [
                    mongoId,
                    pgApptId,
                    tranId,
                    String(a.payment.gateway || "sslcommerz"),
                    normalizePaymentRecordStatus(a.payment.status || a.paymentStatus),
                    amount.toFixed(2),
                    String(a.payment.currency || "BDT"),
                    doctorRate.toFixed(4),
                    platformRate.toFixed(4),
                    doctorAmount.toFixed(2),
                    platformAmount.toFixed(2),
                    a.payment.valId || null,
                    a.payment.gatewayStatus || null,
                    a.payment.customer ? JSON.stringify(a.payment.customer) : null,
                    toDate(a.payment.initiatedAt),
                    toDate(a.payment.completedAt),
                    toDate(a.createdAt, new Date()),
                    toDate(a.updatedAt, new Date()),
                ]);
            }
            // Copy embedded auditTrail only on first insert
            if (wasInserted && Array.isArray(a.auditTrail)) {
                for (const entry of a.auditTrail) {
                    if (!entry || typeof entry !== "object")
                        continue;
                    await pg.query(`INSERT INTO appointment_audit_logs (
              appointment_id, action, performed_by, from_status, to_status, created_at
            ) VALUES ($1,$2,$3,$4,$5,$6)`, [
                        pgApptId,
                        String(entry.action || "unknown"),
                        String(entry.performedBy || "System"),
                        entry.from ? String(entry.from) : null,
                        entry.to ? String(entry.to) : null,
                        toDate(entry.at, new Date()),
                    ]);
                }
            }
        }
        console.log(`appointments: processed ${appts.length}`);
        // Sync appointment_seq from Mongo counters
        const counter = await db.collection("counters").findOne({ _id: "appointment" });
        if (!DRY_RUN && counter?.seq) {
            await pg.query(`SELECT setval('appointment_seq', GREATEST($1::bigint, 1))`, [toNum(counter.seq, 1)]);
        }
        // 5. follow_ups
        const followUps = await db.collection("followUps").find({}).toArray();
        for (const f of followUps) {
            const appointmentId = apptMap.get(String(f.appointmentId));
            const doctorId = doctorMap.get(String(f.doctorId));
            const patientId = userMap.get(String(f.patientId));
            if (!appointmentId || !doctorId || !patientId || DRY_RUN)
                continue;
            const priority = f.priority === "important" || f.priority === "urgent" ? f.priority : "routine";
            await pg.query(`INSERT INTO follow_ups (
          mongo_id, appointment_id, doctor_id, patient_id, instructions,
          notes, priority, next_visit_at, created_by_user_id, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (mongo_id) DO NOTHING`, [
                f._id.toString(),
                appointmentId,
                doctorId,
                patientId,
                String(f.instructions || ""),
                String(f.notes || ""),
                priority,
                toDate(f.nextVisitAt),
                f.createdByUserId ? userMap.get(String(f.createdByUserId)) || null : null,
                toDate(f.createdAt, new Date()),
                toDate(f.updatedAt, new Date()),
            ]);
        }
        console.log(`followUps: processed ${followUps.length}`);
        // 6. ambulance_providers
        const providers = await db.collection("ambulanceProviders").find({}).toArray();
        for (const p of providers) {
            const mongoId = p._id.toString();
            const userId = userMap.get(String(p.userId));
            const wkt = extractPointWkt(p.baseLocation) || "SRID=4326;POINT(90.4125 23.8103)";
            if (!userId)
                continue;
            if (DRY_RUN) {
                providerMap.set(mongoId, mongoId);
                continue;
            }
            const res = await pg.query(`INSERT INTO ambulance_providers (
          mongo_id, user_id, display_name, organization_type, approval_status,
          verification, contact, service_area, base_location, documents, moderation,
          created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9::geography,$10,$11,$12,$13
        )
        ON CONFLICT (user_id) DO UPDATE SET mongo_id = COALESCE(ambulance_providers.mongo_id, EXCLUDED.mongo_id)
        RETURNING id`, [
                mongoId,
                userId,
                String(p.displayName || "Ambulance Provider"),
                String(p.organizationType || "private"),
                normalizeApprovalStatus(p.approvalStatus),
                p.verification ? JSON.stringify(p.verification) : null,
                p.contact ? JSON.stringify(p.contact) : null,
                p.serviceArea ? JSON.stringify(p.serviceArea) : null,
                wkt,
                p.documents ? JSON.stringify(p.documents) : null,
                p.moderation ? JSON.stringify(p.moderation) : null,
                toDate(p.createdAt, new Date()),
                toDate(p.updatedAt, new Date()),
            ]);
            providerMap.set(mongoId, res.rows[0].id);
        }
        console.log(`ambulanceProviders: processed ${providers.length}`);
        // 7. ambulance_vehicles
        const vehicles = await db.collection("ambulanceVehicles").find({}).toArray();
        for (const v of vehicles) {
            const mongoId = v._id.toString();
            const providerId = providerMap.get(String(v.providerId));
            if (!providerId)
                continue;
            if (DRY_RUN) {
                vehicleMap.set(mongoId, mongoId);
                continue;
            }
            const status = v.status === "inactive" || v.status === "maintenance" ? v.status : "active";
            const res = await pg.query(`INSERT INTO ambulance_vehicles (
          mongo_id, provider_id, vehicle_number, vehicle_type, capabilities,
          driver, equipment, status, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (vehicle_number) DO UPDATE SET mongo_id = COALESCE(ambulance_vehicles.mongo_id, EXCLUDED.mongo_id)
        RETURNING id`, [
                mongoId,
                providerId,
                String(v.vehicleNumber || `MIG-${mongoId.slice(-6)}`),
                String(v.vehicleType || "basic"),
                Array.isArray(v.capabilities) ? v.capabilities : [],
                v.driver ? JSON.stringify(v.driver) : null,
                v.equipment ? JSON.stringify(v.equipment) : null,
                status,
                toDate(v.createdAt, new Date()),
                toDate(v.updatedAt, new Date()),
            ]);
            vehicleMap.set(mongoId, res.rows[0].id);
        }
        console.log(`ambulanceVehicles: processed ${vehicles.length}`);
        // 8. ambulance_availability
        const ambAvails = await db.collection("ambulanceAvailability").find({}).toArray();
        for (const a of ambAvails) {
            const providerId = providerMap.get(String(a.providerId));
            if (!providerId || DRY_RUN)
                continue;
            const vehicleId = a.vehicleId ? vehicleMap.get(String(a.vehicleId)) || null : null;
            const wkt = extractPointWkt(a.currentLocation);
            await pg.query(`INSERT INTO ambulance_availability (
          provider_id, vehicle_id, is_online, dispatch_status, current_location,
          last_location_at, heading, speed_kph, accuracy_meters, heartbeat_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5::geography,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (provider_id) DO NOTHING`, [
                providerId,
                vehicleId,
                Boolean(a.isOnline),
                normalizeDispatchStatus(a.dispatchStatus),
                wkt,
                toDate(a.lastLocationAt),
                typeof a.heading === "number" ? a.heading : null,
                typeof a.speedKph === "number" ? a.speedKph : null,
                typeof a.accuracyMeters === "number" ? a.accuracyMeters : null,
                toDate(a.heartbeatAt),
                toDate(a.updatedAt, new Date()),
            ]);
        }
        console.log(`ambulanceAvailability: processed ${ambAvails.length}`);
        // 9. ambulance_bookings
        const bookings = await db.collection("ambulanceBookings").find({}).toArray();
        for (const b of bookings) {
            const patientId = userMap.get(String(b.patientId));
            const pickupWkt = extractPointWkt(b.pickupLocation) || "SRID=4326;POINT(90.4125 23.8103)";
            if (!patientId || DRY_RUN)
                continue;
            const destWkt = extractPointWkt(b.destinationLocation);
            const lastLocWkt = extractPointWkt(b.tracking?.lastProviderLocation);
            await pg.query(`INSERT INTO ambulance_bookings (
          mongo_id, patient_id, assigned_provider_id, assigned_vehicle_id, status,
          pickup_location, pickup_address, destination_location, destination_address,
          last_provider_location, last_location_at, notes, created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6::geography,$7,$8::geography,$9,$10::geography,$11,$12,$13,$14
        )
        ON CONFLICT (mongo_id) DO NOTHING`, [
                b._id.toString(),
                patientId,
                b.assignedProviderId ? providerMap.get(String(b.assignedProviderId)) || null : null,
                b.assignedVehicleId ? vehicleMap.get(String(b.assignedVehicleId)) || null : null,
                normalizeBookingStatus(b.status),
                pickupWkt,
                b.pickupAddress || null,
                destWkt,
                b.destinationAddress || null,
                lastLocWkt,
                toDate(b.tracking?.lastLocationAt),
                b.notes || null,
                toDate(b.createdAt, new Date()),
                toDate(b.updatedAt, new Date()),
            ]);
        }
        console.log(`ambulanceBookings: processed ${bookings.length}`);
        // 10. admin_settings
        const settings = await db.collection("adminSettings").find({}).toArray();
        for (const s of settings) {
            if (DRY_RUN)
                continue;
            await pg.query(`INSERT INTO admin_settings (
          key, version, feature_flags, moderation_policy, security_privacy, updated_by, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (key) DO NOTHING`, [
                String(s.key || "platform"),
                toNum(s.version, 1),
                JSON.stringify(s.featureFlags || {}),
                JSON.stringify(s.moderationPolicy || {}),
                JSON.stringify(s.securityPrivacy || {}),
                s.updatedBy ? userMap.get(String(s.updatedBy)) || null : null,
                toDate(s.updatedAt, new Date()),
            ]);
        }
        console.log(`adminSettings: processed ${settings.length}`);
        // 11. blogs
        const blogs = await db.collection("blogs").find({}).toArray();
        for (const b of blogs) {
            if (DRY_RUN)
                continue;
            await pg.query(`INSERT INTO blogs (
          mongo_id, title, slug, summary, content, author, category,
          cover_image, tags, published_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (mongo_id) DO NOTHING`, [
                b._id.toString(),
                String(b.title || "Untitled"),
                b.slug || null,
                b.summary || null,
                String(b.content || ""),
                b.author || null,
                b.category || null,
                b.coverImage || b.image || null,
                Array.isArray(b.tags) ? b.tags : [],
                toDate(b.publishedAt),
                toDate(b.createdAt, new Date()),
                toDate(b.updatedAt, new Date()),
            ]);
        }
        console.log(`blogs: processed ${blogs.length}`);
        // 12. support_tickets
        const tickets = await db.collection("SupportTickets").find({}).toArray();
        for (const t of tickets) {
            if (DRY_RUN)
                continue;
            const status = t.status === "in_progress" || t.status === "resolved" || t.status === "closed"
                ? t.status
                : "open";
            await pg.query(`INSERT INTO support_tickets (
          mongo_id, user_id, name, email, subject, message, status, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (mongo_id) DO NOTHING`, [
                t._id.toString(),
                t.userId ? userMap.get(String(t.userId)) || null : null,
                String(t.name || "Unknown"),
                String(t.email || "unknown@local"),
                t.subject || null,
                String(t.message || ""),
                status,
                toDate(t.createdAt, new Date()),
                toDate(t.updatedAt, new Date()),
            ]);
        }
        console.log(`SupportTickets: processed ${tickets.length}`);
        if (!DRY_RUN) {
            await runVerify(db, pg);
        }
    }
    finally {
        await mongo.close().catch(() => undefined);
        await pg.end().catch(() => undefined);
    }
}
main().catch((err) => {
    console.error("[migrate-mongo-to-pg] FAILED:", err);
    process.exit(1);
});
//# sourceMappingURL=migrate-mongo-to-pg.js.map