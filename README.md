# dsh-agent-conductor

**Group chats, reusable Bots, and external CLI dispatch inside DeepSeek Harness.**

[简体中文](docs/lang/README_ZH.md) · [Install](#install-in-dsh) · [Interface language](#interface-language) · [Navigate Commander](#navigate-commander) · [CLI dispatch](#dispatch-to-external-clis)

[![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Three-column DSH workspace with the native sidebar, the Commander column, and a group conversation](docs/images/group-chat.png)

Commander sits between DSH's session list and the native conversation. Use the native composer to send attachments, reference files or sessions, and use Skills. The screenshots show a demo workspace in Chinese.

## Install in DSH

**Upgrade to 0.8.0 or later** for DSH access checks on all Commander HTTP routes. Verify the installed version in Plugins. See [npm](https://www.npmjs.com/package/dsh-agent-conductor) or [GitHub Releases](https://github.com/MJorgin/dsh-agent-conductor/releases) for packaged builds.

1. In DSH, open **插件** (Plugins) → **已安装** (Installed) → **添加插件** (Add plugin).
2. Enter `https://github.com/MJorgin/dsh-agent-conductor` as the source and install it.
3. Restart DSH if prompted, then open **Commander · Chats & Bots** (**指挥官 · 群聊与 Bot**) in the left sidebar.

The CLI equivalent installs the bundle into the desktop profile:

```sh
dsh plugin --profile desktop add github:MJorgin/dsh-agent-conductor
```

The native group-chat integration was tested with DSH 0.2.3-alpha.2. All `/conductor` routes require DSH host admission through `connection.admit` and an owner session. The panel denies access if verification is unavailable.

## Interface language

In DSH, open **Settings → General → Language** and choose **English** or **中文**. Commander switches with DSH, including group setup, Bot profiles, the mention picker, CLI connections, and delivery controls. Group names, Bot names, and conversation history remain in their original language.

## Navigate Commander

- Select **Commander · Chats & Bots** in the left sidebar to open the current or most recently active group. Start with **+** at the top of the middle column to create a Bot or group.
- Switch between **Groups**, **Bots**, and **Fleet** without leaving the conversation. Select **Pending** to see groups with questions, failed deliveries to retry, or suggested preferences to review. Select it again to show all groups.
- Select a group to open it, a Bot to chat privately, or the pencil icon to edit a Bot in **Bots**. Ordinary DSH sessions hide the Commander column and restore the model picker.

## Create Bots and start a group

1. Open **Bots → Create Bot**. Choose a DSH model or a saved CLI connection, then set a nickname, role, and avatar. A model Bot's display name combines its nickname and model, such as **小审-DeepSeek V4 Pro**. If the model list fails to load, choose **Reload models**. Your edits and saved binding stay intact.
2. Choose **+ → Create group** in the middle column. Select members, confirm the supervisor, and link a workspace if needed. Select **Create and open** to go straight into the new conversation. A Bot can join multiple groups.
3. Use the new group's starter guide or send your own task. Without a Bot mention, the supervisor replies and can delegate in parallel, wait for results, and summarize them. Type `@` to address one or more Bots, or choose **Everyone**. Select the recipients in the composer to add a mention to the draft. Bot direct chats display the Bot's model or CLI connection. Ordinary DSH sessions keep the model picker.
4. Open the avatar stack in the chat header to manage members, review assignments and delivery failures, or change group settings. Click a message avatar to mention that Bot or start a direct chat.

![The group-member picker opens above the DSH composer when typing an @ mention](docs/images/group-mention.png)

### Questions and delivery retries

When a model Bot asks for clarification during a task, answer in the question card next to the group composer. The Bot resumes that task with your answer.

If a delivery stalls or times out, open **View delivery and retry**, then click **Retry failed deliveries**. Available partial output stays with the failed result. The retry targets failed deliveries in the latest eligible round.

### Group details and history

The Commander column stays in place while group details open on the right. The **Assignments** tab shows each assignment, its status, and the Bot's result.

![The group details view displays completed assignments while the Commander column remains visible](docs/images/group-details.png)

Groups linked to the same workspace can share its saved project rules, which take precedence over general Bot preferences. Each group and direct chat has its own history. A Bot's general preferences can be edited in its profile. When a Bot suggests a new preference from a group conversation, you decide whether to save it for reuse.

The model picker shows the model’s logo, the provider logo, or an initial. Bot profiles and chat messages use round character portraits. In **Change avatar**, choose a model portrait, a classic crew portrait, or an uploaded image. **Follow model** or **Follow CLI** restores automatic selection. Your personal choice stays separate from the model picker. See the [portrait sources and usage terms](assets/models/NOTICE.md).

Use **Groups → Legacy groups to upgrade** to migrate an old group. Its original messages and task cards are available under **Group details → Archived group history**.

## Dispatch to external CLIs

### Add a CLI Bot to a group

Open **CLI connections** at the bottom of the middle column or choose a CLI in **Fleet**. Add and check a local CLI connection, with an optional absolute executable path and a 30-, 60-, or 120-minute default. Several Bots can share one connection. Sign-in and tool permissions are managed by the CLI. A Codex connection can also select a Codex model.

Select **Create CLI Bot** on a saved connection to preselect it. Add it as a group member and select a model Bot as the supervisor. You can mention the CLI Bot directly or have the supervisor delegate and summarize its result. CLI Bots accept text tasks, including paths to files in the group's workspace. Each dispatch uses context from the current conversation, applicable project rules, and the Bot's general preferences.

### Dispatch a separate task

Open **Fleet → Fleet activity** to see which CLIs DSH can find and follow runs started through `conductor_dispatch`. **Connect** and **Dispatch** open editable DSH drafts. Review the workspace and task before sending.

The bundle supports Codex, Claude Code, TraeCode, OpenCode, Gemini CLI, Cursor CLI, Kimi CLI, Qwen Code, Copilot CLI, WorkBuddy, Grok CLI, and Oh My Pi (`omp`). Install and sign in to the tools you plan to use. Detecting an executable only confirms that DSH can find it. Runs use the target CLI account's quota. [Oh My Pi installation](https://github.com/can1357/oh-my-pi#install)

Each dispatch defaults to **30 minutes**. For a long task, choose **60** or **120 minutes** in the Dispatch dialog, or pass `timeoutMinutes: 60` or `timeoutMinutes: 120` directly to `conductor_dispatch`. If the task times out, the tool returns the error along with bounded excerpts of stdout and stderr already received.

The fleet log shows recent runs and lets you inspect results or stop a running task. Completed-run summaries, the last 4,000 characters per stream for timed-out runs, and the retention setting are saved locally. The standalone Skill below writes results to its calling session.

### Use the standalone Skill

Copy the Skill into the project or global DSH skills directory. It uses Python's standard library.

```sh
mkdir -p .dsh/skills/conductor
cp -R skills/conductor/. .dsh/skills/conductor/
```

In a DSH conversation, try “Ask Codex to review this README.” From the terminal, you can check CLI availability with `doctor` and preview a dispatch with `--dry-run`.

```sh
python3 skills/conductor/scripts/dispatch.py doctor
python3 skills/conductor/scripts/dispatch.py --dry-run codex "Review this README for clarity."
python3 skills/conductor/scripts/dispatch.py --timeout-minutes 60 omp "Review this README for clarity."
```

The target CLI receives the task and a working directory. Include the relevant context, files, and acceptance criteria in the prompt.

<details>
<summary>Workspace, model, and Windows settings</summary>

- The bundle uses the active session's workspace first and falls back to `CONDUCTOR_CWD` when needed. The standalone script uses `CONDUCTOR_CWD` when set.
- Set `CONDUCTOR_CODEX_MODEL` to override the Codex model. See the [Skill reference](skills/conductor/SKILL.md) for configuration details.
- On Windows, use the standalone Skill for CLIs available only through npm `.cmd` shims.

</details>

## Data and verification

Group settings and history are stored by your DSH instance. Messages and attachments sent to a Bot use its configured model connection. Tasks sent to external CLIs go to those tools and their providers. Avoid including credentials in messages or dispatch prompts.

```sh
npm test
python3 -m unittest discover -s tests
```

Group chat borrows patterns and utilities from [DS-Bot](vendor/ds-bot/ORIGIN.md). The fleet uses [character art generated for this project](assets/crew-atlas.webp). The project is under the [MIT License](LICENSE).
