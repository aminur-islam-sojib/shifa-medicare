import { serverApiFetch } from "@/infrastructure/lib/server-api";
import { Doctor } from "@/types/types";

interface GetDoctorsOptions {
  page?: number;
  limit?: number;
  specialization?: string;
  isVerified?: boolean;
}

interface GetDoctorsResponse {
  data: Doctor[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export async function getDoctors(
  options: GetDoctorsOptions = {},
): Promise<GetDoctorsResponse> {
  const { page = 1, limit = 10, specialization, isVerified } = options;
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  if (specialization) params.set("specialization", specialization);
  if (typeof isVerified === "boolean") {
    params.set("isVerified", String(isVerified));
  }

  return serverApiFetch<GetDoctorsResponse>(`/api/doctors?${params.toString()}`, {
    forwardCookies: false,
    next: { revalidate: 60 },
  });
}

export async function getDoctorById(doctorId: string): Promise<Doctor> {
  if (!doctorId) {
    throw new Error("Doctor ID is required");
  }

  return serverApiFetch<Doctor>(
    `/api/doctors/${encodeURIComponent(doctorId)}`,
    {
      forwardCookies: false,
      next: { revalidate: 60 },
    },
  );
}
