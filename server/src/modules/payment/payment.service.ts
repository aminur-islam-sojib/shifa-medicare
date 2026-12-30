import { randomUUID } from "node:crypto";
import { ObjectId, type Document } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type { SessionUser } from "../../middleware/auth.js";
import type { Env } from "../../config/env.js";

export interface PaymentTransaction {
  _id: string;
  appointmentId?: string;
  appointmentDate?: Date;
  status?: string;
  paymentStatus?: string;
  consultationType?: string;
  symptoms?: string;
  payment?: {
    amount?: number;
    currency?: string;
    gateway?: string;
    appointmentId?: string;
    completedAt?: Date | string;
    initiatedAt?: Date | string;
  };
  videoSession?: Record<string, unknown>;
  updatedAt?: Date | string;
  doctor?: {
    id?: string;
    name?: string;
    specialization?: string;
  };
  patient?: {
    id?: string;
    fullName?: string;
    email?: string;
    phone?: string;
  };
}

function isValidObjectId(value: unknown) {
  return ObjectId.isValid(String(value || ""));
}

function buildConsultationLink(appointmentId: string, appUrl?: string) {
  const relative = `/consultation/${appointmentId}`;
  return appUrl ? `${appUrl.replace(/\/+$/, "")}${relative}` : relative;
}

function getJoinWindow(appointmentDate: Date | string | number) {
  const date = new Date(appointmentDate);
  return {
    joinFrom: new Date(date.getTime() - 10 * 60 * 1000),
    joinUntil: new Date(date.getTime() + 60 * 60 * 1000),
  };
}

export async function getPaymentTransactionDetails(
  transactionId: string,
): Promise<PaymentTransaction | null> {
  if (!transactionId) {
    throw new HttpError(400, "Transaction id is required");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments
    .aggregate([
      { $match: { "payment.transactionId": transactionId } },
      {
        $lookup: {
          from: "doctors",
          localField: "doctor",
          foreignField: "_id",
          as: "doctorInfo",
        },
      },
      { $unwind: { path: "$doctorInfo", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "users",
          localField: "patient",
          foreignField: "_id",
          as: "patientInfo",
        },
      },
      { $unwind: { path: "$patientInfo", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          appointmentId: 1,
          appointmentDate: 1,
          status: 1,
          paymentStatus: 1,
          consultationType: 1,
          symptoms: 1,
          payment: 1,
          videoSession: 1,
          updatedAt: 1,
          doctor: {
            id: "$doctorInfo._id",
            name: "$doctorInfo.fullName",
            specialization: "$doctorInfo.specialization",
          },
          patient: {
            id: "$patientInfo._id",
            fullName: "$patientInfo.fullName",
            email: "$patientInfo.email",
            phone: "$patientInfo.phone",
          },
        },
      },
    ])
    .toArray();
  if (!rows[0]) return null;
  return {
    ...rows[0],
    _id: String(rows[0]._id),
  };
}

export async function initializePayment(
  user: SessionUser,
  appointmentId: string,
  env: Env,
) {
  if (!isValidObjectId(appointmentId)) {
    throw new HttpError(400, "Invalid appointment id");
  }
  if (!isValidObjectId(user.id)) {
    throw new HttpError(401, "Unauthorized");
  }

  const [appointments, users, doctors] = await Promise.all([
    dbConnect<Document>(collections.APPOINTMENTS),
    dbConnect<Document>(collections.USERS),
    dbConnect<Document>(collections.DOCTORS),
  ]);
  const appointment = await appointments.findOne({
    _id: new ObjectId(appointmentId),
    patient: new ObjectId(user.id),
  });
  if (!appointment) {
    throw new HttpError(404, "Appointment not found");
  }
  if (appointment.paymentStatus === "paid") {
    throw new HttpError(409, "Appointment already paid");
  }
  if (appointment.status !== "PendingPayment") {
    throw new HttpError(
      409,
      "Only pending-payment appointments can be paid",
    );
  }

  const transactionId = randomUUID();
  const payableAmount = Number(appointment.payment?.amount || 500);
  const doctorRate = 0.8;
  const platformRate = 0.2;
  const doctorAmount = Number((payableAmount * doctorRate).toFixed(2));
  const platformAmount = Number((payableAmount * platformRate).toFixed(2));

  const [patient, doctor] = await Promise.all([
    users.findOne({ _id: new ObjectId(user.id) }),
    doctors.findOne({ _id: appointment.doctor }),
  ]);
  const appUrl = env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const customerName = patient?.fullName || user.name || "Shifa Patient";
  const customerEmail = patient?.email || user.email || "patient@shifa.app";
  const customerPhone = patient?.phone || "01700000000";
  const customerAddress = patient?.address || {};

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
    cus_add1: customerAddress?.street || "N/A",
    cus_add2: customerAddress?.street || "N/A",
    cus_city: customerAddress?.city || "Dhaka",
    cus_state: customerAddress?.city || "Dhaka",
    cus_postcode: customerAddress?.zipCode || "1000",
    cus_country: "Bangladesh",
    cus_phone: customerPhone,
    cus_fax: customerPhone,
    ship_name: customerName,
    ship_add1: customerAddress?.street || "N/A",
    ship_add2: customerAddress?.street || "N/A",
    ship_city: customerAddress?.city || "Dhaka",
    ship_state: customerAddress?.city || "Dhaka",
    ship_postcode: customerAddress?.zipCode || "1000",
    ship_country: "Bangladesh",
    store_id: env.STORE_ID || "",
    store_passwd: env.STORE_PASSWD || "",
  });

  const gatewayUrl =
    env.SSL_MODE === "production"
      ? "https://securepay.sslcommerz.com/gwprocess/v4/api.php"
      : "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";
  let response: Response;
  try {
    response = await fetch(gatewayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: data,
      cache: "no-store",
    });
  } catch {
    throw new HttpError(502, "Unable to initialize payment");
  }
  if (!response.ok) {
    throw new HttpError(502, "Unable to initialize payment");
  }
  const gateway = (await response.json()) as { GatewayPageURL?: string };
  if (!gateway.GatewayPageURL) {
    throw new HttpError(502, "Unable to initialize payment");
  }

  const now = new Date();
  await appointments.updateOne(
    { _id: appointment._id },
    ({
      $set: {
        paymentStatus: "unpaid",
        payment: {
          ...(appointment.payment || {}),
          status: "pending",
          amount: payableAmount,
          currency: "BDT",
          transactionId,
          gateway: "sslcommerz",
          appointmentId: appointment.appointmentId,
          customer: {
            name: customerName,
            email: customerEmail,
            phone: customerPhone,
          },
          distribution: {
            model: "doctor-platform-v1",
            doctorRate,
            platformRate,
            doctorAmount,
            platformAmount,
            calculatedAt: now,
          },
          initiatedAt: now,
        },
        updatedAt: now,
      },
      $push: {
        auditTrail: {
          action: "Payment initiated",
          performedBy: "Patient",
          from: appointment.status,
          to: appointment.status,
          at: now,
        },
      },
    }) as any,
  );

  return { url: gateway.GatewayPageURL };
}

