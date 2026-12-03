---
inclusion: fileMatch
fileMatchPattern: ["src/components/**/*.tsx", "src/app/**/*.tsx", "src/app/globals.css", "tailwind.config.ts"]
---

# Galvanic design system (UI work)

Follow DESIGN.md exactly. It is the single source of truth for the visual system.

#[[file:DESIGN.md]]

Hard rules when editing UI:

- Use the primitives in `src/components/ui.tsx` (Button, Panel, Badge, Toggle, Segmented, Score,
  CodeBlock, Modal, EmptyState). Do not invent a second button or card style.
- No eyebrow/kicker labels above headings, no section numbers, no gradient text, no glows, no emoji
  or unicode glyphs as icons (use lucide-react), no monospace outside code, paths, hashes and data.
- State colours (emerald/amber/rose/sky) only where they carry meaning; copper only for actions,
  selection and focus.
- Every view must fit a 390px phone with no horizontal scroll (`node scripts/e2e/mobile.mjs`).
- Inline scripts must keep working under the nonce CSP in `src/middleware.ts`.
