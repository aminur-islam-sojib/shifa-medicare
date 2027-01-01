import React from "react";

export interface BrandLogoProps {
  size?: number;
  src?: string;
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 36,
  src = "/shifa_logo.png",
  showWordmark = true,
  className = "",
}: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <img
        src={src}
        alt="Shifa Medicare"
        width={size}
        height={size}
        className="rounded-lg object-contain"
      />
      {showWordmark && (
        <span className="text-lg font-extrabold tracking-tight text-slate-900">
          SHIFA <span className="text-[#0f4c81]">Medicare</span>
        </span>
      )}
    </span>
  );
}
