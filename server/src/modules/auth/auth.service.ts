import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { collections, dbConnect } from "../../db/mongo.js";
import {
  sendEmail as defaultSendEmail,
  type SendEmailOptions,
} from "../../lib/email.js";
import {
  resetPasswordTemplate,
  verifyEmailTemplate,
} from "./auth.templates.js";

const MAX_ATTEMPTS = 5;
const LOCK_TIME = 15 * 60 * 1000;

const registerSchema = z.object({
  fullName: z.string().min(2),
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

export type SendEmailFn = (opts: SendEmailOptions) => Promise<unknown>;

export async function loginWithCredentials(body: unknown) {
  let email: string;
  let password: string;

  try {
    const parsed = loginSchema.parse(body);
    email = parsed.email.toLowerCase();
    password = parsed.password;
  } catch {
    return { status: 400, body: { message: "Invalid credentials" } };
  }

  const usersCollection = await dbConnect(collections.USERS);
  const user = await usersCollection.findOne({ email });

  if (!user) {
    return { status: 401, body: { message: "Invalid credentials" } };
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    return {
      status: 403,
      body: { message: "Account temporarily locked. Try later." },
    };
  }

  const isMatch = await bcrypt.compare(password, user.password);

  if (!isMatch) {
    const attempts = (user.loginAttempts || 0) + 1;
    const updateData: Record<string, unknown> = { loginAttempts: attempts };

    if (attempts >= MAX_ATTEMPTS) {
      updateData.lockUntil = new Date(Date.now() + LOCK_TIME);
    }

    await usersCollection.updateOne({ _id: user._id }, { $set: updateData });
    return { status: 401, body: { message: "Invalid credentials" } };
  }

  await usersCollection.updateOne(
    { _id: user._id },
    { $set: { loginAttempts: 0, lockUntil: null } },
  );

  return { status: 200, body: { message: "Login successful" } };
}

export async function registerUser(
  body: unknown,
  sendEmailFn: SendEmailFn = defaultSendEmail,
) {
  try {
    const parsed = registerSchema.parse(body);
    const email = parsed.email.toLowerCase();

    const usersCollection = await dbConnect(collections.USERS);
    const existingUser = await usersCollection.findOne({ email });

    if (existingUser) {
      return {
        status: 400,
        body: { message: "User already exists with this email" },
      };
    }

    const hashedPassword = await bcrypt.hash(parsed.password, 12);
    const verificationCollection = await dbConnect(
      collections.EMAIL_VERIFICATIONS,
    );
    const now = new Date();

    const userResult = await usersCollection.insertOne({
      fullName: parsed.fullName,
      email,
      password: hashedPassword,
      isVerified: false,
      role: parsed.role,
      provider: "credentials",
      phone: null,
      gender: null,
      age: null,
      address: {
        street: null,
        city: null,
        country: null,
        zipCode: null,
      },
      profileImage: null,
      status: "active",
      profileCompleted: false,
      createdAt: now,
      updatedAt: now,
    });

    const userId = userResult.insertedId;
    const otp = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otp, 10);

    await verificationCollection.deleteMany({ userId });
    await verificationCollection.insertOne({
      userId,
      otpHash,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      attempts: 0,
      createdAt: now,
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
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: 400, body: { message: "Invalid input data" } };
    }

    console.error("Register Error:", error);
    return { status: 500, body: { message: "Something went wrong" } };
  }
}

export async function forgotPassword(
  body: unknown,
  sendEmailFn: SendEmailFn = defaultSendEmail,
) {
  try {
    const { email: rawEmail } = forgotPasswordSchema.parse(body);
    const email = rawEmail.toLowerCase();
    const usersCollection = await dbConnect(collections.USERS);
    const user = await usersCollection.findOne({ email });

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

    await usersCollection.updateOne(
      { email },
      {
        $set: {
          resetPasswordToken: hashedToken,
          resetPasswordExpires: expiry,
        },
      },
    );

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
      /\/+$/,
      "",
    );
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
  } catch (error) {
    console.error("Forget password error:", error);
    return { status: 500, body: { message: "Something went wrong." } };
  }
}

