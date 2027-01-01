import { customType } from "drizzle-orm/pg-core";
/**
 * PostGIS geography(Point, 4326) column.
 * Stores WKT `SRID=4326;POINT(lng lat)` on write and parses EWKT/GeoJSON strings on read.
 */
export const geographyPoint = customType({
    dataType() {
        return "geography(Point, 4326)";
    },
    toDriver(value) {
        const [lng, lat] = value.coordinates;
        return `SRID=4326;POINT(${lng} ${lat})`;
    },
    fromDriver(value) {
        const trimmed = String(value).trim();
        if (trimmed.startsWith("{")) {
            return JSON.parse(trimmed);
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
//# sourceMappingURL=custom-types.js.map