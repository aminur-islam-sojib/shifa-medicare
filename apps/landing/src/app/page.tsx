import Image from "next/image";
import Link from "next/link";
import { Ambulance, ShieldCheck, Stethoscope, Video } from "lucide-react";
import { webHref } from "@/lib/urls";

const services = [
  {
    icon: Video,
    title: "Video Consultations",
    desc: "Meet verified specialists from home with secure, low-latency HD video rooms.",
  },
  {
    icon: Stethoscope,
    title: "Verified Doctors",
    desc: "Browse BMDC-licensed specialists across Cardiology, Pediatrics, Neurology, and more.",
  },
  {
    icon: Ambulance,
    title: "Emergency Dispatch",
    desc: "Find nearby available ICU, AC, and neonatal ambulances powered by PostGIS.",
  },
  {
    icon: ShieldCheck,
    title: "Unified Care Records",
    desc: "Appointments, payments, consultation summaries, and follow-ups in one place.",
  },
];

export default function HomePage() {
  return (
    <div>
      {/* Hero */}
      <section className="bg-gradient-to-br from-[#0f4c81] via-[#0d4270] to-[#0a355c] text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 md:grid-cols-2 md:py-24">
          <div className="space-y-6">
            <span className="inline-block rounded-full border border-white/25 bg-white/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider">
              Bangladesh Digital Healthcare
            </span>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Quality Care, <span className="text-teal-300">Simplified.</span>
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-blue-100 sm:text-lg">
              Book verified doctors, join secure video consultations, and track
              nearby ambulances — all connected to one modern healthcare portal.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href={webHref("/register")}
                className="rounded-xl bg-white px-6 py-3 text-sm font-bold text-[#0f4c81] shadow-md transition hover:bg-blue-50"
              >
                Book an Appointment
              </a>
              <Link
                href="/doctors"
                className="rounded-xl border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Browse Specialists
              </Link>
            </div>
          </div>

          <div className="relative flex justify-center gap-4">
            <div className="overflow-hidden rounded-2xl border border-white/20 bg-white/10 p-2 backdrop-blur">
              <Image
                src="/female-doctor.png"
                alt="Shifa Specialist"
                width={220}
                height={280}
                className="rounded-xl object-cover"
              />
            </div>
            <div className="mt-8 overflow-hidden rounded-2xl border border-white/20 bg-white/10 p-2 backdrop-blur">
              <Image
                src="/male-doctor.png"
                alt="Shifa Specialist"
                width={220}
                height={280}
                className="rounded-xl object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Everything you need for faster care
          </h2>
          <p className="mt-3 text-slate-600">
            Built for patients, doctors, ambulance providers, and care teams.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#0f4c81]">
                <item.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-3xl bg-slate-900 px-8 py-12 text-center text-white md:flex-row md:text-left">
          <div>
            <h2 className="text-2xl font-extrabold sm:text-3xl">
              Ready to open your care dashboard?
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Sign in as a Patient, Doctor, Ambulance Provider, or Admin.
            </p>
          </div>
          <a
            href={webHref("/login")}
            className="shrink-0 rounded-xl bg-[#0ea5a4] px-6 py-3 text-sm font-bold text-white transition hover:bg-teal-600"
          >
            Go to Portal Login
          </a>
        </div>
      </section>
    </div>
  );
}
