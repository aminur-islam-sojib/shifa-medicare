import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { serverApiFetch, ServerApiError } from "@/infrastructure/lib/server-api";

type InternalAuthUser = {
  id: string;
  email: string;
  fullName: string | null;
  role: "patient" | "doctor" | "admin" | "ambulance_provider";
  profileCompleted: boolean;
  doctorId: string | null;
  profileImage: string | null;
};

function getInternalHeaders(): Record<string, string> {
  const secret = process.env.INTERNAL_API_SECRET || process.env.NEXTAUTH_SECRET || "";
  return { "x-internal-secret": secret };
}

export const providers = [
  CredentialsProvider({
    name: "Credentials",
    credentials: {
      email: { type: "email" },
      password: { type: "password" },
    },

    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) {
        throw new Error(JSON.stringify({ code: "INVALID_CREDENTIALS" }));
      }

      try {
        const res = await serverApiFetch<{ user: InternalAuthUser }>(
          "/api/auth/internal/credentials",
          {
            method: "POST",
            forwardCookies: false,
            headers: getInternalHeaders(),
            body: JSON.stringify({
              email: credentials.email,
              password: credentials.password,
            }),
          },
        );

        const user = res.user;
        return {
          id: user.id,
          email: user.email,
          name: user.fullName || undefined,
          role: user.role,
          profileCompleted: user.profileCompleted,
          doctorId: user.doctorId,
          image: user.profileImage || undefined,
        };
      } catch (error) {
        if (error instanceof ServerApiError && error.data && typeof error.data === "object") {
          const code = (error.data as { code?: string }).code || "INVALID_CREDENTIALS";
          throw new Error(JSON.stringify({ code }));
        }
        throw new Error(JSON.stringify({ code: "INVALID_CREDENTIALS" }));
      }
    },
  }),

  GoogleProvider({
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
  }),
];
