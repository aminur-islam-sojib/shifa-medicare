import { adminApiFetch } from "@/infrastructure/lib/admin-api";

export async function getAllAppointmentsAction(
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
  return adminApiFetch(`/api/admin/appointments?${params.toString()}`);
}

export async function runAppointmentAction(
  appointmentId: string,
  action: string,
  reason: string,
) {
  return adminApiFetch(
    `/api/admin/appointments/${encodeURIComponent(appointmentId)}/action`,
    { method: "POST", body: JSON.stringify({ action, reason }) },
  );
}

export async function runBulkAppointmentAction(
  ids: string[],
  action: string,
  reason: string,
) {
  return adminApiFetch("/api/admin/appointments/bulk-action", {
    method: "POST",
    body: JSON.stringify({ ids, action, reason }),
  });
}

export async function getAppointmentAuditTrailAction(
  appointmentId: string,
  limit = 40,
) {
  return adminApiFetch(
    `/api/admin/appointments/${encodeURIComponent(appointmentId)}/audit?limit=${limit}`,
  );
}
