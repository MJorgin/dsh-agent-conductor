![Commander for DeepSeek Harness — One group chat for your AI agents](docs/images/commander-en.webp)

[**简体中文**](docs/lang/README_ZH.md) · [**Install**](#install-in-dsh) · [Quickstart](#create-bots-and-start-a-group) · [Burger + Potato](#modes) · [Review a draft](#track-a-round-and-review-a-delivery) · [Supervisor review](#supervisor-review-and-rework) · [13 CLIs](#dispatch-to-external-clis) · [Help](#questions-and-delivery-retries)

[![npm version](https://img.shields.io/npm/v/dsh-agent-conductor?color=2563eb)](https://www.npmjs.com/package/dsh-agent-conductor) [![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Commander** (`dsh-agent-conductor`) brings multi-agent group chat to **DeepSeek Harness (DSH)**. Give the group a task. A supervisor Bot splits the work, teammates tackle it in parallel, and the supervisor combines their replies into one draft. Check each result, ask for a change to a single paragraph and compare it with the original before you approve it.

**One DSH model is enough.** Your supervisor and teammates can share it. Already have Codex, Claude Code or OpenCode on your computer? Choose [**+ → Add local assistant**](#add-a-cli-bot-to-a-group) to bring it into a group. For each group, you choose whether the supervisor should review submissions or ask for revisions.

**0.15** · [Give three Bots one decision](#modes). Try both modes in the local walkthrough first. For the same method in a coding assistant, see [MJ Burger](https://github.com/MJorgin/mj-burger/blob/main/README.en.md).

> **Can we ship the CSV import?** Even an empty file replaces all contacts. Ask Patch to assess the risk and Scout to design a test. Summarize the decision. No edits.

![The group header shows 2/2 results. Patch flags data loss, Scout proposes a test and the supervisor recommends holding the release.](docs/images/group-chat-en.png)

*Patch and Scout have both replied. Expand the summary to check their work. [See how to revise just the second paragraph.](#track-a-round-and-review-a-delivery)*

*The group and draft screenshots show Commander 0.11.0 with sample data and simulated models. The DSH workspace list sits to the left, outside the frame.*

## Install in DSH

### Option 1 · Install by package name (recommended)

Open **Plugins** in the DSH sidebar and click **＋ Add plugin** at the top right. If the button is missing, switch to **Installed** first.

1. **Enter the package name.** Copy the line below and paste it into the input field. Leave out `npm install`.

   ```text
   dsh-agent-conductor
   ```

2. **Choose a registry.** Select **Official npm registry** or **Mainland China mirror**.
3. **Click Install.** Check the package name and source, then click **Install** at the bottom of the dialog.

<img src="docs/images/install-en.png" width="500" alt="DSH Add plugin dialog. 1. Enter dsh-agent-conductor. 2. Choose a registry. 3. Click Install.">

Select **Enable now** when prompted. Otherwise, turn on the plugin in the plugin list. Restart DSH if prompted. Open **Commander · Chats & Bots** in the sidebar. One configured DSH model is enough to start a group. External CLIs are optional.

<details>
<summary>Other ways to install (Plugin Market and GitHub)</summary>

### Option 2 · Use the plugin market

If you have **Plugin Market**, open **Discover** and search for `dsh-agent-conductor`. Check that the author is **MJorgin**, then select **Install → Confirm install** and enable the plugin. If Plugin Market is missing, use option 1.

### Option 3 · Install from GitHub

Open **Plugins → Add plugin**, paste the repository URL below, click **Install** and enable the plugin. The main branch may include unreleased changes.

```text
https://github.com/MJorgin/dsh-agent-conductor
```

</details>

<details>
<summary>DSH compatibility (including 0.4), specific versions and troubleshooting</summary>

**DSH versions**  ·  Commander 0.9.1 adds support for DSH 0.4.x starting with `0.4.0-rc.1` (`^0.4.0-rc.1`). The previous ranges still apply (`^0.2.3-alpha.1` and `^0.3.0-alpha.1`). DSH 0.2.2 and earlier lack the owner identity needed for access checks. Update DSH first or [use the standalone Skill](#use-the-standalone-skill).

**Missing or older version**  ·  Check the installed version in the plugin list. A mirror may take time to sync. During the first 24 hours after a release, DSH builds using [pnpm 11](https://pnpm.io/blog/releases/11.0) may select an older version even with `@latest`. Try again later or switch to **Official npm registry** and enter a specific version in **Add plugin**. For 0.15.1, enter `dsh-agent-conductor@0.15.1`. In the market's **Choose version** field, enter only `0.15.1`.

**0.15.1** · The [group avatar](#modes) now follows one-time mode changes through submission and execution, even in the collapsed column.

**0.15.0** · Try [Burger and Potato modes](#modes) in the group composer. Open [group task status](#track-a-round-and-review-a-delivery) to see who's working and who needs your input. When adding a local assistant, preview a request for DSH to help find or install the tool.

**0.13.0** · [Add a local assistant](#add-a-cli-bot-to-a-group) without filling out a form. Send an optional test message to check for a reply. Saved CLI connections and advanced settings remain available.

**0.12.0** · Recover one timed-out assignment, inspect a teammate’s result from the draft and return to the paragraph you were reading. [Walk through the changes](#track-a-round-and-review-a-delivery).

In 0.11.1, [track the current round and review a delivery](#track-a-round-and-review-a-delivery) in the group chat. You can also see which Bot needs your approval or an answer.

In 0.10.1, only the latest round can trigger a retry badge. If a Bot cannot read an image, open **Edit Bot** in the delivery details to change its model.

In 0.10.0, drag the divider to resize the middle column or collapse it to avatars. You can also pick several Bots in the @ menu and start a group from a template.

Version 0.9.0 introduced [supervisor review](#supervisor-review-and-rework) and Antigravity CLI. All Commander HTTP routes require DSH access checks since 0.8.0. [Release notes](https://github.com/MJorgin/dsh-agent-conductor/releases) · [npm package](https://www.npmjs.com/package/dsh-agent-conductor)

</details>

<details>
<summary>Update an existing installation or use the terminal</summary>

**Desktop**  ·  Commander keeps your existing groups, Bots, chat history, CLI connections and saved working directories. If DSH asks you to uninstall a third-party plugin before updating, back up important data first. Follow the prompt and reinstall using option 1.

**Terminal**  ·  If the `dsh` command is available, open Desktop once to initialize its profile and quit the app completely. Run the command below to install the latest version on npm, then reopen DSH and check the version.

```sh
dsh plugin --profile desktop add dsh-agent-conductor@latest
```

</details>

## Create Bots and start a group

**Watch the local demo.** Open **Commander · Chats & Bots**. Choose **? → How do I assign tasks in a group? → Try the example** at the bottom of the middle column. The Quick start walkthrough shows delegation, replies and a supervisor summary. Skip or replay it anytime. It runs locally without calling a model, launching a CLI or reading project files.

**Try a real task.** The steps below use your configured model or CLI.

1. **Create a supervisor.** In **Bots → Create Bot**, select a DSH model and give it a nickname and role. Create two more Bots for review and testing. They can use the same model, different models or [local assistants](#add-a-cli-bot-to-a-group).
2. **Create a group.** Select **+ → Create group**. Start with a blank group or an Editing, Code review, Research or Release template. Add the Bots and choose a **model Bot** as supervisor. Edit the suggested roles for this group without changing Bot defaults. Link the project workspace for file-based tasks, then select **Create and open**.
3. **Try a task with no setup files.** Paste the example below without an `@` mention. The supervisor receives it first. Open **Assignments** in the chat header to see who did what.

```text
A CSV import replaces all contacts, even if the file is empty.
Ask one teammate to find the main risk and another to design a test.
Wait for both replies. Write the release decision and test steps as two paragraphs separated by a blank line.
```

Open [Review draft](#track-a-round-and-review-a-delivery) on the supervisor’s summary to revise the test steps on their own. Commander uses blank lines to separate paragraphs.

<details>
<summary>Two more tasks you can try without files (editing and research)</summary>

**Editing** · Ask teammates to check the facts and the wording separately.

```text
The draft claims “We support all platforms.” The test report lists only macOS and Windows.
Ask one teammate to check the evidence and another to rewrite the claim for users.
Give me a sentence I can publish, then a blank line and a note on what we cannot promise yet.
```

**Research** · Ask teammates to look for both evidence and reasons to be cautious.

```text
On the old sign-up page, 20 of 40 visitors registered. On the new page, 7 of 10 registered.
Ask one teammate to compare completion rates and another to assess sample size and how visitors were assigned.
Summarize the evidence and what we should test next in separate paragraphs.
```

</details>

**Working directory for group tasks**  ·  On DSH 0.4, Commander uses the main directory of the linked project's default environment. If it cannot determine that directory, it stops with an error before creating the group or changing an existing link. Check the project's default environment in DSH and try again. If the main directory changes later, dispatch pauses. Open group settings and select **Save link** to use the new directory.

**Switch projects**  ·  Click the project name in the group header. Check the current and proposed folders, then select **Switch project**. Wait for active tasks to finish. Changing or removing the link, changing the main directory, or returning to an earlier project starts a fresh conversation for each worker. You can still read the transcript, previous assignments and draft comments. Old messages are excluded from automatic context, and old queued tasks and retries cannot run in the new folder. Grant CLI rework permission again if you need it.

**Upgrading from 0.9.2 or earlier**  ·  Previous versions didn't record the project for every turn. Existing group history stays visible, but workers start fresh on the first upgrade. Resend any unfinished work after checking the folder. Direct chats, Bot profiles and saved workspace rules are preserved.

<a id="modes"></a>

### Collaboration modes · 0.15.0

![Burger and Potato modes in Commander](docs/images/modes-en.webp)

Open **? → Quick start** and try the event example. Change the venue from 180 seats to 90 and see why the recommendation changes. The example sends no messages and uses no model or CLI. The original tutorial is under **How do I assign tasks in a group?**

Groups start in **Standard** mode. Set a default when creating a group or in **Group details → Settings**. For a single request, open **Collaboration for this task** in the composer and choose **Use for this task**. An explicit `@` mention takes priority.

The middle column shows the avatar for the mode you applied, even when collapsed. Burger + Potato shows both characters. Remove the draft marker or finish the task to return to the group default.

- **Burger** · Three separate Bots plan, produce and review the work. They can all use the same model.
- **Potato** · One model Bot can compare two samples when the choice matters, explain the trade-off and check the result.
- **Burger + Potato** · The team compares options before drafting. The reviewer checks the current draft against the original request and waits for missing evidence before approving it.

**Automatic** skips the sample and feedback for simple text tasks. For more involved work the team reviews a sample first. To choose the sequence yourself, select **During the work** or **After submission**. Your saved choice stays in effect.

Commander checks clear constraints such as a whole-response character limit or a single paragraph before handing the draft to the reviewer. Open the progress bar to see the measured result. A malformed verdict or missing review evidence triggers at most one extra review call without rerunning the writer. A passing review still needs your confirmation. For Potato alone, a format problem returns the draft for revision without making another call.

In Burger mode, a CLI can produce the draft. It skips the sample stage. Automatic rework requires **Allow automatic CLI revisions** in that group. The planner and reviewer must be model Bots.

**Try both modes in a real group.** Enable both switches for one task and send this without an @ mention.

> Last time, 120 people registered, including 30 on the waitlist. All 90 seats were filled. We have no quotes for either venue and no confirmations for the next event. Should we book a bigger room? Write one paragraph for the organizer. Lead with the decision, compare both options and say what would change your mind.

Check the draft before you approve it. A full room last time does not tell you how many people will show up next time. Look for a concrete way to check attendance and prices. A model can still miss a bad assumption. Separate planning, drafting and review use more calls than a single reply.

**Outside DSH** · [MJ Burger](https://github.com/MJorgin/mj-burger/blob/main/README.en.md) brings this method to Codex, Claude Code, Antigravity and OpenCode. It works in a single session as a self-check. Independent review needs separate contexts. Group history, CLI dispatch and approvals stay in Commander.

Potato mode is an independent Commander adaptation of [the Pstack skill `poteto-mode` by Lauren Tan (@poteto)](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/poteto-mode/SKILL.md). It does not invoke MJ-Pstack.

### Who replies?

Type `@` and choose **Select multiple**, or click the recipients in the composer. Search by name or role, check several Bots in the same list and choose **Update draft**. Press Esc to cancel. **Clear selection** restores the supervisor. You still decide when to send.

Changing the supervisor shows a preview of both roles. Template roles can move with the supervisor. Custom roles stay with the member. Existing assignments retain the roles they started with.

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

## Track a round and review a delivery

**Who's still working?** Mention several members or ask the supervisor to delegate. Select the progress indicator in the group header or open **Group details → Status**. Choose a model or CLI teammate to see their task, elapsed time and latest output time. In narrow windows, choose **All members** to return to the list.

Tasks needing your input appear first. The supervisor’s summary and individual assignments count separately. Only the latest attempt at each assignment counts. Work from an earlier round remains visible until it finishes. Select a portrait to read a member’s reply excerpt.

**No recent output?** Check whether the member needs an answer or approval. If updates stop, wait for automatic reconnection or choose **Reconnect**. Reconnecting refreshes the status without sending another task.

**When a Bot needs your input.** In DSH 0.4, select **Needs approval** in the middle column. Check the Bot, tool, reason and arguments above the composer before choosing **Allow once** or **Reject**. You can also open **View in DSH**. If the window cannot verify the full request, review it in the original DSH session. Each decision applies to one request. External CLI prompts remain separate.

The group header, member progress and assignments distinguish **Needs approval** from **Needs an answer**. Answer a question on its own card. Approval waits pause the execution timer for the Bot and the supervisor waiting on it. Each delivery has a separate 120-minute cumulative approval limit. DSH or the tool may end the request sooner. The elapsed time on the assignment includes waiting.

When the supervisor returns a complete summary after delegating work, expand its card to check member results and outstanding items. The latest eight deliveries have full cards. Older reviewed drafts can be reopened from their original messages. Existing transcripts stay intact.

**If one of four assignments times out.** Select **Check missing results** on the delivery or **View assignments** in the middle column. Review any partial output. Choose **Use available results** to flag the gap and keep the summary, or **Retry only this task** to run the entire assignment again. Check that any earlier process has stopped first. The three other results stay intact. A retry adds a result to the same round and leaves the summary, confirmed draft and automatic revision settings unchanged. Tool permissions are separate.

The assignment view links the supervisor, each task and the summary. Select a member to read the result and previous attempts. In **Review**, expand the supporting results to open a receipt, then return to the same paragraph. Narrow windows show the tasks vertically.

**Revise just the second paragraph of the CSV example.** You agree with the release decision, but “add a regression test” leaves out what to check. Select **Review draft**, choose paragraph 2 and click **Ask a Bot to revise**. Choose a model Bot and enter this request.

> Start with 100 contacts. Explain how to check that all 100 contacts are unchanged after the import.

Select **Add to group draft**, check the request and send it. When the Bot replies, choose **Review suggestions** on the summary card. In the desktop layout, the original draft and individual results appear on the left. Compare the proposed edit on the right.

![Paragraph 1 stays intact. The proposed edit to paragraph 2 explains how to verify that the import fails and all 100 names and numbers stay the same.](docs/images/draft-review-en.webp)

1. **Choose who edits.** Select **Edit myself** or ask one model Bot as shown above. Only the selected Bot receives the request. It does not trigger delegation.
2. **Decide what to keep.** Choose **Apply suggestion** to change the draft. **Keep original** closes one suggestion. **Decide later** keeps it pending. Applying a change invalidates other suggestions based on the previous paragraph. You can undo the most recent edit to each paragraph. Undo creates a new revision so stale suggestions cannot overwrite it.
3. **Finish the draft.** Select **Confirm version → Copy text**. If there are open suggestions or unverified results, check the preview before confirming the current text. A further edit needs a new confirmation. Confirming a draft leaves assignment decisions, CLI permissions and the original conversation untouched.

## Supervisor review and rework

Click the arrow beside the group portraits and open **Group details → Settings → Supervisor review**. Choose a mode for this group. It applies to new messages starting with the next one. Direct chats and messages addressed to other members keep their usual routing.

| Mode | What happens after a teammate replies |
| --- | --- |
| **Summarize only** (default) | The supervisor gathers the replies and reports back. |
| **Review and suggest** | The supervisor checks each result and suggests changes. You decide whether to send another request. |
| **Review and revise automatically** | The supervisor can return work to its author or reassign it. CLI revisions require separate permission. |

**Try it with the CSV example.** Choose **Review and suggest** and add this requirement to the prompt.

> Each test must include the input file, the expected number of contacts and a way to verify that no contacts were lost.

In **Assignments**, open a card to compare versions and read the review notes. When a decision is needed, **Accept this version** keeps the result without another run. **Continue revising** puts the request in the composer for you to edit and send.

**Automatic revisions** allow **1–5 submissions per assignment**, including the first (default **3**). The supervisor can lower the limit for an assignment. Each message allows **7 runs** total across initial assignments, revisions and reassignments. At a limit, revisions stop and the results stay available.

> [!IMPORTANT]
> **Allow automatic CLI revisions** is off by default. Enable it separately for each group only if a CLI may run commands or edit files again. Turning it off, leaving automatic mode or setting the limit to 1 revokes permission for pending revisions. Running commands continue. Initial assignments and direct `@` mentions still work.

> **CLI workspace writes** are also off by default. Turn on **Allow CLI members to write to the workspace** in the group settings to let Codex run with `--sandbox workspace-write` and Claude Code with `--permission-mode acceptEdits` for that group's linked workspace. Turning it off restores read-only from the next message, and switching projects revokes it. Antigravity CLI print mode is already writable and is not controlled by this switch.

<details>
<summary>Review history and long results</summary>

Only the latest version counts toward progress. The supervisor sees a preview of up to 4,800 characters and can page through the first 20,000 saved characters of each submission.

The review modes landed in [#21](https://github.com/MJorgin/dsh-agent-conductor/pull/21), building on [liuyifeng-code’s contribution in #18](https://github.com/MJorgin/dsh-agent-conductor/pull/18). If the selector is missing, check your installed version. [Update to 0.9.0 or later](#install-in-dsh) and restart DSH.

</details>

## Dispatch to external CLIs

Commander supports **13 CLIs** including Codex, Claude Code, OpenCode, Gemini CLI, Cursor CLI, Copilot CLI, Qwen Code, Kimi CLI, Grok CLI, TraeCode, WorkBuddy, [Oh My Pi](https://github.com/can1357/oh-my-pi#install) (`omp`) and Antigravity CLI (`agy`).

**Codex in a folder without Git.** If Codex refuses to start, check the folder shown on the confirmation card. Allow one retry only for a folder you trust, or cancel and select another project. The next task needs its own confirmation. This does not grant file or tool permissions. The standalone Python Skill accepts `--confirm-codex-cwd "<absolute path>"` before `codex` for a single invocation. Thanks to [@AndydevCn](https://github.com/MJorgin/dsh-agent-conductor/issues/42) for the reproduction.

**WorkBuddy** uses the official [CodeBuddy CLI](https://www.codebuddy.ai/docs/cli/quickstart). After installation, run `codebuddy` and enter `/login`. On Windows, Commander can launch the native executable or use Node.js to open the npm package entry. Existing WorkBuddy connections and custom paths are preserved. Thanks to [@AndydevCn](https://github.com/MJorgin/dsh-agent-conductor/issues/43) for the report and [@DBrotkatze](https://github.com/MJorgin/dsh-agent-conductor/pull/44) for the fix and tests.

**[Copilot CLI](https://docs.github.com/en/copilot/concepts/copilot-surfaces/copilot-cli) permissions** · Commander omits [`--allow-all-tools`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference) for Copilot Bots in group and direct chats. Standalone Copilot runs through `conductor_dispatch` or the Python Skill include this flag, which can allow tools to run without individual approval. Use these modes only in trusted workspaces. Local settings and organization policies still apply.

### Add a CLI Bot to a group

If you have OpenCode on your computer, add it once to chat with it directly or invite it to several groups.

1. **Find the tool.** Choose **+ → Add local assistant** in Commander. You can also open the same list from **Create Bot**.
2. **Select Add** next to OpenCode. The assistant uses the tool's name and portrait by default. New connections use the tool's default model and a 30-minute task limit. If you already have an OpenCode assistant, select it. If you saved several connections, choose one by name.
3. **Invite it to a group.** Open **Group details → Members → + Add members**, select the assistant and choose **Add to group**. You can now mention `@OpenCode` directly or ask the supervisor to delegate.

**Creating your first group?** Choose **Join a group → Create group** after adding an assistant. It’s already selected. Pick a model Bot as the supervisor.

You can also choose **Add local assistant** directly from **Add members**. If you already selected other Bots, the new assistant joins your selection. Choose **Add to group** to invite them together. If you're creating a group, Commander preselects the new assistant. Choose a model Bot as supervisor, then create the group.

**Want to check for a reply?** Adding an assistant only checks for the program. It won't install software, change your sign-in or send a task. In **CLI connections**, choose **Send a test message** next to the assistant to preview a short message. Confirming sends a real request that may use your quota. If the test fails, your assistant stays saved. Check your sign-in or quota and try again.

Commander runs the test in a temporary folder without attaching chat history, project rules or files. The tool's own account, settings and permissions still apply.

**Can't find the tool?** Search for it in **Add local assistant** and select **Help me set up**. Review the source, destination, permissions and expected changes. Choose **Open draft in DSH** or **Copy request** and send it when ready. The draft asks DSH to check existing installations first and wait for your confirmation before installing. Previewing it runs no commands. Return to the list after installation and select **Search again** if needed.

**Several versions, or a program that moved?** Commander checks system commands, common installation folders and selected bundled tools. Pick the location you want. If an existing connection breaks, confirm the location change for all assistants sharing it. They keep their models, roles and history. You can still open the official guide, use **Choose program file** on supported versions of DSH Desktop or enter the full path. You can also start with a DSH model Bot.

**Want two roles for one tool?** Next to the existing assistant, choose **… → Create another** and give it a different nickname, such as Scout. The two assistants share a connection and have separate roles, preferences and direct chats. Edit names, portraits and roles in **Bots**.

CLI Bots take **text tasks**. To work on a file, link the workspace and include its path in the prompt. A dispatch can include relevant text from the current conversation, project rules and the Bot's general preferences.

#### Advanced settings

Open **CLI connections → Advanced settings**, or select a tool in **Fleet** and choose **Advanced settings**. Here you can add or edit connections, change the executable path, set a task limit or choose a default model. Leave the path blank to search `PATH` or enter an absolute path. After saving, select **Check** to locate the program. Each CLI manages its own sign-in and quota.

A connection supplies the default model for Codex, Gemini CLI and Antigravity CLI. Individual Bots can override the model. Antigravity Bots can also override reasoning effort (`low`, `medium`, `high`, `xhigh` or `max`). Clear an override to inherit that setting from the connection.

<details>
<summary>Antigravity CLI reasoning effort, model refresh and caching</summary>

If Antigravity reports that a Bot's model cannot use the connection's effort level, Commander omits `--effort` for that task and lets the model decide. An explicit Bot override is still sent. If you see an incompatibility warning, choose a supported level or clear the override. Opening or refreshing the editor preserves saved values.

The editor runs `agy models` with a **30-second** timeout. It caches successful results for **30 minutes** and failures for **60 seconds**. **Refresh models** bypasses both caches. If a refresh fails, you can keep the last list for the same executable or enter a model manually.

After editing the executable path, click **Refresh models** to load from the new location. Clearing the path uses `PATH`. Typing a path never launches it. Manual entries stay intact when you change the path. Switching to a different CLI while creating a connection clears the previous executable, model and effort.

</details>

*The screenshot shows the earlier CLI connections panel. In 0.13.0, you can skip this setup when adding your first assistant.*

<img src="docs/images/cli-connections-en.png" width="635" alt="Saved Codex and Claude Code connections, each with a linked Bot and a Create CLI Bot action">

### Dispatch a separate task

Open **Fleet → Fleet activity** to track `conductor_dispatch` runs, inspect output or stop a task. **Connect** and **Dispatch** prepare editable DSH drafts. Include the context the CLI needs and check the workspace before sending.

The default timeout is **30 minutes**. Choose **60** or **120 minutes** for longer jobs, or pass `timeoutMinutes: 60` or `timeoutMinutes: 120` to `conductor_dispatch`. On timeout, the result includes output collected so far. Long streams retain the beginning and end. For timed-out tasks, the local fleet log keeps the last 4,000 characters of each stream (stdout and stderr). Completed-run summaries and your retention setting also stay on this device.

## Navigate Commander

- **Resize the middle column** by dragging its right edge. Drag to the left to keep just the avatars. Double-click to reset. With the divider focused, use the arrow keys to adjust the width or Enter to collapse and expand. A narrow window makes room for chat without overwriting your saved width.
- **Find a conversation.** The list shows the latest preview for the current project and its time. Search, the pending filter and scroll positions stay in this window. Select a pending badge to jump to an approval, question, failed delivery, incomplete assignment, edit or preference suggestion. You decide when to retry.
- **Close a side panel.** Group details, draft review and CLI connections keep the close button to the left of the title as you scroll. Press Esc to dismiss the active dialog.
- **Read replies.** Long replies follow the width of the DSH conversation pane. Short replies stay compact. Wide tables and code blocks scroll inside the message.
- **Bots** lets you edit profiles with the pencil icon or open a private chat. Reuse a Bot in multiple groups. Its display name includes the model, such as **Skipper-DeepSeek V4 Pro**.
- **Review** lets you paste a draft or pick a long reply with **Review this draft**. Choose a model Bot to leave feedback on a specific paragraph. Each active group project can hold 12 standalone drafts. Supervisor deliveries are tracked separately.
- Use **+ → New DSH chat** to choose a workspace. **Ordinary DSH sessions** hide the middle column and bring back the model picker. Direct chats show the Bot's bound model or CLI.

### Questions and delivery retries

| When this happens | What to do |
| --- | --- |
| Can several Bots use one model? | Yes. A group can have up to eight Bots, including a model Bot as supervisor. CLI Bots can join as teammates. |
| Who reviews what? | [Supervisor review](#supervisor-review-and-rework) governs whether members get revision requests. [Draft review](#track-a-round-and-review-a-delivery) lets you edit the summary paragraph by paragraph. The two are independent. |
| A CLI Bot cannot receive an attachment or reference | CLI Bots accept text only. Paste the relevant text, or link the workspace and include the file path. |
| Where do my messages go? | DSH stores the history. Tasks go to your configured model connection or CLI provider. [See how Commander handles data.](#data-and-verification) |
| A model Bot needs clarification | Answer the question card beside the composer to resume the task. |
| The summary arrived but one assignment failed | Open **Check missing results**. One-off retry is available for the latest round when the execution settings can be verified. If they changed or the older task did not record them, reassign it after checking the workspace. |
| Delivery fails or times out | Select the member in **Group details → Status** and choose **Review failed delivery**. If several deliveries failed, retry just one or choose **Retry failed deliveries** for all eligible failures in the latest round. Earlier errors and partial replies stay in the chat. |
| A Bot cannot read an image | Open **Retry → Edit Bot → Model and connection**. Choose a model that accepts images, save the Bot and retry. This changes the model in every chat with this Bot. To keep the current model, send text only. |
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

The standalone Python Skill supports 12 CLIs. For Antigravity CLI, use the DSH plugin.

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

Commander saves your column width and collapsed state in local browser storage. Search text stays in memory. After you confirm a draft in chat or in Review, or accept a real assignment, Commander can show one optional invitation to star the project. All three actions share the same reminder in this browser. You can also open the repository from the star at the bottom of the Commander column. Only you can star it on GitHub.

Each group and direct chat has its own history in DSH. Set rules for one group or share project rules across groups linked to a workspace. Both take precedence over general Bot preferences. Edit preferences in the Bot profile or approve a suggestion before reusing it across groups.

Model requests and attachments go through the configured model connection. External tasks go to the selected CLI and its provider. Keep credentials out of prompts. All `/conductor` routes require DSH admission via `connection.admit` and an owner session. If DSH cannot verify access, Commander refuses the request.

```sh
npm test
python3 -m unittest discover -s tests
```

The cover illustration was generated with AI using the project's [captain](assets/captain.webp) as a reference. Group chat uses patterns and utilities from [DS-Bot](vendor/ds-bot/ORIGIN.md). [Fleet artwork](assets/crew-atlas.webp) · [Portrait credits](assets/models/NOTICE.md) · [MIT license for code](LICENSE)

If Commander saved you a round of copy-pasting between terminals, [give it a star](https://github.com/MJorgin/dsh-agent-conductor). [Feedback and bug reports](https://github.com/MJorgin/dsh-agent-conductor/issues) are welcome.
