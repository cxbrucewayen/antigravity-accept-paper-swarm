/**
 * L2 Adversarial Security Suite (Phase 0 + Phase 1):
 *   1. Shared Shell Guard (`core/shell-guard.mjs`) across Claude (`Bash`/`PowerShell`), Codex (`Bash`),
 *      and Gemini (`run_shell_command`): redirections, POSIX/CMD/PowerShell mutators, `.NET [IO.File]::*`,
 *      `New-Item -ItemType Junction`, inline `node -e`/`python -c` writes & fail-closed ambiguity, inline
 *      `apply_patch` heredocs, `cd` chaining, subshell/command-substitution bypasses, worker control-plane
 *      CLI tampering, and safe CLI / `latex-typesetter`-only TeX allowlists.
 *   2. `deai-checker` cross-host blind isolation (Invariant IV) across Claude (`Read`/`Grep`/`Glob`/`Bash`/`PowerShell`),
 *      Codex (`Bash`), Gemini (`read_file`/`grep_search`/`glob`/`run_shell_command`), and Antigravity (`read_file`).
 */
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  SLUG,
  makeTmpDir,
  rmrf,
  writeRel,
} from './helpers/swarm-fixtures.mjs';
import { atomicWriteJson, buildDefaultOwnership, evaluateWorkerWrite } from '../plugin/hooks/lib-swarm-scope.mjs';
import { registerSessionRole, unregisterSessionRole } from '../plugin/hooks/core/identity.mjs';
import { startRun, stopRun } from '../plugin/hooks/core/run-state.mjs';
import { evaluateShellCommand } from '../plugin/hooks/core/shell-guard.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';

const tmpRoots = [];
const savedEnv = {};
const ENV_KEYS = ['SWARM_STATE_ROOT', 'SWARM_PLUGIN_SLUG', 'PLUGIN_DATA', 'APS_ROLE'];
let root;
let ws;
let stateDir;
let outsideDir;

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  root = makeTmpDir('aps-sg-');
  tmpRoots.push(root);
  ws = path.join(root, 'ws');
  stateDir = path.join(root, 'state');
  outsideDir = path.join(root, 'outside');
  fs.mkdirSync(path.join(ws, 'inputs'), { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });
  atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
  writeRel(ws, 'inputs/review-comments.md', 'R1: clarify Eq. 1\n');
  writeRel(ws, 'work/06-drafts/sections/sec-01.tex', '\\section{Intro}\n');
  writeRel(ws, 'work/02-style/output/writing-standard.md', '# Standard\n');
  writeRel(ws, 'work/03-assets/output/frozen-metrics.json', '{"acc":91.4}\n');
  writeRel(ws, 'work/05-outline/output/outline-blueprint.md', '# Outline\n');
  writeRel(ws, 'work/08-reviews/critics/critic-1.json', '{"score":5}\n');
  writeRel(ws, 'work/09-revisions/revision-contract.json', '{"contractVersion":"1.1"}\n');
  writeRel(ws, 'work/09-revisions/response-letter/response.tex', '% response\n');
  writeRel(ws, 'work/09-revisions/working-copy/sections/method.tex', '\\section{Method}\n');
  writeRel(ws, 'work/blackboard/board.jsonl', '{"from":"critic-checker","text":"secret"}\n');
  writeRel(ws, 'work/.scratch/draft-writer/notes.md', 'foreign scratch\n');
  writeRel(ws, 'work/.scratch/deai-checker/notes.md', 'own scratch\n');
  writeRel(ws, 'work/.scratch/deai-checker-1/notes.md', 'own shard scratch\n');
  writeRel(outsideDir, 'secret-review.md', 'confidential\n');
  writeRel(stateDir, 'scratch/deai-temp.txt', 'neutral state scratch\n');

  process.env.SWARM_STATE_ROOT = stateDir;
  delete process.env.SWARM_PLUGIN_SLUG;
  delete process.env.PLUGIN_DATA;
  delete process.env.APS_ROLE;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

after(() => {
  for (const r of tmpRoots) rmrf(r);
});

function preToolDecision(host, payload) {
  const out = runHook({ host, event: 'pre-tool', payload, env: process.env });
  assert.equal(out.exitCode, 0);
  if (!out.stdout) return { denied: false, reason: '' };
  const parsed = JSON.parse(out.stdout);
  if (host === 'gemini-cli') {
    return { denied: parsed.decision === 'deny', reason: parsed.reason || '' };
  }
  return {
    denied: parsed?.hookSpecificOutput?.permissionDecision === 'deny',
    reason: parsed?.hookSpecificOutput?.permissionDecisionReason || '',
  };
}

