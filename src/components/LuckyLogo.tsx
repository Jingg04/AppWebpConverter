import React, { useId } from "react";

interface LuckyLogoProps {
  className?: string;
}

/**
 * Geometric Lucky Convertor mark combining a four-leaf lucky clover with
 * centered bidirectional conversion arrows inside an emerald-to-indigo badge.
 */
export function LuckyLogo({ className = "h-8 w-8" }: LuckyLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `lucky-bg-${uid}`;
  const coreId = `lucky-core-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#10B981" />
          <stop offset="0.52" stopColor="#06B6D4" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={coreId} x1="12" y1="12" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#059669" />
          <stop offset="1" stopColor="#0E7490" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="9" fill={`url(#${bgId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="34.5"
        rx="8.25"
        stroke="#FFFFFF"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <circle cx="13.8" cy="13.8" r="5.3" fill="#FFFFFF" />
      <circle cx="22.2" cy="13.8" r="5.3" fill="#FFFFFF" />
      <circle cx="13.8" cy="22.2" r="5.3" fill="#FFFFFF" />
      <circle cx="22.2" cy="22.2" r="5.3" fill="#FFFFFF" />
      <path
        d="M18 25.2C18.2 27.6 19.3 29.4 21.1 30.6"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="5.4" fill={`url(#${coreId})`} />
      <path
        d="M14.7 16.7H21.1M19.3 14.9L21.1 16.7L19.3 18.5"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21.3 19.3H14.9M16.7 17.5L14.9 19.3L16.7 21.1"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
