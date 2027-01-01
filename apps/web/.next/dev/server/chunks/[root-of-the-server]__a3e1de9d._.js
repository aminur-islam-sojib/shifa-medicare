module.exports = [
"[externals]/next/dist/compiled/next-server/app-route-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-route-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/compiled/next-server/app-route-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-route-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/@opentelemetry/api [external] (next/dist/compiled/@opentelemetry/api, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/compiled/@opentelemetry/api", () => require("next/dist/compiled/@opentelemetry/api"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/next-server/app-page-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-page-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-unit-async-storage.external.js [external] (next/dist/server/app-render/work-unit-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/server/app-render/work-unit-async-storage.external.js", () => require("next/dist/server/app-render/work-unit-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-async-storage.external.js [external] (next/dist/server/app-render/work-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/server/app-render/work-async-storage.external.js", () => require("next/dist/server/app-render/work-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/shared/lib/no-fallback-error.external.js [external] (next/dist/shared/lib/no-fallback-error.external.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/shared/lib/no-fallback-error.external.js", () => require("next/dist/shared/lib/no-fallback-error.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/after-task-async-storage.external.js [external] (next/dist/server/app-render/after-task-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/server/app-render/after-task-async-storage.external.js", () => require("next/dist/server/app-render/after-task-async-storage.external.js"));

module.exports = mod;
}),
"[project]/apps/web/src/infrastructure/lib/server-api.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "ServerApiError",
    ()=>ServerApiError,
    "getApiServerBaseUrl",
    ()=>getApiServerBaseUrl,
    "serverApiFetch",
    ()=>serverApiFetch
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-route] (ecmascript)");
;
class ServerApiError extends Error {
    status;
    data;
    constructor(status, message, data){
        super(message);
        this.name = "ServerApiError";
        this.status = status;
        this.data = data;
    }
}
function getApiServerBaseUrl() {
    return (process.env.API_SERVER_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");
}
async function serverApiFetch(path, options = {}) {
    const { forwardCookies = true, headers: inputHeaders, ...rest } = options;
    const headers = new Headers(inputHeaders);
    if (forwardCookies && !headers.has("cookie")) {
        const cookieStore = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["cookies"])();
        const serialized = cookieStore.getAll().map((c)=>`${c.name}=${encodeURIComponent(c.value)}`).join("; ");
        if (serialized) {
            headers.set("cookie", serialized);
        }
    }
    if (rest.body && typeof rest.body === "string" && !headers.has("content-type")) {
        headers.set("content-type", "application/json");
    }
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${getApiServerBaseUrl()}${normalizedPath}`;
    const res = await fetch(url, {
        ...rest,
        headers,
        cache: rest.cache ?? (rest.next?.revalidate !== undefined ? undefined : "no-store")
    });
    const isJson = res.headers.get("content-type")?.includes("application/json");
    const payload = isJson ? await res.json() : await res.text();
    if (!res.ok) {
        const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" && payload.error || payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string" && payload.message || `API request failed with status ${res.status}`;
        throw new ServerApiError(res.status, message, payload);
    }
    return payload;
}
}),
"[project]/apps/web/src/infrastructure/auth/auth.providers.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "providers",
    ()=>providers
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$providers$2f$credentials$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next-auth/providers/credentials.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$providers$2f$google$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next-auth/providers/google.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/apps/web/src/infrastructure/lib/server-api.ts [app-route] (ecmascript)");
;
;
;
function getInternalHeaders() {
    const secret = process.env.INTERNAL_API_SECRET || process.env.NEXTAUTH_SECRET || "";
    return {
        "x-internal-secret": secret
    };
}
const providers = [
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$providers$2f$credentials$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["default"])({
        name: "Credentials",
        credentials: {
            email: {
                type: "email"
            },
            password: {
                type: "password"
            }
        },
        async authorize (credentials) {
            if (!credentials?.email || !credentials?.password) {
                throw new Error(JSON.stringify({
                    code: "INVALID_CREDENTIALS"
                }));
            }
            try {
                const res = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["serverApiFetch"])("/api/auth/internal/credentials", {
                    method: "POST",
                    forwardCookies: false,
                    headers: getInternalHeaders(),
                    body: JSON.stringify({
                        email: credentials.email,
                        password: credentials.password
                    })
                });
                const user = res.user;
                return {
                    id: user.id,
                    email: user.email,
                    name: user.fullName || undefined,
                    role: user.role,
                    profileCompleted: user.profileCompleted,
                    doctorId: user.doctorId,
                    image: user.profileImage || undefined
                };
            } catch (error) {
                if (error instanceof __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["ServerApiError"] && error.data && typeof error.data === "object") {
                    const code = error.data.code || "INVALID_CREDENTIALS";
                    throw new Error(JSON.stringify({
                        code
                    }));
                }
                throw new Error(JSON.stringify({
                    code: "INVALID_CREDENTIALS"
                }));
            }
        }
    }),
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$providers$2f$google$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["default"])({
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET
    })
];
}),
"[project]/apps/web/src/infrastructure/auth/auth.callbacks.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "callbacks",
    ()=>callbacks
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/apps/web/src/infrastructure/lib/server-api.ts [app-route] (ecmascript)");
;
function getInternalHeaders() {
    const secret = process.env.INTERNAL_API_SECRET || process.env.NEXTAUTH_SECRET || "";
    return {
        "x-internal-secret": secret
    };
}
async function fetchUserByEmail(email) {
    const res = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["serverApiFetch"])("/api/auth/internal/user-by-email", {
        method: "POST",
        forwardCookies: false,
        headers: getInternalHeaders(),
        body: JSON.stringify({
            email
        })
    });
    return res.user;
}
const callbacks = {
    async jwt ({ token, user }) {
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
        } catch  {
        // Keep existing token claims if the API server is momentarily unreachable.
        }
        return token;
    },
    async session ({ session, token }) {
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
    async signIn ({ account, user }) {
        if (account?.provider !== "google") return true;
        if (!user.email) return false;
        try {
            await (0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["serverApiFetch"])("/api/auth/internal/oauth-user", {
                method: "POST",
                forwardCookies: false,
                headers: getInternalHeaders(),
                body: JSON.stringify({
                    fullName: user.name,
                    email: user.email.toLowerCase(),
                    profileImage: user.image,
                    provider: "google"
                })
            });
            return true;
        } catch (error) {
            if (error instanceof __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$lib$2f$server$2d$api$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["ServerApiError"] && error.status === 409) {
                throw new Error(error.message);
            }
            throw error;
        }
    }
};
}),
"[project]/apps/web/src/infrastructure/auth/auth.config.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// lib/auth/auth.config.ts
__turbopack_context__.s([
    "authOptions",
    ()=>authOptions
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$auth$2f$auth$2e$providers$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/apps/web/src/infrastructure/auth/auth.providers.ts [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$auth$2f$auth$2e$callbacks$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/apps/web/src/infrastructure/auth/auth.callbacks.ts [app-route] (ecmascript)");
;
;
const authOptions = {
    session: {
        strategy: "jwt"
    },
    providers: __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$auth$2f$auth$2e$providers$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["providers"],
    callbacks: __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$auth$2f$auth$2e$callbacks$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["callbacks"],
    pages: {
        signIn: "/register"
    },
    secret: process.env.NEXTAUTH_SECRET
};
}),
"[externals]/util [external] (util, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("util", () => require("util"));

module.exports = mod;
}),
"[externals]/url [external] (url, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("url", () => require("url"));

module.exports = mod;
}),
"[externals]/http [external] (http, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("http", () => require("http"));

module.exports = mod;
}),
"[externals]/crypto [external] (crypto, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("crypto", () => require("crypto"));

module.exports = mod;
}),
"[externals]/assert [external] (assert, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("assert", () => require("assert"));

module.exports = mod;
}),
"[externals]/querystring [external] (querystring, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("querystring", () => require("querystring"));

module.exports = mod;
}),
"[externals]/buffer [external] (buffer, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("buffer", () => require("buffer"));

module.exports = mod;
}),
"[externals]/zlib [external] (zlib, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("zlib", () => require("zlib"));

module.exports = mod;
}),
"[externals]/https [external] (https, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("https", () => require("https"));

module.exports = mod;
}),
"[externals]/events [external] (events, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("events", () => require("events"));

module.exports = mod;
}),
"[project]/apps/web/src/app/api/auth/[...nextauth]/route.jsx [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "GET",
    ()=>handler,
    "POST",
    ()=>handler
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$auth$2f$auth$2e$config$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/apps/web/src/infrastructure/auth/auth.config.ts [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$index$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next-auth/index.js [app-route] (ecmascript)");
;
;
const handler = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$index$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["default"])(__TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$web$2f$src$2f$infrastructure$2f$auth$2f$auth$2e$config$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["authOptions"]);
;
}),
];

//# sourceMappingURL=%5Broot-of-the-server%5D__a3e1de9d._.js.map