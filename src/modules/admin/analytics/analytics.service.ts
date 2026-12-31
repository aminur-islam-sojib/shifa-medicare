import "server-only";

import { serverApiFetch } from "@/infrastructure/lib/server-api";

export type AdminDateRangeKey = "24h" | "7d" | "30d" | "mtd";

export type AdminOverviewAnalytics = {
  dateRange: {
    key: AdminDateRangeKey;
    startDate: string;
    endDate: string;
  };
  kpis: {
    totalTransactions: number;
    completedTransactions: number;
    pendingTransactions: number;
    failedTransactions: number;
    paymentFailures24h: number;
    completedConsultations: number;
    totalRevenue: number;
    averageTransactionValue: number;
    paymentSuccessRate: number;
  };
  charts: {
    revenueTrend: Array<{ label: string; revenue: number }>;
    transactionTrend: Array<{ label: string; transactions: number }>;
    paymentStatus: Array<{ label: string; value: number }>;
    paymentFunnel: Array<{ label: string; value: number }>;
    specializationBreakdown: Array<{
      specialization: string;
      transactions: number;
      revenue: number;
    }>;
    transactionHeatmap: Array<{
      day: string;
      hour: number;
      transactions: number;
    }>;
    topDoctors: Array<{
      doctorName: string;
      specialization: string;
      transactions: number;
      revenue: number;
    }>;
  };
};

type AnalyticsApiResponse = {
  success: boolean;
  message: string;
  data: AdminOverviewAnalytics;
};

function asRangeKey(value?: string): AdminDateRangeKey {
  if (value === "24h" || value === "7d" || value === "30d" || value === "mtd") {
    return value;
  }
  return "mtd";
}

export async function getAdminOverviewAnalytics(
  requestedRange?: string,
): Promise<AdminOverviewAnalytics> {
  const rangeKey = asRangeKey(requestedRange);
  const response = await serverApiFetch<AnalyticsApiResponse>(
    `/api/admin/analytics/overview?range=${encodeURIComponent(rangeKey)}`,
  );
  return response.data;
}
