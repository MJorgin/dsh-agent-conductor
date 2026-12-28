![大肥鱼指挥官，让模型和 CLI 在同一个群里协作](../images/commander-zh.webp)

[**English**](../../README.md) · [**安装教程**](#在-dsh-中安装) · [建群](#创建-bot-和群聊) · [主管审查](#主管审查与返工) · [13 个 CLI](#外部-cli-派遣) · [排错](#群内提问与失败重试)

[![npm 版本](https://img.shields.io/npm/v/dsh-agent-conductor?color=2563eb)](https://www.npmjs.com/package/dsh-agent-conductor) [![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml) [![MIT 代码许可](https://img.shields.io/badge/license-MIT-blue.svg)](../../LICENSE)

**大肥鱼指挥官**（`dsh-agent-conductor`）是 **DeepSeek Harness（DSH）** 的多智能体群聊插件。把 Codex、Claude Code、OpenCode 和 DSH 里的模型拉进同一个群。主管 Bot 可以拆分任务，让成员并行处理，收齐回复后汇总。要不要逐项审查、退回修改，由你为每个群单独设置。

> **CSV 导入能上线吗？** 请让小审看改动，小测查测试，最后汇总风险。先别改文件。

![上线评审示例。Codex 发现空文件可能清空名单，Claude Code 找出漏测场景，DeepSeek 主管建议先别上线。](../images/group-chat.png)

*配图使用指挥官组件和演示数据，聚焦中栏与对话区。实际使用时，DSH 左侧的工作区和会话列表仍然保留。*

## 在 DSH 中安装

### 方法一 · 输入包名（推荐）

在 DSH 左栏打开 **插件**，点击右上角的 **＋ 添加插件**。如果看不到按钮，先切到 **已安装**。

1. **填包名**　复制下面这一行，粘贴到输入框。无需输入 `npm install`。

   ```text
   dsh-agent-conductor
   ```

2. **选安装源**　选择 **npm 官方源**，也可以用 **中国大陆镜像源**。
3. **点安装**　确认包名和来源后，点击窗口底部的 **安装**。

<img src="../images/install-zh.png" width="500" alt="DSH 添加插件窗口。① 输入 dsh-agent-conductor，② 选择安装源，③ 点击安装。">

安装完成后点 **立即启用**。如果没有这个按钮，在插件列表中打开对应的开关。按提示重启 DSH。从左栏打开 **指挥官 · 群聊与 Bot**。配好一个 DSH 模型就能建群，外部 CLI 可选。

### 方法二 · 从插件市场安装

如果已有 **插件市场**，在 **发现** 中搜索 `dsh-agent-conductor`。核对作者为 **MJorgin**，点击 **安装 → 确认安装**，完成后启用插件。没有市场入口时，直接用方法一。

### 方法三 · 从 GitHub 安装

在 **插件 → 添加插件** 中粘贴以下仓库地址，点击 **安装**，完成后启用插件。主分支可能包含尚未发布的更改。

```text
https://github.com/MJorgin/dsh-agent-conductor
```

<details>
<summary>DSH 兼容范围（含 0.4）、指定版本与常见问题</summary>

**DSH 版本**　指挥官 0.9.1 新增对 DSH 0.4.x 的支持，从 `0.4.0-rc.1` 起（`^0.4.0-rc.1`）。原有的 `^0.2.3-alpha.1` 和 `^0.3.0-alpha.1` 兼容范围不变。DSH 0.2.2 及更早版本缺少权限校验所需的身份信息，请先升级 DSH，也可[单独使用 Skill](#单独使用-skill)。

**装到旧版或找不到指定版本**　先在插件列表核对版本。镜像同步可能有延迟，部分使用 [pnpm 11](https://pnpm.io/blog/releases/11.0) 的 DSH 版本在发布后 24 小时内也可能选用上一版，即使写了 `@latest`。可以稍后再试，或切换到 **npm 官方源**，在 **添加插件** 输入框填写 `dsh-agent-conductor@0.9.3`。如果用的是插件市场的 **指定版本** 栏，只填 `0.9.3`。

0.9.0 加入[主管审查](#主管审查与返工)和 Antigravity CLI 支持。自 0.8.0 起，全部 HTTP 路由都由 DSH 校验访问权限。[更新记录](https://github.com/MJorgin/dsh-agent-conductor/releases) · [npm 安装包](https://www.npmjs.com/package/dsh-agent-conductor)

</details>

<details>
<summary>更新已有插件或使用终端安装</summary>

**桌面端**　指挥官 0.9.3 保留已有群聊、Bot、聊天记录和已保存的工作目录。若 DSH 提示第三方插件需卸载重装，请先备份重要数据，再按提示卸载并用方法一安装。

**终端**　如果终端能运行 `dsh`，先打开一次桌面应用初始化配置，再完全退出应用。执行下方命令安装或更新至 0.9.3，然后重新打开 DSH 核对版本。

```sh
dsh plugin --profile desktop add dsh-agent-conductor@0.9.3
```

</details>

## 创建 Bot 和群聊

1. **创建主管。** 打开「Bot → 创建 Bot」，选一个 DSH 模型，填昵称和分工。再建两只 Bot，分别负责审查和测试。可以用同一个模型，也可以选不同模型或[接入 CLI](#让-cli-加入群聊)。
2. **拉群。** 点中栏「＋ → 创建群聊」，选好成员，指定一只**模型 Bot** 担任主管。需要读写项目文件时，关联对应工作区。点「创建并打开」进入群聊。
3. **试一次派工。** 直接粘贴下面的任务，不用准备文件，也不用逐个 `@`。主管先接手，点聊天标题旁的「分工」就能查看进度和回执。

```text
CSV 导入会替换整个联系人名单，空文件也会覆盖。
请安排一位成员指出最大的风险，另一位给出一条测试用例。
等两位都回复后，用两句话告诉我能不能上线。
```

**群任务的工作目录**　在 DSH 0.4 中，指挥官使用关联项目默认环境的主目录。如果无法确定该目录，指挥官会提示错误并停止建群或更换关联，已有群聊的关联保持不变。请在 DSH 中检查项目的默认环境后重试。如果主目录后来发生变化，派工会暂停。在群设置中点击 **保存关联**，确认使用新目录。

**切换项目**　等正在执行的任务结束后，点击群聊顶部的项目名，核对当前目录和目标目录，再点 **确认切换**。更换或解除关联、主目录变更后重新关联、切回原项目，都会让成员从新上下文开始。历史消息、旧分工和审校批注仍可回看。旧消息不会自动带入新任务，旧队列和失败投递也不会在新目录执行。如需 CLI 自动返工，请重新授权。

**从 0.9.2 或更早版本升级**　旧版没有逐轮记录项目归属。首次升级时，已有群聊保留历史，成员从新上下文开始。请确认目录后手动重发未完成的任务。私聊、Bot 资料和已保存的工作区规则保留。

### 谁会回复

| 你怎么发 | 谁来接手 |
| --- | --- |
| 不点名 | 主管接手，可以派工后汇总 |
| `@小审` 或同时点名几位成员 | 只有被点名的成员回复 |
| 在 `@` 浮窗中选「所有人」 | 全部群成员，包括主管 |
| 点 Bot 私聊 | 只有这只 Bot 在独立会话中回复 |

| 点名找人 | 查看分工 |
| --- | --- |
| ![输入 @ 后，在浮窗中选择成员、文件或对话](../images/group-mention.png) | ![值班板展示两项已交回的任务和各自的结果入口](../images/group-details.png) |
| 输入 `@`，按 ↑ ↓ 选择，回车插入，Esc 收起。 | 打开「分工 → 查看结果」，点「带回群里追问」把回执引入草稿。 |

DSH 原生发送栏可以发图片、引用文件和会话、使用 Skill。底部显示本条消息的回复对象。点消息旁的头像可以提及这只 Bot，或和它私聊。

## 主管审查与返工

点击群标题旁的成员头像，打开「群详情 → 设置 → 主管审查」。每个群单独设置，从下一条新消息起生效。私聊和直接 `@` 其他成员的消息仍由对方接收。

| 模式 | 成员交稿后，主管怎么做 |
| --- | --- |
| **仅汇总**（默认） | 收齐回复，汇总结论。 |
| **审查并提出建议** | 逐项检查，写明修改建议。是否继续由你决定。 |
| **自动审查与返工** | 可以退回原作者修改，也可以改派其他成员。交给 CLI 返工需单独授权。 |

**用上面的 CSV 例子试一下。** 选「审查并提出建议」，在原任务里加一句验收要求。

> 每条测试用例都要写明输入文件、导入后应有的联系人数量，以及如何验证原有联系人没有丢失。

点群标题旁的「分工」，在同一张卡片里对照历次提交和审查意见。需要你决定时，点「接受当前稿」即可保留结果，不会再次执行。点「继续修改」会把要求填入输入框，你可以编辑后再发送。

**自动返工的上限**是每项 **1–5 次提交**，默认 **3 次，含首稿**。主管可以调低单项上限。每条消息最多执行 **7 次**，首次派工、返工和改派都计入总数。达到上限后停止返工，保留已有成果。

> [!IMPORTANT]
> **「允许 CLI 自动返工」默认关闭。** 开启后，本群 CLI 可能再次运行命令、修改文件。关闭开关、退出自动模式或将上限设为 1，都会立即撤销尚未启动的返工授权。已运行的命令会继续执行。首次派工和直接 `@` CLI 仍可正常使用。

<details>
<summary>历史版本与长结果</summary>

进度只统计每项分工的最新稿。主管先看到最多 4,800 字的预览，可分页读取每次提交保存的前 20,000 字。

三种模式随 [#21](https://github.com/MJorgin/dsh-agent-conductor/pull/21) 合入主分支，基于 [liuyifeng-code 在 #18 中的贡献](https://github.com/MJorgin/dsh-agent-conductor/pull/18) 实现。看不到审查选项时，先核对已安装版本。请[更新至 0.9.0 或更高版本](#在-dsh-中安装)并重启 DSH。

</details>

## 外部 CLI 派遣

**支持 13 个工具**，包括 Codex、Claude Code、OpenCode、Gemini CLI、Cursor CLI、Copilot CLI、Qwen Code、Kimi CLI、Grok CLI、TraeCode、WorkBuddy、[Oh My Pi](https://github.com/can1357/oh-my-pi#install)（`omp`）和 Antigravity CLI（`agy`）。

**Copilot CLI 权限**　插件和独立 Skill 派工时都会传入 [`--allow-all-tools`](https://docs.github.com/en/copilot/concepts/copilot-surfaces/copilot-cli)，允许 Copilot 无需逐次确认就调用工具。首次派工也适用，请只在可信工作区使用。

### 让 CLI 加入群聊

1. 在本机安装并登录要用的 CLI。点指挥官中栏底部的「CLI 连接 → 添加连接」，可从 PATH 自动查找，也可填写可执行文件的绝对路径。
2. 保存后点「检测」。检测只确认程序可执行。登录、额度和工具权限由对应 CLI 管理。同一个连接可供多只 Bot 复用。
3. 在已保存的连接下点「创建 CLI Bot」，再从群标题旁的头像组把它加进群。你可以直接 `@` 它，也可以让主管派工。

Codex、Gemini CLI 和 Antigravity CLI Bot 默认使用连接中配置的模型，也可以单独指定模型。Antigravity CLI Bot 还能单独设置推理强度（`low`、`medium`、`high`、`xhigh`、`max`）。清空某项设置后，该项跟随连接。

如果 Antigravity 确认 Bot 的模型不支持连接默认的推理强度，指挥官派工时会省略 `--effort`，让模型自行决定。Bot 单独指定的强度仍会发送。看到不兼容提示时，可以改选支持的强度或清空该项。打开编辑器或刷新列表都会保留已保存的设置。

编辑器通过 `agy models` 获取模型和可用的推理强度，超时为 **30 秒**。成功结果缓存 **30 分钟**，失败结果缓存 **60 秒**。「刷新模型」会跳过这两种缓存。如果刷新失败，仍可使用同一路径上次获取的列表，或手动输入模型。

修改程序路径后，点「刷新模型」读取新列表。路径留空时从 `PATH` 查找。输入路径时不会启动程序，手填的模型名也会保留。新建连接时切换 CLI 会清空上一个工具的程序路径、模型和思考强度。

<img src="../images/cli-connections.png" width="635" alt="Codex 和 Claude Code 的连接、已绑定的 Bot 和创建 CLI Bot 入口">

CLI Bot 接收**文字任务**。需要处理文件时，先关联工作区，再在消息里写明文件路径。派工可以带入当前会话的相关文字、适用的项目规则和 Bot 通用偏好。

### 单独派遣

打开「舰队 → 派工记录」，查看 `conductor_dispatch` 的任务进度、检查输出或终止运行。「连接」和「派遣」会打开可以编辑的 DSH 草稿，补齐任务背景，核对工作区后再发送。

默认时限为 **30 分钟**。长任务可选 **60** 或 **120 分钟**，也可以给 `conductor_dispatch` 传入 `timeoutMinutes: 60` 或 `timeoutMinutes: 120`。超时后，任务回执会带回已有输出，内容过长时保留开头和结尾。舰队日志在本机保存超时任务的标准输出和错误输出，每路保留最后 4,000 个字符。已完成任务摘要和日志保留设置也保存在本机。

## 指挥官导航

长回复跟随 DSH 对话区宽度，短消息保持紧凑。宽表格和代码块可在消息内横向滚动。

- **群聊**。点左栏的指挥官，打开当前群或最近有活动的群。点「待处理」筛选待回答的问题、失败投递和待确认的偏好，再点一次恢复全部。
- **Bot**。点铅笔编辑资料，点 Bot 名称私聊。同一只 Bot 可以加入多个群，显示名包含昵称和模型，例如「小舟-DeepSeek V4 Pro」。
- **批点**。粘贴一份稿件，或在长回复下点「审校此稿」，选一只模型 Bot 针对具体段落留批注。
- 切到**普通 DSH 会话**时，中栏自动收起，发送栏恢复模型选择。私聊显示 Bot 绑定的模型或 CLI。

### 群内提问与失败重试

| 遇到的问题 | 处理方法 |
| --- | --- |
| 模型 Bot 需要你补充信息 | 在发送栏旁的问题卡片中作答，Bot 会继续原任务。 |
| 投递停滞或超时 | 点「查看投递与重试 → 重试失败投递」。只重试最近一个可重试轮次中的失败投递，保留已有的部分输出。 |
| 模型列表没加载出来 | 点「重新加载模型」，保留已填内容和原有绑定。 |
| 想迁移旧群 | 打开「群聊 → 待升级的旧群」。升级后在「群详情 → 旧群记录」查看原消息和任务卡。 |

### 界面语言

在 DSH「设置 → 通用设置 → 语言」中选择「中文」或「English」。群名、Bot 名和历史消息保留原文。

<details>
<summary>Bot 头像和模型图标</summary>

选模型时优先显示模型图标，缺失时用连接方图标或首字。Bot 资料和消息使用圆形头像。点「更换头像」，可选模型头像、经典头像或上传图片。点「跟随模型」或「跟随 CLI」恢复自动匹配。[头像来源与使用条件](../../assets/models/NOTICE.md)

</details>

### 单独使用 Skill

<details>
<summary>从源码安装 Python Skill，预览一次派工</summary>

独立 Python Skill 支持 12 种 CLI。使用 Antigravity CLI 请安装 DSH 插件。

在仓库根目录把 Skill 复制到项目中。全局安装可放到 `~/.dsh/skills/conductor/`。脚本只用 Python 标准库。在 Windows 上，如果某个 CLI 仅提供 npm 的 `.cmd` 入口，可以走这个方式。

```sh
mkdir -p .dsh/skills/conductor
cp -R skills/conductor/. .dsh/skills/conductor/
python3 skills/conductor/scripts/dispatch.py doctor
python3 skills/conductor/scripts/dispatch.py --dry-run codex "检查这份 README 是否容易上手"
```

实际派工时，可以在 DSH 里说「让 Codex 检查 README 是否容易上手」。已安装 Oh My Pi 时，也可以运行下面的命令。

```sh
python3 skills/conductor/scripts/dispatch.py --timeout-minutes 60 omp "检查这份 README 是否容易上手"
```

Skill 会把结果交回调用它的会话。派工时写清相关文件和验收条件。插件优先使用当前会话的工作区，取不到时读取 `CONDUCTOR_CWD`。独立脚本优先读取这个变量。可用 `CONDUCTOR_CODEX_MODEL` 指定 Codex 模型。[Skill 说明](../../skills/conductor/SKILL.md)

</details>

## 数据与验证

群聊与私聊各自保留历史，由你的 DSH 实例保存。可以单独设置群规则，也可以让关联到同一工作区的群共享明确保存的项目规则。两者都优先于 Bot 的通用偏好。通用偏好可手动编辑。Bot 从对话中提出的新偏好，由你确认后才会跨群复用。

消息和附件通过所选模型连接发送。外部任务会交给对应的 CLI 及其服务商。请避免在消息和派工内容中附带密钥。所有 `/conductor` 路由都通过 DSH 的 `connection.admit` 校验，仅允许所有者会话访问。无法校验时拒绝请求。

```sh
npm test
python3 -m unittest discover -s tests
```

封面由 AI 参考项目原有的[船长形象](../../assets/captain.webp)生成。群聊参考了 [DS-Bot](../../vendor/ds-bot/ORIGIN.md) 的交互，并复用了部分工具代码。[舰队角色](../../assets/crew-atlas.webp) · [头像来源](../../assets/models/NOTICE.md) · [代码采用 MIT 许可](../../LICENSE)

如果指挥官帮你省去了在终端之间来回复制的麻烦，欢迎[给项目点个 Star](https://github.com/MJorgin/dsh-agent-conductor)，或[分享用法、反馈问题](https://github.com/MJorgin/dsh-agent-conductor/issues)。
