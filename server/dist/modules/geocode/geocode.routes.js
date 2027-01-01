import { Router } from "express";
export function createGeocodeRouter(env) {
    const router = Router();
    router.get("/reverse", async (req, res) => {
        try {
            const lat = typeof req.query.lat === "string" ? req.query.lat : "";
            const lng = typeof req.query.lng === "string" ? req.query.lng : "";
            if (!lat || !lng) {
                res.status(400).json({ error: "Missing lat/lng" });
                return;
            }
            const latNumber = Number(lat);
            const lngNumber = Number(lng);
            if (!Number.isFinite(latNumber) || !Number.isFinite(lngNumber)) {
                res.status(400).json({ error: "Invalid lat/lng" });
                return;
            }
            const apiKey = env.GOOGLE_MAPS_API_KEY?.trim();
            if (apiKey) {
                const googleRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${latNumber},${lngNumber}&key=${encodeURIComponent(apiKey)}`);
                if (googleRes.ok) {
                    const googleData = (await googleRes.json());
                    if (googleData?.results?.[0]?.formatted_address) {
                        res.status(200).json({
                            address: googleData.results[0].formatted_address,
                            source: "google",
                        });
                        return;
                    }
                }
            }
            const osmRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latNumber}&lon=${lngNumber}`, {
                headers: {
                    "User-Agent": "shifa-app/1.0",
                    Accept: "application/json",
                },
            });
            if (osmRes.ok) {
                const osmData = (await osmRes.json());
                if (osmData?.display_name) {
                    res.status(200).json({
                        address: osmData.display_name,
                        source: "osm",
                    });
                    return;
                }
            }
            res.status(200).json({
                address: `${latNumber.toFixed(5)}, ${lngNumber.toFixed(5)}`,
                source: "fallback",
            });
        }
        catch (err) {
            res.status(500).json({
                error: err instanceof Error
                    ? err.message
                    : "Unexpected reverse geocode error",
            });
        }
    });
    return router;
}
//# sourceMappingURL=geocode.routes.js.map