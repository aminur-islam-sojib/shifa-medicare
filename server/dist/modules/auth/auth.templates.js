export function verifyEmailTemplate(otp) {
    const year = new Date().getFullYear();
    return `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><title>Verify Your Email - Shifa</title></head>
    <body style="margin:0;padding:0;background:#F0F7F6;font-family:Inter,Arial,sans-serif;">
      <div style="max-width:600px;margin:40px auto;background:#fff;border-radius:16px;padding:36px;text-align:center;">
        <h1 style="color:#1F6F68;margin:0 0 8px;">Shifa</h1>
        <h2 style="color:#1A2D2C;">Confirm Your Email Address</h2>
        <p style="color:#6B8381;">Use the verification code below to complete your registration:</p>
        <div style="margin:24px 0;padding:20px;background:#F0F7F6;border:2px dashed #9FD6B2;border-radius:12px;">
          <span style="font-size:36px;font-weight:800;letter-spacing:8px;color:#1F6F68;font-family:monospace;">${otp}</span>
        </div>
        <p style="color:#6B8381;font-size:13px;">This code will expire in 5 minutes.</p>
        <p style="color:#94a3b8;font-size:10px;margin-top:24px;">&copy; ${year} SHIFA Telemedicine</p>
      </div>
    </body>
    </html>
  `;
}
export function resetPasswordTemplate(resetUrl) {
    const year = new Date().getFullYear();
    return `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><title>Reset Your Password - Shifa</title></head>
    <body style="margin:0;padding:0;background:#F0F7F6;font-family:Inter,Arial,sans-serif;">
      <div style="max-width:600px;margin:40px auto;background:#fff;border-radius:16px;padding:36px;">
        <h1 style="color:#1F6F68;margin:0 0 8px;text-align:center;">Shifa</h1>
        <h2 style="color:#1A2D2C;">Password Reset Request</h2>
        <p style="color:#6B8381;">Click the button below to reset your password (valid for 15 minutes):</p>
        <p style="text-align:center;margin:28px 0;">
          <a href="${resetUrl}" style="display:inline-block;padding:14px 36px;background:#1F6F68;color:#F4F9F8;text-decoration:none;border-radius:10px;font-weight:700;">Reset Password</a>
        </p>
        <p style="color:#6B8381;font-size:12px;word-break:break-all;">${resetUrl}</p>
        <p style="color:#94a3b8;font-size:10px;margin-top:24px;text-align:center;">&copy; ${year} SHIFA Telemedicine</p>
      </div>
    </body>
    </html>
  `;
}
//# sourceMappingURL=auth.templates.js.map