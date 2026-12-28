# Motion and animation

## Easing and triggers

- Use the custom curves below for enter, exit, and on-screen moves instead of the built-in CSS eases.
- On rapidly triggered UI, use transitions or springs, never keyframes. Use `@starting-style` for JS-free entry.
- Never animate keyboard-initiated actions or interactions repeated 100 or more times a day.
- Never transition theme switches.

## Springs and gestures

- On release, hand off velocity and project momentum with the gesture formulas, then snap to the nearest snap point.
- Gate hover motion behind `@media (hover: hover) and (pointer: fine)`.

## Motion for React

- Keep simple hover, fade, and accordion states in CSS. Use Motion only where CSS cannot express the result.
- On content and marketing pages, use `LazyMotion` with `m` from `motion/react-m`.
- Layout distortion fix: set `borderRadius` and `boxShadow` via `style` and add `layout` to distorted children.
- Motion's `x`, `y`, and `scale` shorthands run on the main thread. Animate the full `transform` string when hardware acceleration matters.

## Review

- When reviewing an animation diff, report only motion findings.
- Block on `ease-in`, `scale(0)`, `transition: all`, keyframes on rapid UI, ungated hover, or an easy GPU fix.
- Also block on animated keyboard or high-frequency actions and on UI durations over 300ms without a reason.
- Report each finding with `file:line` and Before, After, Why, in impact order, and end with Block or Approve.
- For codebase-wide animation work, map the stack, tokens, and frequency, report ranked findings, and edit only the items the user selects.

## Easing curves

- `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for enter and exit.
- `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for on-screen moves and morphs.
- `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` for iOS-like sheets and drawers.
- Use `ease` for hover and color, and `linear` for constant motion such as marquees and progress.

## Timing

- Press and release: slow and linear while the user decides (hold-to-delete: 2s linear), then fast ease-out on release (about 200ms).
- Stagger items 30 to 80ms apart and cap the choreography so the last item lands within the total duration.
- Durations: press 100 to 160ms, tooltip and small popover 125 to 200ms, dropdown 150 to 250ms, modal and drawer 200 to 300ms.
- Make an exit about 20% faster than its enter.
- Default spring for Motion: `{ type: 'spring', duration: 0.5, bounce: 0.2 }`.

## Gesture formulas

- For APIs that accept normalized velocity, use `gestureVelocity / (target - current)`. Return zero when `target === current`.
- For raw-velocity APIs such as Motion, pass gesture velocity in the units the API expects, not the normalized value.
- Momentum projection: `project(v, d = 0.998) = (v / 1000) * d / (1 - d)` for velocity per second and `0 < d < 1`.
- Snap target is the nearest snap point to `position + projection`.
- For `dim > 0`, rubber-banding is `f(overshoot, dim, k = 0.55) = (overshoot * dim * k) / (dim + k * |overshoot|)`.
- Commit to a drag direction only after about 10px of movement. Decompose 2D drag into independent X and Y springs.

## Accessibility signals

- `prefers-reduced-transparency`: raise opacity and drop blur.
- `prefers-contrast: more`: use a solid background and a defined border.
