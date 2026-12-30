import { adminApiFetch } from "@/infrastructure/lib/admin-api";

export async function getAllPatientsAction(
  page = 1,
  limit = 12,
  status = "all",
  options: Record<string, unknown> = {},
) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    status: String(status),
  });
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  return adminApiFetch(`/api/admin/patients?${params.toString()}`);
}

export async function moderatePatientAction(
  patientId: string,
  action: string,
  reason: string,
  _mode?: string,
  durationDays?: number,
) {
  return adminApiFetch(
    `/api/admin/patients/${encodeURIComponent(patientId)}/moderate`,
    {
      method: "POST",
      body: JSON.stringify({ action, reason, durationDays }),
    },
  );
}

export async function bulkModeratePatientsAction(
  ids: string[],
  action: string,
  reason: string,
  _mode?: string,
  durationDays?: number,
) {
  return adminApiFetch("/api/admin/patients/bulk-moderate", {
    method: "POST",
    body: JSON.stringify({ ids, action, reason, durationDays }),
  });
}

export async function getPatientAuditTrailAction(patientId: string, limit = 30) {
  return adminApiFetch(
    `/api/admin/patients/${encodeURIComponent(patientId)}/audit?limit=${limit}`,
  );
}
