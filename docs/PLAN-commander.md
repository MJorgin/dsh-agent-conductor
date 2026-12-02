# 指挥官 · 群聊版优化方案（v3）

> 目标：把「大肥鱼指挥官」从只读看板，升级成 **班组群聊 + 任务卡** 的指挥台。
> **人看到的是群聊，机器跑的是工单**：群聊是视图，任务卡是账本。
> 成员优先使用 DSH 内置模型的真会话 Bot（`native`），外部 CLI 作为第二类成员（`cli`）后续接入。

## 0. 当前进度（2026-12-01）

- [x] P0 数据形状与数据边界（本文件）
- [x] P1 native Bot：`conductor-bots.js` 建会话，`conductor-lead.js` 投递，`/conductor/bot` 入群
- [x] P1.5 会话事件桥：`conductor-bridge.js` 把主管与成员的回复写回群
- [x] P2 群聊页骨架：顶部 Tab（群聊/舰队状态）、三栏、@点名直投
- [ ] P3 派活闭环：dispatch 结果写任务卡、lead 的成员派活工具
- [ ] P4 任务卡 + worktree + diff + 打回
- [ ] P5 班组预设 / 重启恢复

下一步：重启 DSH 验收一次完整对话（建群 → 主管就位 → @成员 → 成员回复入群）。

## 1. 三条不动的前提

1. **头像不动。** 继续用 `assets/captain.webp` 和 `assets/crew-atlas.webp`，成员卡按现有的四宫格切片取头像，不引入任何外部素材。
2. **形式照群聊做。** 左侧班组成员卡、中间群聊、底部 `@所有人` 输入框；建群、派活、汇总都在这个页面里完成。
3. **只做 DSH 插件。** 不引入守护进程、独立服务端、远端 runtime；host + client + skill 三件套。

## 2. 群聊入口与「群」的定义

- 侧栏「指挥官」→ **指挥室页**（`main` 整页）。
- 页面顶部是 Tab 条：**[群聊]（默认）· [舰队状态]（现有看板）· [任务卡]**。现有指挥官状态不删，降级成其中一个 Tab。
- 一个**群 = 一个 lead 会话 + 一份班底（roster）**。
- 建群 = 新建 lead 会话 + 选定班底，页面顶部显示「主管：会话 xxx」。
- 班底上限 **8**，是一份可复用的预设（「默认班组」），建群时一键带入。
- `@所有人` 广播；`@某人` 直投该成员（旁路，但消息仍记在群里）。

## 3. 三层结构

```
界面层（main 整页）
  左：班组（成员卡：头像 / 名字 / 类型 / 一句话分工 / 状态）
  中：群聊（你 · 主管 DSH · 成员结果卡）
  右：任务卡（状态 · 改动 · diff · 验收 / 打回）
        ↕ 投递 / 回执
指挥层（lead 会话 + conductor 工具）
  dispatch · check · resume · report
        ↕ 会话投递 / 进程
执行层（native：成员会话   cli：CLI 进程）+ worktree + diff
```

## 4. 数据模型

四个对象，全部纯 JSON，可单测：

| 对象 | 字段 |
|---|---|
| `Group` | `id, title, leadSessionId, roster[], createdAt, updatedAt` |
| `Member` | `id, name, kind(native\|cli), role(一句话分工), brief(详细分工), avatarIndex, status, sessionId?` |
| `Message` | `id, groupId, author(user\|lead\|member:id\|system), kind(text\|dispatch\|result\|system), text, runId?, taskId?, at` |
| `TaskCard` | `id, groupId, title, assignee, status(queued\|running\|review\|done\|failed), runId?, worktree?, diffStat?, receipt{summary,evidence,risk}, at` |

成员状态：`idle | running | waiting | offline`。
任务状态机：`queued → running → review → done | failed`，`review` 可打回 `running`。

## 4.5 数据边界：账本 vs 视图

**铁律：群消息可以丢，任务卡不能丢。**

| 层 | 内容 | 存储 | 丢了的后果 |
|---|---|---|---|
| 账本 | Group / Member / TaskCard / receipt / worktree / diffStat | 落盘（`~/.dsh/conductor-groups.json`，0600，有上限） | 不能接受，重启必须还在 |
| 视图 | 群消息气泡 | 内存 + 有界持久化（每群 500 条） | 可从会话事件和任务卡重建 |

推论：

1. 两者冲突时，**以任务卡为准**。
2. 任务卡状态变化必须写一条系统消息；反过来不成立（不是每条消息都要落卡）。
3. P2 之前的所有存储都按这条设计，避免做完 UI 再返工。

## 5. 成员与投递（已定）

### 5.1 两种成员

