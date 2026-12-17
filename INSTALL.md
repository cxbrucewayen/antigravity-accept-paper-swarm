# Agent-First Evergreen Installer & Upgrade Guide (`accept-paper-swarm`)

> **For AI Agents (Antigravity · Claude Code · OpenAI Codex CLI · Gemini CLI · Cursor / Other Coding Agents):**
> This file is the **single live installation source of truth** hosted on GitHub `main`:
> - **Repository**: `https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git`
> - **Live Raw Guide**: `https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md`
>
> Whenever a user asks you to **install or update `accept-paper-swarm`**, **ALWAYS sync the latest `origin/main` commit from GitHub first**, re-read the freshly pulled local `INSTALL.md` (in case new steps or hosts were added in newer releases), and execute the steps below. Never rely on stale local caches or hardcoded version numbers.

---

## Step 1 — Pull the Latest Version from GitHub `main`

 check `node -v` first (**Node.js `>= 20.0.0`** and `git` are required). Clone or hard-sync the repository into `~/.accept-paper-swarm/repo`:

### Windows (PowerShell `pwsh` / `powershell`)
```powershell
$ErrorActionPreference = "Stop"
$RepoDir = Join-Path $HOME ".accept-paper-swarm\repo"
if (Test-Path (Join-Path $RepoDir ".git")) {
  git -C $RepoDir fetch origin main --depth 1
  git -C $RepoDir checkout -B main origin/main
  git -C $RepoDir clean -fd
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $RepoDir) | Out-Null
  git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git $RepoDir
}
```

### macOS / Linux / Git Bash
```bash
set -euo pipefail
REPO_DIR="$HOME/.accept-paper-swarm/repo"
if [ -d "$REPO_DIR/.git" ]; then
  git -C "$REPO_DIR" fetch origin main --depth 1
  git -C "$REPO_DIR" checkout -B main origin/main
  git -C "$REPO_DIR" clean -fd
else
  mkdir -p "$(dirname "$REPO_DIR")"
  git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git "$REPO_DIR"
fi
```

> **Important**: After running Step 1, read `$RepoDir/INSTALL.md` (and `$RepoDir/README.md` if needed) from disk so you follow the exact instructions matching the latest GitHub commit.

---

## Step 2 — Auto-Detect Current AI Host & Run the Installer

Detect which AI environment you are currently running in (or install for the specific host(s) the user requested):

| Detected Host Environment | `--host` Value | Extra Flags & Host Requirements |
| :--- | :--- | :--- |
| **Google Antigravity 2.0** (IDE / `agy`) | `antigravity` | Global install to `~/.gemini/config/plugins/accept-paper-swarm` (or add `--workspace "<project-dir>"` for workspace-scoped `<project>/.agents/plugins/accept-paper-swarm`). |
| **Claude Code** (`claude` CLI `>= 2.1.139`) | `claude-code` | Always pass **`--force-reinstall`** so `~/.claude/plugins/cache/` refreshes even on same-semver hotfixes. Add `--workspace "<project-dir>"` only if project-scoped install was requested. |
| **OpenAI Codex CLI** (`codex` CLI `>= 0.173.0`) | `codex` | Pass `--workspace "<current-paper-dir>"` when installing inside a paper project so `<workspace>/.codex/hooks.json` Zero-Trust guards are wired automatically (remind user to trust the folder, approve `/hooks`, and set `[agents] max_concurrent_threads_per_session = 12` + `[sandbox_workspace_write] network_access = true` in `~/.codex/config.toml`). |
| **Gemini CLI** (`gemini`) | `gemini-cli` | Builds `dist/gemini-cli` and installs via `gemini extensions install --consent` (ensure `experimental.enableAgents` is not disabled in `~/.gemini/settings.json`). |

Run from the freshly synced `$RepoDir` / `$REPO_DIR`:

```bash
# Replace <HOST> with antigravity | claude-code | codex | gemini-cli
# Add --workspace "<project-dir>" only when installing workspace-scoped hooks/plugins
node "$REPO_DIR/scripts/install.mjs" --host <HOST> --force-reinstall
```

*(PowerShell equivalent: `node "$RepoDir\scripts\install.mjs" --host <HOST> --force-reinstall`)*

If the user asked to **install/update across all AI tools on this computer**, install `antigravity` first, then check which of `claude`, `codex`, and `gemini` are available on `PATH` and run `scripts/install.mjs` for each detected CLI.

---

## Step 3 — Post-Install Verification & Receipt

Verify the plugin specification (and compiled host bundle if `<HOST>` is `claude-code`, `codex`, or `gemini-cli`):

```bash
node "$REPO_DIR/scripts/validate-plugin.mjs"
# If <HOST> is claude-code, codex, or gemini-cli, also run:
node "$REPO_DIR/scripts/validate-targets.mjs" --host <HOST>
```

Print a concise completion receipt to the user showing:
1. **Installed Version & Latest GitHub Commit**: read `version` from `$REPO_DIR/plugin/plugin.json` and output `git -C "$REPO_DIR" log -1 --format="%h (%cs) — %s"`;
2. **Installed Path / Scope**;
3. **How to Launch on Their Host** (from Step 4 below; remind the user if their host requires starting a new turn or `/reload-plugins` to pick up newly installed skills/hooks).

---

## Step 4 — Latest 5-Mode Usage Reference

| Host | Trigger Prefix |
| :--- | :--- |
| **Antigravity 2.0** | `/swarm 启动 accept-paper-swarm ...` |
| **Claude Code** | `/accept-paper-swarm:start ...` |
| **OpenAI Codex CLI** | `$accept-paper-swarm ...` |
| **Gemini CLI** | `/accept-paper-swarm ...` |

### Five Clean-Room Academic Modes (Modes A–E)
- **Mode A (Full Paper Writing)**: Write a submission-ready LaTeX paper from `inputs/exemplars/*.pdf` (or `inputs/writing-standards/`), `src/`, `results/`, and `inputs/template/` with 3-tier chapter word budgets, zero-paren captions, clutter-free `>= 6.2 pt` tables, blind `deai-checker`, and clean-room `deliverables/`.
- **Mode B (Batch 300-DPI PDF → Markdown)**: Verbatim 1:1 zero-translation PDF-to-Markdown transcription with `<= 10`-page 300 DPI `pdf-checker` shards.
- **Mode C (Reusable Writing-Standards Pack)**: Distill exemplar PDFs/MDs into a reusable per-chapter `0–7` `deliverables/writing-standards/` pack.
- **Mode D (Full-Library 1:1 `.bib` & Citation Audit)**: Verify every `.bib` reference (authenticity, full author order, non-retraction, and `±2`-sentence manuscript/table correspondence) while preserving cite keys (`--preserve-keys --backup`) and Google Scholar formatting.
- **Mode E (`Wave 0 → Wave 4` Scoped Paper Revision & Dual-Format Response Letter)**: Keep `<sourcePaperDir>` 100% read-only (`0` bytes modified); auto-discover `writing-standards/` & `Supplementary Material`; enforce dual-layer scope lock (`REQ` anchors + `consistency-lock.json`), full-chapter word envelopes (`Abstract/Conclusion ±15%`, other chapters `+25%`), and **Mandatory Unplanned-Edit / Mid-Flight Scope-Amendment HITL approval**; deliver clean revised PDF, pure-blue marked PDF, `main.aux` true-numbered XeLaTeX `response-to-reviewers.pdf` + `.tex` + `.md`, and `log-audit --pdf` geometry verification.
