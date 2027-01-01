import { API_SERVER_URL, webHref } from "@/lib/urls";

export const dynamic = "force-dynamic";

type DoctorItem = {
  _id?: string;
  id?: string;
  fullName?: string;
  specialization?: string;
  experienceYears?: number;
  consultationFee?: number | string;
  rating?: number | string;
};

async function fetchDoctors(): Promise<DoctorItem[]> {
  try {
    const res = await fetch(`${API_SERVER_URL}/api/doctors?limit=24`, {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.doctors)
      ? data.doctors
      : Array.isArray(data?.data)
        ? data.data
        : [];
  } catch {
    return [];
  }
}

export default async function DoctorsPage() {
  const doctors = await fetchDoctors();

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">
            Find a Specialist
          </h1>
          <p className="mt-2 text-slate-600">
            Verified doctors ready for video and in-person consultations.
          </p>
        </div>
        <a
          href={webHref("/login")}
          className="rounded-xl bg-[#0f4c81] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0a355c]"
        >
          Sign In to Book
        </a>
      </div>

      {doctors.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
          No doctors loaded right now. Make sure the API server is running on{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            {API_SERVER_URL}
          </code>
          .
        </div>
      ) : (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => {
            const key = doc.id || doc._id || doc.fullName;
            return (
              <div
                key={key}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div>
                  <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#0f4c81]">
                    {doc.specialization || "Specialist"}
                  </span>
                  <h2 className="mt-3 text-lg font-bold text-slate-900">
                    {doc.fullName || "Doctor"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {doc.experienceYears ? `${doc.experienceYears} years experience` : "Verified practitioner"}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-sm font-bold text-slate-900">
                    {doc.consultationFee ? `BDT ${doc.consultationFee}` : "Consult"}
                  </span>
                  <a
                    href={webHref("/dashboard/patient/book")}
                    className="text-sm font-semibold text-[#0f4c81] hover:underline"
                  >
                    Book now →
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
