import { adminApiFetch } from "@/infrastructure/lib/admin-api";

export async function approveDoctorAction(doctorId: string, reason = "admin") {
  return adminApiFetch(
    `/api/admin/doctors/${encodeURIComponent(doctorId)}/moderate`,
    { method: "POST", body: JSON.stringify({ action: "approve", reason }) },
  );
}

export async function rejectDoctorAction(doctorId: string, reason: string) {
  return adminApiFetch(
    `/api/admin/doctors/${encodeURIComponent(doctorId)}/moderate`,
    { method: "POST", body: JSON.stringify({ action: "reject", reason }) },
  );
}

export async function getPendingDoctorsAction(page = 1, limit = 10) {
  return adminApiFetch(
    `/api/admin/approve-doctor?status=pending&page=${page}&limit=${limit}`,
  );
}

export async function getAllDoctorsAction(
  page = 1,
  limit = 12,
  status = "all",
  options: Record<string, unknown> = {},
) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status && status !== "all") params.set("approvalStatus", String(status));
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  return adminApiFetch(`/api/admin/doctors?${params.toString()}`);
}

export async function moderateDoctorAction(
  doctorId: string,
  action: "approve" | "reject" | "suspend" | "ban" | "reactivate",
  reason: string,
  _durationMode?: string | number,
  _durationDays?: number,
) {
  return adminApiFetch(
    `/api/admin/doctors/${encodeURIComponent(doctorId)}/moderate`,
    { method: "POST", body: JSON.stringify({ action, reason }) },
  );
}

export async function bulkModerateDoctorsAction(
  ids: string[],
  action: "approve" | "reject" | "suspend" | "ban" | "reactivate",
  reason: string,
  _mode?: string | number,
  _durationDays?: number | string,
) {
  return adminApiFetch("/api/admin/doctors/bulk-moderate", {
    method: "POST",
    body: JSON.stringify({ ids, action, reason }),
  });
}

export async function getDoctorAuditTrailAction(doctorId: string, limit = 30) {
  return adminApiFetch(
    `/api/admin/doctors/${encodeURIComponent(doctorId)}/audit?limit=${limit}`,
  );
}
