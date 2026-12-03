"use client";

import { useEffect } from "react";

/** Shown when a view crashes. The sandbox in localStorage is untouched, so a retry usually recovers. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[frankenstack] view crashed", error.digest ?? error.message);
  }, [error]);
  return (
    <main className="flex min-h-screen items-center justify-center bg-ash-950 p-6 text-ash-100">
      <div className="max-w-md rounded-lg border border-ash-800 bg-ash-900 p-6">
        <h1 className="text-lg font-semibold text-ash-50">This view stopped working</h1>
        <p className="mt-2 text-sm leading-relaxed text-ash-400">
          Your blueprint is still saved in this browser. Try the view again; if it keeps failing, use Reset Sandbox in the header.
        </p>
        {error.digest && <p className="mt-2 font-mono text-2xs text-ash-500">Error id {error.digest}</p>}
        <button type="button" onClick={reset} className="mt-4 rounded-md border border-copper-300/40 bg-copper-400 px-3.5 py-2 text-sm font-medium text-ash-950 hover:bg-copper-300">
          Try again
        </button>
      </div>
    </main>
  );
}
