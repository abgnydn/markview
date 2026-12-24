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

`tla/SchemePolicy.tla` models all 256 inputs to the byte classifier. Codes 1,
2 and 3 represent `http`, `https` and `mailto`. TLC checks that the modeled
classifier returns 0 or 1, accepts only those three codes and accepts each of
them. The TypeScript fixture checks canonical string classification separately.
The models do not establish that URL normalization, the Rattle implementation
or the production Markdown sanitizer implements this specification.

## Reproduce the checks

Run the TypeScript reference cases with Bun 1.3.13:

```bash
bun test research/formal-verification/url-policy.test.ts
```

Download `tla2tools.jar` from the [TLA+ v1.7.4 release](https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4)
and verify its SHA-256 (`936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`),
then run the same models as the formal research workflow. Set `TLC_JAR` to
the absolute path of the downloaded jar.

```bash
cd research/formal-verification/tla
java -cp "$TLC_JAR" tlc2.TLC -workers 2 -config Editor.cfg Editor.tla
java -cp "$TLC_JAR" tlc2.TLC -workers 2 -config Collaboration.cfg Collaboration.tla
java -cp "$TLC_JAR" tlc2.TLC -workers 2 -config SchemePolicy.cfg SchemePolicy.tla
```

TLC checked 30 distinct editor states, 144 distinct collaboration states and
256 distinct classifier states without violations. The editor model covers two
documents and at most four revisions per document. The collaboration model
covers three peers across two rooms with three modeled updates. These bounds
and the modeled actions define the scope of the results.

In temporary model copies, changing code 3 to reject produced a `Completeness`
counterexample at code 3, and changing the default to accept produced a
`Soundness` counterexample at code 0.

## Rattle feasibility

The workflow pins [Anthropic Rattle at `3237c14`](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56).
Upstream licenses the code under Apache 2.0 subject to component notices.
Rattle targets x86-64 Linux without glibc. Its source-to-MIR front end is
trusted, and the proof checker depends on the Rust toolchain. Upstream reports
four to six hours to bootstrap the compiler on 12 cores with 32 GiB of RAM.
It describes both tools as research previews with known limitations.

The `antt` job in [formal research run 50494080893](https://github.com/abgnydn/markview/actions/runs/50494080893)
passed its check of the isolated specification at `816d348`. Its five lemmas
cover selected codes. The Rattle compiler and its implementation-refinement
contract remain unverified.

## Exit criteria

A reproducible proof check or documented feasibility blocker; explicit assumptions; no claim of full sanitizer correctness; no production dependency, release workflow change or deployment. Any integration requires separate review.