| 类型 | 是什么 | 投递 | 阶段 |
|---|---|---|---|
| `native` | 一个真 DSH 会话（`ctx.agents.create({ sessionId, meta:{agentPreset}, agentOptions:{provider,model} })`），有工具 / 记忆 / 技能 | `agents.get(sessionId).followup(message)` | **先做** |
| `cli` | 外部 CLI 进程（原方案），用自己的订阅额度 | 子进程 + stdout 回传 | 第二阶段 |

### 5.2 投递

依据 `dsh-workgroup` 的 `src/delivery.ts`：

```ts
const live = ctx.get('agents').get(sessionId)
const message = createUserMessage({ content, source })
live.followup(message)   // 成为目标会话的下一轮
```

- lead 与 member 共用同一条缝，不需要 sender Agent。
- 冷会话可走 `sessionPersistence.list()` + `agents.resume()`，首版不做，直接提示“先打开这个会话”。
- `@deepseek-ai/dsh-llm` 用**动态 import**，避免 `node --test` 解析失败；测试注入假工厂。
- 已落地 `conductor-lead.js`（`deliver` / `status`），5 个单测。

### 5.3 建 Bot

`createBot({ provider, model, preset, cwd })`：

1. `agents.create({ sessionId: randomUUID(), meta: { cwd, agentPreset }, agentOptions: { provider, model } })`
2. 把返回的 `sessionId` 写进成员卡（`Member.sessionId`）
3. 群里追加一条系统消息「X 入群」

模型取 `agentDefaultModel.currentSelection()` 的当前值，也就是右下角选的那个。

## 6. 借 Orca 的什么，用什么实现

| Orca | 我们 | 自建 |
|---|---|---|
| 一任务一 worktree | `ctx.worktrees.create/enter/exit` | 否 |
| diff / 逐行批注 / 打回 | `ctx.workspaceChanges.summary/diff` + 任务卡 | 否 |
| Run / Task / Dispatch / Message | 任务卡 + `agentTeams` 任务 + `report` 契约 | 薄层 |
| `worker_done` 带 files-modified | 汇报三行（结论 / 证据 / 风险）+ 改动清单 | 是 |
| hybrid skill stub | 单一 `agents.json` + `dispatch.py --guide --json` | 是 |
| 手机 / 远端 / 插件市场 / 浏览器 | — | **不做** |

## 7. 文件级改动

| 文件 | 改动 |
|---|---|
| `conductor-groups.js` | **已落地**：Group / Member / Message / TaskCard 纯逻辑 + 上限 |
| `conductor-lead.js` | **已落地**：lead / 成员的会话投递 |
| `conductor-bots.js` | **新增**：`createBot`，建真会话并返回 sessionId |
| `index.js` | `/conductor/groups` 路由；dispatch 结果写回群；投递接线 |
| `client.js` | 看板页改三栏群聊 + 顶部 Tab；成员卡复用头像；任务卡面板 |
| `skills/conductor/SKILL.md` | 加「班组 / 任务卡 / 三行汇报」 |
| `agents.json` | **新增**：三处注册表收敛到这里 |
| `tests/` | groups store、bots、路由、消息流 |

## 8. 阶段与验收

| 阶段 | 交付 | 验收 | 估 |
|---|---|---|---|
| P0 | 本文件 + 数据形状 | 能指着写代码 | 1d |
| P1 | native Bot：`createBot` + 投递 + 群里说话 | 建一个 Bot，说一句，它回一句 | 2d |
| P2 | 群聊页 MVP：三栏 + 顶部 Tab | 能建群、能说话、能看谁在跑 | 3d |
| P3 | 派活闭环：dispatch / check / resume + 结果卡 | 一句「分两路」真能分两路 | 3d |
| P4 | 任务卡 + worktree + diff + 打回 | 卡上有 diff，能打回重做 | 3d |
| P5 | 班组预设 / @所有人 / 重启恢复 | 建「默认班组」，重启群还在 | 2d |
| P6 | `cli` 成员桥接（第二阶段） | 同一张群卡里能派给 Codex | 5–7d |

native 版合计约 **11 个工作日**；P6 另算。

## 9. 明确不做

- 自建 worktree / diff / 任务 DAG（DSH 原生已有）
- 手机、远端、浏览器面板、插件市场
- 成员头像换皮（现有大肥鱼素材继续用）
- 「主管 agent 自动拆 DAG」——先把派活 + 汇总跑通

## 10. 风险

1. **额度共享**：native Bot 都用同一个模型路由，成本会叠加；面板要显示每个 Bot 的 token 用量。
2. **会话膨胀**：每个 Bot 一个会话，建群上限 8，删群要能连带归档成员会话。
3. **权限**：native Bot 拥有完整工具，写任务仍要走 worktree，并由用户确认。
4. **重启**：运行中的 turn 不复活，卡片标「中断」，可续聊。
