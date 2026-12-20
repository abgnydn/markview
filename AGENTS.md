# MarkView agent guidance

Read [CLAUDE.md](CLAUDE.md), [ARCHITECTURE.md](ARCHITECTURE.md), and [CONTRIBUTING.md](CONTRIBUTING.md) before making changes. Follow their engineering and security conventions.

## Ownership

Maintain the local-first Markdown editor across web, desktop and share worker. Prioritize data integrity, privacy, security, accessibility, reliability and maintainability. Keep strict TypeScript and vanilla CSS. Avoid unnecessary dependencies and incomplete implementations.

## Workflow

- Inspect current main, existing issues and pull requests before starting.
- Use focused branches and pull requests; document the reason, tests and risks.
- Run the repository verification commands in CLAUDE.md, including relevant browser and regression tests. Report checks not run.
- Treat Markdown, plugin inputs and imported documents as untrusted. Preserve explicit opt-in network boundaries.
- Report suspected exploitable security defects privately, not in public issues.
- Obtain owner approval before destructive operations or production-impacting changes. Main pushes trigger deployment.
- Keep documentation aligned with implementation; track verified debt and avoid duplicate issues.
