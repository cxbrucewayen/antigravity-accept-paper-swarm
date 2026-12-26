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
| **Google Antigravity 2.0** (IDE / `agy`) | `antigravity` | Global install to `~/.gemini/config/plugins/accept-paper-swarm` (also available via `install.ps1` / `install.sh` with optional `-SkipTests` / `--skip-tests`; writes 40-char `gitCommitSha` into `~/.accept-paper-swarm/install-receipt.json`). Add `--workspace "<project-dir>"` for workspace-scoped `<project>/.agents/plugins/accept-paper-swarm` (workspace & `--dry-run` modes write 0 bytes to `~/.accept-paper-swarm`). |
| **Claude Code** (`claude` CLI `>= 2.1.139`) | `claude-code` | Always pass **`--force-reinstall`** so `~/.claude/plugins/cache/` refreshes even on same-semver hotfixes (wires `UserPromptSubmit` pre-prompt update check automatically). Add `--workspace "<project-dir>"` only if project-scoped install was requested. |
| **OpenAI Codex CLI** (`codex` CLI `>= 0.173.0`) | `codex` | Pass `--workspace "<current-paper-dir>"` when installing inside a paper project so `<workspace>/.codex/hooks.json` Zero-Trust guards + `UserPromptSubmit` pre-prompt update check are wired automatically (remind user to trust the folder, approve `/hooks`, and set `[agents] max_concurrent_threads_per_session = 12` + `[sandbox_workspace_write] network_access = true` in `~/.codex/config.toml`). |
| **Gemini CLI** (`gemini`) | `gemini-cli` | Builds `dist/gemini-cli` (wiring `BeforeAgent` pre-prompt update check) and installs via `gemini extensions install --consent` (ensure `experimental.enableAgents` is not disabled in `~/.gemini/settings.json`). |

Run from the freshly synced `$RepoDir` / `$REPO_DIR`:

```bash
# Replace <HOST> with antigravity | claude-code | codex | gemini-cli
# Add --workspace "<project-dir>" only when installing workspace-scoped hooks/plugins
node "$REPO_DIR/scripts/install.mjs" --host <HOST> --force-reinstall
```

*(PowerShell equivalent: `node "$RepoDir\scripts\install.mjs" --host <HOST> --force-reinstall`)*

If the user asked to **install/update across all AI tools on this computer**, install `antigravity` first, then check which of `claude`, `codex`, and `gemini` are available on `PATH` and run `scripts/install.mjs` for each detected CLI.

> **Unified 40-Character Install Receipt, `v1.8.0+` Pre-Use Self-Upgrade & `v1.9.0+` Zero-Config Smart Onboarding**:
> - Global installs via `scripts/install.mjs`, `install.ps1` (without `-Workspace`), and `install.sh` (without `--workspace`) all record `version` (`"1.9.0"`), full 40-char `gitCommitSha` (plus legacy 7-char `gitCommit`), `remoteUrl`, and `sourceRepoDir` into `~/.accept-paper-swarm/install-receipt.json` (while `--workspace` Antigravity installs and `--dry-run` strictly leave `~/.accept-paper-swarm` untouched).
> - Once on `v1.8.0+`, every new conversation that invokes `accept-paper-swarm` runs a Fail-Open pre-prompt GitHub update check (`< 1 ms` 15m warm cache, `<= 1.2s` timeout, 0 false alarms on local ahead-of-remote dev commits; set `APS_SELF_UPDATE_CHECK=0` for air-gapped environments). When a newer `origin/main` commit exists, Step 0.0 offers **Option A** (`aps-runtime-cli.mjs update upgrade --cwd "<project-dir>" --handoff-prompt "<task>" --json`) to pull `~/.accept-paper-swarm/src`, sync all receipt-installed hosts + active workspace hooks, save a 15-minute `0600` credential-redacted task handoff outside the paper workspace, and seamlessly resume the task without retyping!
> - On `v1.9.0+`, **Step 0.1** runs `< 50 ms` read-only `aps-runtime-cli.mjs guide intake` (`0` network, `0` subprocesses, `0` disk writes, and **0-plaintext boolean probes** for `OPENALEX_API_KEY` / `Firecrawl` / local TeX compilers with free CrossRef/OpenAlex/ar5iv/Unpaywall & Overleaf `.tex` fallback reassurance): veterans with ready assets fast-pass in `<= 2` lines, while beginners in an empty folder can pick **Option A** (`guide init-folders`) to create Mode A–E empty directories + `inputs/README-素材摆放指南.md` with **100% zero overwrite**, and every non-question turn ends with a `<= 6`-line host-exact `👉 下一步推荐` card (`guide next`).

---

## Step 3 — Post-Install Verification, `< 200 ms` 4-Host 7-Check Doctor & Receipt

Verify the plugin specification (including 3-color DFS 0-cycle hooks DAG & 18-role registry parity), compiled host bundle (if `<HOST>` is `claude-code`, `codex`, or `gemini-cli`), and `< 200 ms` 4-host installation health via `--doctor`:

```bash
node "$REPO_DIR/scripts/validate-plugin.mjs"
# If <HOST> is claude-code, codex, or gemini-cli, also run:
node "$REPO_DIR/scripts/validate-targets.mjs" --host <HOST>
# Fast 0-Token 0-network 4-host split-brain, update-cache & toolchain health check (< 200 ms):
node "$REPO_DIR/scripts/install.mjs" --doctor
```

