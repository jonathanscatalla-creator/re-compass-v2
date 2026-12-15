"use client";

import React from "react";

/**
 * Continuous REI PH Consortium Gradient Strip (Brand Book Slide 33):
 * #99AD24 (ICSC) -> #72D600 (CentRE) -> #5EA031 (Oxfam) ->
 * #015193 (FES) -> #004FFF (Forum for the Future) -> #192B41 (BHRRC)
 */
export function SpectrumStrip({ className = "h-[3px] w-full" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={className}
      style={{
        background:
          "linear-gradient(90deg, #99AD24 0%, #72D600 18%, #5EA031 36%, #015193 60%, #004FFF 82%, #192B41 100%)",
      }}
    />
  );
}

/**
 * Clean geometric RE Compass / REI PH emblem respecting Brand Book clear space rules.
 * Never skewed, rotated, or placed directly over busy photography.
 */
export function ReiLogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="reiCompassSpectrum" x1="4" y1="36" x2="36" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#72D600" />
          <stop offset="45%" stopColor="#015193" />
          <stop offset="100%" stopColor="#004FFF" />
        </linearGradient>
      </defs>
      {/* Solid Market Blue Gray / Climate Teal housing with clean clear space */}
      <rect x="2" y="2" width="36" height="36" rx="9" fill="#192B41" />
      <rect x="2.75" y="2.75" width="34.5" height="34.5" rx="8.25" stroke="url(#reiCompassSpectrum)" strokeWidth="1.5" />
      {/* Outer compass ring */}
      <circle cx="20" cy="20" r="10.5" stroke="#87B9CF" strokeOpacity="0.45" strokeWidth="1.25" />
      {/* Cardinal ticks */}
      <path d="M20 6.5V9.5M20 30.5V33.5M6.5 20H9.5M30.5 20H33.5" stroke="#FDF8F0" strokeOpacity="0.7" strokeWidth="1.4" strokeLinecap="round" />
      {/* North-East needle in Innovation Green / Global Blue */}
      <path d="M20 20L26.2 13.8L22.2 22.2L20 20Z" fill="#72D600" />
      {/* South-West needle in Atmospheric Blue */}
      <path d="M20 20L13.8 26.2L17.8 17.8L20 20Z" fill="#87B9CF" />
      {/* Center pivot */}
      <circle cx="20" cy="20" r="2.2" fill="#FDF8F0" />
    </svg>
  );
}
