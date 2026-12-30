import { adminApiFetch } from "@/infrastructure/lib/admin-api";

export async function getAdminSettingsSnapshotAction() {
  return adminApiFetch("/api/admin/settings");
}
export async function updateFeatureFlagsAction(payload: unknown) {
  return adminApiFetch("/api/admin/settings/featureFlags", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
export async function updateModerationPolicyAction(payload: unknown) {
  return adminApiFetch("/api/admin/settings/moderationPolicy", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
export async function updateSecurityPrivacyAction(payload: unknown) {
  return adminApiFetch("/api/admin/settings/securityPrivacy", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
export async function getAdminIntegrationsHealthAction() {
  return adminApiFetch("/api/admin/settings/integrations-health");
}
