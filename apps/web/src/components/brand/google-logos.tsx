/** Product marks used to label the Google integrations (Drive, Calendar) in Settings and menus. */

export function GoogleDriveLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 87.3 78" className={className} aria-hidden="true">
      <path
        d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z"
        fill="#0066da"
      />
      <path
        d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z"
        fill="#00ac47"
      />
      <path
        d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z"
        fill="#ea4335"
      />
      <path
        d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z"
        fill="#00832d"
      />
      <path
        d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"
        fill="#2684fc"
      />
      <path
        d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z"
        fill="#ffba00"
      />
    </svg>
  );
}

export function GoogleCalendarLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="6" y="6" width="36" height="36" rx="5" fill="#fff" />
      <path d="M6 11a5 5 0 0 1 5-5h26a5 5 0 0 1 5 5v5H6z" fill="#4285f4" />
      <path d="M42 34v3a5 5 0 0 1-5 5h-3l8-8z" fill="#ea4335" />
      <path d="M34 42H11a5 5 0 0 1-5-5V16" fill="none" />
      <rect
        x="6"
        y="6"
        width="36"
        height="36"
        rx="5"
        fill="none"
        stroke="#dadce0"
        strokeWidth="1.5"
      />
      <text
        x="24"
        y="35"
        textAnchor="middle"
        fontSize="17"
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
        fill="#1a73e8"
      >
        31
      </text>
      <circle cx="15" cy="11" r="1.6" fill="#fff" />
      <circle cx="33" cy="11" r="1.6" fill="#fff" />
    </svg>
  );
}
