import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { getPg } from "../../db/postgres.js";
import { doctors, emailVerifications, users } from "../../db/schema/index.js";
import { sendEmail as defaultSendEmail, } from "../../lib/email.js";
import { resetPasswordTemplate, verifyEmailTemplate, } from "./auth.templates.js";
const MAX_ATTEMPTS = 5;
const LOCK_TIME = 15 * 60 * 1000;
const registerSchema = z.object({
    fullName: z.string().trim().min(2),
    email: z.string().trim().email(),
    password: z.string().min(6),
    role: z.enum(["patient", "doctor"]).default("patient"),
});
const loginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
});
const forgotPasswordSchema = z.object({
    email: z.string().trim().email(),
});
const resetPasswordSchema = z.object({
    token: z.string().min(1),
    newPassword: z.string().min(6),
});
const verifySchema = z.object({
    email: z.string().trim().email(),
    otp: z
        .string()
        .trim()
        .regex(/^\d{6}$/, "OTP must be exactly 6 digits"),
});
async function findDoctorIdForUser(user) {
    if (user.role !== "doctor")
        return null;
    const db = getPg();
    const [doctor] = await db
        .select({ id: doctors.id })
        .from(doctors)
        .where(eq(doctors.userId, user.id))
        .limit(1);
    return doctor?.id ?? null;
}
async function serializeSafeAuthUser(user) {
    const doctorId = await findDoctorIdForUser(user);
    return {
        id: user.id,
        email: user.email,
        fullName: user.fullName || null,
        role: user.role || "patient",
        profileCompleted: Boolean(user.profileCompleted),
        doctorId,
        profileImage: user.profileImage || null,
        provider: user.provider || "credentials",
    };
}
function isUniqueViolation(error) {
    if (!error || typeof error !== "object")
        return false;
    const e = error;
    return e.code === "23505" || e.cause?.code === "23505";
}
export async function loginWithCredentials(body) {
    let email;
    let password;
    try {
        const parsed = loginSchema.parse(body);
        email = parsed.email.toLowerCase();
        password = parsed.password;
    }
    catch {
        return { status: 400, body: { message: "Invalid credentials" } };
    }
    const db = getPg();
    const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
    if (!user || !user.passwordHash) {
        return { status: 401, body: { message: "Invalid credentials" } };
    }
    if (user.lockUntil && user.lockUntil > new Date()) {
        return {
            status: 403,
            body: { message: "Account temporarily locked. Try later." },
        };
    }
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
        const attempts = (user.loginAttempts || 0) + 1;
        const lockUntil = attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCK_TIME) : null;
        await db
            .update(users)
            .set({
            loginAttempts: attempts,
            lockUntil,
            updatedAt: new Date(),
        })
            .where(eq(users.id, user.id));
        return { status: 401, body: { message: "Invalid credentials" } };
    }
    await db
        .update(users)
        .set({ loginAttempts: 0, lockUntil: null, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    return { status: 200, body: { message: "Login successful" } };
}
export async function registerUser(body, sendEmailFn = defaultSendEmail) {
    try {
        const parsed = registerSchema.parse(body);
        const email = parsed.email.toLowerCase();
        const db = getPg();
        const [existingUser] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
        if (existingUser) {
            return {
                status: 400,
                body: { message: "User already exists with this email" },
            };
        }
        const hashedPassword = await bcrypt.hash(parsed.password, 12);
        const otp = crypto.randomInt(100000, 1_000_000).toString();
        const otpHash = await bcrypt.hash(otp, 10);
        const now = new Date();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
        await db.transaction(async (tx) => {
            const [created] = await tx
                .insert(users)
                .values({
                fullName: parsed.fullName,
                email,
                passwordHash: hashedPassword,
                isVerified: false,
                role: parsed.role,
                provider: "credentials",
                status: "active",
                profileCompleted: false,
                createdAt: now,
                updatedAt: now,
            })
                .returning({ id: users.id });
            await tx
                .delete(emailVerifications)
                .where(eq(emailVerifications.userId, created.id));
            await tx.insert(emailVerifications).values({
                userId: created.id,
                otpHash,
                expiresAt,
                attempts: 0,
                createdAt: now,
            });
        });
        await sendEmailFn({
            to: email,
            subject: "Verify your email",
            html: verifyEmailTemplate(otp),
        });
        return {
            status: 201,
            body: {
                message: "User registered successfully. Verification required.",
                requiresVerification: true,
            },
        };
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            return { status: 400, body: { message: "Invalid input data" } };
        }
        if (isUniqueViolation(error)) {
            return {
                status: 400,
                body: { message: "User already exists with this email" },
            };
        }
        console.error("Register Error:", error);
        return { status: 500, body: { message: "Something went wrong" } };
    }
}
export async function forgotPassword(body, sendEmailFn = defaultSendEmail) {
    try {
        const { email: rawEmail } = forgotPasswordSchema.parse(body);
        const email = rawEmail.toLowerCase();
        const db = getPg();
        const [user] = await db
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
        if (!user) {
            return {
                status: 200,
                body: { message: "If email exists, reset link sent." },
            };
        }
        const resetToken = crypto.randomBytes(32).toString("hex");
        const hashedToken = crypto
            .createHash("sha256")
            .update(resetToken)
            .digest("hex");
        const expiry = new Date(Date.now() + 15 * 60 * 1000);
        await db
            .update(users)
            .set({
            resetPasswordTokenHash: hashedToken,
            resetPasswordExpiresAt: expiry,
            updatedAt: new Date(),
        })
            .where(eq(users.id, user.id));
        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
        const resetUrl = `${appUrl}/reset-password?token=${resetToken}`;
        await sendEmailFn({
            to: user.email,
            subject: "Reset Your Password",
            html: resetPasswordTemplate(resetUrl),
        });
        return {
            status: 200,
            body: { message: "If email exists, reset link sent." },
        };
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            return { status: 400, body: { message: "Valid email is required." } };
        }
        console.error("Forget password error:", error);
        return { status: 500, body: { message: "Something went wrong." } };
    }
}
export async function resetPassword(body) {
    try {
        const { token, newPassword } = resetPasswordSchema.parse(body);
        const db = getPg();
        const hashedToken = crypto.createHash("sha256").update(token).digest("hex");
        const [user] = await db
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.resetPasswordTokenHash, hashedToken), gt(users.resetPasswordExpiresAt, new Date())))
            .limit(1);
        if (!user) {
            return {
                status: 400,
                body: { message: "Invalid or expired token." },
            };
        }
        const hashedPassword = await bcrypt.hash(newPassword, 12);
        await db
            .update(users)
            .set({
            passwordHash: hashedPassword,
            resetPasswordTokenHash: null,
            resetPasswordExpiresAt: null,
            loginAttempts: 0,
            lockUntil: null,
            updatedAt: new Date(),
        })
            .where(eq(users.id, user.id));
        return {
            status: 200,
            body: { message: "Password successfully reset." },
        };
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            return {
                status: 400,
                body: {
                    message: "Token and a password of at least 6 characters are required.",
                },
            };
        }
        console.error("Reset password error:", error);
        return { status: 500, body: { message: "Something went wrong." } };
    }
}
export async function verifyEmail(body) {
    try {
        const parsed = verifySchema.parse(body);
        const email = parsed.email.toLowerCase();
        const db = getPg();
        const [user] = await db
            .select({ id: users.id, isVerified: users.isVerified })
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
        if (!user) {
            return { status: 404, body: { message: "User not found" } };
        }
        if (user.isVerified) {
            return { status: 400, body: { message: "Email already verified" } };
        }
        const [verification] = await db
            .select()
            .from(emailVerifications)
            .where(eq(emailVerifications.userId, user.id))
            .orderBy(desc(emailVerifications.createdAt), desc(emailVerifications.id))
            .limit(1);
        if (!verification) {
            return { status: 400, body: { message: "OTP not found or expired" } };
        }
        if (new Date() > verification.expiresAt) {
            await db
                .delete(emailVerifications)
                .where(eq(emailVerifications.id, verification.id));
            return { status: 400, body: { message: "OTP expired" } };
        }
        if (verification.attempts >= 5) {
            return { status: 429, body: { message: "Too many attempts" } };
        }
        const isMatch = await bcrypt.compare(parsed.otp, verification.otpHash);
        if (!isMatch) {
            await db
                .update(emailVerifications)
                .set({ attempts: sql `${emailVerifications.attempts} + 1` })
                .where(eq(emailVerifications.id, verification.id));
            return { status: 400, body: { message: "Invalid OTP" } };
        }
        await db.transaction(async (tx) => {
            await tx
                .update(users)
                .set({ isVerified: true, updatedAt: new Date() })
                .where(eq(users.id, user.id));
            await tx
                .delete(emailVerifications)
                .where(eq(emailVerifications.userId, user.id));
        });
        return {
            status: 200,
            body: { message: "Email verified successfully", verified: true },
        };
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            return { status: 400, body: { message: "Invalid input data" } };
        }
        console.error("Verify email error:", error);
        return { status: 500, body: { message: "Something went wrong" } };
    }
}
export async function internalCredentialsLogin(body) {
    let email;
    let password;
    try {
        const parsed = loginSchema.parse(body);
        email = parsed.email.toLowerCase();
        password = parsed.password;
    }
    catch {
        return { status: 400, body: { code: "INVALID_CREDENTIALS" } };
    }
    const db = getPg();
    const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
    if (!user || !user.passwordHash) {
        return { status: 401, body: { code: "INVALID_CREDENTIALS" } };
    }
    if (user.lockUntil && user.lockUntil > new Date()) {
        return { status: 403, body: { code: "ACCOUNT_LOCKED" } };
    }
    if (user.isVerified === false) {
        return { status: 403, body: { code: "EMAIL_NOT_VERIFIED" } };
    }
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
        const attempts = (user.loginAttempts || 0) + 1;
        const lockUntil = attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCK_TIME) : null;
        await db
            .update(users)
            .set({
            loginAttempts: attempts,
            lockUntil,
            updatedAt: new Date(),
        })
            .where(eq(users.id, user.id));
        return { status: 401, body: { code: "INVALID_CREDENTIALS" } };
    }
    await db
        .update(users)
        .set({ loginAttempts: 0, lockUntil: null, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    return { status: 200, body: { user: await serializeSafeAuthUser(user) } };
}
export async function internalFindUserByEmail(body) {
    const schema = z.object({ email: z.string().trim().email() });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        return { status: 400, body: { error: "Invalid email" } };
    }
    const db = getPg();
    const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, parsed.data.email.toLowerCase()))
        .limit(1);
    return {
        status: 200,
        body: { user: user ? await serializeSafeAuthUser(user) : null },
    };
}
export async function internalEnsureOAuthUser(body) {
    const schema = z.object({
        fullName: z.string().optional().nullable(),
        email: z.string().trim().email(),
        profileImage: z.string().optional().nullable(),
        provider: z.enum(["credentials", "google"]).default("google"),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        return { status: 400, body: { error: "Invalid OAuth user payload" } };
    }
    const email = parsed.data.email.toLowerCase();
    const db = getPg();
    const [existing] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
    if (existing) {
        if (existing.provider !== parsed.data.provider) {
            return {
                status: 409,
                body: {
                    error: "This email is already registered using email/password login.",
                },
            };
        }
        return {
            status: 200,
            body: { user: await serializeSafeAuthUser(existing) },
        };
    }
    const now = new Date();
    const [created] = await db
        .insert(users)
        .values({
        fullName: parsed.data.fullName || null,
        email,
        passwordHash: null,
        isVerified: true,
        role: "patient",
        provider: parsed.data.provider,
        profileImage: parsed.data.profileImage || null,
        status: "active",
        profileCompleted: false,
        createdAt: now,
        updatedAt: now,
    })
        .returning();
    return {
        status: 201,
        body: { user: created ? await serializeSafeAuthUser(created) : null },
    };
}
//# sourceMappingURL=auth.service.js.map