import AdminReportsClient from "@/modules/admin/components/reports/AdminReportsClient";
import { serverApiFetch } from "@/infrastructure/lib/server-api";

export const dynamic = "force-dynamic";


export default async function AdminReportsPage() {
  const initialResult = await serverApiFetch<any>(
    "/api/admin/reports?range=mtd",
  );

  return (
    <AdminReportsClient initialRange="mtd" initialResult={initialResult} />
  );
}
