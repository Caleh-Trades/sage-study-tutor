import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { accountsConfigured } from "@/lib/auth-config";

export default function SignInPage() {
  const ready = accountsConfigured();

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <Link href="/" className="text-sm text-indigo-600 hover:underline">
        ← Sage
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Sign in</h1>
      {ready ? (
        <Suspense fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}>
          <AuthForm mode="sign-in" />
        </Suspense>
      ) : (
        <Unavailable />
      )}
    </main>
  );
}

function Unavailable() {
  return (
    <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
      Signing in is not available on this copy of Sage yet. You can still upload a PDF
      and study as a guest in this browser.
    </p>
  );
}