async function querySslcommerz(valId: string, env: Env) {
  const base =
    env.SSL_MODE === "production"
      ? "https://securepay.sslcommerz.com"
      : "https://sandbox.sslcommerz.com";
  const params = new URLSearchParams({
    val_id: valId,
    store_id: env.STORE_ID || "",
    store_passwd: env.STORE_PASSWD || "",
    format: "json",
  });
  const response = await fetch(
    `${base}/validator/api/validationserverAPI.php?${params.toString()}`,
    { cache: "no-store" },
  );
  if (!response.ok) {
    throw new HttpError(
      500,
      `SSLCommerz query failed with status ${response.status}`,
    );
  }
  return (await response.json()) as Record<string, unknown>;
}

export async function verifyAndConfirmSslcommerzPayment(
  input: { valId: string; tranId: string; gatewayStatus: string },
  env: Env,
) {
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

  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const appointment = await appointments.findOne({
    "payment.transactionId": tranId,
  });
  if (!appointment) {
    throw new HttpError(404, "Appointment not found");
  }

  const expectedAmount = Number(appointment.payment?.amount);
  const paidAmount = Number(
    validation.amount ?? validation.currency_amount,
  );
  if (
    !Number.isFinite(paidAmount) ||
    Math.abs(paidAmount - expectedAmount) > 0.01
  ) {
    throw new HttpError(400, "Amount mismatch");
  }

  if (appointment.paymentStatus !== "paid") {
    const doctorRate = 0.8;
    const platformRate = 0.2;
    const doctorAmount = Number((expectedAmount * doctorRate).toFixed(2));
    const platformAmount = Number((expectedAmount * platformRate).toFixed(2));
    const now = new Date();
    const updatePayload: Document = {
      $set: {
        paymentStatus: "paid",
        status: "Approved",
        "payment.status": "completed",
        "payment.completedAt": now,
        "payment.valId": valId,
        "payment.gatewayStatus": gatewayStatus,
        "payment.distribution": {
          model: "doctor-platform-v1",
          doctorRate,
          platformRate,
          doctorAmount,
          platformAmount,
          calculatedAt: now,
        },
        updatedAt: now,
      },
      $push: {
        auditTrail: {
          action: "Payment confirmed via IPN",
          performedBy: "System",
          from: appointment.status,
          to: "Approved",
          at: now,
        },
      },
    };

    if (appointment.consultationType === "video") {
      const callId =
        appointment.videoSession?.callId ||
        `consultation_${appointment._id.toString()}`;
      const meetingLink = buildConsultationLink(
        appointment._id.toString(),
        env.NEXT_PUBLIC_APP_URL,
      );
      const { joinFrom, joinUntil } = getJoinWindow(
        appointment.appointmentDate,
      );
      updatePayload.$set.videoSession = {
        provider: "stream",
        ...(appointment.videoSession || {}),
        callId,
        meetingLink,
        joinFrom,
        joinUntil,
        patientUserId: appointment.patient.toString(),
        doctorUserId: appointment.doctor.toString(),
        createdAt: now,
      };
    }

    await appointments.findOneAndUpdate(
      {
        "payment.transactionId": tranId,
        paymentStatus: { $ne: "paid" },
      },
      updatePayload,
      { returnDocument: "after" },
    );
  }
  return getPaymentTransactionDetails(tranId);
}

export function escapeHtml(value: unknown) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
