/** Re-mounted on every navigation: each page fades in (see .ont-page in globals.css). */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="ont-page flex min-h-0 flex-1 flex-col">{children}</div>;
}