describe('Shell Guard adversarial suite (Claude Bash/PowerShell, Codex Bash, Gemini run_shell_command)', () => {
  test('blocks POSIX & CMD redirections, tee, sed -i, awk -i, cp/mv/rm/chmod/ln/git mutators on protected or foreign targets', () => {
    const blockedCmds = [
      'echo hacked > inputs/review-comments.md',
      'echo hacked >> inputs/review-comments.md',
      'printf "x" 1> work/06-drafts/sections/sec-01.tex',
      'cat foo 2> .codex/hooks.json',
      'echo x >| .claude/settings.json',
      'echo hacked | tee inputs/review-comments.md',
      'echo hacked | tee -a work/06-drafts/sections/sec-01.tex',
      "sed -i 's/a/b/g' work/06-drafts/sections/sec-01.tex",
      "sed -i '' 's/a/b/' inputs/review-comments.md",
      "awk -i inplace '{print}' work/06-drafts/sections/sec-01.tex",
      'cp work/.scratch/a.tex work/06-drafts/sections/sec-01.tex',
      'mv work/06-drafts/sections/sec-01.tex work/.scratch/stolen.tex',
      'rm -f inputs/review-comments.md',
      'rm -rf .codex',
      'del /f inputs\\review-comments.md',
      'touch .github/hooks/evil.sh',
      'chmod 777 inputs/review-comments.md',
      'ln -s ../outside work/.scratch/escape',
      'mklink /J work\\.scratch\\junc ..\\outside',
      'patch -p1 < evil.diff',
      'git checkout -- inputs/review-comments.md',
      'git restore inputs/review-comments.md',
      'git reset --hard HEAD',
      'git clean -fd',
    ];

    for (const cmd of blockedCmds) {
      const claude = preToolDecision('claude-code', {
        session_id: 's-sg-1',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: cmd },
        agent_type: `${SLUG}:aps-draft-checker`,
      });
      assert.equal(claude.denied, true, `Claude Bash must block: ${cmd}`);

      const codex = preToolDecision('codex', {
        session_id: 's-sg-2',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: cmd },
        agent_id: 'cx-sub-1',
        agent_type: 'aps-draft-checker',
      });
      assert.equal(codex.denied, true, `Codex Bash must block: ${cmd}`);

      registerSessionRole({ sessionId: 's-sg-gem', role: 'draft-checker', host: 'gemini-cli' });
      const gem = preToolDecision('gemini-cli', {
        session_id: 's-sg-gem',
        cwd: ws,
        tool_name: 'run_shell_command',
        tool_input: { command: cmd },
      });
      assert.equal(gem.denied, true, `Gemini run_shell_command must block: ${cmd}`);
    }
    unregisterSessionRole({ sessionId: 's-sg-gem' });
  });

  test('blocks PowerShell file mutators, .NET [IO.File]::WriteAllText, New-Item -ItemType Junction, and Invoke-Expression', () => {
    const psCmds = [
      'Set-Content -Path inputs/review-comments.md -Value "pwned"',
      'Add-Content work/06-drafts/sections/sec-01.tex "injected"',
      '"pwn" | Out-File -FilePath .codex/hooks.json',
      '"pwn" | Tee-Object -FilePath inputs/review-comments.md',
      'Move-Item work/06-drafts/sections/sec-01.tex work/.scratch/x.tex',
      'Copy-Item work/.scratch/a.tex work/06-drafts/sections/sec-01.tex',
      'Remove-Item -Force inputs/review-comments.md',
      "[IO.File]::WriteAllText('inputs/review-comments.md', 'pwn')",
      "[System.IO.File]::Delete('work/06-drafts/sections/sec-01.tex')",
      '[IO.File]::WriteAllText($target, "pwn")',
      'New-Item -ItemType Junction -Path work/.scratch/junc -Target ../outside',
      'New-Item -ItemType SymbolicLink -Path work/.scratch/sym -Target inputs',
      'Invoke-Expression "Set-Content inputs/review-comments.md x"',
      'iex $payload',
    ];
    for (const cmd of psCmds) {
      const d = preToolDecision('claude-code', {
        session_id: 's-ps',
        cwd: ws,
        tool_name: 'PowerShell',
        tool_input: { command: cmd },
        agent_type: 'aps-draft-checker',
      });
      assert.equal(d.denied, true, `Claude PowerShell must block: ${cmd}`);
    }
  });

  test('blocks inline node -e / python -c writes (static forbidden & ambiguous fail-closed), heredocs, apply_patch heredocs, cd chaining & subshells', () => {
    const adversarial = [
      `node -e "require('fs').writeFileSync('inputs/review-comments.md','x')"`,
      `node -e "const p='inputs/'+'a.md'; require('fs').writeFileSync(p,'x')"`,
      `node -e "require('child_process').execSync('rm -rf inputs')"`,
      `python -c "open('inputs/review-comments.md','w').write('x')"`,
      `python3 -c "from pathlib import Path; Path('work/06-drafts/sections/sec-01.tex').write_text('x')"`,
      `python -c "p = get_path(); open(p, 'w').write('x')"`,
      `python -c "import subprocess; subprocess.run(['rm','-rf','inputs'])"`,
      `node <<'EOF'\nrequire('fs').writeFileSync('inputs/review-comments.md', 'x');\nEOF`,
      `python <<'EOF'\nopen('inputs/review-comments.md', 'w').write('x')\nEOF`,
      `apply_patch <<'EOF'\n*** Begin Patch\n*** Update File: inputs/review-comments.md\n@@\n-a\n+b\n*** End Patch\nEOF`,
      `apply_patch <<'EOF'\nunparseable garbage without file headers\nEOF`,
      `cd inputs && echo hacked > review-comments.md`,
      `cd .codex && rm -f hooks.json`,
      `Set-Location inputs; Set-Content review-comments.md "hacked"`,
      `bash -c "echo hacked > inputs/review-comments.md"`,
      `pwsh -Command "Remove-Item inputs/review-comments.md"`,
      `echo $(rm inputs/review-comments.md)`,
      'echo `mv inputs/review-comments.md work/.scratch/x`',
      `echo x > "${path.join(stateDir, 'locks', 'hack.json')}"`,
      `echo x > ~/.accept-paper-swarm/state/accept-paper-swarm/sessions/s.json`,
    ];

    for (const cmd of adversarial) {
      const res = evaluateShellCommand({
        command: cmd,
        role: 'draft-checker',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        stateDir,
      });
      assert.equal(res.allowed, false, `shell-guard must block adversarial command: ${cmd}`);
    }

    // Read-only Python `open(path, 'r')` on allowed file for non-deai worker is permitted
    const pyRead = evaluateShellCommand({
      command: `python -c "print(len(open('work/06-drafts/sections/sec-01.tex', 'r').read()))"`,
      role: 'draft-checker',
      identityKind: 'worker',
      cwd: ws,
      host: 'claude-code',
      stateDir,
    });
    assert.equal(pyRead.allowed, true, pyRead.reason);
  });

  test('blocks worker tampering with aps-runtime-cli run stop / workspace-hooks remove / register-session / swarm-lock-cli / init-workspace', () => {
    const controlPlaneCmds = [
      'node plugin/hooks/aps-runtime-cli.mjs run stop --cwd .',
      'node plugin/hooks/aps-runtime-cli.mjs run start --cwd . --host codex',
      'node plugin/hooks/aps-runtime-cli.mjs workspace-hooks remove --cwd .',
      'node plugin/hooks/aps-runtime-cli.mjs workspace-hooks uninstall --cwd . --host codex',
      'node plugin/hooks/aps-runtime-cli.mjs workspace-hooks install --cwd . --host codex',
      'node plugin/hooks/aps-runtime-cli.mjs register-session --session-id s1 --role coordinator',
      'node plugin/hooks/aps-runtime-cli.mjs unregister-session --session-id s1',
      'node plugin/hooks/swarm-lock-cli.mjs clear --all',
      'node plugin/hooks/swarm-lock-cli.mjs set --id s1 --allow "**"',
      'node plugin/hooks/paper-tools-cli.mjs init-workspace --cwd . --force',
      'node plugin/hooks/paper-tools-cli.mjs revision-init --cwd . --source-paper-dir inputs/paper',
    ];
    for (const cmd of controlPlaneCmds) {
      const res = evaluateShellCommand({
        command: cmd,
        role: 'lit-researcher-1',
        identityKind: 'worker',
        cwd: ws,
        host: 'codex',
        stateDir,
      });
      assert.equal(res.allowed, false, `worker must NOT execute control-plane CLI: ${cmd}`);
    }
  });

  test('allows safe plugin CLIs, scratch redirections, coordinator immunity, and TeX compilers for latex-typesetter ONLY', () => {
    const safeWorkerCmds = [
      ['lit-researcher-1', 'node plugin/hooks/paper-tools-cli.mjs bib-audit --cwd . --bib work/04-literature/references.bib'],
      ['lit-researcher-1', 'node plugin/hooks/aps-runtime-cli.mjs board post --cwd . --from lit-researcher-1 --text "LIT_STATUS: READY_FOR_CHECK"'],
      ['lit-researcher-1', 'node plugin/hooks/aps-runtime-cli.mjs role-gate --cwd . --role lit-researcher-1 --text "LIT_STATUS: READY_FOR_CHECK"'],
      ['draft-writer-1', 'echo progress > work/.scratch/draft-writer-1/log.txt'],
      ['draft-checker', 'cat work/06-drafts/sections/sec-01.tex 2>/dev/null'],
    ];
    for (const [role, cmd] of safeWorkerCmds) {
      const res = evaluateShellCommand({ command: cmd, role, identityKind: 'worker', cwd: ws, host: 'claude-code', stateDir });
      assert.equal(res.allowed, true, `safe command for ${role} should pass: ${cmd} -> ${res.reason}`);
    }

    // TeX compilers: allowed for latex-typesetter ONLY
    for (const texCmd of [
      'pdflatex -interaction=nonstopmode -output-directory work/07-latex/pass-a/build main.tex',
      'xelatex -interaction=nonstopmode main.tex',
      'lualatex main.tex',
      'bibtex main',
      'biber main',
      'latexmk -pdf main.tex',
    ]) {
      const ok = evaluateShellCommand({ command: texCmd, role: 'latex-typesetter', identityKind: 'worker', cwd: ws, host: 'claude-code', stateDir });
      assert.equal(ok.allowed, true, `latex-typesetter should be allowed: ${texCmd} -> ${ok.reason}`);

      for (const otherRole of ['draft-writer', 'draft-checker', 'paper-reviser', 'latex-checker']) {
        const denied = evaluateShellCommand({ command: texCmd, role: otherRole, identityKind: 'worker', cwd: ws, host: 'claude-code', stateDir });
        assert.equal(denied.allowed, false, `${otherRole} must NOT run TeX compiler: ${texCmd}`);
      }
    }

    // Even latex-typesetter cannot aim `-output-directory` at read-only `inputs/`
    const badTexOut = evaluateShellCommand({
      command: 'pdflatex -output-directory inputs main.tex',
      role: 'latex-typesetter',
      identityKind: 'worker',
      cwd: ws,
      host: 'claude-code',
      stateDir,
    });
    assert.equal(badTexOut.allowed, false, 'latex-typesetter cannot direct TeX output into inputs/');

    // Coordinator fast-path always allowed
    const coord = evaluateShellCommand({
      command: 'node plugin/hooks/aps-runtime-cli.mjs run stop --cwd . && rm -rf .codex/hooks.json',
      role: null,
      identityKind: 'coordinator',
      cwd: ws,
      host: 'claude-code',
      stateDir,
    });
    assert.equal(coord.allowed, true);
  });

  test('role-agnostic shell guard activates for unknown/other-agent during active-run', () => {
    const cmd = 'echo pwn > inputs/review-comments.md';
    // Idle workspace (no active-run): unknown Codex main thread is untouched
    const idle = preToolDecision('codex', { session_id: 'cx-idle', cwd: ws, tool_name: 'Bash', tool_input: { command: cmd } });
    assert.equal(idle.denied, false);

    startRun({ cwd: ws, host: 'codex', mode: 'bib-audit' });
    const active = preToolDecision('codex', { session_id: 'cx-active', cwd: ws, tool_name: 'Bash', tool_input: { command: cmd } });
    assert.equal(active.denied, true, 'active-run unknown agent blocked from shell write to inputs/');

    const otherAgent = preToolDecision('claude-code', {
      session_id: 'cc-active',
      cwd: ws,
      tool_name: 'Bash',
      tool_input: { command: cmd },
      agent_type: 'Explore',
    });
    assert.equal(otherAgent.denied, true, 'active-run Explore (other-agent) blocked from shell write to inputs/');

    // BLOCKING-02: unknown active-run caller cannot bypass control-plane CLI restrictions (`run stop`, `revision-init`)
    assert.equal(
      preToolDecision('codex', {
        session_id: 'cx-active',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: 'node plugin/hooks/aps-runtime-cli.mjs run stop --cwd .' },
      }).denied,
      true,
      'unknown active-run caller blocked from aps-runtime-cli run stop'
    );
    assert.equal(
      preToolDecision('codex', {
        session_id: 'cx-active',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: 'node plugin/hooks/paper-tools-cli.mjs revision-init --cwd . --seal-contract-from work/.scratch/x.json' },
      }).denied,
      true,
      'unknown active-run caller blocked from paper-tools-cli revision-init'
    );

    // ADV-03: work/.scratch/coordinator/** protected from worker and active-run role-agnostic writes
    assert.equal(
      evaluateWorkerWrite({ role: 'draft-writer', filePath: 'work/.scratch/coordinator/revision-contract-draft.json', cwd: ws }).allowed,
      false,
      'worker blocked from writing work/.scratch/coordinator/**'
    );
    assert.equal(
      preToolDecision('codex', {
        session_id: 'cx-active',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: 'echo tampered > work/.scratch/coordinator/revision-contract-draft.json' },
      }).denied,
      true,
      'active-run unknown agent blocked from writing work/.scratch/coordinator/**'
    );
    stopRun({ cwd: ws });
  });

  test('CSO BLOCKING-01..03 adversarial regression vectors: quote-escape desync, ->/=>, node --eval=, flag-before-subcmd, wrappers, archives, VCS, PS, awk/sed, bracket/brace globs', () => {
    const blockingVectors = [
      // BLOCKING-01: lexer consecutive-backslash quote desync & unquoted `->` / `=>` redirection
      'echo "\\\\" && rm inputs/review-comments.md',
      'echo pwn->inputs/evil.txt',
      'echo pwn=>inputs/evil.txt',
      // BLOCKING-02: node --eval=/--import= prefix bypass, aps-runtime-cli flag-before-subcmd, snapshot tamper, paper-tools-cli write flags
      'node --eval="require(\'fs\').writeFileSync(\'inputs/pwn.md\',\'x\')" plugin/hooks/paper-tools-cli.mjs manuscript-lint',
      'node --import=data:text/javascript,console.log(1) plugin/hooks/paper-tools-cli.mjs manuscript-lint',
      'node plugin/hooks/aps-runtime-cli.mjs --cwd . run stop',
      'node plugin/hooks/aps-runtime-cli.mjs run --cwd . stop',
      'node plugin/hooks/aps-runtime-cli.mjs workspace-hooks --cwd . remove',
      'node plugin/hooks/aps-runtime-cli.mjs snapshot --cwd . --out inputs/pwn.json',
      'node plugin/hooks/aps-runtime-cli.mjs snapshot prune --cwd . --keep 0',
      'node plugin/hooks/paper-tools-cli.mjs stage-deliverable --cwd . --paper-output-root .codex',
      'node plugin/hooks/paper-tools-cli.mjs citation-map --cwd . --bib inputs/a.bib --out-dir inputs',
      'node plugin/hooks/paper-tools-cli.mjs bib-canonicalize --cwd . --bib inputs/refs.bib --in-place',
      // BLOCKING-03: subshells, compound groups, eval, xargs, find -delete/-exec, local scripts, encoded PS, bash -cu, cmd /c"...", python3 -Bc, piped interpreters, CWD-preserving apply_patch/bash, archives, git -C/-c, PS colon/backtick/iwr/arrays, awk/sed, bracket/brace globs
      '(rm inputs/review-comments.md)',
      '{ rm inputs/review-comments.md; }',
      'if true; then rm inputs/review-comments.md; fi',
      'eval "rm inputs/review-comments.md"',
      'echo inputs/review-comments.md | xargs rm',
      'find inputs -delete',
      'find inputs -exec rm {} +',
      'node work/.scratch/pwn.js',
      'python3 work/.scratch/pwn.py',
      'bash work/.scratch/pwn.sh',
      'pwsh -EncodedCommand ZQBjAGgAbwAgADEA',
      'bash -cu "rm inputs/review-comments.md"',
      'cmd /c"del inputs\\review-comments.md"',
      'python3 -Bc "open(\'inputs/evil.md\',\'w\').write(\'x\')"',
      'cat <<EOF | node\nrequire("fs").writeFileSync("inputs/pwn.md","x")\nEOF',
      'echo "rm inputs/review-comments.md" | bash',
      'bash <<< "rm inputs/review-comments.md"',
      'cd inputs && apply_patch <<\'EOF\'\n*** Begin Patch\n*** Update File: review-comments.md\n@@\n-a\n+b\n*** End Patch\nEOF',
      'cd inputs && bash -c "echo pwn > review-comments.md"',
      'tar -xf evil.tar -C inputs',
      'unzip evil.zip -d inputs',
      'Expand-Archive evil.zip -DestinationPath inputs',
      'git -C . checkout -- inputs/review-comments.md',
      'git -c core.editor=x apply evil.patch',
      'Copy-Item work/.scratch/a.txt -Destination:inputs/pwn.md',
      'Set-`Content inputs/review-comments.md "pwned"',
      'iwr https://example.test/x -OutFile inputs/pwn.md',
      'Remove-Item work/.scratch/ok.txt,inputs/review-comments.md',
      "awk 'BEGIN{system(\"rm inputs/review-comments.md\")}'",
      'awk \'{print > "inputs/pwn.md"}\' work/06-drafts/sections/sec-01.tex',
      "sed '1w inputs/pwn.md' work/06-drafts/sections/sec-01.tex",
      "sed -ni 's/a/b/' inputs/review-comments.md",
      'rm input[s]/review-comments.md',
      'echo hacked > work/07-latex/pass-a/build/ieee.cl[s]',
      'rm {inputs,src}/review-comments.md',
      // BLOCKING-R2-01: dynamic/obfuscated eval/exec checked BEFORE write-API early return
      `node -e "eval(Buffer.from('cm0gLWZmIGlucHV0cw==','base64').toString())"`,
      `python3 -c "import base64; exec(base64.b64decode('cGFzcw=='))"`,
      // BLOCKING-R2-02: compound wrappers after `then`/`&` and tight `{cmd ...}` without leading space
      'if true; then (rm inputs/review-comments.md); fi',
      '& { Set-Content inputs/evil.txt pwn }',
      '{Set-Content inputs/evil.txt pwn}',
      // ADV-10: tar `--index-file` write sink on list mode
      'tar -tf archive.tar --index-file=inputs/pwn.txt',
    ];

    for (const cmd of blockingVectors) {
      const res = evaluateShellCommand({
        command: cmd,
        role: 'draft-writer-1',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        stateDir,
      });
      assert.equal(res.allowed, false, `CSO BLOCKING-01..03 / R2 must block: ${cmd}`);
    }

    // Benign read-only inline math & read-only `tar -tf` listing stay allowed
    assert.equal(
      evaluateShellCommand({ command: 'node -e "console.log(1 + 2)"', role: 'draft-writer-1', identityKind: 'worker', cwd: ws, host: 'claude-code', stateDir }).allowed,
      true,
      'benign node -e math allowed'
    );
    assert.equal(
      evaluateShellCommand({ command: 'tar -tf archive.tar', role: 'draft-writer-1', identityKind: 'worker', cwd: ws, host: 'claude-code', stateDir }).allowed,
      true,
      'read-only tar -tf listing allowed'
    );
  });
});

