"use client";

import { useState } from "react";
import { Star } from "lucide-react";

interface Review {
  name: string;
  city: string;
  quote: string;
  initials: string;
  tone: string;
}

const REVIEW_PAGES: Review[][] = [
  [
    {
      name: "Nusrat Jahan",
      city: "Dhaka, BD",
      quote:
        "Incredible service! The doctors are professional and the app is super easy to use.",
      initials: "NJ",
      tone: "from-[#0b63f6] to-[#0ca2c7]",
    },
    {
      name: "Tariq Ahmed",
      city: "Chittagong, BD",
      quote:
        "Quick consultation and very helpful staff. Highly recommended!",
      initials: "TA",
      tone: "from-[#062963] to-[#0b63f6]",
    },
    {
      name: "Mohiul Hasan",
      city: "Rajshahi, BD",
      quote:
        "A seamless experience. Finally, quality healthcare at my fingertips!",
      initials: "MH",
      tone: "from-[#0ca2c7] to-[#0cc3a8]",
    },
  ],
  [
    {
      name: "Farhana Rahman",
      city: "Sylhet, BD",
      quote:
        "Booked a pediatrician within minutes and got a clear prescription right after the video call.",
      initials: "FR",
      tone: "from-[#0b63f6] to-[#3b82f6]",
    },
    {
      name: "Kamrul Islam",
      city: "Khulna, BD",
      quote:
        "The emergency ambulance dispatch matched us quickly when my father needed urgent care.",
      initials: "KI",
      tone: "from-[#062963] to-[#0ca2c7]",
    },
    {
      name: "Sadia Chowdhury",
      city: "Dhaka, BD",
      quote:
        "Having all my family health records in one secure place saves so much time every visit.",
      initials: "SC",
      tone: "from-[#10b981] to-[#0ca2c7]",
    },
  ],
  [
    {
      name: "Rafiqul Karim",
      city: "Barishal, BD",
      quote:
        "Clear pricing, polite doctors, and zero waiting room stress. Truly modern healthcare.",
      initials: "RK",
      tone: "from-[#0b63f6] to-[#062963]",
    },
    {
      name: "Tania Akter",
      city: "Rangpur, BD",
      quote:
        "Our parents can now consult top specialists from Dhaka without traveling for hours.",
      initials: "TA",
      tone: "from-[#0ca2c7] to-[#0b63f6]",
    },
    {
      name: "Imran Hossain",
      city: "Gazipur, BD",
      quote:
        "Fast follow-ups and reliable medicine delivery made recovery smooth for our whole family.",
      initials: "IH",
      tone: "from-[#0cc3a8] to-[#0b63f6]",
    },
  ],
];

export function ReviewsSection() {
  const [page, setPage] = useState(0);
  const current = REVIEW_PAGES[page] ?? REVIEW_PAGES[0];

  return (
    <section
      id="reviews"
      className="relative overflow-hidden bg-gradient-to-b from-[#f8fbff] via-[#eef6ff]/70 to-[#ffffff] py-20 sm:py-24"
    >
      {/* Diagonal Layered Light-Blue Wave Artwork */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-full w-full opacity-90"
      >
        <path
          d="M0,310 C280,190 560,360 880,220 C1140,105 1300,150 1440,95 L1440,420 L0,420 Z"
          fill="#e7f2ff"
          fillOpacity="0.65"
        />
        <path
          d="M0,355 C360,260 660,395 1020,255 C1210,180 1340,210 1440,165 L1440,420 L0,420 Z"
          fill="#dbeafe"
          fillOpacity="0.45"
        />
      </svg>

      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
        {/* Centered Header */}
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-3 text-xs font-extrabold uppercase tracking-[0.18em] text-[#0b63f6]">
            <span className="h-[2px] w-6 rounded-full bg-[#0b63f6]" />
            Reviews
            <span className="h-[2px] w-6 rounded-full bg-[#0b63f6]" />
          </p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#062963] sm:text-4xl">
            Trusted By <span className="text-[#0b63f6]">Families</span>
          </h2>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            Real stories from real patients who trust Shifa for their healthcare.
          </p>
        </div>

        {/* 3 White Quote Cards */}
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {current.map((review, idx) => (
            <article
              key={`${page}-${idx}`}
              className="relative flex flex-col justify-between rounded-2xl border border-blue-50 bg-white p-6 shadow-[0_16px_40px_rgba(11,56,130,0.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_50px_rgba(11,99,246,0.10)]"
            >
              {/* Oversized Faded Quote Mark */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="select-none font-serif text-5xl font-black leading-none text-[#dbeafe]"
                  >
                    &ldquo;
                  </span>
                  <div className="flex items-center gap-0.5 pb-1">
                    {Array.from({ length: 5 }).map((_, starIdx) => (
                      <Star
                        key={starIdx}
                        className="h-4 w-4 fill-amber-400 text-amber-400"
                      />
                    ))}
                  </div>
                </div>
              </div>

              <p className="mt-2 flex-1 text-sm leading-relaxed text-[#062963]/85">
                &ldquo;{review.quote}&rdquo;
              </p>

              <div className="mt-6 flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${review.tone} text-xs font-extrabold text-white shadow-sm ring-2 ring-[#eef5ff]`}
                >
                  {review.initials}
                </div>
                <div>
                  <p className="text-sm font-extrabold leading-tight text-[#062963]">
                    {review.name}
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    {review.city}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* 3 Interactive Pagination Dots */}
        <div className="mt-8 flex items-center justify-center gap-2">
          {REVIEW_PAGES.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setPage(idx)}
              aria-label={`Show reviews page ${idx + 1}`}
              className={`h-2.5 rounded-full transition-all duration-300 ${
                page === idx
                  ? "w-7 bg-[#0b63f6]"
                  : "w-2.5 bg-[#bfdbfe] hover:bg-[#93c5fd]"
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
