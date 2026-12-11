# dsh-agent-conductor

**Group chats, reusable Bots, and external CLI dispatch inside DeepSeek Harness.**

[简体中文](docs/lang/README_ZH.md) · [Install](#install-in-dsh) · [CLI dispatch](#dispatch-to-external-clis)

[![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Three-column DSH workspace with the native sidebar, the Commander column, and a group conversation](docs/images/group-chat.png)

Commander sits between DSH's session list and the native conversation. Switch between **群聊** (Groups), **Bot**, and **舰队** (Fleet) in the middle column. It stays open in group and Bot direct chats and closes when you switch to an ordinary DSH session. The native composer still handles attachments, references, and Skills. The screenshots show an example workspace.

## Install in DSH

Install **0.7.2** from GitHub for the current group-chat experience. See the [release notes](https://github.com/MJorgin/dsh-agent-conductor/releases/tag/v0.7.2).

1. In DSH, open **插件** (Plugins) → **已安装** (Installed) → **添加插件** (Add plugin).
2. Enter `https://github.com/MJorgin/dsh-agent-conductor` as the source and install it.
3. Restart DSH if prompted, then open **指挥官 · 群聊与 Bot** in the left sidebar.

The CLI equivalent installs the bundle into the desktop profile:

```sh
dsh plugin --profile desktop add github:MJorgin/dsh-agent-conductor
```

The native group-chat integration was tested with DSH 0.2.3-alpha.2.

Commander follows the language selected in **DSH Settings → General → Language**. Choose **English** or **中文** to switch the interface. Existing group names, Bot names, and messages stay in the language in which they were saved.

## Create Bots and start a group

1. Open **Bot → 创建 Bot** (Create Bot). Choose a DSH model or a saved CLI connection, then set a nickname, role, and avatar. A model Bot's display name combines its nickname and model, such as **小审-DeepSeek V4 Pro**. Select a Bot in the **Bot** tab to edit it, or click **私聊** to open its direct chat.
2. Choose **创建群聊** (Create group) in the middle column. Select members, confirm the supervisor, and optionally link a workspace. A Bot can join multiple groups.
3. Use the new group's starter guide or send your own task. Without a Bot mention, the supervisor replies and can delegate in parallel, wait for results, and summarize them. Type `@` to address one or more Bots, or choose **所有人** (Everyone). The composer shows who will reply. Bot direct chats display the Bot's model or CLI connection. Ordinary DSH sessions keep the model picker.
4. Open the avatar stack in the chat header to manage members, review assignments and delivery failures, or change group settings. Click a message avatar to mention that Bot or start a direct chat.

![The group-member picker opens above the DSH composer when typing an @ mention](docs/images/group-mention.png)

### Questions and delivery retries

When a model Bot asks for clarification during a task, answer in the question card next to the group composer. The Bot resumes that task with your answer.

If a delivery stalls or times out, open **查看投递与重试** (View delivery and retry), then click **重试失败投递** (Retry failed deliveries). Available partial output stays with the failed result. The retry targets failed deliveries in the latest eligible round.

### Group details and history

The Commander column stays in place while group details open on the right. The **分工** tab shows each assignment, its status, and the Bot's result.

![The group details view displays completed assignments while the Commander column remains visible](docs/images/group-details.png)

Groups linked to the same workspace can share its saved project rules, which take precedence over general Bot preferences. Each group and direct chat has its own history. A Bot's general preferences can be edited in its profile. When a Bot suggests a new preference from a group conversation, you decide whether to save it for reuse.

Default Bot portraits follow the model family. Uploaded and selected avatars take precedence. See the [portrait sources and usage terms](assets/models/NOTICE.md).

Use **群聊 → 待升级的旧群** (Groups → Legacy groups pending upgrade) to migrate an old group. Its original messages and task cards are available under **群详情 → 旧群记录** (Group details → Archived records).

## Dispatch to external CLIs

### Add a CLI Bot to a group

Open **Bot → CLI 连接** (CLI connections) in Commander. Add and check a local CLI connection, with an optional absolute executable path and a 30-, 60-, or 120-minute default. Several Bots can share one connection. Sign-in and tool permissions are managed by the CLI. A Codex connection can also select a Codex model.

In **Bot → 创建 Bot** (Create Bot), choose **CLI Bot** and bind a connection. Add it as a group member and select a model Bot as the supervisor. You can mention the CLI Bot directly or have the supervisor delegate and summarize its result. CLI Bots accept text tasks, including paths to files in the group's workspace. Each dispatch uses context from the current conversation, applicable project rules, and the Bot's general preferences.

### Dispatch a separate task

Open **舰队** (Fleet) and select a CLI to see which CLIs DSH can find and follow runs started through `conductor_dispatch`. **连接** (Connect) and **派遣** (Dispatch) open editable DSH drafts. Review the workspace and task before sending.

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
