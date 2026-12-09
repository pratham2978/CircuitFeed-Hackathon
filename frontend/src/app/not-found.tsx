import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-3 py-24" data-testid="not-found-page">
      <p className="font-mono text-xs text-slate-500">404</p>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link href="/" className="text-sm text-sky-300 hover:underline" data-testid="not-found-home-link">Back to dashboard</Link>
    </div>
  );
}
