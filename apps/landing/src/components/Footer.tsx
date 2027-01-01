"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { HeartPulse, Send } from "lucide-react";
import { webHref } from "@/lib/urls";

export function Footer() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  function handleSubscribe(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail("");
  }

  return (
    <footer className="relative overflow-hidden bg-[#061836] text-slate-300">
      {/* Bottom Layered Dark-Blue Wave Artwork */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 220"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full"
      >
        <path
          d="M0,130 C240,70 460,185 760,120 C1060,55 1240,145 1440,80 L1440,220 L0,220 Z"
          fill="#0b3a82"
          fillOpacity="0.28"
        />
        <path
          d="M0,165 C310,115 580,205 900,145 C1150,100 1310,160 1440,125 L1440,220 L0,220 Z"
          fill="#0b63f6"
          fillOpacity="0.16"
        />
      </svg>

      <div className="relative z-10 mx-auto max-w-6xl px-4 pb-8 pt-14 sm:px-6">
        <div className="grid gap-10 md:grid-cols-4 md:gap-0 md:divide-x md:divide-white/10">
          {/* Column 1: Brand + Social */}
          <div className="md:pr-8">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#0b63f6] to-[#0ca2c7] text-white shadow-md shadow-blue-950/50">
                <HeartPulse className="h-5 w-5" />
              </span>
              <div>
                <p className="text-lg font-extrabold leading-tight text-white">
                  Shifa
                </p>
                <p className="text-[11px] font-medium text-slate-400">
                  Your Health, Our Priority
                </p>
              </div>
            </Link>

            <div className="mt-6 flex items-center gap-2.5">
              {[
                { label: "Facebook", symbol: "f" },
                { label: "X", symbol: "𝕏" },
                { label: "YouTube", symbol: "▶" },
                { label: "LinkedIn", symbol: "in" },
              ].map((s) => (
                <a
                  key={s.label}
                  href="#"
                  aria-label={s.label}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-slate-200 transition hover:bg-[#0b63f6] hover:text-white"
                >
                  {s.symbol}
                </a>
              ))}
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="md:px-8">
            <h3 className="text-sm font-bold text-white">Quick Links</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-300/90">
              <li>
                <Link href="/" className="transition hover:text-white">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/about" className="transition hover:text-white">
                  About
                </Link>
              </li>
              <li>
                <Link href="/#services" className="transition hover:text-white">
                  Services
                </Link>
              </li>
              <li>
                <Link href="/doctors" className="transition hover:text-white">
                  Doctors
                </Link>
              </li>
              <li>
                <Link href="/blogs" className="transition hover:text-white">
                  Blogs
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Support */}
          <div className="md:px-8">
            <h3 className="text-sm font-bold text-white">Support</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-300/90">
              <li>
                <Link href="/contact" className="transition hover:text-white">
                  Contact
                </Link>
              </li>
              <li>
                <Link href="/#reviews" className="transition hover:text-white">
                  FAQ
                </Link>
              </li>
              <li>
                <a href={webHref("/about")} className="transition hover:text-white">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href={webHref("/contact")} className="transition hover:text-white">
                  Terms &amp; Conditions
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Newsletter */}
          <div className="md:pl-8">
            <h3 className="text-sm font-bold text-white">Newsletter</h3>
            <p className="mt-3 text-xs leading-relaxed text-slate-300/85">
              Subscribe to get the latest updates about our services.
            </p>
            <form
              onSubmit={handleSubscribe}
              className="mt-4 flex items-center rounded-full bg-white p-1 pl-4 shadow-md"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (subscribed) setSubscribed(false);
                }}
                placeholder="Your Email Address"
                className="w-full min-w-0 bg-transparent text-xs font-medium text-[#062963] placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Subscribe"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0b63f6] text-white transition hover:bg-[#0648b3]"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
            {subscribed && (
              <p className="mt-2 text-xs font-medium text-[#34d399]">
                Thanks for subscribing!
              </p>
            )}
          </div>
        </div>

        {/* Bottom Copyright */}
        <div className="mt-12 border-t border-white/10 pt-5 text-center text-xs text-slate-400">
          © 2027 Shifa Healthcare. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