export async function resetPassword(body: unknown) {
  try {
    const { token, newPassword } = resetPasswordSchema.parse(body);
    const usersCollection = await dbConnect(collections.USERS);
    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    const user = await usersCollection.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() },
    });

    if (!user) {
      return {
        status: 400,
        body: { message: "Invalid or expired token." },
      };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await usersCollection.updateOne(
      { _id: user._id },
      {
        $set: { password: hashedPassword },
        $unset: { resetPasswordToken: "", resetPasswordExpires: "" },
      },
    );

    return {
      status: 200,
      body: { message: "Password successfully reset." },
    };
  } catch (error) {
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

export async function verifyEmail(body: unknown) {
  try {
    const parsed = verifySchema.parse(body);
    const email = parsed.email.toLowerCase();

    const usersCollection = await dbConnect(collections.USERS);
    const verificationCollection = await dbConnect(
      collections.EMAIL_VERIFICATIONS,
    );

    const user = await usersCollection.findOne({ email });
    if (!user) {
      return { status: 404, body: { message: "User not found" } };
    }

    if (user.isVerified) {
      return { status: 400, body: { message: "Email already verified" } };
    }

    const verification = await verificationCollection.findOne(
      {
        $or: [{ userId: user._id }, { userId: user._id.toString() }],
      },
      { sort: { createdAt: -1, _id: -1 } },
    );

    if (!verification) {
      return { status: 400, body: { message: "OTP not found or expired" } };
    }

    if (new Date() > verification.expiresAt) {
      await verificationCollection.deleteOne({ _id: verification._id });
      return { status: 400, body: { message: "OTP expired" } };
    }

    if (verification.attempts >= 5) {
      return { status: 429, body: { message: "Too many attempts" } };
    }

    const isMatch = await bcrypt.compare(parsed.otp, verification.otpHash);
    if (!isMatch) {
      await verificationCollection.updateOne(
        { _id: verification._id },
        { $inc: { attempts: 1 } },
      );
      return { status: 400, body: { message: "Invalid OTP" } };
    }

    await usersCollection.updateOne(
      { _id: user._id },
      { $set: { isVerified: true, updatedAt: new Date() } },
    );

    await verificationCollection.deleteMany({
      $or: [{ userId: user._id }, { userId: user._id.toString() }],
    });

    return {
      status: 200,
      body: { message: "Email verified successfully", verified: true },
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { status: 400, body: { message: "Invalid input data" } };
    }

    return { status: 500, body: { message: "Something went wrong" } };
  }
}

function serializeSafeAuthUser(user: Record<string, any>) {
  return {
    id: user._id?.toString?.() ?? String(user._id),
    email: user.email,
    fullName: user.fullName || null,
    role: user.role || "patient",
    profileCompleted: Boolean(user.profileCompleted),
    doctorId: user.doctorId?.toString?.() ?? null,
    profileImage: user.profileImage || null,
    provider: user.provider || "credentials",
  };
}

export async function internalCredentialsLogin(body: unknown) {
  let email: string;
  let password: string;
  try {
    const parsed = loginSchema.parse(body);
    email = parsed.email.toLowerCase();
    password = parsed.password;
  } catch {
    return { status: 400, body: { code: "INVALID_CREDENTIALS" } };
  }

  const usersCollection = await dbConnect(collections.USERS);
  const user = await usersCollection.findOne({ email });
  if (!user || !user.password) {
    return { status: 401, body: { code: "INVALID_CREDENTIALS" } };
  }
  if (user.lockUntil && user.lockUntil > new Date()) {
    return { status: 403, body: { code: "ACCOUNT_LOCKED" } };
  }
  if (user.isVerified === false) {
    return { status: 403, body: { code: "EMAIL_NOT_VERIFIED" } };
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    const attempts = (user.loginAttempts || 0) + 1;
    const updateData: Record<string, unknown> = { loginAttempts: attempts };
    if (attempts >= MAX_ATTEMPTS) {
      updateData.lockUntil = new Date(Date.now() + LOCK_TIME);
    }
    await usersCollection.updateOne({ _id: user._id }, { $set: updateData });
    return { status: 401, body: { code: "INVALID_CREDENTIALS" } };
  }

  await usersCollection.updateOne(
    { _id: user._id },
    { $set: { loginAttempts: 0, lockUntil: null } },
  );

  return { status: 200, body: { user: serializeSafeAuthUser(user) } };
}

export async function internalFindUserByEmail(body: unknown) {
  const schema = z.object({ email: z.string().trim().email() });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, body: { error: "Invalid email" } };
  }
  const usersCollection = await dbConnect(collections.USERS);
  const user = await usersCollection.findOne({
    email: parsed.data.email.toLowerCase(),
  });
  return {
    status: 200,
    body: { user: user ? serializeSafeAuthUser(user) : null },
  };
}

export async function internalEnsureOAuthUser(body: unknown) {
  const schema = z.object({
    fullName: z.string().optional().nullable(),
    email: z.string().trim().email(),
    profileImage: z.string().optional().nullable(),
    provider: z.string().default("google"),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, body: { error: "Invalid OAuth user payload" } };
  }

  const email = parsed.data.email.toLowerCase();
  const usersCollection = await dbConnect(collections.USERS);
  const existing = await usersCollection.findOne({ email });

  if (existing) {
    if (existing.provider !== parsed.data.provider) {
      return {
        status: 409,
        body: {
          error:
            "This email is already registered using email/password login.",
        },
      };
    }
    return { status: 200, body: { user: serializeSafeAuthUser(existing) } };
  }

  const now = new Date();
  const insertResult = await usersCollection.insertOne({
    fullName: parsed.data.fullName || null,
    email,
    password: null,
    isVerified: true,
    role: "patient",
    provider: parsed.data.provider,
    phone: null,
    gender: null,
    age: null,
    address: {
      street: null,
      city: null,
      country: null,
      zipCode: null,
    },
    profileImage: parsed.data.profileImage || null,
    status: "active",
    profileCompleted: false,
    createdAt: now,
    updatedAt: now,
  });

  const created = await usersCollection.findOne({ _id: insertResult.insertedId });
  return {
    status: 201,
    body: { user: created ? serializeSafeAuthUser(created) : null },
  };
}
