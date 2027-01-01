import { Router } from "express";
import { ZodError } from "zod";
import { HttpError } from "../../middleware/error-handler.js";
import { escapeHtml, getPaymentTransactionDetails, initializePayment, verifyAndConfirmSslcommerzPayment, } from "./payment.service.js";
import { initializePaymentSchema } from "./payment.validation.js";
function sendError(res, error) {
    if (error instanceof ZodError) {
        res.status(400).json({
            error: "Validation failed",
            details: error.issues,
        });
        return;
    }
    if (error instanceof HttpError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    throw error;
}
export function createPaymentRouter(auth, env) {
    const router = Router();
    router.post("/init", auth.requireAuth, async (req, res) => {
        try {
            const parsed = initializePaymentSchema.parse(req.body);
            const result = await initializePayment(req.user, parsed.appointmentId, env);
            res.status(200).json(result);
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch (thrown) {
                console.error("POST /api/payment/init failed:", thrown);
                res.status(500).json({
                    error: "Payment initiation failed",
                    message: thrown instanceof Error ? thrown.message : "Unknown error",
                });
            }
        }
    });
    router.post("/ipn", async (req, res) => {
        try {
            const valId = String(req.body?.val_id || "");
            const tranId = String(req.body?.tran_id || "");
            const status = String(req.body?.status || "");
            await verifyAndConfirmSslcommerzPayment({ valId, tranId, gatewayStatus: status }, env);
            res.status(200).json({ ok: true });
        }
        catch (error) {
            if (error instanceof HttpError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            console.error("IPN payment verification failed:", error);
            res.status(500).json({ error: "IPN validation error" });
        }
    });
    router.get("/transaction/:tranId", auth.requireAuth, async (req, res) => {
        try {
            const transaction = await getPaymentTransactionDetails(String(req.params.tranId));
            if (!transaction) {
                res.status(404).json({ error: "Transaction not found" });
                return;
            }
            const userId = req.user.id;
            const doctorId = req.user.doctorId;
            const isPatientOwner = transaction.patient?.id?.toString() === userId;
            const isDoctorOwner = transaction.doctor?.id?.toString() === userId ||
                (doctorId &&
                    transaction.doctor?.id?.toString() === doctorId.toString());
            if (!isPatientOwner &&
                !isDoctorOwner &&
                req.user.role !== "admin") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }
            res.status(200).json(transaction);
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ error: "Failed to fetch transaction" });
            }
        }
    });
    router.get("/invoice/:tranId", auth.requireAuth, async (req, res) => {
        try {
            const tranId = String(req.params.tranId);
            const transaction = await getPaymentTransactionDetails(tranId);
            if (!transaction) {
                res.status(404).json({ error: "Transaction not found" });
                return;
            }
            const userId = req.user.id;
            const doctorId = req.user.doctorId;
            const isPatientOwner = transaction.patient?.id?.toString() === userId;
            const isDoctorOwner = transaction.doctor?.id?.toString() === userId ||
                (doctorId &&
                    transaction.doctor?.id?.toString() === doctorId.toString());
            if (!isPatientOwner &&
                !isDoctorOwner &&
                req.user.role !== "admin") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }
            const amount = Number(transaction?.payment?.amount || 0).toFixed(2);
            const currency = transaction?.payment?.currency || "BDT";
            const paidAtRaw = transaction?.payment?.completedAt ||
                transaction?.payment?.initiatedAt ||
                transaction?.updatedAt ||
                new Date().toISOString();
            const paidAt = new Date(paidAtRaw).toLocaleString();
            const shouldDownload = req.query.download === "1";
            const shouldPrint = req.query.print === "1";
            const safeTranId = escapeHtml(tranId);
            const safePaidAt = escapeHtml(paidAt);
            const safeStatus = escapeHtml(transaction.paymentStatus || "N/A");
            const safeAppointmentId = escapeHtml(transaction.appointmentId ||
                transaction.payment?.appointmentId ||
                "N/A");
            const safeDoctorName = escapeHtml(transaction.doctor?.name || "N/A");
            const safeSpecialization = escapeHtml(transaction.doctor?.specialization || "N/A");
            const safePatientName = escapeHtml(transaction.patient?.fullName || "N/A");
            const safePatientEmail = escapeHtml(transaction.patient?.email || "N/A");
            const safeGateway = escapeHtml(transaction.payment?.gateway || "sslcommerz");
            const safeCurrency = escapeHtml(currency);
            const safeAmount = escapeHtml(amount);
            const html = `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Invoice ${safeTranId}</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 24px; color: #0f172a; }
      .container { max-width: 820px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; }
      .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
      .muted { color: #475569; }
      table { width: 100%; border-collapse: collapse; margin-top: 16px; }
      td, th { border: 1px solid #e2e8f0; padding: 10px; text-align: left; }
      th { background: #f8fafc; }
      .total { margin-top: 16px; text-align: right; font-size: 18px; font-weight: 700; }
      @media print { .no-print { display: none; } body { margin: 0; } .container { border: none; } }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="head">
        <div>
          <h1>Shifa Invoice</h1>
          <p class="muted">Transaction ID: ${safeTranId}</p>
          <p class="muted">Date: ${safePaidAt}</p>
        </div>
        <div><strong>Status:</strong> ${safeStatus}</div>
      </div>
      <table>
        <tr><th>Field</th><th>Value</th></tr>
        <tr><td>Appointment ID</td><td>${safeAppointmentId}</td></tr>
        <tr><td>Doctor</td><td>${safeDoctorName}</td></tr>
        <tr><td>Specialization</td><td>${safeSpecialization}</td></tr>
        <tr><td>Patient</td><td>${safePatientName}</td></tr>
        <tr><td>Patient Email</td><td>${safePatientEmail}</td></tr>
        <tr><td>Gateway</td><td>${safeGateway}</td></tr>
      </table>
      <div class="total">Total Paid: ${safeCurrency} ${safeAmount}</div>
      <p class="muted" style="margin-top: 24px;">This invoice is system generated by Shifa Telemedicine.</p>
      ${shouldPrint ? "<script>window.print();</script>" : ""}
    </div>
  </body>
</html>`;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            if (shouldDownload) {
                res.setHeader("Content-Disposition", `attachment; filename="invoice-${safeTranId}.html"`);
            }
            res.status(200).send(html);
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ error: "Failed to generate invoice" });
            }
        }
    });
    return router;
}
//# sourceMappingURL=payment.routes.js.map