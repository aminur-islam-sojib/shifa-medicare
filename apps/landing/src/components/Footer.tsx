import Link from "next/link";
import { webHref } from "@/lib/urls";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-slate-900 text-slate-300">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <p className="text-lg font-extrabold text-white">SHIFA Medicare</p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-400">
            Verified specialists, instant video consultations, and real-time
            ambulance dispatch across Bangladesh.
          </p>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Explore
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/doctors" className="hover:text-white">Find Doctors</Link></li>
            <li><Link href="/blogs" className="hover:text-white">Health Blog</Link></li>
            <li><Link href="/about" className="hover:text-white">About Us</Link></li>
            <li><Link href="/contact" className="hover:text-white">Contact</Link></li>
          </ul>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Portal
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><a href={webHref("/login")} className="hover:text-white">Patient &amp; Doctor Login</a></li>
            <li><a href={webHref("/register")} className="hover:text-white">Create Account</a></li>
            <li><a href={webHref("/dashboard")} className="hover:text-white">Open Dashboard</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} SHIFA Medicare. All rights reserved.
      </div>
    </footer>
  );
}
