export const WEB_URL = (
  process.env.NEXT_PUBLIC_WEB_URL || "http://localhost:3000"
).replace(/\/+$/, "");

export const API_SERVER_URL = (
  process.env.API_SERVER_URL || "http://127.0.0.1:4000"
).replace(/\/+$/, "");

export function webHref(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${WEB_URL}${normalized}`;
}
