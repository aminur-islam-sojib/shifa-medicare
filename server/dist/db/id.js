import { eq } from "drizzle-orm";
import { getPg } from "./postgres.js";
import { users } from "./schema/index.js";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONGO_ID_RE = /^[0-9a-f]{24}$/i;
export function isUuid(value) {
    return UUID_RE.test(value);
}
export function isMongoObjectId(value) {
    return MONGO_ID_RE.test(value);
}
/**
 * Resolves a session user's PostgreSQL UUID during the mixed Mongo/Postgres
 * cutover (before auth is fully migrated to Postgres). Returns null if no
 * matching Postgres user row exists yet.
 */
export async function resolvePgUserId(user) {
    const rawId = user.id?.trim();
    if (rawId && isUuid(rawId)) {
        return rawId;
    }
    const db = getPg();
    if (rawId && isMongoObjectId(rawId)) {
        const [byMongoId] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.mongoId, rawId))
            .limit(1);
        if (byMongoId) {
            return byMongoId.id;
        }
    }
    const normalizedEmail = user.email?.trim().toLowerCase();
    if (normalizedEmail) {
        const [byEmail] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, normalizedEmail))
            .limit(1);
        if (byEmail) {
            return byEmail.id;
        }
    }
    return null;
}
//# sourceMappingURL=id.js.map