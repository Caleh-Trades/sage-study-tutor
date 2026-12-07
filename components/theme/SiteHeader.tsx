"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { installAudioUnlockListeners } from "@/lib/audio-player";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ThemeControls } from "./ThemeControls";

export function SiteHeader() {
  const pathname = usePathname();
  // Unlock Sage's voice-over on the first tap anywhere in the app so replies
  // can auto-play (required by iPad / iPhone Safari autoplay rules).
  useEffect(() => {
    installAudioUnlockListeners();
  }, []);
  if (pathname?.endsWith("/lesson")) {
    return null;
  }

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/85">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-xs">
            S
          </span>
          <span>Sage</span>
        </Link>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <AccountMenu />
          <ThemeControls compact />
        </div>
      </div>
    </header>
  );
}
