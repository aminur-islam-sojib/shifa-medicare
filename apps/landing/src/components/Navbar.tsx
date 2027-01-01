"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, HeartPulse, Menu, Search, X } from "lucide-react";
import { useState } from "react";
import { webHref } from "@/lib/urls";

const navItems = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/#services", label: "Services" },
  { href: "/doctors", label: "Doctors" },
  { href: "/blogs", label: "Blogs" },
  { href: "/contact", label: "Contact" },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/95 px-4 py-2.5 shadow-[0_10px_35px_rgba(11,56,130,0.08)] backdrop-blur-md sm:rounded-full sm:px-6">
        {/* Left Brand Mark */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#0b63f6] to-[#0ca2c7] text-white shadow-sm shadow-blue-200">
            <HeartPulse className="h-5 w-5" />
          </span>
          <span className="text-lg font-extrabold tracking-tight text-[#062963]">
            Shifa
          </span>
        </Link>

        {/* Center Navigation Links */}
        <nav className="hidden items-center gap-7 lg:flex">
          {navItems.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : !item.href.includes("#") && pathname?.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative py-1.5 text-sm font-semibold transition ${
                  isActive
                    ? "text-[#0b63f6]"
                    : "text-[#062963]/75 hover:text-[#0b63f6]"
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-0.5 h-[2.5px] rounded-full bg-[#0b63f6]" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5">
          <Link
            href="/doctors"
            aria-label="Search doctors"
            className="hidden h-9 w-9 items-center justify-center rounded-full text-[#062963]/75 transition hover:bg-[#eef5ff] hover:text-[#0b63f6] sm:inline-flex"
          >
            <Search className="h-4 w-4" />
          </Link>

          <a
            href={webHref("/login")}
            className="hidden rounded-full px-3 py-1.5 text-sm font-semibold text-[#062963]/85 transition hover:text-[#0b63f6] md:inline-flex"
          >
            Sign in
          </a>

          <a
            href={webHref("/register")}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0b63f6] px-4 py-2 text-xs font-bold text-white shadow-md shadow-blue-200 transition hover:bg-[#0648b3] sm:px-5 sm:py-2.5 sm:text-sm"
          >
            Book Appointment
            <ArrowRight className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#eef5ff] text-[#062963] lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="mx-auto mt-2 max-w-6xl rounded-3xl border border-slate-100 bg-white p-4 shadow-xl lg:hidden">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#062963] hover:bg-[#eef5ff] hover:text-[#0b63f6]"
              >
                {item.label}
              </Link>
            ))}
            <a
              href={webHref("/login")}
              onClick={() => setMobileOpen(false)}
              className="mt-2 rounded-xl bg-[#eef5ff] px-4 py-2.5 text-center text-sm font-bold text-[#0b63f6]"
            >
              Sign in
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
