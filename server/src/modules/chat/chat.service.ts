import { and, desc, eq, ilike } from "drizzle-orm";
import type { Env } from "../../config/env.js";
import { getPg } from "../../db/postgres.js";
import { doctors } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";

const SUPPORTED_SPECIALIZATIONS = [
  "cardiology",
  "dermatology",
  "neurology",
  "orthopedics",
  "gastroenterology",
  "psychiatry",
] as const;

const SPECIALIZATION_ALIASES: Record<
  string,
  (typeof SUPPORTED_SPECIALIZATIONS)[number]
> = {
  cardiologist: "cardiology",
  cardiac: "cardiology",
  skin: "dermatology",
  neurologist: "neurology",
  orthopedic: "orthopedics",
  orthopaedics: "orthopedics",
  orthopaedic: "orthopedics",
  gastro: "gastroenterology",
  gastroenterologist: "gastroenterology",
  psychiatrist: "psychiatry",
  mentalhealth: "psychiatry",
};

function normalizeToken(value: string) {
  return value.toLowerCase().replace(/[^a-z]/g, "");
}

function toCanonicalSpecialization(value: string | null | undefined) {
  if (!value) return null;
  const cleaned = value.toLowerCase().trim();
  if ((SUPPORTED_SPECIALIZATIONS as readonly string[]).includes(cleaned)) {
    return cleaned;
  }
  const token = normalizeToken(cleaned);
  return SPECIALIZATION_ALIASES[token] ?? null;
}

function extractJsonObject(rawText: string) {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

async function analyzeSymptoms(message: string, env: Env) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new HttpError(500, "GEMINI_API_KEY is not configured");
  }

  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  const prompt = `
You are a medical triage assistant.

Your job is to determine which medical specialist the patient should see.

Return ONLY JSON.

Example format:
{
 "specialization": "cardiology",
 "urgency": "low",
 "reason": "brief explanation"
}

Available specializations:
cardiology
dermatology
neurology
orthopedics
gastroenterology
psychiatry

Rules:
- specialization must be one of the available specializations.
- urgency must be one of: low, medium, high.
- reason should be short and plain text.

Patient symptoms:
${message}
`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      }),
    },
  );

  if (!response.ok) {
    throw new HttpError(
      502,
      `Gemini API request failed with status ${response.status}`,
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText =
    payload.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(extractJsonObject(rawText)) as {
    specialization?: string;
    urgency?: string;
    reason?: string;
  };

  const urgency: "low" | "medium" | "high" =
    parsed?.urgency === "high" || parsed?.urgency === "medium"
      ? parsed.urgency
      : "low";

  return {
    specialization: toCanonicalSpecialization(parsed?.specialization),
    urgency,
    reason:
      typeof parsed?.reason === "string" ? parsed.reason.trim() : undefined,
  };
}

async function findDoctorsBySpecialization(specialization: string) {
  const db = getPg();
  const normalized = specialization.trim();

  const rows = await db
    .select({
      id: doctors.id,
      fullName: doctors.fullName,
      specialization: doctors.specialization,
      consultationFee: doctors.consultationFee,
      experienceYears: doctors.experienceYears,
      rating: doctors.rating,
      profileImage: doctors.profileImage,
    })
    .from(doctors)
    .where(
      and(
        ilike(doctors.specialization, normalized),
        eq(doctors.approvalStatus, "approved"),
        eq(doctors.status, "active"),
      ),
    )
    .orderBy(
      desc(doctors.rating),
      desc(doctors.experienceYears),
      desc(doctors.createdAt),
    )
    .limit(5);

  return rows.map((doctor) => ({
    id: doctor.id,
    fullName: doctor.fullName,
    specialization: doctor.specialization,
    consultationFee: Number(doctor.consultationFee),
    experienceYears: doctor.experienceYears,
    rating: doctor.rating !== null ? Number(doctor.rating) : 0,
    profileImage: doctor.profileImage,
  }));
}

export async function handleChat(message: string, env: Env) {
  const aiResult = await analyzeSymptoms(message, env);
  const specialization = aiResult.specialization;

  if (!specialization) {
    return {
      success: true,
      specialization: null,
      doctors: [],
      urgency: aiResult.urgency,
      reason: aiResult.reason,
      message:
        "I could not confidently map these symptoms to a supported specialist. Please provide more details.",
    };
  }

  const matchedDoctors = await findDoctorsBySpecialization(specialization);

  return {
    success: true,
    specialization,
    doctors: matchedDoctors,
    urgency: aiResult.urgency,
    reason: aiResult.reason,
    count: matchedDoctors.length,
    message:
      matchedDoctors.length > 0
        ? `Based on your symptoms, ${specialization} is the best match.`
        : `No ${specialization} doctors are currently available. Please try again later.`,
  };
}
