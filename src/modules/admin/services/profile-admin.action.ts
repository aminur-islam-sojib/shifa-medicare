import { adminApiFetch } from "@/infrastructure/lib/admin-api";

export async function getAdminProfileAction() {
  return adminApiFetch("/api/admin/profile");
}
export async function updateAdminProfileAction(payload: unknown) {
  return adminApiFetch("/api/admin/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
export async function getAdminSecurityActivityAction(limit = 12) {
  return adminApiFetch(`/api/admin/profile/security/activity?limit=${limit}`);
}
export async function getAdminSessionsAction(limit = 6) {
  return adminApiFetch(`/api/admin/profile/sessions?limit=${limit}`);
}
export async function revokeSessionAction(sessionId: string) {
  return adminApiFetch(
    `/api/admin/profile/sessions/${encodeURIComponent(sessionId)}/revoke`,
    { method: "POST" },
  );
}
export async function changeAdminPasswordAction(payload: unknown) {
  return adminApiFetch("/api/admin/profile/password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
export async function updateAdminMfaAction(payload: unknown) {
  return adminApiFetch("/api/admin/profile/mfa", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
export async function runAdminQuickModerationAction(payload: unknown) {
  return adminApiFetch("/api/admin/profile/quick-moderation", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
