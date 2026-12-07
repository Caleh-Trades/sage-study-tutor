"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function AccountMenu() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [pending, setPending] = useState(false);

  if (isPending) {
    return <span className="h-8 w-16 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />;
  }

  if (!session) {
    return (
      <nav aria-label="Account" className="flex items-center gap-1.5 text-sm">
        <Link
          href="/lessons"
          className="rounded-lg px-2 py-1 font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900"
        >
          Lessons
        </Link>
        <Link
          href="/sign-in"
          className="rounded-lg px-2 py-1 font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900"
        >
          Sign in
        </Link>
        <Link
          href="/sign-up"
          className="rounded-lg bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-500"
        >
          Create account
        </Link>
      </nav>
    );
  }

  async function signOut() {
    setPending(true);
    await authClient.signOut();
    setPending(false);
    router.push("/");
    router.refresh();
  }

  return (
    <nav aria-label="Account" className="flex items-center gap-1.5 text-sm">
      <Link
        href="/lessons"
        className="rounded-lg px-2 py-1 font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900"
      >
        Lessons
      </Link>
      <span className="hidden max-w-36 truncate text-zinc-500 sm:inline" title={session.user.email}>
        {session.user.name || session.user.email}
      </span>
      <button
        type="button"
        onClick={signOut}
        disabled={pending}
        className="rounded-lg px-2 py-1 font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-60 dark:text-zinc-200 dark:hover:bg-zinc-900"
      >
        {pending ? "Signing out…" : "Sign out"}
      </button>
    </nav>
  );
}
