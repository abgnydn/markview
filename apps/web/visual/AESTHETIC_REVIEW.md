# Standard aesthetic review

For every UI-affecting PR, run visual geometry checks and capture representative screenshots using the visual QA workflow. Review actual images, not just CI status. Use synthetic showcase documents only; never submit private user documents to external reviewers.

## Review rubric
Score each dimension 1–5 with screenshot evidence and a brief rationale:
- Artistic composition (20%)
- Typography and readability (20%)
- Atmosphere immersion (15%)
- Color harmony (15%)
- Visual hierarchy (10%)
- Spacing and balance (10%)
- Interface unobtrusiveness (10%)

Review mobile and desktop, light and dark, no atmosphere and representative paintings. Inspect suspicious contact-sheet findings at original resolution. Record commit, browser, viewport, theme, painting, artifact link, severity, and reproduction steps. Distinguish screenshot readiness failures from persistent defects.

## Acceptance
Geometry and existing automated assertions remain CI checks. Aesthetic review is a required maintainer review step for visual changes, but subjective scores are advisory and must not automatically block releases. Unresolved severe usability defects require explicit maintainer disposition. Record review as pending if screenshots cannot be inspected. Never claim review based on CI success alone.

## Initial regression targets
Investigate missing text in mobile captures, toolbar overlap, heading scale, decorative margins, icon visibility and painting composition. Verify findings before changing production CSS.

No external paid model API is required. A human or multimodal assistant may perform the review. 
