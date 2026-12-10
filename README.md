# dsh-agent-conductor

**Group chats, reusable Bots, and external CLI dispatch inside DeepSeek Harness.**

[简体中文](docs/lang/README_ZH.md) · [Install](#install-in-dsh) · [CLI dispatch](#dispatch-to-external-clis)

[![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Three-column DSH workspace with the native sidebar, the Commander column, and a group conversation](docs/images/group-chat.png)

The left column is DSH's workspace and session list. The middle column holds your groups and Bots. The right column uses DSH's conversation and composer, including attachments, references, and Skills. Screenshots use a demo workspace.

## Install in DSH

The screenshots show the three-column workspace in **0.7.1** from GitHub. The older **0.4.1** package on npm includes the fleet panel.

1. In DSH, open **插件** (Plugins) → **已安装** (Installed) → **添加插件** (Add plugin).
2. Enter `https://github.com/MJorgin/dsh-agent-conductor` as the source and install it.
3. Restart DSH if prompted, then open **指挥官 · 群聊与 Bot** in the left sidebar.

The CLI equivalent installs the bundle into the desktop profile:

```sh
dsh plugin --profile desktop add github:MJorgin/dsh-agent-conductor
```

The native group-chat integration was tested with DSH 0.2.3-alpha.2.

## Create Bots and start a group

1. Open **管理 Bot** (Manage Bots). Pick a DSH model connection and give the Bot a nickname, a role, and optionally an avatar. The display name combines the nickname and model, such as **小审-DeepSeek V4 Pro**.
2. Choose **创建群聊** (Create group) in the middle column. Select members, confirm the supervisor, and optionally link a workspace. A Bot can join multiple groups.
3. Send a task. The supervisor handles messages without an `@` mention and can delegate in parallel, wait for the results, and summarize them. Use `@` to address one or more Bots, or choose **所有人** (Everyone).
4. Open the avatar stack in the chat header to manage members, review assignments and delivery failures, or change group settings. Click a message avatar to mention that Bot or start a direct chat.

![The group-member picker opens above the DSH composer when typing an @ mention](docs/images/group-mention.png)

### Group details and history

The Commander column stays in place while group details open on the right. The **分工** tab shows each assignment, its status, and the Bot's result.

![The group details view displays completed assignments while the Commander column remains visible](docs/images/group-details.png)

Groups linked to the same workspace can share its saved project rules. Each group and direct chat has its own history. A Bot's general preferences can be edited in its profile. When a Bot suggests a new preference from a group conversation, you decide whether to save it for reuse.

Default Bot portraits follow the model family. Uploaded and selected avatars take precedence. See the [portrait sources and usage terms](assets/models/NOTICE.md).

Use **旧群升级** (Upgrade legacy groups) to migrate an old group. Its original messages and task cards are available under **群详情 → 旧群记录** (Group details → Archived records).

## Dispatch to external CLIs

### Add a CLI Bot to a group

Open **CLI 连接** (CLI connections) in Commander. Add and check a local CLI connection, with an optional absolute executable path and a 30-, 60-, or 120-minute default. Several Bots can share one connection. Sign-in and tool permissions are managed by the CLI. A Codex connection can also select a Codex model.

In **管理 Bot** (Manage Bots), choose **CLI Bot** and bind a connection when creating the Bot. Add it as a group member and select a model Bot as the supervisor. You can mention the CLI Bot directly or have the supervisor delegate and summarize its result. CLI Bots accept text tasks, including paths to files in the group's workspace. Each dispatch uses context from the current conversation, applicable project rules, and the Bot's general preferences.

### Dispatch a separate task

Open **舰队状态** (Fleet status) to see which CLIs DSH can find and follow runs started through `conductor_dispatch`. **连接** (Connect) and **派遣** (Dispatch) open editable DSH drafts. Review the workspace and task before sending.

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
