/** Same host, port and database, however the URL is spelled (the --yes guard). */
export function sameDatabase(a: string, b: string): boolean {
  const key = (u: string) => {
    const x = new URL(u);
    return `${x.hostname.toLowerCase()}:${x.port || "5432"}/${decodeURIComponent(x.pathname.slice(1))}`;
  };
  try {
    return key(a) === key(b);
  } catch {
    return true; // unparsable: treat as the live database (require --yes)
  }
}
