# dsh-agent-conductor · 大肥鱼指挥官

**在 DeepSeek Harness 里建群、管理 Bot，也可以派任务给外部 CLI。**

[English](../../README.md) · [安装](#在-dsh-中安装) · [界面语言](#界面语言) · [指挥官导航](#指挥官导航) · [外部-cli-派遣](#外部-cli-派遣)

[![CI](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml/badge.svg)](https://github.com/MJorgin/dsh-agent-conductor/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](../../LICENSE)

![DSH 群聊三栏，左侧是工作区和原生会话，中间是指挥官，右侧是群聊消息和原生发送栏](../images/group-chat.png)

左边是 DSH 工作区和会话列表，中间是指挥官，右边直接聊天。图片、文件和会话引用、Skill 都可以通过 DSH 原生发送栏使用。配图使用演示工作区。

## 在 DSH 中安装

**请升级到 0.8.0 或更高版本**，以便由 DSH 校验指挥官所有 HTTP 路由的访问权限。安装后可在「插件」中核对版本。[npm 安装包](https://www.npmjs.com/package/dsh-agent-conductor) · [GitHub 发布页](https://github.com/MJorgin/dsh-agent-conductor/releases)

1. 在 DSH 左栏打开「插件」，进入「已安装」，点击「添加插件」。
2. 输入 `https://github.com/MJorgin/dsh-agent-conductor`，点「安装」。
3. 如有提示，重启 DSH，再从左栏打开「**指挥官 · 群聊与 Bot**」。

命令行也可以把插件装到桌面配置。

```sh
dsh plugin --profile desktop add github:MJorgin/dsh-agent-conductor
```

原生群聊已在 DSH 0.2.3-alpha.2 上验证。所有 `/conductor` 路由均通过 DSH 宿主的 `connection.admit` 校验请求，且仅允许所有者会话访问。鉴权不可用时，面板会拒绝访问。

## 界面语言

在 DSH 打开「设置 → 通用设置 → 语言」，选择「中文」或「English」。指挥官的建群流程、Bot 资料、提及浮窗、CLI 连接和投递操作会随 DSH 一起切换。群名、Bot 名称和聊天记录仍按原文显示。

## 指挥官导航

- 点左栏「指挥官 · 群聊与 Bot」，右侧会打开当前群或最近有活动的群。第一次使用时，点中栏顶部的「＋」创建 Bot 或群聊。
- 在中栏切换「群聊」「Bot」「舰队」时，右侧对话保留。点「待处理」只看有提问、投递待重试或偏好建议待确认的群，再点一次恢复全部。
- 点群名打开群聊，点 Bot 名称打开私聊，点铅笔图标编辑资料。切到普通 DSH 会话时，中栏自动收起，发送栏恢复模型选择。

## 创建 Bot 和群聊

1. 打开「Bot → 创建 Bot」，选择 DSH 模型或已保存的 CLI 连接，填写昵称和分工，也可以更换头像。模型 Bot 的显示名由昵称和模型名组成，例如「小审-DeepSeek V4 Pro」。如果模型列表加载失败，点「重新加载模型」。重试会保留已填写的内容和原有绑定。
2. 在中栏点「＋ → 创建群聊」，挑选成员、确认主管，可按需关联工作区。点「创建并打开」会直接进入新群。同一只 Bot 可以加入多个群。
3. 新群有上手指南，也可以直接发任务。不点名时由主管接手，主管可以并行派工，等成员交回结果后汇总。输入 `@` 可以点名一位或多位 Bot，也可以选「所有人」。也可以点击发送栏的回复对象，把成员提及插入草稿。Bot 私聊显示绑定的模型或 CLI，普通 DSH 会话照常选模型。
4. 点聊天标题旁的头像组，管理成员、查看分工和失败投递、调整群设置。点消息旁边的头像，可以提及这只 Bot 或和它单独对话。

![在 DSH 原生发送栏输入 @ 后，成员候选浮窗贴着发送栏打开](../images/group-mention.png)

### 群内提问与失败重试

模型 Bot 在任务中需要你确认时，会在群聊发送栏旁显示问题卡片。提交答案后，同一只 Bot 会继续这项任务。

投递停滞或超时后，可以打开「查看投递与重试」，点击「重试失败投递」。已收到的部分输出会随失败结果保留。重试会处理最近一个仍可重试轮次中的失败投递。

### 群详情与历史

群详情在右侧打开，中栏继续显示群聊和 Bot。「分工」里可以查看每项任务的状态和交回结果。

![群详情的分工页展示两项已交回任务，中间的指挥官栏仍然可见](../images/group-details.png)

同一工作区内的群可以共享明确保存的项目规则，项目规则优先于 Bot 的通用偏好。群聊与私聊分别保留自己的历史。Bot 的通用偏好可以手动编辑。Bot 从群聊提出新偏好时，由你确认是否同步。

模型选择框和列表优先显示模型图标，缺失时使用连接方图标或首字。Bot 资料和消息使用圆形角色头像。在「更换头像」中可以选择模型头像、经典头像，或上传自己的图片。手选头像只影响这只 Bot，不会改变模型列表。点「跟随模型」或「跟随 CLI」可恢复自动匹配。[头像来源与使用条件](../../assets/models/NOTICE.md)

已有旧群可以从「群聊 → 待升级的旧群」迁移。原消息和任务卡可以在「群详情」里的「旧群记录」查看。

## 外部 CLI 派遣

### 让 CLI 加入群聊

点中栏底部的「CLI 连接」，或在「舰队」里选一个 CLI，添加连接并检测。可以留空可执行路径让 DSH 从 PATH 查找，也可以填写绝对路径。连接可设定 30、60 或 120 分钟的默认时限，由多个 Bot 共用。CLI 登录和工具权限由各自的程序管理。Codex 可在连接里指定模型。

在已保存的连接下点「创建 CLI Bot」，会自动选中该连接。创建后即可加入群聊。群主管由模型 Bot 担任。你可以 `@` CLI Bot，也可以让主管派工，CLI 回执会出现在群里，主管收到结果后再汇总。CLI Bot 支持文字任务。需要处理工作区文件时，可以在任务中提供路径。

CLI Bot 的私聊、不同群的消息和分工分别保留。派工只带入当前会话的相关文字、适用的项目规则和 Bot 的通用偏好。

### 单独派遣

打开「舰队 → 派工记录」，可查看本机能找到哪些 CLI，以及通过 `conductor_dispatch` 发出的任务进度。「连接」和「派遣」会打开一条可编辑的 DSH 草稿，核对工作区和任务后再发送。

支持 Codex、Claude Code、TraeCode、OpenCode、Gemini CLI、Cursor CLI、Kimi CLI、Qwen Code、Copilot CLI、WorkBuddy、Grok CLI 和 Oh My Pi（`omp`）。使用哪个 CLI，就安装并登录哪个。舰队页能检测可执行程序，登录状态由各 CLI 自己管理，任务消耗目标 CLI 的账号额度。[Oh My Pi 安装说明](https://github.com/can1357/oh-my-pi#install)

单次派遣默认 **30 分钟**。长任务可以在「派遣」窗口选择 **60** 或 **120 分钟**，也可以给 `conductor_dispatch` 传入 `timeoutMinutes: 60` 或 `timeoutMinutes: 120`。超时回执会附上已收到的标准输出和错误输出摘录。

航海日志可以查看最近的任务回执，也能终止正在跑的任务。完成摘要、保留设置，以及超时任务的两路输出尾部（每路最多 4,000 字符）存放在本机。下面的独立 Skill 会把结果交回调用它的会话。

### 单独使用 Skill

把 Skill 复制到项目的 DSH 技能目录，也可以放进全局的 `~/.dsh/skills/`。脚本仅使用 Python 标准库。

```sh
mkdir -p .dsh/skills/conductor
cp -R skills/conductor/. .dsh/skills/conductor/
```

安装后，可以在 DSH 里说「让 Codex 检查一下这份 README 是否容易上手」。从终端使用时，`doctor` 检查本机 CLI，`--dry-run` 预览派发命令。

```sh
python3 skills/conductor/scripts/dispatch.py doctor
python3 skills/conductor/scripts/dispatch.py --dry-run codex "检查这份 README 是否容易上手"
python3 skills/conductor/scripts/dispatch.py --timeout-minutes 60 omp "检查这份 README 是否容易上手"
```

外部 CLI 能看到派发时指定的任务和工作区。派工时把目标、相关文件和验收条件写清楚。

<details>
<summary>工作目录、模型与 Windows 配置</summary>

- 插件优先使用当前会话的工作区，取不到时读取 `CONDUCTOR_CWD`。单独运行脚本时，可用这个变量指定工作目录。
- 可用 `CONDUCTOR_CODEX_MODEL` 指定 Codex 模型。配置方式见 [Skill 说明](../../skills/conductor/SKILL.md)。
- Windows 上如果某个 CLI 只提供 npm 的 `.cmd` 启动入口，可用独立 Skill 派遣。

</details>

## 数据与验证

群设置和历史由你的 DSH 实例保存。发给 Bot 的消息和附件会走该 Bot 配置的模型连接；派给外部 CLI 的任务会交给相应的 CLI 和服务商。发消息或派任务时请避免附带密钥。

```sh
npm test
python3 -m unittest discover -s tests
```

群聊交互参考了 [DS-Bot](../../vendor/ds-bot/ORIGIN.md)，并复用了部分工具代码。舰队使用 [为本项目生成的角色头像](../../assets/crew-atlas.webp)。项目采用 [MIT 协议](../../LICENSE)。
