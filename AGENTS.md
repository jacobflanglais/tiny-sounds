# Tiny Sounds project guidance

For UI/UX tasks, consult the repository-local `ui-ux-pro-max` skill
(`.agents/skills/ui-ux-pro-max/SKILL.md`). Use its local research and review
checklists as supplemental guidance, not a replacement for the owner's
existing design standards skill or explicitly requested visual direction.
If recommendations conflict, the owner's design standards and the existing
Tiny Sounds conventions take precedence.

- Inspect the current design tokens and patterns in `design.css`, `styles.css`,
  `index.html` and `README.md` before making UI changes. Preserve the existing
  visual identity unless the owner requests a redesign.
- Prioritize large, forgiving toddler touch targets, clear immediate feedback,
  accessible labels and contrast, portrait/landscape layout, reduced motion,
  calm mode and a distinct adult settings experience. Preserve the parental
  gate, volume ceiling, offline use, recording privacy and sync behavior.
- Use the local Python search and selected relevant guidance. Do not install
  system packages, introduce runtime design dependencies, or persist a new
  theme/design system unless the task calls for it.
- For UI changes, verify the affected flow and responsive states; follow the
  release verification in `README.md` for runtime changes. Do not claim a
  physical-device test when only browser or automated checks were run.