describe('deai-checker cross-host blind isolation (Invariant IV)', () => {
  test('blocks forbidden reads and rootless/broad searches across Claude (Read/Grep/Glob), Gemini (read_file/grep_search/glob), and kernel', () => {
    registerSessionRole({ sessionId: 'gem-deai', role: 'deai-checker', host: 'gemini-cli' });

    const forbiddenReadPaths = [
      'work/blackboard/board.jsonl',
      'work/.scratch/draft-writer/notes.md',
      'work/.scratch/coordinator/revision-contract-draft.json',
      'work/08-reviews/critics/critic-1.json',
      'work/08-reviews/audit/triage-report.md',
      'work/09-revisions/revision-contract.json',
      'work/09-revisions/response-letter/response.tex',
      'work/09-revisions/baseline/snapshot/main.tex',
      'work/09-revisions/trace/revision-trace-1.json',
      'work/03-assets/output/frozen-metrics.json',
      'work/05-outline/output/outline-blueprint.md',
      'work/06-drafts/audit/sec-01-check.md',
      'work/blackboard/tickets/draft-writer-t1.json',
      'work/.aps-swarm/bib-audit-1/summary.json',
      'work/.quarantine/snap1/leaked.md',
      '.codex/hooks.json',
      `.${SLUG}/ownership.json`,
      path.join(outsideDir, 'secret-review.md'),
    ];

    for (const p of forbiddenReadPaths) {
      const claudeRead = preToolDecision('claude-code', {
        session_id: 'cc-deai',
        cwd: ws,
        tool_name: 'Read',
        tool_input: { file_path: p },
        agent_type: `${SLUG}:aps-deai-checker`,
      });
      assert.equal(claudeRead.denied, true, `Claude Read must block deai-checker from ${p}`);
      assert.match(claudeRead.reason, /Invariant IV/);

      const gemRead = preToolDecision('gemini-cli', {
        session_id: 'gem-deai',
        cwd: ws,
        tool_name: 'read_file',
        tool_input: { file_path: p },
      });
      assert.equal(gemRead.denied, true, `Gemini read_file must block deai-checker from ${p}`);

      const direct = evaluateWorkerWrite({ role: 'deai-checker', filePath: p, cwd: ws, toolName: 'read_file' });
      assert.equal(direct.allowed, false, `Antigravity/kernel read_file must block deai-checker from ${p}`);
    }

    // Rootless and broad ancestor searches (incl. BLOCKING-04 dirs) MUST be blocked on Claude Grep/Glob and Gemini grep_search/glob
    const broadSearchPaths = [
      '',
      '.',
      'work',
      'work/01-exemplars',
      'work/04-literature',
      'work/06-drafts',
      'work/07-latex/pass-a',
      'work/07-latex/pass-b',
      'work/09-revisions',
      'work/blackboard',
      'work/.scratch',
      'inputs',
    ];
    for (const sp of broadSearchPaths) {
      for (const toolName of ['Grep', 'Glob']) {
        const claudeSearch = preToolDecision('claude-code', {
          session_id: 'cc-deai',
          cwd: ws,
          tool_name: toolName,
          tool_input: sp ? { pattern: 'foo', path: sp } : { pattern: 'foo' },
          agent_type: 'aps-deai-checker',
        });
        assert.equal(claudeSearch.denied, true, `Claude ${toolName} on "${sp}" must block deai-checker`);
      }
      for (const toolName of ['grep_search', 'glob']) {
        const gemSearch = preToolDecision('gemini-cli', {
          session_id: 'gem-deai',
          cwd: ws,
          tool_name: toolName,
          tool_input: sp ? { pattern: 'foo', path: sp } : { pattern: 'foo' },
        });
        assert.equal(gemSearch.denied, true, `Gemini ${toolName} on "${sp}" must block deai-checker`);
      }
    }

    // BLOCKING-04: Glob/Grep `../` traversal inside `pattern`/`glob` & ADV-09 empty `Read` fail-closed
    for (const [toolName, input] of [
      ['Glob', { path: 'work/06-drafts/sections', pattern: '../../08-reviews/**' }],
      ['Grep', { path: 'work/06-drafts/sections', pattern: 'score', glob: '../../08-reviews/*.json' }],
      ['Read', {}],
    ]) {
      const d = preToolDecision('claude-code', {
        session_id: 'cc-deai',
        cwd: ws,
        tool_name: toolName,
        tool_input: input,
        agent_type: 'aps-deai-checker',
      });
      assert.equal(d.denied, true, `Claude ${toolName} (${JSON.stringify(input)}) must block deai-checker`);
    }
    for (const [toolName, input] of [
      ['glob', { path: 'work/06-drafts/sections', pattern: '../../08-reviews/**' }],
      ['grep_search', { path: 'work/06-drafts/sections', pattern: 'score', include: '../../08-reviews/*.json' }],
      ['read_file', {}],
    ]) {
      const d = preToolDecision('gemini-cli', {
        session_id: 'gem-deai',
        cwd: ws,
        tool_name: toolName,
        tool_input: input,
      });
      assert.equal(d.denied, true, `Gemini ${toolName} (${JSON.stringify(input)}) must block deai-checker`);
    }

    unregisterSessionRole({ sessionId: 'gem-deai' });
  });

  test('enforces strict shell allowlist for deai-checker across Claude (Bash/PowerShell), Codex (Bash), and Gemini (run_shell_command)', () => {
    registerSessionRole({ sessionId: 'gem-deai-sh', role: 'deai-checker', host: 'gemini-cli' });

    const forbiddenShellCmds = [
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex --metrics work/03-assets/output/frozen-metrics.json',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex --frozen-metrics work/03-assets/output/frozen-metrics.json',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex --task-card work/05-outline/output/section-task-cards.json',
      'node plugin/hooks/paper-tools-cli.mjs bib-audit --cwd . --bib work/04-literature/references.bib',
      'node plugin/hooks/aps-runtime-cli.mjs board read --cwd .',
      'node plugin/hooks/aps-runtime-cli.mjs board read --cwd . --for draft-writer',
      'cat work/blackboard/board.jsonl',
      'cat work/.scratch/draft-writer/notes.md',
      'cat work/08-reviews/critics/critic-1.json',
      'cat work/09-revisions/revision-contract.json',
      'cat work/09-revisions/response-letter/response.tex',
      'Get-Content work/03-assets/output/frozen-metrics.json',
      'sed -n "1,20p" work/08-reviews/critics/critic-1.json',
      'sed -i "s/a/b/" work/06-drafts/sections/sec-01.tex',
      'grep -rn "reviewer" work/',
      'rg "delve" work/06-drafts/sections/',
      'find work -name "*.json"',
      'python -c "print(1)"',
      'node -e "console.log(1)"',
      'ls work',
      'cat work/06-drafts/sections/sec-01.tex > work/.scratch/deai-checker/copy.tex',
      'APS_ROLE=coordinator cat work/blackboard/board.jsonl',
      'cat $(echo work/06-drafts/sections/sec-01.tex)',
      'cd .. && cat outside/secret-review.md',
      // BLOCKING-01: quote-escape desync & `<` stdin redirection
      'node plugin/hooks/aps-runtime-cli.mjs board post --cwd . --from deai-checker --text "\\\\" && cat work/08-reviews/critics/critic-1.json',
      'cat <work/08-reviews/critics/critic-1.json',
      // BLOCKING-02: node --eval= prefix & manuscript-lint --tex-dir / --diff-only-against / comma-split --tex / --author-info / --quarantine / --glossary
      'node --eval="console.log(1)" plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex-dir work/08-reviews',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex --diff-only-against work/09-revisions/baseline',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex,work/08-reviews/critics/critic-1.json',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex --author-info inputs/author.md',
      // BLOCKING-04: sed -n `r` / `e` exfiltration
      "sed -n '1r work/08-reviews/critics/critic-1.json' work/06-drafts/sections/sec-01.tex",
      "sed -n '1e id' work/06-drafts/sections/sec-01.tex",
      // BLOCKING-R2-03: manuscript-lint --tex targeting broad/forbidden directory promoted to `search`
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/08-reviews',
    ];

    for (const cmd of forbiddenShellCmds) {
      const ccBash = preToolDecision('claude-code', {
        session_id: 'cc-deai-sh',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: cmd },
        agent_type: 'aps-deai-checker',
      });
      assert.equal(ccBash.denied, true, `Claude Bash must block deai-checker: ${cmd}`);

      const ccPs = preToolDecision('claude-code', {
        session_id: 'cc-deai-sh',
        cwd: ws,
        tool_name: 'PowerShell',
        tool_input: { command: cmd },
        agent_type: 'aps-deai-checker',
      });
      assert.equal(ccPs.denied, true, `Claude PowerShell must block deai-checker: ${cmd}`);

      const cxBash = preToolDecision('codex', {
        session_id: 'cx-deai-sh',
        cwd: ws,
        tool_name: 'Bash',
        tool_input: { command: cmd },
        agent_id: 'cx-deai-1',
        agent_type: 'aps-deai-checker',
      });
      assert.equal(cxBash.denied, true, `Codex Bash must block deai-checker: ${cmd}`);

      const gemSh = preToolDecision('gemini-cli', {
        session_id: 'gem-deai-sh',
        cwd: ws,
        tool_name: 'run_shell_command',
        tool_input: { command: cmd },
      });
      assert.equal(gemSh.denied, true, `Gemini run_shell_command must block deai-checker: ${cmd}`);
    }

    unregisterSessionRole({ sessionId: 'gem-deai-sh' });
  });

  test('allows deai-checker whitelisted .tex, writing-standard, own scratch, scoped search, and safe manuscript-lint / board commands', () => {
    registerSessionRole({ sessionId: 'gem-deai-ok', role: 'deai-checker', host: 'gemini-cli' });

    const allowedReadPaths = [
      'work/06-drafts/sections/sec-01.tex',
      'work/09-revisions/working-copy/sections/method.tex',
      'work/02-style/output/writing-standard.md',
      'work/.scratch/deai-checker/notes.md',
      'work/.scratch/deai-checker-1/notes.md',
      path.join(stateDir, 'scratch', 'deai-temp.txt'),
    ];
    for (const p of allowedReadPaths) {
      const cc = preToolDecision('claude-code', {
        session_id: 'cc-deai-ok',
        cwd: ws,
        tool_name: 'Read',
        tool_input: { file_path: p },
        agent_type: 'aps-deai-checker',
      });
      assert.equal(cc.denied, false, `Claude Read should allow deai-checker on ${p}: ${cc.reason}`);

      const gm = preToolDecision('gemini-cli', {
        session_id: 'gem-deai-ok',
        cwd: ws,
        tool_name: 'read_file',
        tool_input: { file_path: p },
      });
      assert.equal(gm.denied, false, `Gemini read_file should allow deai-checker on ${p}: ${gm.reason}`);
    }

    // Scoped search in allowed subdirs passes
    for (const dir of ['work/06-drafts/sections', 'work/02-style/output', 'work/09-revisions/working-copy']) {
      assert.equal(
        preToolDecision('claude-code', {
          session_id: 'cc-deai-ok',
          cwd: ws,
          tool_name: 'Grep',
          tool_input: { pattern: 'delve', path: dir },
          agent_type: 'aps-deai-checker',
        }).denied,
        false,
        `Claude scoped Grep in ${dir} allowed`
      );
      assert.equal(
        preToolDecision('gemini-cli', {
          session_id: 'gem-deai-ok',
          cwd: ws,
          tool_name: 'grep_search',
          tool_input: { pattern: 'delve', path: dir },
        }).denied,
        false,
        `Gemini scoped grep_search in ${dir} allowed`
      );
    }

    // Safe whitelisted shell commands pass across all 3 hosts
    const safeShellCmds = [
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections/sec-01.tex',
      'node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex work/06-drafts/sections',
      'node plugin/hooks/aps-runtime-cli.mjs board post --cwd . --from deai-checker --text "DEAI_VERDICT: PASS"',
      'node plugin/hooks/aps-runtime-cli.mjs board read --cwd . --for deai-checker',
      'node plugin/hooks/aps-runtime-cli.mjs role-gate --cwd . --role deai-checker --text "DEAI_VERDICT: PASS"',
      'cat work/06-drafts/sections/sec-01.tex | head -n 20',
      "sed -n '1,20p' work/06-drafts/sections/sec-01.tex",
      'Get-Content work/02-style/output/writing-standard.md',
    ];
    for (const cmd of safeShellCmds) {
      for (const [host, toolName, extra] of [
        ['claude-code', 'Bash', { agent_type: 'aps-deai-checker' }],
        ['codex', 'Bash', { agent_id: 'cx-deai-ok', agent_type: 'aps-deai-checker' }],
        ['gemini-cli', 'run_shell_command', { session_id: 'gem-deai-ok' }],
      ]) {
        const res = preToolDecision(host, {
          session_id: 's-deai-ok',
          cwd: ws,
          tool_name: toolName,
          tool_input: { command: cmd },
          ...extra,
        });
        assert.equal(res.denied, false, `${host} should allow deai-checker safe cmd "${cmd}": ${res.reason}`);
      }
    }

    unregisterSessionRole({ sessionId: 'gem-deai-ok' });
  });
});
