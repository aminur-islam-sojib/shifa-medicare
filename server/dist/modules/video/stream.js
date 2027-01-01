import { StreamClient } from "@stream-io/node-sdk";
let streamClient = null;
export function getStreamApiKey(env) {
    if (!env.STREAM_API_KEY) {
        throw new Error("Missing required env var: STREAM_API_KEY");
    }
    return env.STREAM_API_KEY;
}
export function getStreamWebhookSecret(env) {
    if (!env.STREAM_WEBHOOK_SECRET) {
        throw new Error("Missing required env var: STREAM_WEBHOOK_SECRET");
    }
    return env.STREAM_WEBHOOK_SECRET;
}
export function getStreamServerClient(env) {
    if (!streamClient) {
        if (!env.STREAM_API_KEY || !env.STREAM_SECRET) {
            throw new Error("Stream API credentials are not configured");
        }
        streamClient = new StreamClient(env.STREAM_API_KEY, env.STREAM_SECRET);
    }
    return streamClient;
}
export function generateVideoToken(env, userId, ttlSeconds = 60 * 60) {
    const client = getStreamServerClient(env);
    const now = Math.floor(Date.now() / 1000);
    const skew = env.NODE_ENV === "production" ? 90 : 15 * 60;
    const ttl = Math.max(Math.floor(ttlSeconds), 5 * 60);
    if (typeof client.generatePermanentUserToken === "function" && env.NODE_ENV !== "production") {
        return client.generatePermanentUserToken({
            user_id: userId,
            iat: now - skew,
        });
    }
    if (typeof client.generateUserToken === "function") {
        return client.generateUserToken({
            user_id: userId,
            iat: now - skew,
            exp: now + ttl,
        });
    }
    if (typeof client.createToken === "function") {
        return client.createToken(userId, now + ttl, now - skew);
    }
    throw new Error("Stream client does not support token generation");
}
//# sourceMappingURL=stream.js.map