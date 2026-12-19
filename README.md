![Commander for DeepSeek Harness — One group chat for your AI agents](docs/images/commander-en.webp)

[**简体中文**](docs/lang/README_ZH.md) · [Install](#install-in-dsh) · [Quickstart](#create-bots-and-start-a-group) · [12 CLIs](#dispatch-to-external-clis) · [Help](#questions-and-delivery-retries)

[![npm version](https://img.shields.io/npm/v/dsh-agent-conductor?color=2563eb)](https://www.npmjs.com/package/dsh-agent-conductor) [![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Commander** (`dsh-agent-conductor`) brings multi-agent group chat to **DeepSeek Harness (DSH)**. Put Codex, Claude Code, OpenCode and your DSH models in one conversation. The supervisor Bot can delegate tasks in parallel and summarize the replies.

> **Can we ship the CSV import?** Ask Patch to review the diff and Scout to check the tests. Summarize the risks. No edits.

![Release review in Commander. Codex flags a risk of data loss, Claude Code spots a missing test and the DeepSeek supervisor recommends holding the release.](docs/images/group-chat-en.png)

*Example conversation rendered with Commander components and sample data. In DSH, your workspace list stays on the left.*

## Install in DSH

Configure a model in DSH first. **No external CLI is required** to start a group with model Bots.

In **Plugins → Installed → Add plugin**, paste the repository URL and install. Restart DSH if prompted, then open **Commander · Chats & Bots** in the sidebar.

```text
https://github.com/MJorgin/dsh-agent-conductor
```

Or install from your terminal into the desktop profile.

```sh
dsh plugin --profile desktop add github:MJorgin/dsh-agent-conductor
```

Check **Plugins** for **0.8.0 or later**. This version adds DSH access checks to all Commander HTTP routes. Native group chat was tested on DSH 0.2.3-alpha.2. [Release notes](https://github.com/MJorgin/dsh-agent-conductor/releases) · [npm package](https://www.npmjs.com/package/dsh-agent-conductor)

## Create Bots and start a group

1. **Create a supervisor.** In **Bots → Create Bot**, select a DSH model and give it a nickname and role. Create two more Bots for review and testing. They can use the same model, different models or [CLI connections](#add-a-cli-bot-to-a-group).
2. **Create a group.** Select **+ → Create group**, add the Bots and choose a **model Bot** as supervisor. Link the project workspace for file-based tasks, then select **Create and open**.
3. **Try a task with no setup files.** Paste the example below without an `@` mention. The supervisor receives it first. Open **Assignments** in the chat header to see who did what.

```text
A CSV import replaces all contacts, even if the file is empty.
Ask one teammate to find the main risk and another to design a test.
Wait for both replies. In two sentences, tell me whether to ship.
```

### Who replies?

| Your message | Who receives it |
| --- | --- |
| No Bot mention | The supervisor, who can delegate and summarize |
| `@Patch` or several mentions | Only the selected group members |
| **Everyone** in the `@` picker | Every Bot in the group, including the supervisor |
| Direct message | That Bot in its own conversation |

| Pick a teammate | Check the results |
| --- | --- |
| ![The mention picker shows Bots, files and chats above the composer](docs/images/group-mention-en.png) | ![The task board shows two returned assignments and a link to each result](docs/images/group-details-en.png) |
| Type `@`, move with ↑ ↓ and press Enter to insert. Esc closes the picker. | Open **Assignments → View result** and choose **Follow up in group** to quote a result in a draft. |

The native DSH composer supports attachments, file and session references, and Skills. The recipient control shows who will reply. Click a Bot's avatar to mention it or start a direct chat.

## Dispatch to external CLIs

Commander supports **12 CLIs** including Codex, Claude Code, OpenCode, Gemini CLI, Cursor CLI, Copilot CLI, Qwen Code, Kimi CLI, Grok CLI, TraeCode, WorkBuddy and [Oh My Pi](https://github.com/can1357/oh-my-pi#install) (`omp`).

### Add a CLI Bot to a group

1. Install and sign in to the CLI you want. In **CLI connections** at the bottom of Commander, choose **Add connection**. Use PATH detection or enter an absolute executable path.
2. Save and select **Check**. This checks the executable only. Each CLI handles its own sign-in, quota and tool permissions. Several Bots can share a connection. Codex also supports choosing a model.
3. Choose **Create CLI Bot** on the saved connection. Add that Bot as a member via the group's avatar stack. Mention it directly or ask the supervisor to delegate.

<img src="docs/images/cli-connections-en.png" width="635" alt="Saved Codex and Claude Code connections, each with a linked Bot and a Create CLI Bot action">

CLI Bots take **text tasks**. To work on a file, link the workspace and include its path in the prompt. A dispatch can include relevant text from the current conversation, project rules and the Bot's general preferences.

### Dispatch a separate task

Open **Fleet → Fleet activity** to track `conductor_dispatch` runs, inspect output or stop a task. **Connect** and **Dispatch** prepare editable DSH drafts. Include the context the CLI needs and check the workspace before sending.

The default timeout is **30 minutes**. Choose **60** or **120 minutes** for longer jobs, or pass `timeoutMinutes: 60` or `timeoutMinutes: 120` to `conductor_dispatch`. On timeout, the result includes the last 4,000 characters or fewer from each output stream. The fleet log saves these excerpts, completed-run summaries and your retention setting locally.

### Supervisor review and rework

In a group, the supervisor can attach `acceptanceCriteria` to each item passed to `conductor_delegate`. After a member returns a result, the supervisor reviews that assignment with `conductor_review_assignment`: `approve` accepts it, while `reject` requires a `reviewNote` and concrete `fixInstructions`, and automatically starts the next round with the same member or with `reassignTo`. A rework prompt includes the acceptance criteria, the review note and the fix instructions; for CLI Bots or when the work is reassigned to another member, it also includes a bounded excerpt (up to 4,000 characters) of the previous output. Reviews for the same member are serialized.

`maxAttempts` (**1–5**, default **3**) can be set on one delegated task, for a new group (`create`), or for an existing group with the `max-attempts` command; each task keeps the limit it was created with. When a task reaches its limit, `reject` does not start another round: it returns `escalated` and asks the supervisor to use a question card so the user can choose to accept the current version, take over, or approve more work. Only after explicit user approval may the supervisor reject again with `allowExtraAttempt: true`; each such approval adds one round, up to the absolute cap of **8** rounds.

Delegation previews are capped at 4,800 characters. The plugin stores up to **20,000 characters** of each assignment's output, which the supervisor can page through with `conductor_read_assignment`; characters beyond that storage limit are not retained. Group details report the attempt number, `maxAttempts`, `reviewStatus` and truncated-output metadata so the supervisor knows when to read more or escalate.

## Navigate Commander

- Select **Commander** to open the current or most recently active group. **Pending** filters for questions, failed deliveries and preference suggestions. Select it again to clear the filter.
- **Bots** lets you edit profiles with the pencil icon or open a private chat. Reuse a Bot in multiple groups. Its display name includes the model, such as **Skipper-DeepSeek V4 Pro**.
- **Review** lets you paste a draft or pick a long reply with **Review this draft**. Choose a model Bot to leave feedback on a specific paragraph.
- **Ordinary DSH sessions** hide the middle column and bring back the model picker. Direct chats show the Bot's bound model or CLI.

### Questions and delivery retries

| When this happens | What to do |
| --- | --- |
| A model Bot needs clarification | Answer the question card beside the composer to resume the task. |
| Delivery stalls or times out | Open **View delivery and retry → Retry failed deliveries**. Only failed deliveries in the latest eligible round are retried. Available partial output is retained. |
| The model list won't load | Select **Reload models**. The form preserves your edits and saved binding. |
| You have a legacy group | Use **Groups → Legacy groups to upgrade**. Find original messages and task cards in **Group details → Archived group history**. |

### Interface language

Choose **English** or **中文** in **Settings → General → Language**. Names and past messages stay in their original language.

<details>
<summary>Bot portraits and model icons</summary>

Model pickers show the model logo, provider logo or an initial. Bot profiles and messages use round portraits. In **Change avatar**, choose a model portrait, a classic portrait or an upload. **Follow model** and **Follow CLI** restore automatic selection. [Artwork credits and terms](assets/models/NOTICE.md)

</details>

### Use the standalone Skill

<details>
<summary>Install the Python Skill from a checkout and preview a dispatch</summary>

From the repository root, copy the Skill into the project or use `~/.dsh/skills/conductor/` for global installation. The script uses the Python standard library. On Windows, use it for CLIs that only provide npm `.cmd` shims.

```sh
mkdir -p .dsh/skills/conductor
cp -R skills/conductor/. .dsh/skills/conductor/
python3 skills/conductor/scripts/dispatch.py doctor
python3 skills/conductor/scripts/dispatch.py --dry-run codex "Review this README for clarity."
```

For a live task, ask DSH to have Codex review the README or run the following command with Oh My Pi installed.

```sh
python3 skills/conductor/scripts/dispatch.py --timeout-minutes 60 omp "Review this README for clarity."
```

The Skill returns results to the calling session. Include files and acceptance criteria in the prompt. The plugin prefers the active workspace and falls back to `CONDUCTOR_CWD`. The script uses that variable when set. Set `CONDUCTOR_CODEX_MODEL` to override the Codex model. [Skill reference](skills/conductor/SKILL.md)

</details>

## Data and verification

Each group and direct chat has its own history in DSH. Set rules for one group or share project rules across groups linked to a workspace. Both take precedence over general Bot preferences. Edit preferences in the Bot profile or approve a suggestion before reusing it across groups.

Model requests and attachments go through the configured model connection. External tasks go to the selected CLI and its provider. Keep credentials out of prompts. All `/conductor` routes require DSH admission via `connection.admit` and an owner session. If DSH cannot verify access, Commander refuses the request.

```sh
npm test
python3 -m unittest discover -s tests
```

The cover illustration was generated with AI using the project's [captain](assets/captain.webp) as a reference. Group chat uses patterns and utilities from [DS-Bot](vendor/ds-bot/ORIGIN.md). [Fleet artwork](assets/crew-atlas.webp) · [Portrait credits](assets/models/NOTICE.md) · [MIT license for code](LICENSE)

If Commander saved you a round of copy-pasting between terminals, [give it a star](https://github.com/MJorgin/dsh-agent-conductor). [Feedback and bug reports](https://github.com/MJorgin/dsh-agent-conductor/issues) are welcome.
