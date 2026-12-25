"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

// Bouton retour UNIQUE et homogène pour tout le dashboard : carré 44px.
// - href fourni → navigue vers cette page
// - sinon → revient à la page précédente (fallback /dashboard)
export default function BackButton({ href, className = "" }: { href?: string; className?: string }) {
  const router = useRouter();
  const style: React.CSSProperties = {
    width: 44, height: 44, borderRadius: 13, flex: "none",
    background: "var(--glass-bg)", border: "1px solid var(--border)", color: "var(--fg)",
  };
  const cls = `grid place-items-center active:opacity-60 ${className}`;
  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
  );
  if (href) return <Link href={href} aria-label="Retour" className={cls} style={style}>{icon}</Link>;
  return (
    <button aria-label="Retour" className={cls} style={style}
      onClick={() => { if (typeof window !== "undefined" && window.history.length > 1) router.back(); else router.push("/dashboard"); }}>
      {icon}
    </button>
  );
}
