
import {
  Ambulance,
  ArrowRight,
  Check,
  Headphones,
  Heart,
  HeartPulse,
  Pill,
  Play,
  Plus,
  ShieldCheck,
  Star,
  Stethoscope,
  Users,
  Video,
} from "lucide-react";
import { QuickBookingBar } from "@/components/QuickBookingBar";
import { ReviewsSection } from "@/components/ReviewsSection";
import { webHref } from "@/lib/urls";
import Link from "next/link";

const SERVICES = [
  {
    title: "Video Consultation",
    description: "Meet with top doctors from home.",
    icon: Video,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
  {
    title: "Online Pharmacy",
    description: "Get medicines delivered to your door.",
    icon: Pill,
    badgeClass: "bg-[#e3fcef] text-[#10b981]",
  },
  {
    title: "Health Checkup",
    description: "Regular checkups for a healthier you.",
    icon: HeartPulse,
    badgeClass: "bg-[#e0f4ff] text-[#0ea5e9]",
  },
  {
    title: "Emergency Care",
    description: "Fast ambulance service when you need it.",
    icon: Ambulance,
    badgeClass: "bg-[#ffeaea] text-[#ef4444]",
  },
  {
    title: "Specialist Doctors",
    description: "Find the right specialist for your needs.",
    icon: Stethoscope,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
  {
    title: "Health Records",
    description: "Access your records anytime, anywhere.",
    icon: ShieldCheck,
    badgeClass: "bg-[#e3fcef] text-[#10b981]",
  },
];

const TRUST_ITEMS = [
  {
    title: "Verified Doctors",
    subtitle: "130+ Licensed",
    icon: Stethoscope,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
  {
    title: "Caring Team",
    subtitle: "24/7 Support",
    icon: Users,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
  {
    title: "Safe & Private",
    subtitle: "Your Data Secure",
    icon: ShieldCheck,
    badgeClass: "bg-[#e3fcef] text-[#10b981]",
  },
  {
    title: "24/7 Ready",
    subtitle: "Always Here",
    icon: Star,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
];

const ABOUT_PERKS = [
  "Expert Specialists",
  "Live Ambulance Match",
  "Fast Visits",
  "Clear Pricing",
];

const ABOUT_STATS = [
  {
    value: "9k+",
    label: "Patients",
    icon: Users,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
  {
    value: "130+",
    label: "Doctors",
    icon: Stethoscope,
    badgeClass: "bg-[#e0f4ff] text-[#0ea5e9]",
  },
  {
    value: "10k+",
    label: "Visits",
    icon: Heart,
    badgeClass: "bg-[#e7f2ff] text-[#0b63f6]",
  },
  {
    value: "24/7",
    label: "Support",
    icon: Headphones,
    badgeClass: "bg-[#eef2ff] text-[#062963]",
  },
];
function HomePage() {
    return  (
        <div className="bg-white">
      {/* 1. HERO SECTION — Airy Sky-Blue Wash + Layered Organic Wave Artwork */}
      <section className="relative  h-screen overflow-hidden bg-linear-to-br from-[#e3f1ff] via-[#f2f8ff] to-[#ffffff] pb-10 pt-24 sm:pb-14 sm:pt-28">
        {/* Background Organic Waves & Ribbons */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 720"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id="heroWaveA" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#cde5ff" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#eff6ff" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id="heroWaveB" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0.1" />
            </linearGradient>
          </defs>
          {/* Top-right sweeping wave */}
          <path
            d="M840,0 C990,140 1240,190 1440,80 L1440,0 Z"
            fill="url(#heroWaveB)"
          />
          {/* Left diagonal flowing wash */}
          <path
            d="M0,120 C240,210 380,410 720,450 C960,480 1240,390 1440,260 L1440,720 L0,720 Z"
            fill="url(#heroWaveA)"
          />
          {/* Bottom soft white curve sweeping behind booking bar */}
          <path
            d="M0,585 C340,515 760,655 1120,565 C1280,525 1380,515 1440,535 L1440,720 L0,720 Z"
            fill="#ffffff"
            fillOpacity="0.82"
          />
        </svg>

        {/* Soft Ambient Blurred Spheres */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-20 h-72 w-72 rounded-full bg-[#bae6fd]/40 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-10 top-10 h-96 w-96 rounded-full bg-[#93c5fd]/25 blur-3xl"
        />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
            {/* Left Copy */}
            <div className="max-w-xl">
              <div className="inline-flex uppercase items-center gap-2 rounded-full border border-blue-100 bg-white/85 px-4 py-1.5 text-xs font-bold text-[#062963] shadow-sm backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-[#10b981]" />
                Trusted Digital Healthcare
              </div>

              <h1 className="mt-5 text-4xl uppercase font-black leading-[1.08] tracking-tight text-[#062963] sm:text-5xl lg:text-[3.75rem]">
                Best <span className="text-[#0b63f6]">Medical</span>
                <br />
                Care in Town
              </h1>

              <p className="mt-5 max-w-md text-base leading-relaxed text-slate-600">
                Verified doctors, 10+ video visits, and instant ambulance
                dispatch — all in one trusted platform.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a
                  href={webHref("/register")}
                  className="inline-flex items-center gap-2 rounded-full bg-[#0b63f6] px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-200 transition hover:bg-[#0648b3]"
                >
                  Book Appointment
                  <ArrowRight className="h-4 w-4" />
                </a>

                <a
                  href="#about"
                  className="inline-flex items-center gap-2.5 rounded-full px-2 py-2 text-sm font-bold text-[#062963] transition hover:text-[#0b63f6]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0b63f6] shadow-md shadow-blue-100">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                  How It Works
                </a>
              </div>
            </div>

            {/* Right Doctor Portrait + Organic Blob + Floating Badges */}
            <div className="relative mx-auto flex w-full max-w-md items-end justify-center pt-4 lg:max-w-none">
              {/* Soft Blue Organic Blob Artwork */}
              <svg
                aria-hidden="true"
                viewBox="0 0 500 500"
                className="pointer-events-none absolute -bottom-2 h-[105%] w-[105%] max-w-115"
              >
                <defs>
                  <linearGradient id="doctorBlobGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#9acbff" />
                    <stop offset="55%" stopColor="#77b5ff" />
                    <stop offset="100%" stopColor="#b8dcff" />
                  </linearGradient>
                </defs>
                <path
                  d="M412,135 C458,195 452,298 418,365 C384,432 302,462 216,456 C130,450 58,392 48,308 C38,224 98,132 182,88 C266,44 366,75 412,135 Z"
                  fill="url(#doctorBlobGrad)"
                  fillOpacity="0.65"
                />
                <circle cx="430" cy="112" r="24" fill="#bae6fd" fillOpacity="0.5" />
                <circle cx="62" cy="402" r="18" fill="#93c5fd" fillOpacity="0.45" />
              </svg>

              {/* Doctor Portrait */}
              <div className="relative z-10 overflow-hidden rounded-[2.25rem]">
                <img
                  src="/female-doctor.png"
                  alt="Shifa verified doctor"
                  className="h-85 w-auto object-cover object-top drop-shadow-[0_24px_45px_rgba(11,56,130,0.18)] sm:h-100"
                />
              </div>

              {/* Floating Card: Top-Left Quality Care */}
              <div className="absolute left-0 top-10 z-20 flex flex-col items-center gap-1.5 rounded-2xl border border-white/90 bg-white/95 px-4 py-3.5 text-center shadow-[0_18px_40px_rgba(11,56,130,0.12)] backdrop-blur sm:left-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0b63f6] text-white shadow-sm shadow-blue-200">
                  <Plus className="h-5 w-5 stroke-[2.5]" />
                </span>
                <p className="text-xs font-extrabold leading-tight text-[#062963]">
                  Quality
                  <br />
                  Care
                </p>
              </div>

              {/* Floating Card: Bottom-Right Expert Doctors */}
              <div className="absolute bottom-14 right-0 z-20 flex flex-col items-center gap-1.5 rounded-2xl border border-white/90 bg-white/95 px-4 py-3.5 text-center shadow-[0_18px_40px_rgba(11,56,130,0.12)] backdrop-blur sm:right-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e7f2ff] text-[#0b63f6]">
                  <Users className="h-5 w-5" />
                </span>
                <p className="text-xs font-extrabold leading-tight text-[#062963]">
                  Expert
                  <br />
                  Doctors
                </p>
              </div>
            </div>
          </div>

          {/* 2. INLINE WHITE PILL BOOKING BAR */}
          <div className="relative z-20 mt-6 sm:mt-30">
            <QuickBookingBar />
          </div>
        </div>
      </section>

      {/* 3. TRUST STRIP — 4 Items Inside ONE Elevated White Card */}
      {/* <section className="relative bg-white py-10 sm:py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-6 rounded-3xl border border-slate-100 bg-white p-6 shadow-[0_18px_45px_rgba(11,56,130,0.06)] sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-slate-100">
            {TRUST_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-center justify-start gap-3.5 lg:justify-center lg:px-5"
                >
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${item.badgeClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-extrabold leading-tight text-[#062963]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-slate-500">
                      {item.subtitle}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section> */}

      {/* 4. OUR SERVICES — Left Intro (1/3) + Right 3x2 Soft White Grid (2/3) */}
      <section
        id="services"
        className="relative overflow-hidden bg-white py-16 sm:py-24"
      >
        {/* Subtle Sweeping Right-Side Blue Wave Artwork */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 520"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <path
            d="M920,0 C1100,110 1240,260 1440,230 L1440,520 L740,520 C900,390 1080,290 920,0 Z"
            fill="#eef6ff"
            fillOpacity="0.65"
          />
          <circle cx="1360" cy="400" r="140" fill="#dbeafe" fillOpacity="0.35" />
        </svg>

        <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[0.85fr_1.45fr]">
          {/* Left Column Intro */}
          <div>
            <p className="inline-flex items-center gap-2.5 text-xs font-extrabold uppercase tracking-[0.16em] text-[#0b63f6]">
              <span className="h-0.5 w-7 rounded-full bg-[#0b63f6]" />
              Our Services
            </p>
            <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-[#062963] sm:text-4xl">
              Care Built Around <span className="text-[#0b63f6]">You</span>
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-600 sm:text-base">
              From online consultations to emergency care, we&apos;re here for
              your health, always.
            </p>
            <Link
              href="/doctors"
              className="mt-7 inline-flex items-center gp-2 rounded-full bg-[#0b63f6] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-200 transition hover:bg-[#0648b3]"
            >
              Explore Services
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Right 3x2 Service Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => {
              const Icon = service.icon;
              return (
                <Link
                  key={service.title}
                  href="/doctors"
                  className="group rounded-2xl border border-slate-100/90 bg-white p-5 shadow-[0_14px_35px_rgba(11,56,130,0.055)] transition duration-300 hover:-translate-y-1 hover:border-blue-100 hover:shadow-[0_20px_45px_rgba(11,99,246,0.11)]"
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl transition duration-300 group-hover:scale-105 ${service.badgeClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-sm font-extrabold text-[#062963]">
                    {service.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                    {service.description}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. ABOUT SHIFA — Centered Rounded Deep-Navy Feature Banner */}
      <section id="about" className="relative bg-white px-4 py-8 sm:px-6 sm:py-12">
        {/* Soft Outer Blue Wave Ribbon Behind Card */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 top-0 h-full w-full"
        >
          <path
            d="M0,160 C320,90 620,250 1000,145 C1200,90 1350,120 1440,70 L1440,360 L0,360 Z"
            fill="#f2f7ff"
          />
        </svg>

        <div className="relative z-10 mx-auto max-w-6xl overflow-hidden rounded-[2.25rem] bg-linear-to-br from-[#062963] via-[#083b8c] to-[#062457] p-7 text-white shadow-[0_28px_70px_rgba(6,36,87,0.28)] sm:p-10 lg:p-12">
          {/* Translucent Inner Wave Artwork */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 460"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path
              d="M0,330 C240,210 520,380 860,215 C1020,140 1120,150 1200,90 L1200,460 L0,460 Z"
              fill="#1d4ed8"
              fillOpacity="0.22"
            />
            <path
              d="M0,0 L480,0 C390,140 210,190 0,240 Z"
              fill="#0ea5e9"
              fillOpacity="0.09"
            />
            <circle cx="1090" cy="70" r="130" fill="#38bdf8" fillOpacity="0.09" />
          </svg>

          <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[1.08fr_0.92fr_0.9fr]">
            {/* Left Copy + 2x2 Check List */}
            <div>
              <p className="inline-flex items-center gap-2.5 text-xs font-extrabold uppercase tracking-[0.16em] text-[#93c5fd]">
                <span className="h-0.5 w-6 rounded-full bg-[#60a5fa]" />
                About Shifa
              </p>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-[2.2rem]">
                Better Health Starts With A Great Doctor
              </h2>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-blue-100/85">
                Expert Specialists, Fast Visits, Live Ambulance Match — all in
                one place.
              </p>

              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {ABOUT_PERKS.map((perk) => (
                  <li
                    key={perk}
                    className="flex items-center gap-2.5 text-sm font-semibold text-white"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0b63f6] text-white">
                      <Check className="h-3 w-3 stroke-3" />
                    </span>
                    {perk}
                  </li>
                ))}
              </ul>

              <Link
                href="/about"
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-[#062963] shadow-lg transition hover:bg-blue-50"
              >
                Learn More
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Center Doctor Portrait */}
            <div className="mx-auto flex justify-center">
              <div className="overflow-hidden rounded-4xl border border-white/20 bg-linear-to-b from-[#1e4ea1]/60 to-[#062457]/60 shadow-[0_20px_50px_rgba(3,15,40,0.45)]">
                <img
                  src="/male-doctor.png"
                  alt="Shifa senior specialist doctor"
                  className="h-70 w-65 object-cover object-top sm:h-77.5 sm:w-70"
                />
              </div>
            </div>

            {/* Right White 2x2 KPI Card */}
            <div className="rounded-3xl bg-white p-5 text-[#062963] shadow-[0_20px_50px_rgba(3,15,40,0.3)] sm:p-6">
              <div className="grid grid-cols-2 divide-x divide-y divide-slate-100">
                {ABOUT_STATS.map((stat, idx) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className={`flex flex-col items-center justify-center px-3 py-4 text-center ${
                        idx < 2 ? "border-t-0" : ""
                      } ${idx % 2 === 0 ? "border-l-0" : ""}`}
                    >
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full ${stat.badgeClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <p className="mt-2.5 text-2xl font-black tracking-tight text-[#062963]">
                        {stat.value}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">
                        {stat.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. REVIEWS — 3 White Quote Cards + Interactive Pagination Dots */}
      <ReviewsSection />

      {/* 7. GET STARTED — Vibrant Blue → Teal Gradient CTA Banner */}
      <section className="relative bg-white px-4 pb-16 pt-24 sm:px-6 sm:pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-4xl bg-linear-to-r from-[#0b63f6] via-[#0ca2c7] to-[#0cc3a8] px-7 py-9 text-white shadow-[0_24px_60px_rgba(11,99,246,0.22)] sm:px-10 sm:py-11">
          {/* Translucent Background Streaks & Large Heart-Pulse Emblem */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1100 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path
              d="M0,180 C240,80 540,210 860,115 C980,80 1060,95 1100,70 L1100,220 L0,220 Z"
              fill="#ffffff"
              fillOpacity="0.09"
            />
            <circle cx="115" cy="110" r="115" fill="#ffffff" fillOpacity="0.1" />
          </svg>

          <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="flex items-center gap-5 sm:gap-7">
              {/* Oversized Translucent Heart-Pulse Emblem */}
              <div className="hidden h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white/15 ring-8 ring-white/10 sm:flex">
                <HeartPulse className="h-10 w-10 text-white" />
              </div>

              <div>
                <p className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/90">
                  <span className="h-0.5 w-5 rounded-full bg-white/80" />
                  Get Started
                </p>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  Ready For Better, Smarter Care?
                </h2>
                <p className="mt-1.5 text-sm text-white/90">
                  Book your appointment today and take the first step towards a
                  healthier life.
                </p>
              </div>
            </div>

            <a
              href={webHref("/register")}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-bold text-[#062963] shadow-lg transition hover:bg-blue-50"
            >
              Book Appointment
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>
    </div>
    );
}

export default HomePage;