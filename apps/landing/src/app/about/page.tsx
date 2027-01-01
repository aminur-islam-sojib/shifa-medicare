import { webHref } from "@/lib/urls";

const pillars = [
  {
    title: "Verified Specialists",
    body: "Every doctor profile is reviewed against licensing details before appearing in public search or accepting appointments.",
  },
  {
    title: "Connected Emergency Response",
    body: "Geospatial PostGIS matching connects patients with nearby active ambulance providers when minutes matter.",
  },
  {
    title: "Transparent Follow-Up Care",
    body: "Patients and doctors share a structured appointment timeline with notes, payments, and prioritized follow-ups.",
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">
        About SHIFA Medicare
      </h1>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed text-slate-600">
        SHIFA Medicare brings specialist consultations, digital health records,
        and emergency ambulance coordination into one accessible platform built
        for communities across Bangladesh.
      </p>

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {pillars.map((pillar) => (
          <div
            key={pillar.title}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-bold text-slate-900">{pillar.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {pillar.body}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-12">
        <a
          href={webHref("/register")}
          className="inline-flex rounded-xl bg-[#0f4c81] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#0a355c]"
        >
          Join SHIFA Medicare
        </a>
      </div>
    </div>
  );
}
