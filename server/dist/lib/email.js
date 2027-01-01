import nodemailer from "nodemailer";
let transporter = null;
function getTransporter() {
    if (!transporter) {
        transporter = nodemailer.createTransport({
            host: "smtp.gmail.com",
            port: 587,
            secure: false,
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS,
            },
        });
    }
    return transporter;
}
export async function sendEmail({ to, subject, html }) {
    const mailer = getTransporter();
    try {
        return await mailer.sendMail({
            from: `"Shifa" <${process.env.EMAIL_USER}>`,
            to,
            subject,
            html,
        });
    }
    catch (error) {
        console.error("Email error:", error);
        throw new Error("Email sending failed");
    }
}
//# sourceMappingURL=email.js.map