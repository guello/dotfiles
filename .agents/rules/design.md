# Frontend design

This file wins over the `frontend-design` skill.

## Direction

- When a request asks for more than 3 design variants, propose 3 built in the code and ask. The `/prototype` skill is exempt.

## Type

- Sans pairings: Geist + Geist Mono, Satoshi + JetBrains Mono, Cabinet Grotesk + Inter Tight, or GT America + IBM Plex Mono.
- When a serif is earned: PP Editorial New, GT Sectra, Tiempos, Recoleta, Canela, Domaine Display, EB Garamond, or Cormorant Garamond.

## Icons, classes, and copy

- Use one icon library, Phosphor, HugeIcons, Radix Icons, or Tabler over `lucide-react`, with one consistent stroke or weight. Never hand-roll SVG icon paths.
- In Tailwind projects, use canonical classes (`gap-3.5`, not `gap-[14px]`) when the configured scale has a matching value.
- UI copy is outside Simplified Technical English.

## Accessories

- Never add decorative status dots, fake version labels, weather strips, scroll cues, rotated portfolio text, or fake product screenshots.
- Never add generic Beta pills, decorative theme toggles, formulaic testimonial carousels, pricing towers, or footer farms.
- Never add stock rocket or shield metaphors, unless they serve real content.

## Redesigns

- Align optically: bottom-align CTAs across cards, align list start Y across columns, and nudge icons 1 to 2px.
- Never change URL slugs, nav labels, form field names, the logo, or legal copy unless asked.

## Verification

- Verify the changed screens on the running dev server per `rules/browser.md`.
