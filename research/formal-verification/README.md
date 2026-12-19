# Formal verification research

Independent of production builds. Tracks #222.

## Experiment 1: canonical scheme policy

Model an already parsed, canonical ASCII URL scheme as a finite input. Accept exactly `http`, `https`, `mailto` for links; reject all others. Relative URLs, fragments, asset URLs, parsing, normalization and HTML serialization are outside this initial model. This is a research policy, not a replacement for the existing sanitizer.

Required properties:
- Soundness: acceptance implies membership in the allowed set.
- Completeness: each allowed scheme is accepted.
- Determinism: identical input produces identical output.
- Rejection: unknown, empty and noncanonical inputs are rejected.

Reference cases: http/https/mailto accepted; javascript/data/vbscript/file/asset/empty/HTTP rejected in this canonical-input model.

## Rattle feasibility

Inspect upstream documentation and license, pin a revision, identify trusted compiler and proof-checker boundaries, and establish reproducible build commands before executing experimental tooling. Implement the finite policy and machine-check soundness/completeness if supported. Record actual checker output and counterexamples. Compare with equivalent TypeScript tests.

## Exit criteria

A reproducible proof check or documented feasibility blocker; explicit assumptions; no claim of full sanitizer correctness; no production dependency, release workflow change or deployment. Any integration requires separate review.
