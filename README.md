# Agent Skills

A collection of skills for coding agents, starting with a workflow for keeping a Flutter app’s user manual in sync with its interface.

## Skills in this collection

### Flutter manual from E2E

`flutter-manual-from-e2e` guides an agent through writing end-to-end tests that drive the app, check what the user sees, and capture screenshots for an illustrated PDF manual. It includes Flutter web browser helpers, Serverpod fixture examples, and a Russian LaTeX template. [Read the skill](skills/flutter-manual-from-e2e/SKILL.md).

Example request after installation

> Use flutter-manual-from-e2e to document how a new user signs in and creates their first record. Capture both screens from the tests and build the PDF.

## How to install

With Node.js and npm installed, run this command from the project where you want to use the skill. Replace `OWNER/REPO` with the owner and repository name from this collection’s GitHub URL.

```sh
npx skills add OWNER/REPO --skill flutter-manual-from-e2e --agent codex
```

To install from a local checkout for use across projects, run this from the collection’s root directory.

```sh
npx skills add . --skill flutter-manual-from-e2e --agent codex --global
```

For Claude Code, use `--agent claude-code`. The `--global` flag makes a skill available across projects. [Skills CLI documentation](https://github.com/vercel-labs/skills).

## Recommended skills

### Humanizer

Humanizer edits AI-sounding prose while preserving the writer’s meaning and voice. Install it directly from [blader/humanizer](https://github.com/blader/humanizer).

```sh
npx skills add blader/humanizer --skill humanizer --agent codex --global
```
