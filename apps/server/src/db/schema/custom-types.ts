import { customType } from "drizzle-orm/pg-core";

export interface GeoPoint {
  type: "Point";
  /** [longitude, latitude] in WGS 84 (SRID 4326) */
  coordinates: [number, number];
}

/**
 * PostGIS geography(Point, 4326) column.
 * Stores WKT `SRID=4326;POINT(lng lat)` on write and parses EWKT/GeoJSON strings on read.
 */
export const geographyPoint = customType<{
  data: GeoPoint;
  driverData: string;
}>({
  dataType() {
    return "geography(Point, 4326)";
  },
  toDriver(value: GeoPoint): string {
    const [lng, lat] = value.coordinates;
    return `SRID=4326;POINT(${lng} ${lat})`;
  },
  fromDriver(value: string): GeoPoint {
    const trimmed = String(value).trim();
    if (trimmed.startsWith("{")) {
      return JSON.parse(trimmed) as GeoPoint;
    }
    const match = trimmed.match(/POINT\s*\(\s*([-0-9.eE+]+)\s+([-0-9.eE+]+)\s*\)/i);
    if (!match) {
      throw new Error(`Unable to parse PostGIS point: ${trimmed}`);
    }
    return {
      type: "Point",
      coordinates: [Number(match[1]), Number(match[2])],
    };
  },
});
