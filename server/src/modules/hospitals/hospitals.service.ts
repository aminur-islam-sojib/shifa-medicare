import type { Env } from "../../config/env.js";
import { HttpError } from "../../middleware/error-handler.js";

export type HospitalDTO = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  tags: Record<string, string>;
};

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

type OverpassResponse = {
  elements?: OverpassElement[];
};

type CacheEntry = {
  data: HospitalDTO[];
  fetchedAt: number;
  expiresAt: number;
};

const cache = new Map<string, CacheEntry>();

function buildOverpassQuery(lat: number, lng: number, radius: number) {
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

function normalizeHospital(el: OverpassElement): HospitalDTO | null {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if ((lat as number) < 20 || (lat as number) > 27 || (lng as number) < 88 || (lng as number) > 93) {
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

function dedupeHospitals(hospitals: HospitalDTO[]) {
  const seen = new Set<string>();
  const output: HospitalDTO[] = [];
  for (const item of hospitals) {
    const key = `${item.name.toLowerCase()}:${item.lat.toFixed(5)}:${item.lng.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

async function fetchOverpassOnce(
  overpassUrl: string,
  query: string,
  timeoutMs: number,
): Promise<OverpassResponse> {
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
    return (await res.json()) as OverpassResponse;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getNearbyHospitals(
  params: { lat: number; lng: number; radius?: number },
  env: Env,
) {
  const defaultRadius = env.HOSPITALS_DEFAULT_RADIUS_M;
  const maxRadius = env.HOSPITALS_MAX_RADIUS_M;
  const cacheTtlMs = env.HOSPITALS_CACHE_TTL_S * 1000;
  const timeoutMs = env.HOSPITALS_REQUEST_TIMEOUT_MS;
  const overpassUrl =
    env.OVERPASS_URL?.trim() || "https://overpass-api.de/api/interpreter";

  const rawRadius = Number.isFinite(params.radius) ? Number(params.radius) : defaultRadius;
  const effectiveRadius = Math.min(Math.max(rawRadius, 500), maxRadius);
  const key = `hospitals:${params.lat.toFixed(3)}:${params.lng.toFixed(3)}:${effectiveRadius}`;
  const now = Date.now();
  const cached = cache.get(key);

  if (cached && cached.expiresAt > now) {
    return {
      hospitals: cached.data,
      meta: {
        source: "overpass" as const,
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
    let payload: OverpassResponse;
    try {
      payload = await fetchOverpassOnce(overpassUrl, query, timeoutMs);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
      payload = await fetchOverpassOnce(overpassUrl, query, timeoutMs);
    }

    const deduped = dedupeHospitals(
      (payload.elements || [])
        .map(normalizeHospital)
        .filter((item): item is HospitalDTO => Boolean(item)),
    );

    cache.set(key, {
      data: deduped,
      fetchedAt: now,
      expiresAt: now + cacheTtlMs,
    });

    return {
      hospitals: deduped,
      meta: {
        source: "overpass" as const,
        cacheHit: false,
        stale: false,
        fetchedAt: new Date(now).toISOString(),
        radius: effectiveRadius,
        count: deduped.length,
      },
    };
  } catch {
    if (cached) {
      return {
        hospitals: cached.data,
        meta: {
          source: "overpass" as const,
          cacheHit: true,
          stale: true,
          fetchedAt: new Date(cached.fetchedAt).toISOString(),
          radius: effectiveRadius,
          count: cached.data.length,
        },
      };
    }
    throw new HttpError(
      503,
      "Hospital lookup service is currently unavailable.",
    );
  } finally {
    if (Math.random() < 0.01) {
      for (const [cacheKey, value] of cache.entries()) {
        if (value.expiresAt <= Date.now()) {
          cache.delete(cacheKey);
        }
      }
    }
  }
}