*(PowerShell equivalent: `node "$RepoDir\scripts\install.mjs" --doctor` — checks 7 probes: `install-receipt.json` 7/40-char SHA vs. all 4 host directories for `HOST_VERSION_TEAR`, in-process `PreToolUse` + `pre-prompt-update.mjs` hook no-op latency, `response-template.sty` SHA-256, TeX/PDF `PATH` binaries, `~/.accept-paper-swarm/{styles,diagnostics}/` health, and local `SELF_UPDATE_CACHE` status.)*

> **Permanent User Asset Preservation Across Upgrades, `--force-reinstall` & `--uninstall`**:
> `scripts/install.mjs` (including `--force-reinstall` and `--uninstall`), `install.ps1` / `install.sh`, and `uninstall.ps1` / `uninstall.sh` clean only host plugin installation directories and `~/.accept-paper-swarm/marketplaces/` staging caches. **They permanently preserve `~/.accept-paper-swarm/styles/` (personal style profiles + `snapshots/<id>/gen-XXX` backups) and `~/.accept-paper-swarm/diagnostics/` (redacted bug reports + cross-paper `optimization-backlog.md`).**

Print a concise completion receipt to the user showing:
1. **Installed Version & Latest GitHub Commit**: read `version` from `$REPO_DIR/plugin/plugin.json` and output `git -C "$REPO_DIR" log -1 --format="%h (%cs) — %s"` (confirm `install.mjs --doctor` passed with zero `HOST_VERSION_TEAR`);
2. **Installed Path / Scope** (and note that `~/.accept-paper-swarm/{styles,diagnostics}/` user assets remain intact);
3. **How to Launch on Their Host** (from Step 4 below; remind the user if their host requires starting a new turn or `/reload-plugins` to pick up newly installed skills/hooks).

---

## Step 4 — Latest 5-Mode Usage Reference

| Host | Trigger Prefix |
| :--- | :--- |
| **Antigravity 2.0** | `/swarm 启动 accept-paper-swarm ...` |
| **Claude Code** | `/accept-paper-swarm:start ...` |
| **OpenAI Codex CLI** | `$accept-paper-swarm ...` |
| **Gemini CLI** | `/accept-paper-swarm ...` |

### Five Clean-Room Academic Modes (Modes A–E) + Smart Onboarding (`guide intake/next`) + Personal Style Profiles
> **Tip for First-Time Users (`v1.9.0+`)**: You can launch directly inside an **empty folder** (for example `<Trigger Prefix> 我想写论文` or `<Trigger Prefix> 怎么开始返修`) without pre-configuring API keys or local TeX Live—Step 0.1 `guide intake` will offer **Option A** (`guide init-folders`, 100% zero overwrite) to create the clean empty input folders + `inputs/README-素材摆放指南.md`, or **Option B** to write directly from a generic top-venue baseline, and every completed turn appends a `<= 6`-line host-matched `👉 下一步推荐` chaining card (`guide next`).

- **Mode A (Full Paper Writing)**: Write a submission-ready LaTeX paper from `inputs/exemplars/*.pdf` (or `inputs/writing-standards/`), `src/`, `results/`, and `inputs/template/` with pre-write 3-state personal style selection (`~/.accept-paper-swarm/styles/*.style.json` or project `inputs/author-styles/*.style.json`), 3-tier chapter word budgets, zero-paren captions, clutter-free `>= 6.2 pt` tables, blind `deai-checker` (pinhole-synced on active style rules), clean-room `deliverables/`, post-delivery dual-track retro, and post-delivery Overleaf hand-edited `.bib` Mode D re-audit reminders.
- **Mode B (Batch 300-DPI PDF → Markdown)**: Verbatim 1:1 zero-translation PDF-to-Markdown transcription with `<= 10`-page 300 DPI `pdf-checker` shards (objective transcription — bypasses personal style prompt automatically).
- **Mode C (Reusable Writing-Standards Pack)**: Distill exemplar PDFs/MDs into a reusable per-chapter `0–7` `deliverables/writing-standards/` pack (supports pre-write personal style selection to align example/anti-pattern taste while preserving objective exemplar statistics).
- **Mode D (Full-Library 1:1 `.bib` & Citation Audit)**: Verify every `.bib` reference (authenticity, full author order, non-retraction, and `±2`-sentence manuscript/table correspondence) while preserving cite keys (`--preserve-keys --backup`) and Google Scholar formatting (bypasses personal style prompt automatically).
- **Mode E (`Wave 0 → Wave 4` Scoped Paper Revision & Dual-Format Response Letter)**: Keep `<sourcePaperDir>` 100% read-only (`0` bytes modified); select/lock personal style profile; auto-discover `writing-standards/` & `Supplementary Material`; enforce dual-layer scope lock (`REQ` anchors + `consistency-lock.json`), full-chapter word envelopes (`Abstract/Conclusion ±15%`, other chapters `+25%`), and **Mandatory Unplanned-Edit / Mid-Flight Scope-Amendment HITL approval**; deliver clean revised PDF, pure-blue marked PDF, `main.aux` true-numbered XeLaTeX `response-to-reviewers.pdf` + `.tex` + `.md`, `log-audit --pdf` geometry verification, and half-page post-delivery dual-track retro.
