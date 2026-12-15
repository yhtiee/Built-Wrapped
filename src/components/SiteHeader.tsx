import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

export function SiteHeader() {
  return (
    <header className="border-b border-line">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <Link href="/" aria-label="Built home">
          <Logo />
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/demo" className="text-muted hover:text-ink">
            Example
          </Link>
          <Link href="/#start" className="font-medium hover:text-accent">
            Build a wrap
          </Link>
        </div>
      </nav>
    </header>
  );
}
