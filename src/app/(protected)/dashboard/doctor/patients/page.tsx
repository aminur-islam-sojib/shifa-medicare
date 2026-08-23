import { getServerSession } from "next-auth";
import { authOptions } from "@/infrastructure/auth/auth.config";
import PatientsTabs from "./PatientsTabs";
import {
  getActivePatientsForDoctor,
  getPastPatientsForDoctor,
} from "@/modules/patient/patients.doctor.service";

export const dynamic = "force-dynamic";


function serializeDate(value?: string | Date | null) {
  if (!value) return undefined;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export default async function DoctorPatientsPage() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-lg font-medium">
          Please login to view your patients.
        </p>
      </div>
    );
  }

  //   const activePatients = await getActivePatientsForDoctor(session.user.id);
  //   const pastPatients = await getPastPatientsForDoctor(session.user.id);

  const doctorId = session.user.doctorId || session.user.id;
  const activePatients = (await getActivePatientsForDoctor(doctorId)).map(
    (p) => ({
      ...p,
      _id: p._id.toString(),
      nextAppointment: serializeDate(p.nextAppointment),
      nextVideoAppointment: serializeDate(p.nextVideoAppointment) || null,
      nextFollowUpAt: serializeDate(p.nextFollowUpAt) || null,
    }),
  );
  const pastPatients = (await getPastPatientsForDoctor(doctorId)).map((p) => ({
    ...p,
    _id: p._id.toString(),
    lastVisit: serializeDate(p.lastVisit),
    nextFollowUpAt: serializeDate(p.nextFollowUpAt) || null,
  }));

  return (
    <div className="min-h-screen bg-base-200 p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-base-content">My Patients</h1>
          <p className="text-sm text-gray-500">
            Manage and review patients who booked consultations with you
          </p>
        </div>

        <PatientsTabs
          activePatients={activePatients}
          pastPatients={pastPatients}
        />
      </div>
    </div>
  );
}
