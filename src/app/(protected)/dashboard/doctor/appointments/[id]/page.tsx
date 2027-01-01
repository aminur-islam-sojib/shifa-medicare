import { notFound } from "next/navigation";
import DoctorAppointmentDetailPageClient from "@/modules/doctor/appointment/components/detail/DoctorAppointmentDetailPageClient";

type PageProps = {
  params: Promise<{ id: string }> | { id: string };
};

function isValidAppointmentId(value: string) {
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    ) || /^[a-fA-F0-9]{24}$/.test(value)
  );
}

export default async function DoctorAppointmentDetailPage({
  params,
}: PageProps) {
  const resolved =
    params && typeof (params as Promise<{ id: string }>)?.then === "function"
      ? await (params as Promise<{ id: string }>)
      : (params as { id: string });

  const id = String(resolved?.id || "");

  if (!isValidAppointmentId(id)) {
    notFound();
  }

  return <DoctorAppointmentDetailPageClient appointmentId={id} />;
}
