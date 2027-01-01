import Image from "next/image";
import Link from "next/link";
import { webHref } from "@/lib/urls";

const navItems = [
  { href: "/", label: "Home" },
  { href: "/doctors", label: "Doctors" },
  { href: "/blogs", label: "Blogs" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/shifa_logo.png"
            alt="Shifa Medicare"
            width={36}
            height={36}
            className="rounded-lg"
          />
          <span className="text-lg font-extrabold tracking-tight text-slate-900">
            SHIFA <span className="text-[#0f4c81]">Medicare</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-slate-600 transition hover:text-[#0f4c81]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <a
            href={webHref("/login")}
            className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign In
          </a>
          <a
            href={webHref("/register")}
            className="rounded-lg bg-[#0f4c81] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0a355c]"
          >
            Get Started
          </a>
        </div>
      </div>
    </header>
  );
}
