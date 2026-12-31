import { serverApiFetch, ServerApiError } from "@/infrastructure/lib/server-api";

type InternalAuthUser = {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
  profileCompleted: boolean;
  doctorId: string | null;
  profileImage: string | null;
  provider: string;
};

function getInternalHeaders(): Record<string, string> {
  const secret = process.env.INTERNAL_API_SECRET || process.env.NEXTAUTH_SECRET || "";
  return { "x-internal-secret": secret };
}

async function fetchUserByEmail(email: string): Promise<InternalAuthUser | null> {
  const res = await serverApiFetch<{ user: InternalAuthUser | null }>(
    "/api/auth/internal/user-by-email",
    {
      method: "POST",
      forwardCookies: false,
      headers: getInternalHeaders(),
      body: JSON.stringify({ email }),
    },
  );
  return res.user;
}

export const callbacks = {
  async jwt({ token, user }: any) {
    if (user) {
      token.id = user.id;
      token.role = user.role;
      token.profileCompleted = user.profileCompleted;
      token.doctorId = user.doctorId || null;
      token.name = user.name || user.fullName || token.name;
      token.picture = user.image || user.profileImage || token.picture;
      return token;
    }

    if (!token.email) return token;

    try {
      const dbUser = await fetchUserByEmail(token.email.toLowerCase());
      if (!dbUser) return token;

      token.id = dbUser.id;
      token.role = dbUser.role;
      token.profileCompleted = dbUser.profileCompleted;
      token.doctorId = dbUser.doctorId || null;
      token.name = dbUser.fullName || token.name;
      token.picture = dbUser.profileImage || token.picture;
    } catch {
      // Keep existing token claims if the API server is momentarily unreachable.
    }

    return token;
  },

  async session({ session, token }: any) {
    if (session.user && token) {
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.profileCompleted = token.profileCompleted;
      session.user.doctorId = token.doctorId;
      session.user.name = token.name || session.user.name;
      session.user.image = token.picture || session.user.image;
    }

    return session;
  },

  async signIn({ account, user }: any) {
    if (account?.provider !== "google") return true;
    if (!user.email) return false;

    try {
      await serverApiFetch("/api/auth/internal/oauth-user", {
        method: "POST",
        forwardCookies: false,
        headers: getInternalHeaders(),
        body: JSON.stringify({
          fullName: user.name,
          email: user.email.toLowerCase(),
          profileImage: user.image,
          provider: "google",
        }),
      });
      return true;
    } catch (error) {
      if (error instanceof ServerApiError && error.status === 409) {
        throw new Error(error.message);
      }
      throw error;
    }
  },
};
