"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, CalendarDays, Grid2X2, Phone, User } from "lucide-react";
import { webHref } from "@/lib/urls";

const SERVICE_OPTIONS = [
  "Video Consultation",
  "Online Pharmacy",
  "Health Checkup",
  "Emergency Care",
  "Specialist Doctors",
  "Health Records",
];

export function QuickBookingBar() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [service, setService] = useState("");
  const [date, setDate] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (name.trim()) params.set("name", name.trim());
    if (phone.trim()) params.set("phone", phone.trim());
    if (service) params.set("service", service);
    if (date) params.set("date", date);
    const qs = params.toString();
    window.location.href = webHref(
      qs ? `/dashboard/patient/book?${qs}` : "/dashboard/patient/book",
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid items-center gap-4 rounded-3xl border border-white bg-white px-5 py-4 shadow-[0_22px_55px_rgba(11,56,130,0.11)] lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:px-6"
    >
      {/* Left Header */}
      <div className="flex items-center gap-3 lg:border-r lg:border-slate-200/80 lg:pr-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e8f2ff] text-[#0b63f6]">
          <CalendarDays className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold leading-tight text-[#062963]">
            Book An Appointment
          </h2>
          <p className="text-[11px] font-medium text-slate-500">
            for online consulting
          </p>
        </div>
      </div>

      {/* 4 Single-Row Pill Inputs */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center gap-2 rounded-xl border border-slate-100 bg-[#f6f9fe] px-3 py-2.5 text-xs transition focus-within:border-[#0b63f6]/40 focus-within:bg-white">
          <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name"
            className="w-full min-w-0 bg-transparent font-medium text-[#062963] placeholder:text-slate-400 focus:outline-none"
          />
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-slate-100 bg-[#f6f9fe] px-3 py-2.5 text-xs transition focus-within:border-[#0b63f6]/40 focus-within:bg-white">
          <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone"
            className="w-full min-w-0 bg-transparent font-medium text-[#062963] placeholder:text-slate-400 focus:outline-none"
          />
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-slate-100 bg-[#f6f9fe] px-3 py-2.5 text-xs transition focus-within:border-[#0b63f6]/40 focus-within:bg-white">
          <Grid2X2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <select
            value={service}
            onChange={(e) => setService(e.target.value)}
            className="w-full min-w-0 bg-transparent font-medium text-[#062963] focus:outline-none"
          >
            <option value="">Service</option>
            {SERVICE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-slate-100 bg-[#f6f9fe] px-3 py-2.5 text-xs transition focus-within:border-[#0b63f6]/40 focus-within:bg-white">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full min-w-0 bg-transparent font-medium text-[#062963] focus:outline-none"
          />
        </label>
      </div>

      {/* Submit Pill Button */}
      <button
        type="submit"
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#0b63f6] px-6 py-3 text-sm font-bold text-white shadow-md shadow-blue-200 transition hover:bg-[#0648b3]"
      >
        Book Now
        <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}
