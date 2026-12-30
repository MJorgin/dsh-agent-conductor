# 参与指挥官开发 · Contributing to Commander

[中文](#中文) · [English](#english)

## 中文

欢迎用中文或英文反馈。只要能说清在哪一步遇到了什么，就可以开始。

### 提交反馈

先[搜索已有问题](https://github.com/MJorgin/dsh-agent-conductor/issues)。如果遇到相同情况，可以直接补充复现步骤和版本。新问题请选一个入口。

- [故障反馈](https://github.com/MJorgin/dsh-agent-conductor/issues/new?template=01-bug.yml) · 告诉我们你做了什么、看到什么、原本期待什么。记得的话，附上系统、DSH、指挥官和相关 CLI 的版本。
- [功能建议](https://github.com/MJorgin/dsh-agent-conductor/issues/new?template=02-feature.yml) · 描述你想完成的任务和目前最费劲的一步。
- [交互与体验](https://github.com/MJorgin/dsh-agent-conductor/issues/new?template=03-interface.yml) · 说说哪个入口难找、哪个按钮容易误点，或在什么窗口大小下操作不便。

这里是公开仓库。请用示例数据，遮住截图、日志和链接中的账号、密钥、私人对话、本机路径以及登录令牌。不要上传完整的 DSH 配置或会话目录。

### 提交改动

1. 从最新的 `main` 创建分支。外部贡献者可以先 fork 仓库。一个 PR 集中解决一个问题。
2. 修复故障时，尽量补一个能在改动前复现问题的测试。修改界面时，请同时检查中英文、窄窗口和键盘操作。
3. 代码改动可以在仓库根目录运行下方的检查。说明实际测过的系统、模拟工具和真实 CLI，注明哪些情况还未验证。
4. 以 `main` 为目标提交 PR。合入后即可关闭的问题写 `Fixes #123`，仍需实机验证的写 `Refs #123`。请替换成实际编号。若涉及历史记录、Bot、CLI 设置或权限，请说明对现有用户的影响。

## English

Feedback and pull requests are welcome in English or Chinese. A short description of where you got stuck is enough to start.

### Share feedback

[Search existing issues](https://github.com/MJorgin/dsh-agent-conductor/issues) first. If someone has reported the same problem, add your steps and versions there. For a new report, choose a form.

- [Bug report](https://github.com/MJorgin/dsh-agent-conductor/issues/new?template=01-bug.yml) · Tell us what you did, what happened and what you expected. Include your OS, DSH, Commander and CLI versions if known.
- [Feature request](https://github.com/MJorgin/dsh-agent-conductor/issues/new?template=02-feature.yml) · Describe the task and the step that takes the most effort.
- [Usability feedback](https://github.com/MJorgin/dsh-agent-conductor/issues/new?template=03-interface.yml) · Tell us which control was hard to find or easy to click by mistake. Window size can help explain layout problems.

This repository is public. Use sample data. Remove account details, keys, private conversations, local paths and tokens from screenshots, logs and links. Keep your full DSH configuration and session folders private.

### Submit a change

1. Start a branch from the latest `main`. External contributors can fork the repository first. Keep each PR focused on one problem.
2. For a bug fix, try to add a test that reproduces the failure before the change. For UI changes, check both languages, narrow windows and keyboard controls.
3. For code changes, run the checks below from the repository root. Describe the platforms you tried, which tools were simulated, which CLIs you ran and what remains untested.
4. Target `main`. Use `Fixes #123` to close an issue on merge or `Refs #123` if it still needs verification. Substitute the actual issue number. Describe any effects on existing history, Bots, CLI settings or permissions.

## 本地检查 · Local checks

CI 使用 Node.js 22 和 Python 3.11。请使用 Node.js 22.19.0 或更高版本，在仓库根目录运行以下命令。

CI uses Node.js 22 and Python 3.11. Use Node.js 22.19.0 or later and run these commands from the repository root.

```sh
npm test
python3 -m unittest discover -s tests
git diff --check
```
