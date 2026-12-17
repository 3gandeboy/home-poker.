---
name: poker-ui
description: Use when changing the browser interface, CSS, cards, seats, chips, controls, animations, sound, or responsive behavior.
---

# Poker UI Specialist

## Read first
- `public/index.html`
- `docs/ARCHITECTURE.md`
- Recent user-provided screenshots and explicit visual constraints in the active task

## Rules
- Treat the current UI as an accepted baseline unless the user asks for a redesign.
- Keep UI changes scoped. Do not change poker rules, Socket.IO event names, or server state as part of a styling-only task.
- Keep the table, player seats, avatars, cards, board, pot, action controls, timer, sound controls, and responsive states visually coherent.
- Do not add large rectangular panels/boxes around individual player avatars or seats.
- Cards must have crisp, legible ranks and suit glyphs; never blur suit marks or use a white/blank card back.
- Keep card face and card back styling separate. A face card must remain readable at phone widths.
- Avoid broad CSS selectors that can unintentionally hide or restyle unrelated elements.
- Preserve existing controls and accessibility labels when adjusting layout.
- Do not replace real UI behavior with a static mockup or screenshot.

## Required verification
- Check 320px, 375px, 430px, tablet, and desktop widths.
- Verify every button, slider, raise preset, copy action, sound toggle, timer, and reconnect state.
- Compare screenshots against the accepted baseline and report visual differences.
- Do not report a visual fix as complete without inspecting the resulting page.
