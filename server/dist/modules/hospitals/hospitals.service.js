import { HttpError } from "../../middleware/error-handler.js";
const cache = new Map();
function buildOverpassQuery(lat, lng, radius) {
    return `
[out:json][timeout:25];
(
  node["amenity"="hospital"](around:${radius},${lat},${lng});
  way["amenity"="hospital"](around:${radius},${lat},${lng});
  relation["amenity"="hospital"](around:${radius},${lat},${lng});
);
out center tags;
`;
}
function normalizeHospital(el) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lng))
        return null;
    if (lat < 20 || lat > 27 || lng < 88 || lng > 93) {
        return null;
    }
    return {
        id: `${el.type}-${el.id}`,
        name: (el.tags?.name || "").trim() || "Unnamed Hospital",
        lat: Number(lat),
        lng: Number(lng),
        tags: el.tags || {},
    };
}
function dedupeHospitals(hospitals) {
    const seen = new Set();
    const output = [];
    for (const item of hospitals) {
        const key = `${item.name.toLowerCase()}:${item.lat.toFixed(5)}:${item.lng.toFixed(5)}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        output.push(item);
    }
    return output;
}
async function fetchOverpassOnce(overpassUrl, query, timeoutMs) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(overpassUrl, {
            method: "POST",
            headers: { "Content-Type": "text/plain" },
            body: query,
            signal: controller.signal,
        });
        if (!res.ok) {
            throw new Error(`Overpass request failed: ${res.status}`);
        }
        return (await res.json());
    }
    finally {
        clearTimeout(timeoutId);
    }
}
export async function getNearbyHospitals(params, env) {
    const defaultRadius = env.HOSPITALS_DEFAULT_RADIUS_M;
    const maxRadius = env.HOSPITALS_MAX_RADIUS_M;
    const cacheTtlMs = env.HOSPITALS_CACHE_TTL_S * 1000;
    const timeoutMs = env.HOSPITALS_REQUEST_TIMEOUT_MS;
    const overpassUrl = env.OVERPASS_URL?.trim() || "https://overpass-api.de/api/interpreter";
    const rawRadius = Number.isFinite(params.radius) ? Number(params.radius) : defaultRadius;
    const effectiveRadius = Math.min(Math.max(rawRadius, 500), maxRadius);
    const key = `hospitals:${params.lat.toFixed(3)}:${params.lng.toFixed(3)}:${effectiveRadius}`;
    const now = Date.now();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now) {
        return {
            hospitals: cached.data,
            meta: {
                source: "overpass",
                cacheHit: true,
                stale: false,
                fetchedAt: new Date(cached.fetchedAt).toISOString(),
                radius: effectiveRadius,
                count: cached.data.length,
            },
        };
    }
    const query = buildOverpassQuery(params.lat, params.lng, effectiveRadius);
    try {
        let payload;
        try {
            payload = await fetchOverpassOnce(overpassUrl, query, timeoutMs);
        }
        catch {
            await new Promise((resolve) => setTimeout(resolve, 250));
            payload = await fetchOverpassOnce(overpassUrl, query, timeoutMs);
        }
        const deduped = dedupeHospitals((payload.elements || [])
            .map(normalizeHospital)
            .filter((item) => Boolean(item)));
        cache.set(key, {
            data: deduped,
            fetchedAt: now,
            expiresAt: now + cacheTtlMs,
        });
        return {
            hospitals: deduped,
            meta: {
                source: "overpass",
                cacheHit: false,
                stale: false,
                fetchedAt: new Date(now).toISOString(),
                radius: effectiveRadius,
                count: deduped.length,
            },
        };
    }
    catch {
        if (cached) {
            return {
                hospitals: cached.data,
                meta: {
                    source: "overpass",
                    cacheHit: true,
                    stale: true,
                    fetchedAt: new Date(cached.fetchedAt).toISOString(),
                    radius: effectiveRadius,
                    count: cached.data.length,
                },
            };
        }
        throw new HttpError(503, "Hospital lookup service is currently unavailable.");
    }
    finally {
        if (Math.random() < 0.01) {
            for (const [cacheKey, value] of cache.entries()) {
                if (value.expiresAt <= Date.now()) {
                    cache.delete(cacheKey);
                }
            }
        }
    }
}
//# sourceMappingURL=hospitals.service.js.map