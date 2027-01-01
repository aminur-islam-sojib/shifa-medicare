import { adminApiFetch } from "@/infrastructure/lib/admin-api";

export async function getAdminReportsDashboardAction(range = "mtd") {
  return adminApiFetch(`/api/admin/reports?range=${encodeURIComponent(range)}`);
}
export async function runReportsModerationAction(payload: unknown) {
  const body = payload as {
    actorType?: "patient" | "doctor";
    targetId?: string;
    action?: string;
    reason?: string;
  };
  if (body.actorType === "patient") {
    return adminApiFetch(
      `/api/admin/patients/${encodeURIComponent(body.targetId || "")}/moderate`,
      { method: "POST", body: JSON.stringify({ action: body.action, reason: body.reason }) },
    );
  }
  return adminApiFetch(
    `/api/admin/doctors/${encodeURIComponent(body.targetId || "")}/moderate`,
    { method: "POST", body: JSON.stringify({ action: body.action, reason: body.reason }) },
  );
}
