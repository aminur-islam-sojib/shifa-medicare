import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { appointmentAuditLogs, appointments, doctors, payments, users, } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
function buildConsultationLink(appointmentId, appUrl) {
    const relative = `/consultation/${appointmentId}`;
    return appUrl ? `${appUrl.replace(/\/+$/, "")}${relative}` : relative;
}
function getJoinWindow(appointmentDate) {
    const date = new Date(appointmentDate);
    return {
        joinFrom: new Date(date.getTime() - 10 * 60 * 1000),
        joinUntil: new Date(date.getTime() + 60 * 60 * 1000),
    };
}
async function resolveAppointmentIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid appointment id");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: appointments.id })
        .from(appointments)
        .where(eq(appointments.mongoId, id))
        .limit(1);
    if (!row) {
        throw new HttpError(404, "Appointment not found");
    }
    return row.id;
}
export async function getPaymentTransactionDetails(transactionId) {
    if (!transactionId) {
        throw new HttpError(400, "Transaction id is required");
    }
    const db = getPg();
    const [row] = await db
        .select({
        payment: payments,
        appt: appointments,
        doctor: {
            id: doctors.id,
            fullName: doctors.fullName,
            specialization: doctors.specialization,
        },
        patient: {
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
        },
    })
        .from(payments)
        .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
        .leftJoin(doctors, eq(doctors.id, appointments.doctorId))
        .leftJoin(users, eq(users.id, appointments.patientId))
        .where(eq(payments.transactionId, transactionId))
        .limit(1);
    if (!row)
        return null;
    return {
        _id: row.appt.id,
        appointmentId: row.appt.appointmentCode,
        appointmentDate: row.appt.appointmentDate,
        status: row.appt.status,
        paymentStatus: row.appt.paymentStatus,
        consultationType: row.appt.consultationType,
        symptoms: row.appt.symptoms,
        payment: {
            amount: Number(row.payment.amount),
            currency: row.payment.currency,
            gateway: row.payment.gateway,
            appointmentId: row.appt.appointmentCode,
            completedAt: row.payment.completedAt,
            initiatedAt: row.payment.initiatedAt,
        },
        videoSession: {
            provider: row.appt.videoProvider,
            callId: row.appt.videoCallId,
            meetingLink: row.appt.videoMeetingLink,
            joinFrom: row.appt.videoJoinFrom,
            joinUntil: row.appt.videoJoinUntil,
        },
        updatedAt: row.appt.updatedAt,
        doctor: row.doctor
            ? {
                id: row.doctor.id,
                name: row.doctor.fullName,
                specialization: row.doctor.specialization,
            }
            : undefined,
        patient: row.patient
            ? {
                id: row.patient.id,
                fullName: row.patient.fullName,
                email: row.patient.email,
                phone: row.patient.phone,
            }
            : undefined,
    };
}
export async function initializePayment(user, appointmentId, env) {
    const pgAppointmentId = await resolveAppointmentIdOrThrow(appointmentId);
    const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
    if (!pgUserId) {
        throw new HttpError(401, "Unauthorized");
    }
    const db = getPg();
    const [appointment] = await db
        .select()
        .from(appointments)
        .where(and(eq(appointments.id, pgAppointmentId), eq(appointments.patientId, pgUserId)))
        .limit(1);
    if (!appointment) {
        throw new HttpError(404, "Appointment not found");
    }
    if (appointment.paymentStatus === "paid") {
        throw new HttpError(409, "Appointment already paid");
    }
    if (appointment.status !== "pending_payment") {
        throw new HttpError(409, "Only pending-payment appointments can be paid");
    }
    const [[patient], [doctor]] = await Promise.all([
        db.select().from(users).where(eq(users.id, pgUserId)).limit(1),
        db
            .select()
            .from(doctors)
            .where(eq(doctors.id, appointment.doctorId))
            .limit(1),
    ]);
    const transactionId = randomUUID();
    const payableAmount = Number(doctor?.consultationFee || 500);
    const doctorRate = 0.8;
    const platformRate = 0.2;
    const doctorAmount = Number((payableAmount * doctorRate).toFixed(2));
    const platformAmount = Number((payableAmount * platformRate).toFixed(2));
    const appUrl = env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const customerName = patient?.fullName || user.name || "Shifa Patient";
    const customerEmail = patient?.email || user.email || "patient@shifa.app";
    const customerPhone = patient?.phone || "01700000000";
    const street = patient?.addressStreet || "N/A";
    const city = patient?.addressCity || "Dhaka";
    const zipCode = patient?.addressZipCode || "1000";
    const data = new URLSearchParams({
        total_amount: String(payableAmount),
        currency: "BDT",
        tran_id: transactionId,
        success_url: `${appUrl}/payment/success/${transactionId}`,
        fail_url: `${appUrl}/payment/fail`,
        cancel_url: `${appUrl}/payment/cancel`,
        ipn_url: `${appUrl}/api/payment/ipn`,
        shipping_method: "Courier",
        product_name: doctor?.fullName
            ? `Consultation with ${doctor.fullName}`
            : "Doctor Consultation",
        product_category: doctor?.specialization || "Telemedicine",
        product_profile: "general",
        cus_name: customerName,
        cus_email: customerEmail,
        cus_add1: street,
        cus_add2: street,
        cus_city: city,
        cus_state: city,
        cus_postcode: zipCode,
        cus_country: "Bangladesh",
        cus_phone: customerPhone,
        cus_fax: customerPhone,
        ship_name: customerName,
        ship_add1: street,
        ship_add2: street,
        ship_city: city,
        ship_state: city,
        ship_postcode: zipCode,
        ship_country: "Bangladesh",
        store_id: env.STORE_ID || "",
        store_passwd: env.STORE_PASSWD || "",
    });
    const gatewayUrl = env.SSL_MODE === "production"
        ? "https://securepay.sslcommerz.com/gwprocess/v4/api.php"
        : "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";
    let response;
    try {
        response = await fetch(gatewayUrl, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: data,
            cache: "no-store",
        });
    }
    catch {
        throw new HttpError(502, "Unable to initialize payment");
    }
    if (!response.ok) {
        throw new HttpError(502, "Unable to initialize payment");
    }
    const gateway = (await response.json());
    if (!gateway.GatewayPageURL) {
        throw new HttpError(502, "Unable to initialize payment");
    }
    const now = new Date();
    await db.transaction(async (tx) => {
        await tx
            .insert(payments)
            .values({
            appointmentId: appointment.id,
            transactionId,
            gateway: "sslcommerz",
            status: "pending",
            amount: payableAmount.toFixed(2),
            currency: "BDT",
            doctorRate: doctorRate.toFixed(4),
            platformRate: platformRate.toFixed(4),
            doctorAmount: doctorAmount.toFixed(2),
            platformAmount: platformAmount.toFixed(2),
            customerSnapshot: {
                name: customerName,
                email: customerEmail,
                phone: customerPhone,
            },
            initiatedAt: now,
            createdAt: now,
            updatedAt: now,
        })
            .onConflictDoUpdate({
            target: payments.appointmentId,
            set: {
                transactionId,
                status: "pending",
                amount: payableAmount.toFixed(2),
                doctorAmount: doctorAmount.toFixed(2),
                platformAmount: platformAmount.toFixed(2),
                customerSnapshot: {
                    name: customerName,
                    email: customerEmail,
                    phone: customerPhone,
                },
                initiatedAt: now,
                updatedAt: now,
            },
        });
        await tx
            .update(appointments)
            .set({ paymentStatus: "unpaid", updatedAt: now })
            .where(eq(appointments.id, appointment.id));
        await tx.insert(appointmentAuditLogs).values({
            appointmentId: appointment.id,
            action: "Payment initiated",
            performedBy: "Patient",
            fromStatus: appointment.status,
            toStatus: appointment.status,
            createdAt: now,
        });
    });
    return { url: gateway.GatewayPageURL };
}
async function querySslcommerz(valId, env) {
    const base = env.SSL_MODE === "production"
        ? "https://securepay.sslcommerz.com"
        : "https://sandbox.sslcommerz.com";
    const params = new URLSearchParams({
        val_id: valId,
        store_id: env.STORE_ID || "",
        store_passwd: env.STORE_PASSWD || "",
        format: "json",
    });
    const response = await fetch(`${base}/validator/api/validationserverAPI.php?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) {
        throw new HttpError(500, `SSLCommerz query failed with status ${response.status}`);
    }
    return (await response.json());
}
export async function verifyAndConfirmSslcommerzPayment(input, env) {
    const { valId, tranId, gatewayStatus } = input;
    if (!valId || !tranId) {
        throw new HttpError(400, "Invalid IPN parameters");
    }
    const validation = await querySslcommerz(valId, env);
    if (validation.status !== "VALID" && validation.status !== "VALIDATED") {
        throw new HttpError(402, "Gateway validation failed");
    }
    if (String(validation.tran_id) !== tranId) {
        throw new HttpError(400, "tran_id mismatch");
    }
    const db = getPg();
    const [row] = await db
        .select({
        payment: payments,
        appt: appointments,
    })
        .from(payments)
        .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
        .where(eq(payments.transactionId, tranId))
        .limit(1);
    if (!row) {
        throw new HttpError(404, "Appointment not found");
    }
    const expectedAmount = Number(row.payment.amount);
    const paidAmount = Number(validation.amount ?? validation.currency_amount);
    if (!Number.isFinite(paidAmount) ||
        Math.abs(paidAmount - expectedAmount) > 0.01) {
        throw new HttpError(400, "Amount mismatch");
    }
    if (row.appt.paymentStatus !== "paid") {
        const doctorRate = 0.8;
        const platformRate = 0.2;
        const doctorAmount = Number((expectedAmount * doctorRate).toFixed(2));
        const platformAmount = Number((expectedAmount * platformRate).toFixed(2));
        const now = new Date();
        const apptUpdate = {
            paymentStatus: "paid",
            status: "approved",
            updatedAt: now,
        };
        if (row.appt.consultationType === "video") {
            const { joinFrom, joinUntil } = getJoinWindow(row.appt.appointmentDate);
            apptUpdate.videoProvider = "stream";
            apptUpdate.videoCallId =
                row.appt.videoCallId || `consultation_${row.appt.id}`;
            apptUpdate.videoMeetingLink = buildConsultationLink(row.appt.id, env.NEXT_PUBLIC_APP_URL);
            apptUpdate.videoJoinFrom = joinFrom;
            apptUpdate.videoJoinUntil = joinUntil;
        }
        await db.transaction(async (tx) => {
            const updated = await tx
                .update(appointments)
                .set(apptUpdate)
                .where(and(eq(appointments.id, row.appt.id), ne(appointments.paymentStatus, "paid")))
                .returning({ id: appointments.id });
            if (updated.length > 0) {
                await tx
                    .update(payments)
                    .set({
                    status: "completed",
                    completedAt: now,
                    valId,
                    gatewayStatus,
                    doctorAmount: doctorAmount.toFixed(2),
                    platformAmount: platformAmount.toFixed(2),
                    updatedAt: now,
                })
                    .where(eq(payments.id, row.payment.id));
                await tx.insert(appointmentAuditLogs).values({
                    appointmentId: row.appt.id,
                    action: "Payment confirmed via IPN",
                    performedBy: "System",
                    fromStatus: row.appt.status,
                    toStatus: "approved",
                    createdAt: now,
                });
            }
        });
    }
    return getPaymentTransactionDetails(tranId);
}
export function escapeHtml(value) {
    return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
//# sourceMappingURL=payment.service.js.map