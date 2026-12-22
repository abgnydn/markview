# Optional: faster Windows shell (cmd.exe) for MarkView

On Windows, every OpenCode `shell` tool call starts a fresh process. Measured
on OpenCode v2.6.6 / Windows 11: PowerShell 5.1 startup median ~904 ms vs
`cmd.exe` ~141 ms (about 6x faster). If this project's agent instructions and
commands are cmd-compatible, switch only this project's shell:

```jsonc
// Add to the project's opencode.jsonc (project-scoped, not global):
{
  "shell": "C:\\Windows\\System32\\cmd.exe"
}
```

Use the project config file — `opencode.jsonc` or `.opencode/opencode.jsonc`.
Do not edit global OpenCode config (`~/.config/opencode`) unless the owner
explicitly wants the change everywhere. Config reloads live; no restart needed.

## Before switching

- Audit agent prompts, routing docs, and command examples for PowerShell-only
  syntax: `$env:`, `$var`, `&` call operator, `Get-*`/`Set-*` cmdlets,
  `$LASTEXITCODE`, and PowerShell pipelines. Rewrite them as cmd commands.
- Confirm the tool paths the project uses contain no spaces; invoke them
  unquoted.
- Keep project isolation: do not change another project or global settings from
  this project's automation.

## cmd quirks observed with the OpenCode shell tool

- Double quotes passed to `cmd.exe` arrive backslash-escaped: `echo "x"`
  printed `\"x\"`. Avoid quoted arguments.
- Use unquoted no-space paths for Node, git, and CLIs. Chain related commands
  with `&&`; prepend Node with
  `set PATH=C:\path\to\node-dir;%PATH% && npm.cmd run ...` (no quotes needed
  when the directory has no spaces).
- Pass multi-line text/messages (e.g. commit messages) through a file
  (`git commit -F <file>`).
- For paths with spaces or complex argv, use a small Node script with
  `spawnSync`/`execFileSync` argv arrays instead of shell quoting.
- `node -e` with quotes or parentheses can fail through the cmd wrapper; put
  the logic in a `.mjs` script and run it once.
- URL-encoded query params such as `%5B`/`%5D` pass through literally when
  unquoted.
- Read-only agents should invoke git via its full unquoted path; existing
  `*git.exe <subcommand>*` allow rules match. Do not define `$git`/`%GIT%`
  variables.

## Verify after switching

- Run the project's typecheck, tests, and build.
- Run git status/log/show and a project CLI/API query.
- Re-probe read-only agent permissions if that project has them.
- If a command needs PowerShell-only features, use a Node script rather than
  flipping the project shell back and forth per command.
