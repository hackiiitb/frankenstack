"use client";

/** Last-resort boundary for errors in the root layout itself. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#110f0d", color: "#eee7dc", fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <div style={{ maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 18 }}>FrankenStack failed to load</h1>
          <p style={{ color: "#b3a797", fontSize: 14 }}>Reload the page. Your saved blueprint is kept in this browser.</p>
          <button type="button" onClick={reset} style={{ marginTop: 12, padding: "8px 14px", background: "#e8925a", color: "#110f0d", border: 0, borderRadius: 6, fontWeight: 600 }}>
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
