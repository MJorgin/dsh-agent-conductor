/**
 * Browser half of dsh-agent-conductor: 大肥鱼指挥官 (Big Fat Fish Commander).
 *
 * A full page in the layout's `main` slot plus one navigation row in the
 * left `sidebar.panellist` — the same pair the shipped Plugins page and
 * dsh-media-skills use. The page reads the host-side run registry from the
 * same-origin `/conductor` route; it never talks to child processes directly.
 *
 * Registration order is high (1000) so the row sits immediately above the
 * built-in 更多 menu. The fleet uses original character artwork bundled with the plugin.
 */
window.__ModuleLoader__.load({
  id: 'dsh-agent-conductor',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    const React = require('react')
    const h = React.createElement

    const STYLE_ID = 'dsh-agent-conductor-style'
    const PANEL_ID = 'conductor'
    const GROUP_PANEL_ID = 'conductor-groups'
    const FLEET_PANEL_ID = 'conductor-fleet'
    const DETAILS_PANEL_ID = 'conductor-room-details'
    const NS = 'conductorCrew'
    const POLL_MS = 1500

    const STATUS_COLORS = {
      running: '#39b980',
      cancelling: '#d9a441',
      done: '#4c8dff',
      failed: '#e5534b',
      cancelled: '#9aa4ad',
      timeout: '#e0a72e',
      terminated: '#d97757',
      missing: '#d9a441',
      unsupported: '#9aa4ad',
      unknown: '#8b949e',
      idle: '#8b949e',
    }

    function hexToRgba(hex, alpha) {
      const value = typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '8b949e'
      const r = parseInt(value.slice(0, 2), 16)
      const g = parseInt(value.slice(2, 4), 16)
      const b = parseInt(value.slice(4, 6), 16)
      return `rgba(${r}, ${g}, ${b}, ${alpha})`
    }

    // Existing transcripts and saved deliveries retain the original short error.
    const legacyImageError = '绑定的模型不支持图片输入'
    const imageError = legacyImageError + '。请在 Bot 资料的「模型与连接」中选择支持图片的模型，或改发纯文字。'
    // Chat bubbles may include a partial reply after the error paragraph.
    function imageErrorReason(message) {
      if (typeof message !== 'string') return
      const reason = message.split('\n\n', 1)[0]
      if (reason === legacyImageError || reason === imageError) return reason
    }

    const GROUP_EN = {
      "新建普通会话": "New DSH chat",
      "选择会话所在的工作区": "Choose a workspace for this chat",
      "调整指挥官宽度": "Resize Commander",
      "已折叠": "Collapsed",
      "拖动调整宽度，双击恢复默认宽度": "Drag to resize. Double-click to reset.",
      "显示全部群聊": "Show all groups",
      "清除搜索": "Clear search",
      "查看提问": "Question",
      "查看投递": "Delivery",
      "查看偏好": "Preference",
      "{name} 正等你回答": "{name} is waiting for your answer",
      "{name} 回复超时，已保留部分输出": "{name} timed out. Partial output saved.",
      "{name} 回复超时": "{name} timed out",
      "发给{name}的消息投递失败": "Delivery to {name} failed",
      "{name} 提出了偏好建议": "{name} suggested a preference",
      "接受成功。如果指挥官帮到了你，欢迎给项目一颗星。": "Version accepted. If Commander helped, consider starring the project.",
      "前往 GitHub": "View on GitHub",
      "不再提示": "Don’t show again",
      "多选": "Select multiple",
      "Alt + Enter 多选": "Alt + Enter to select multiple",
      "已选 {count} 位成员": "{count} selected",
      "未点名，由主管回复": "No mentions. The supervisor will reply.",
      "全选成员": "Select all",
      "清空选择": "Clear selection",
      "更新草稿": "Update draft",
      "仅更新草稿，确认发送后才会通知成员。": "This only edits your draft. Members receive it when you send.",
      "草稿已变化，请重新选择。": "The draft has changed. Please choose again.",
      "请先在发送栏调整引用。": "Edit the references in the composer first.",
      "请先完成当前指令。": "Finish the current command first.",
      "新建": "New",
      "展开指挥官": "Expand Commander",
      "成员私聊": "Direct messages",
      "待处理 {count}": "Pending {count}",
      "待确认": "Question",
      "待重试": "Retry",
      "待确认偏好建议": "Preference",
      "没有待处理的群聊": "No groups need attention",
      "搜索 CLI": "Search CLIs",
      "未配置": "Not configured",
      "已配置 {count}/{total}": "{count}/{total} configured",
      "已绑定 {count} 个 Bot": "{count} linked Bots",
      "共 {count} 个连接": "{count} connections",
      "派工记录": "Fleet activity",
      "配置连接": "Configure connection",
      "创建 CLI Bot": "Create CLI Bot",
      "没有匹配的 CLI": "No matching CLIs",
      "本条消息的回复对象": "Recipients for this message",
      "提及成员": "Mention member",
      "群聊设置": "Group settings",
      "展开分工": "View assignments",
      "新建群聊或 Bot": "New group or Bot",
      "你": "You",
      "主管": "Supervisor",
      "成员": "Members",
      "模型头像": "Model portraits",
      "经典头像": "Classic portraits",
      "通用头像": "Default portrait",
      "跟随模型": "Follow model",
      "跟随 CLI": "Follow CLI",
      " 头像": " avatar",
      "默认工作区": "Default workspace",
      "搜索": "Search",
      "按名称、模型或分工搜索": "Search by name, model, or role",
      "没有匹配的 Bot": "No matching Bots",
      "关闭": "Close",
      "请选择 PNG、JPEG、WebP 或 GIF": "Choose a PNG, JPEG, WebP, or GIF image.",
      "请选择小于 25 MB 的图片": "Choose an image under 25 MB.",
      "图片过大，请换一张": "This image is too large. Choose another.",
      "模型与连接": "Model and connection",
      "当前目录中没有此模型": "Model not listed in the current catalog",
      "正在加载模型列表…": "Loading models…",
      "无法读取 DSH 模型列表，原有绑定已保留。": "Could not load DSH models. Saved bindings are unchanged.",
      "部分连接的模型列表未能加载。": "Some providers could not list their models.",
      "重新加载模型": "Reload models",
      "选择模型": "Choose a model",
      "搜索模型或连接": "Search models or connections",
      "可用模型": "Available models",
      "没有匹配的模型": "No matching models",
      "请先在 DSH 设置中配置模型连接": "Set up a model connection in DSH Settings first.",
      "输入型号或连接名称可缩小范围": "Search by model or connection name to narrow the list.",
      "更换头像": "Change avatar",
      "当前选择": "Current selection",
      "头像图库": "Avatar gallery",
      "已上传头像": "Uploaded avatar",
      "使用 ": "Use ",
      " 的头像": "’s avatar",
      "正在处理图片…": "Processing image…",
      "上传头像": "Upload avatar",
      "上传头像文件": "Upload an avatar file",
      "取消": "Cancel",
      "使用头像": "Use avatar",
      "选择 CLI 连接": "Choose a CLI connection",
      "Bot 类型": "Bot type",
      "模型 Bot": "Model Bot",
      "CLI 连接": "CLI connections",
      "选择已保存的连接": "Choose a saved connection",
      "CLI Bot 可作为普通成员被 @ 或由主管派工。任务文字会交给所选 CLI。": "Mention the CLI Bot in a group or have the supervisor assign it work. The selected CLI receives the task text.",
      "前往 CLI 连接": "Open CLI connections",
      "昵称": "Nickname",
      "例如小审": "e.g. Reviewer",
      "推理强度": "Reasoning effort",
      "模型默认": "Model default",
      "默认（CLI 自行决定）": "Default (CLI decides)",
      "沿用连接默认": "Use connection default",
      "自定义输入…": "Custom input…",
      "正在获取模型列表…": "Loading models…",
      "正在刷新模型…": "Refreshing models…",
      "刷新模型": "Refresh models",
      "路径已更改，点击「刷新模型」读取新列表。": "Path changed. Click “Refresh models” to load the new list.",
      "未能自动获取模型列表，可手动输入": "Could not load models automatically. You can enter one manually.",
      "可继续手动输入": "You can still enter a model manually.",
      "{effort}（不兼容）": "{effort} (unsupported)",
      "{model} 不支持连接默认的 {effort}。派工时将使用模型默认强度。": "{model} does not support the connection’s {effort} setting. Tasks will use the model’s default effort.",
      "{model} 不支持 {effort}。建议选择其他强度或清空。保留此设置仍会发送 {effort}，任务可能失败。": "{model} does not support {effort}. Choose another effort or clear the override. Keeping it sends {effort} and may cause the task to fail.",
      "原思考强度不受新模型支持，已重置为默认": "The new model does not support the previous reasoning effort, so it was reset to default.",
      "默认分工": "Default role",
      "通用偏好": "General preferences",
      "例如先给结论，再说明修改理由": "e.g. Start with the conclusion, then explain the edits.",
      "保存 Bot": "Save Bot",
      "创建 Bot": "Create Bot",
      "群聊": "Groups",
      "正在打开群聊…": "Opening group chat…",
      "还没有群聊": "No group chats yet",
      "快速上手": "Quick start",
      "发布练习群": "Release practice group",
      "CLI Bot": "CLI Bot",
      "预览任务": "Preview task",
      "成员回复": "Bot replies",
      "主管汇总": "Summary",
      "把第一件事交给小队": "Try a task with your team",
      "说出目标，主管可以分派任务。只想问某位成员时，输入 @ 点名。": "Describe your goal and the supervisor can delegate. Use @ to ask a specific Bot.",
      "检查发布说明里的平台支持情况，给我一句能直接用的文案。": "Check which platforms the release notes should list and suggest a line I can use.",
      "本地示例，不调用模型或 CLI，不读取项目文件。": "Local demo only. No model, CLI or project files are used.",
      "试试示例任务": "Try the example",
      "直接建群": "Create a group",
      "查看主管汇总": "See summary",
      "确认示例结果": "Confirm example",
      "跳过引导": "Skip guide",
      "退出练习": "Exit practice",
      "重看引导": "Replay guide",
      "练习完成": "Practice complete",
      "下次在中栏打开「快速上手」，就能再试一次。": "Open Quick start in the middle column to try again.",
      "小 A": "A",
      "Pro 鱼": "Pro",
      "验收鱼": "QA",
      "@Pro 鱼 核对发布说明，@验收鱼 查看测试报告。我来汇总。": "@Pro check the release notes. @QA check the test report. I’ll summarize.",
      "原稿写了「全平台支持」，没有列出具体平台。": "The draft says “all platforms” without naming them.",
      "报告里只有 macOS 和 Windows 的通过记录。": "The report shows passing tests only for macOS and Windows.",
      "建议改为「本次更新已在 macOS 和 Windows 上通过测试」。": "Suggested wording — “This update passed tests on macOS and Windows.”",
      "选择模板": "Choose a template",
      "空白": "Blank",
      "文稿审校": "Editing",
      "代码评审": "Code review",
      "资料研究": "Research",
      "发布检查": "Release",
      "核对数据和出处": "Check figures and sources",
      "检查措辞与结构": "Review wording and structure",
      "检查改动与兼容性": "Review changes and compatibility",
      "核对测试覆盖与遗漏": "Check test coverage and gaps",
      "整理来源和主要观点": "Collect sources and main findings",
      "核对证据与反例": "Check evidence and counterexamples",
      "审校发布说明": "Review release notes",
      "核对回归测试结果": "Check regression results",
      "统筹分工并汇总结论": "Assign work and summarize findings",
      "本群分工可在下一步调整，不影响 Bot 的默认分工。": "Adjust roles in the next step. Bot defaults stay unchanged.",
      "{name} 的本群分工": "Role for {name} in this group",
      "沿用 Bot 默认分工": "Use default Bot role",
      "本群分工可随时调整。未点名时由主管接手。": "Roles can be changed later. The supervisor handles messages without mentions.",
      "建群步骤": "Group setup steps",
      "选成员": "Choose members",
      "确认主管与工作区": "Confirm supervisor and workspace",
      "群名": "Group name",
      "留空则使用所选成员名称": "Leave blank to use the selected members’ names",
      "成员 · 已选 ": "Members selected: ",
      "选群成员": "Choose group members",
      "先创建一只 Bot，就可以开始建群。": "Create a Bot first to start a group.",
      "关联工作区（可选）": "Link a workspace (optional)",
      "不关联工作区": "No linked workspace",
      "群主管": "Group supervisor",
      "普通消息由这只 Bot 接手": "This Bot handles messages without a mention",
      "更换": "Change",
      "选主管": "Choose a supervisor",
      "请先选入或创建一只模型 Bot 担任主管。": "Add or create a model Bot to serve as supervisor.",
      "群成员 · ": "Group members · ",
      "＋ 创建 Bot 并选入": "+ Create and add Bot",
      "升级后仍可在群详情查看旧消息和任务卡。": "Past messages and task cards remain available in group details after upgrading.",
      "上一步": "Back",
      "下一步": "Next",
      "升级并打开": "Upgrade and open",
      "创建并打开": "Create and open",
      "创建并选入 Bot": "Create and add Bot",
      "复制": "Copy",
      "已复制": "Copied",
      "脚注": "Footnotes",
      "旧群记录": "Archived group history",
      "消息": "Messages",
      "任务卡": "Task cards",
      "旧群没有任务卡": "No archived task cards",
      "旧群没有聊天记录": "No archived messages",
      "可执行 · 登录待确认": "Executable found · Sign-in unverified",
      "未找到可执行文件": "Executable not found",
      "当前不支持此执行入口": "This executable is unsupported",
      "无法确认状态": "Unable to verify",
      "＋ 添加连接": "+ Add connection",
      "添加本机 CLI 连接，供多个 CLI Bot 复用。": "Add a local CLI connection that multiple Bots can share.",
      "已保存的 CLI 连接": "Saved CLI connections",
      " 分钟": " min",
      "检测": "Check",
      "编辑": "Edit",
      "通过 PATH 查找 ": "Find on PATH: ",
      "编辑 CLI 连接": "Edit CLI connection",
      "添加 CLI 连接": "Add CLI connection",
      "连接名称": "Connection name",
      "可执行文件路径（可选）": "Executable path (optional)",
      "留空，从 PATH 查找 ": "Leave blank to find on PATH: ",
      "默认任务时限": "Default time limit",
      "Codex 模型（可选）": "Codex model (optional)",
      "模型（可选）": "Model (optional)",
      "推理强度（可选）": "Reasoning effort (optional)",
      "跟随默认": "Follow default",
      "跟随连接默认": "Follow connection default",
      "留空使用默认；如 gemini-4-neon、gemini-4-carbon": "Leave blank for the default; e.g. gemini-4-neon, gemini-4-carbon",
      "留空跟随连接默认；如 gemini-4-neon": "Leave blank to follow the connection default; e.g. gemini-4-neon",
      "Gemini 模型或思考别名（可选）": "Gemini model or thinking alias (optional)",
      "留空跟随连接默认；可填 pro / flash 或 settings.json 自定义别名": "Leave blank to follow the connection default; enter pro / flash or a settings.json custom alias",
      "留空使用默认；可填 pro / flash 或 customAliases 别名": "Leave blank for the default; enter pro / flash or a customAliases alias",
      "留空，使用 Codex 默认配置": "Leave blank to use the Codex default",
      "登录和工具权限由 CLI 自己管理。检测仅确认可执行文件可用。": "The CLI manages sign-in and tool permissions. The check only verifies the executable.",
      "安装参考": "Installation instructions",
      "保存连接": "Save connection",
      "正在载入群聊…": "Loading groups…",
      "待升级的旧群": "Legacy groups to upgrade",
      "Bot 列表": "Bot directory",
      "＋ 创建 Bot": "+ Create Bot",
      "没有待升级的旧群": "No legacy groups to upgrade",
      "查看记录": "View history",
      "升级群聊": "Upgrade group",
      "搜索昵称、模型或分工": "Search nicknames, models, or roles",
      "搜索 Bot": "Search Bots",
      "编辑 ›": "Edit ›",
      "私聊 ": "Chat with ",
      "私聊": "Chat",
      "创建 Bot 后，可以在这里私聊或把它加入群聊": "Create a Bot to chat with it or add it to a group.",
      "编辑 Bot": "Edit Bot",
      "新建群聊": "New group",
      "稿件批点": "Draft review",
      "历史审校稿（只读）": "Archived drafts (read-only)",
      "审校稿": "Draft",
      "＋ 添加审校稿": "+ Add draft",
      "正在读取稿件…": "Loading drafts…",
      "粘贴一份稿件，或从 Bot 的长回复中选稿。按空行分段，批注会附在对应段落。": "Paste a draft or choose a Bot’s reply. Blank lines separate paragraphs, and comments stay with their paragraph.",
      "添加审校稿": "Add draft",
      "稿件名称": "Draft title",
      "稿件正文": "Draft text",
      "粘贴正文，用空行分段": "Paste text with blank lines between paragraphs",
      "保存审校稿": "Save draft",
      "当前段落批注": "Comments on the selected paragraph",
      "本段还没有批注。": "No comments on this paragraph yet.",
      "已改": "Applied",
      "旧版本": "Older revision",
      "待确认": "Pending",
      "建议": "Comment",
      "已离群的 Bot": "Former group member",
      "你 ": "You ",
      "采纳": "Apply suggestion",
      "回复": "Reply",
      "续批": "Follow-up comment",
      "保存回复": "Post reply",
      "新增批注": "Add comment",
      "选择审校 Bot": "Choose a reviewer Bot",
      "请 Bot 批注": "Ask Bot to review",
      "批注意见": "Comment",
      "建议改文（可选）": "Suggested replacement (optional)",
      "保存批注": "Post comment",
      "分工": "Assignments",
      "批点": "Review",
      "设置": "Settings",
      "投递": "Delivery",
      "群详情": "Group details",
      "群成员": "Group members",
      "正在回复": "Replying",
      "添加成员": "Add members",
      "加入本群": "Add to group",
      "＋ 添加成员": "+ Add members",
      "群记录": "Group activity",
      "保存群名": "Save group name",
      "谁来回答": "Who replies",
      "主管审查": "Supervisor review",
      "仅汇总": "Summarize only",
      "审查并提出建议": "Review and suggest",
      "自动审查与返工": "Review and revise automatically",
      "主管汇总成员的结果，跳过逐项审查。": "The supervisor summarizes the results without reviewing each assignment.",
      "主管逐项审查并给出建议，由你决定是否修改。": "The supervisor reviews each assignment and suggests changes. You decide whether to revise.",
      "主管逐项审查，需要修改时自动安排返工。": "The supervisor reviews each assignment and requests revisions automatically when needed.",
      "审查模式从本群下一条消息起生效。": "The review mode applies from the next message in this group.",
      "允许 CLI 自动返工": "Allow automatic CLI revisions",
      "上限为 1 时只交首稿。提高上限后可单独授权。": "A limit of 1 allows only the first submission. Raise the limit to enable CLI revisions.",
      "每项最多提交（含首稿）": "Submissions per assignment (including the first)",
      "每条消息最多执行 7 项分工，含返工。达到任一上限后停止返工。": "Up to 7 assignments per message, including revisions. Revisions stop at either limit.",
      "本群的 CLI Bot 返工时可能再次运行命令、修改文件。关闭后立即撤销授权。": "CLI Bots in this group may rerun commands and modify files. Turning this off immediately revokes permission for further revisions.",
      "没点名时由主管回答。": "The supervisor replies when nobody is mentioned.",
      "选择新主管": "Choose a new supervisor",
      "更换主管": "Change supervisor",
      "关联工作区": "Linked workspace",
      "保存关联": "Save link",
      "群独立目录": "Group folder",
      "当前项目": "Current project",
      "目标项目": "New project",
      "为「{title}」切换项目？": "Switch projects for “{title}”?",
      "确认切换": "Switch project",
      "旧记录可以回看。Bot 将从新上下文开始，旧任务无法重试。": "You can still read the history. Bots will start with fresh context. Previous tasks cannot be retried.",
      "切换后，CLI 自动返工需要重新授权。": "To use automatic CLI revisions in the new project, grant permission again.",
      "项目关联已变更，请刷新后重试": "The linked project changed. Refresh and try again.",
      "这条消息属于之前的项目，不能在当前项目重试": "This message belongs to a previous project and cannot be retried here.",
      "这条消息的投递记录已过期，请重新发送": "The delivery record has expired. Send the message again.",
      "项目目录已变更，请重新确认": "The project folder changed. Check the new folder and confirm again.",
      "已切换项目": "Project switched",
      "升级后已隔离旧记录": "Earlier history isolated after upgrade",
      "Bot 不再自动引用旧对话。旧记录可回看，旧任务无法重试。": "Bots start with fresh context. Earlier history is read-only. Previous tasks cannot be retried.",
      "历史记录 · 只读": "History · Read-only",
      "历史分工（{count}）· 只读": "Previous assignments ({count}) · Read-only",
      "打开工作区项目规则": "Open workspace rules",
      "编辑群规则": "Edit group rules",
      "待确认的通用偏好": "Suggested general preferences",
      "查看建议": "Review suggestion",
      "投递失败": "Delivery failed",
      "已投递": "Delivered",
      "待接收": "Waiting for delivery",
      "查看已有输出": "View partial output",
      "重试失败投递": "Retry failed deliveries",
      "当前没有待重试的投递。": "No failed deliveries to retry.",
      "工作区项目规则": "Workspace rules",
      "群规则": "Group rules",
      "当前工作区": "Current workspace",
      " · 适用于此工作区内关联的群聊": " · Applies to groups linked to this workspace",
      "适用于当前群聊": "Applies to this group",
      "这些规则优先于 Bot 的通用偏好。": "These rules take precedence over a Bot’s general preferences.",
      "工作区共享的项目规则": "Shared workspace rules",
      "规则正文": "Rule text",
      "适用群聊": "Applies to groups",
      "保存规则": "Save rules",
      "确认通用偏好": "Confirm general preference",
      "来源 · ": "From ",
      "确认后，只同步这条偏好文字。": "Confirming saves this preference text for reuse.",
      "同步为 Bot 偏好": "Save as Bot preference",
      "忽略": "Dismiss",
      "成员资料": "Member details",
      "本群分工": "Role in this group",
      "移出群聊": "Remove from group",
      "保存分工": "Save role",
      "编辑 Bot 资料": "Edit Bot profile",
      "派工给 ": "Assign to ",
      "整理待核实项": "List what needs checking",
      "起草收工总结": "Draft a handoff summary",
      "待分工": "Available for work",
      "值班板": "Task board",
      " 项进行中": " in progress",
      "暂无进行中的分工": "No assignments in progress",
      "准备群聊指令": "Draft a group message",
      "分工回执": "Assignment results",
      "主管派工后，可以在这里查看每位成员的任务和结果。": "When the supervisor assigns work, each member’s task and result appear here.",
      "查看结果": "View result",
      "带回群里追问": "Follow up in group",
      "对话": "Chats",
      "关闭群详情": "Close group details",
      "正在加载群详情…": "Loading group details…",
      " 位 Bot 正在回复": " Bots replying",
      "值班板，": "Task board, ",
      " 项分工进行中": " assignments in progress",
      "待确认偏好": "Review preferences",
      "舰队": "Fleet",
      "编辑 ": "Edit ",
      "正在载入…": "Loading…",
      "↑↓ 选择 · Enter 打开 · Esc 清空": "↑↓ Select · Enter Open · Esc Clear",
      "指挥官列": "Commander column",
      "指挥官": "Commander",
      "返回群聊": "Back to groups",
      "收起指挥官": "Collapse Commander",
      "收起": "Collapse",
      "指挥官视图": "Commander views",
      "不点名时由主管接手": "The supervisor replies when nobody is mentioned",
      "搜索群聊或成员": "Search groups or members",
      "创建群聊": "Create group",
      "没有匹配的群聊或 Bot。按回车创建同名群聊。": "No matching group or Bot. Press Enter to create a group with this name.",
      "创建群聊，或先在 Bot 页添加成员。": "Create a group, or add members in Bots first.",
      "群聊列表": "Group list",
      "成员列表": "Member list",
      " 个": "",
      "创建 Bot 后，可以和它私聊或把它加入群聊。": "Create a Bot to chat with it or add it to a group.",
      "Bot 管理": "Manage Bots",
      "舰队成员": "Fleet members",
      "旧群升级": "Upgrade legacy groups",
      "关闭当前页": "Close page",
      "待开始": "Queued",
      "执行中": "Running",
      "已交回": "Returned",
      "第 {n}/{max} 次提交": "Submission {n}/{max}",
      "待审查": "Awaiting review",
      "建议修改": "Changes suggested",
      "CLI 返工未授权": "CLI revisions not authorized",
      "未完成审查": "Review incomplete",
      "已到上限": "Limit reached",
      "你已接受": "Accepted by you",
      "仅可接受分工的最新已完成稿件": "You can only accept the latest completed submission for this assignment.",
      "该分工当前无需确认": "This assignment does not need confirmation.",
      "找不到对应的分工任务": "This assignment could not be found.",
      "未知审查模式": "Unknown review mode.",
      "请明确选择是否允许 CLI 自动返工": "Choose whether to allow automatic CLI revisions.",
      "接受当前稿": "Accept this version",
      "继续修改": "Continue revising",
      "继续修改会将要求填入群聊草稿，由你确认发送。": "“Continue revising” adds a draft to the group chat. You can edit it before sending.",
      "验收标准": "Acceptance criteria",
      "修改要求": "Requested changes",
      "回执摘录": "Result excerpt",
      "请主管根据以下分工和反馈安排修改，并汇总修改结果。": "Please coordinate a revision based on this assignment and feedback, then summarize the changes.",
      "已退回": "Revision requested",
      "已通过": "Approved",
      "审查意见": "Review notes",
      "上次退回原因": "Previous revision request",
      "之前的提交（{count}）": "Earlier submissions ({count})",
      "仅显示已保存的部分内容": "Only the saved excerpt is shown",
      "未完成": "Incomplete",
      "上次中断": "Interrupted",
      "当前无法打开群聊草稿。": "Could not open a group draft.",
      "发送栏暂时无法插入，请打开群聊后重试。": "Could not insert the draft. Open the group chat and try again.",
      "群内待回答的问题": "Questions waiting for an answer",
      " 有问题需要你确认": " has a question",
      "或输入自己的答案": "Or enter your own answer",
      "输入你的答案": "Enter your answer",
      "回答 Bot": "Answer Bot",
      " 名片": " profile",
      "模型": "Model",
      "会话": "Chat",
      "单独对话": "Open direct chat",
      "提及": "Mention",
      "查看分工": "View assignments",
      "主管分工": "Supervisor assignment",
      "已交回结果": "Result returned",
      "查看最新一轮投递": "View latest round deliveries",
      "审校此稿": "Review this draft",
      "文件": "Files",
      "群聊提及": "Group mentions",
      "提及类型": "Mention categories",
      "文件路径": "File path",
      "提及候选": "Mention suggestions",
      "正在查找…": "Searching…",
      "所有人": "Everyone",
      "打开文件夹": "Open folder",
      "↑↓ 选择 · Enter 插入 · Esc 收起": "↑↓ Select · Enter Insert · Esc Dismiss",
      "全部": "All",
      "已完成": "Completed",
      "需处理": "Needs attention",
      "群聊与 Bot": "Groups and Bots",
      "舰队状态": "Fleet status",
      "筛选舰队状态": "Filter by fleet status",
      "没有处于此状态的 CLI。": "No CLIs match this status.",
      "群成员 · Bot": "Group member Bots",
      "没有匹配的群成员": "No matching group members",
      "创建群聊「{name}」": "Create group “{name}”",
      "没有匹配的文件": "No matching files",
      "没有匹配的对话": "No matching chats",
      "查看 {name} 的名片": "View {name}’s profile",
      "{count} 位成员": "Members: {count}",
      "还能加入 {count} 位成员": "Available slots: {count}",
      "第 {n} 段": "Paragraph {n}",
      "第 {n} 段（已改）": "Paragraph {n} (revised)",
      "第 {n} 段批注": "Comments on paragraph {n}",
      "群聊会话": "Group chat",
      "请审校本群稿件第 {n} 段。先用 conductor_review_paragraph 读取该段落（paragraphId: {id}），再用 conductor_review_note 写入具体意见。可以附上完整的替换段落，最后只在群里确认批注已留下。": "Review paragraph {n} in this group’s draft. Read it with conductor_review_paragraph (paragraphId: {id}), then use conductor_review_note to leave specific feedback. Include a full replacement paragraph if helpful. In the group chat, just confirm that you left a comment.",
      "请根据本群的这条分工回执继续分析，并给出下一步建议。\n\n分工：{goal}\n\n回执摘录：\n{excerpt}": "Use this assignment result to continue the analysis and suggest next steps.\n\nAssignment: {goal}\n\nResult excerpt:\n{excerpt}",
      "请主管把以下任务分配给「{name}」，收到回执后汇总。\n\n任务：": "Supervisor, assign this task to {name} and summarize the result when it comes back.\n\nTask: ",
      "请列出本轮仍待核实的结论及需要补齐的依据。": "List which conclusions still need checking and what evidence is missing.",
      "请汇总本轮已完成事项、未解决问题和当前能交付的结果。": "Summarize the completed work, open questions, and what we can deliver now.",
      "头像需要为有效的 PNG 或 WebP": "The avatar must be a valid PNG or WebP image.",
      "头像数据无效": "The avatar image is invalid.",
      "这个群里找不到该段落": "This paragraph was not found in the group.",
      "段落已修改，请先重新读取": "The paragraph has changed. Reload it first.",
      "请填写批注": "Enter a comment.",
      "这个段落的批注已满": "This paragraph has reached its comment limit.",
      "请填写 1 至 24000 字的稿件正文": "Enter between 1 and 24,000 characters of draft text.",
      "本群最多保存 12 份审校稿件": "This group can hold up to 12 drafts.",
      "一份稿件最多包含 60 段": "A draft can hold up to 60 paragraphs.",
      "找不到这条批注": "This comment could not be found.",
      "请填写回复": "Enter a reply.",
      "这条批注的回复已满": "This comment has reached its reply limit.",
      "改文缺失或段落已更新，请重新复核": "The replacement is missing or the paragraph has changed. Review it again.",
      "采纳后稿件将超过 24000 字": "Applying this suggestion would exceed the 24,000-character limit.",
      "这条提问已结束或不属于本群": "This question has closed or belongs to another group.",
      "请选择有效选项": "Choose a valid option.",
      "请回答每一个问题": "Answer every question.",
      "请选择模型 Bot 担任主管": "Choose a model Bot as the supervisor.",
      "打开 CLI 私聊前，请在 DSH 中配置一个可用的模型连接": "Set up an available model connection in DSH before opening a CLI Bot chat.",
      "请先为 Bot 绑定可用模型": "Bind an available model to this Bot first.",
      "会话无法打开": "Could not open the conversation.",
      "Bot 不存在": "Bot not found.",
      "CLI 连接不存在": "CLI connection not found.",
      "请选择有效的 CLI": "Choose a supported CLI.",
      "可执行文件必须使用绝对路径": "Use an absolute path to the executable.",
      "任务时限须为 30、60 或 120 分钟": "Choose a time limit of 30, 60, or 120 minutes.",
      "正在读取旧群": "Loading the legacy group.",
      "旧群不存在": "Legacy group not found.",
      "找不到这只 Bot": "This Bot could not be found.",
      "请选择 Bot 类型": "Choose a Bot type.",
      "已创建的 Bot 不可更改类型，请创建新的 Bot": "Create a new Bot to use a different Bot type.",
      "请选择已配置的 CLI 连接": "Choose a saved CLI connection.",
      "请选择当前可用的模型": "Choose an available model.",
      "昵称含有点名保留字符": "The nickname contains characters reserved for mentions.",
      "创建冲突，请重试": "That Bot could not be created. Try again.",
      "找不到这张头像": "The avatar could not be found.",
      "旧群已升级": "This legacy group has already been upgraded.",
      "请选择主管 Bot，并填写群名": "Choose a supervisor Bot and enter a group name.",
      "关联的工作区已不存在": "The linked workspace no longer exists.",
      "请先导入旧群 Bot": "Import the legacy Bots first.",
      "部分 Bot 已不可用，请重新选择": "Some Bots are unavailable. Choose them again.",
      "每群最多八只 Bot，请从旧群 Bot 中选主管": "A group can hold up to eight Bots. Choose the supervisor from the legacy group.",
      "正在升级旧群": "Upgrading the legacy group.",
      "群不存在": "Group not found.",
      "这个群没有待重试的投递": "This group has no failed deliveries to retry.",
      "投递状态已变更，请重新确认": "Delivery status changed. Check the latest results before retrying.",
      "群成员正在工作，请结束本轮后切换项目": "Group members are still working. Wait for this round to finish before switching projects.",
      "请输入群名": "Enter a group name.",
      "每群最多八只 Bot": "A group can hold up to eight Bots.",
      "请先指定新的主管": "Choose a new supervisor first.",
      "这只 Bot 正在回复，请稍后移出": "This Bot is replying. Remove it after it finishes.",
      "主管必须是本群成员": "The supervisor must be a member of this group.",
      "建议已处理或来自其他会话": "This suggestion is resolved or belongs to another conversation.",
      "请先精简 Bot 通用偏好": "Shorten the Bot’s general preferences first.",
      "未知操作": "Unknown action.",
      "CLI 连接不可用，请重新绑定 Bot": "The CLI connection is unavailable. Rebind this Bot.",
      "CLI Bot 仅接收文字，请提供群工作区里的文件路径或粘贴必要内容": "CLI Bots receive text. Provide a path in the group workspace or paste the relevant content.",
      "该 CLI Bot 仍在处理本会话的上一条任务": "This CLI Bot is still working on its previous task in this conversation.",
      "Bot 已不可用": "This Bot is unavailable.",
      "工作区主目录已变更，请在群设置中重新保存关联": "The main directory changed. Save the workspace link again in group settings.",
      "无法确定群工作区目录": "Could not resolve the group workspace directory.",
      "成员会话无法打开": "Could not open the member’s conversation.",
      "模型不可用，请在 Bot 资料中重新绑定": "The model is unavailable. Rebind it in the Bot profile.",
      [imageError]: "This model cannot read images. In the Bot profile, open Model and connection and choose a model that accepts images, or send text only.",
      "该成员仍在处理上一条消息": "This member is still working on the previous message.",
      "Bot 已移出本群": "This Bot was removed from the group.",
      "同名 Bot，请从 @ 菜单选择。": "Multiple Bots share this name. Choose one from the @ menu.",
      "点名的 Bot 已变更，请重新选择。": "The mentioned Bot has changed. Choose it again.",
      "投递被上级取消": "Delivery cancelled by its parent task",
      "投递已中止": "Delivery interrupted",
      "执行中断": "Execution interrupted",
      "投递中断：{duration}没有新进展": "Delivery interrupted after {duration} without progress",
      "投递超时：超过 {duration}仍未结束": "The delivery exceeded its time limit of {duration}",
      "{n} 分钟": "{n} min",
      "{n} 秒": "{n} sec",
    }

    function translateDeliveryMessage(message) {
      const reason = imageErrorReason(message)
      if (reason) return t(imageError) + message.slice(reason.length)
      if (Object.hasOwn(GROUP_EN, message)) return t(message)
      const timeout = /^投递超时：超过 (.+)仍未结束$/u.exec(message)
      const interrupted = /^投递中断：(.+)没有新进展$/u.exec(message)
      const match = timeout || interrupted
      if (!match) return message
      const duration = match[1].replace(/(\d+) (分钟|秒)/gu, (_, n, unit) => t('{n} ' + unit, { n }))
      return t(timeout ? '投递超时：超过 {duration}仍未结束' : '投递中断：{duration}没有新进展', { duration })
    }

    const COPY = {
      zh: {
        ...Object.fromEntries(Object.keys(GROUP_EN).map(message => [message, message])),
        panel: '指挥官 · 群聊与 Bot',
        'nav.bots': 'Bot',
        title: '大肥鱼指挥官',
        subtitle: '深海作战室 · 鱼群编队实时战报',
        'chips.active': '出击中 {n}',
        'chips.done': '凯旋 {n}',
        'chips.failed': '折戟 {n}',
        'chips.cancelled': '返航 {n}',
        'chips.timeout': '失联 {n}',
        'chips.terminated': '中断 {n}',
        'section.fleet': '鱼群编队',
        'section.log': '航海日志',
        'section.log.empty': '海面平静，还没有派活记录。用 conductor_dispatch 派第一件任务吧。',
        'section.log.hint': '最近 {n} 条战报，点击查看详情',
        'state.offline': '无法连接宿主：{message}',
        'state.offline.hint': '检查 Web 服务是否可用后重试。',
        'btn.refresh': '刷新',
        'btn.detail': '详情',
        'btn.connect': '连接',
        'btn.checkLogin': '检查登录',
        'btn.dispatch': '派遣',
        'btn.recheck': '重新检测',
        'btn.openChat': '打开对话并填写',
        'availability.available': '已检测到 CLI · 登录待确认',
        'availability.missing': '等待连接 · 未找到 CLI',
        'availability.unsupported': '等待连接 · 入口不受支持',
        'availability.unknown': '连接状态待检测',
        'availability.loading': '正在检测 CLI…',
        'connect.title': '连接 {name}',
        'connect.intro': '先检查本机 CLI，再在 DSH 对话中完成安装或登录。不会自动安装或执行命令。',
        'connect.skill': '使用技能',
        'connect.skillName': 'Conductor · 外部智能体派遣',
        'connect.found': '已找到可执行程序；登录状态需在对话中确认。',
        'connect.missing': '尚未找到可用程序。可在对话中获取安装与登录指导。',
        'connect.unsupported': '找到的 Windows 命令入口暂不支持直接运行，请在对话中了解替代方式。',
        'connect.unknown': '暂时无法确认 CLI 状态，请重新检测或在对话中排查。',
        'connect.install': '安装参考',
        'connect.note': '打开对话后，请核对所选工作区和预填内容，再自行发送；安装与登录按 DSH 的授权流程进行。',
        'dispatch.title': '派遣给 {name}',
        'dispatch.intro': '先写清任务。打开对话后核对工作区，可修改示例，再自行发送。',
        'dispatch.task': '任务内容',
        'guide.title': '群聊上手指南',
        'guide.members': '{n} 位成员',
        'guide.lead': '主管 · {name}',
        'guide.details': '查看群详情',
        'guide.ask': '直接问主管',
        'guide.askHelp': '直接发送消息，主管会先接手。',
        'guide.mention': '@ 指定成员',
        'guide.mentionHelp': '在发送栏输入 @，选择要回复的 Bot。',
        'guide.delegate': '请主管分工',
        'guide.delegateHelp': '告诉主管任务和目标，等成员交回结果后，由主管汇总。',
        'guide.delegateSingle': '加入更多成员后，主管可以派工和汇总。',
        'guide.privacy': '群聊与私聊各自保留。',
        'guide.try': '填入示例',
        'guide.draft': '请为周报做一份审校清单。安排群成员分工，从结构和措辞两个角度给出建议，再汇总他们的结果。',
        'guide.singleDraft': '我准备写一份周报。请给我一个简短的提纲，再告诉我该先准备哪些信息。',
        'guide.draftError': '请直接在下方发送栏输入消息。',
        'direct.title': 'Bot 私聊',
        'direct.edit': '编辑 Bot',
        'direct.model': '回复模型',
        'direct.cli': '运行工具',
        'direct.intro': '发消息即可开始。这里的对话记录独立于群聊。',
        'direct.cliIntro': '用文字描述任务，由这只 CLI Bot 处理。私聊记录独立于群聊。',
        'direct.example': '请先了解我想做什么，帮我把需求整理成三个具体步骤。',
        'direct.cliExample': '请帮我列一个项目检查清单，按优先级给出建议，先只做分析。',
        'direct.loading': '正在读取 Bot 资料…',
        'recipients.lead': '主管回复',
        'recipients.label': '回复对象',
        'recipients.loading': '正在识别回复对象',
        'recipients.unavailable': '暂时无法预览回复对象',
        'recipients.error': '请检查点名',
        'dispatch.timeout': '任务时限',
        'dispatch.minutes': '{n} 分钟',
        'dispatch.example': '请阅读当前工作区的 README，概括项目用途、主要功能和本地运行方式。只做分析，不修改文件。',
        'dispatch.note': '派遣会使用目标 CLI 的账号额度；目标无法看到本对话的上下文，请写明所需背景。',
        'chat.unavailable': '当前 DSH 版本无法打开对话，请在会话中使用 conductor 技能。',
        'chat.connectPrompt': '请使用 conductor 技能，帮我检查 {name} CLI 是否安装并已登录，说明连接步骤；如果未安装，请先向我说明安装方式并等待我确认，不要直接安装。',
        'chat.dispatchPrompt': '请使用 conductor_dispatch 工具将以下任务派给 {name}（{id}），设置 timeoutMinutes: {timeoutMinutes}，并汇总结果。若超时，请汇报已有输出。请先确认工作区与所需权限。\n\n任务：{task}',
        'btn.cancel': '终止',
        'btn.cancelling': '返航中…',
        'btn.close': '关闭',
        'btn.save': '保存',
        'btn.saving': '保存中…',
        'status.running': '出击中',
        'status.cancelling': '返航中',
        'status.done': '凯旋',
        'status.failed': '折戟',
        'status.cancelled': '返航',
        'status.timeout': '失联',
        'status.terminated': '中断',
        'status.missing': '未安装',
        'status.unsupported': '入口不受支持',
        'status.unknown': '未验证',
        'status.idle': '待命',
        'status.unconnected': '等待连接',
        'status.checking': '检测中',
        'task.idle': '待命中，随时可以出发。',
        'task.connect': '完成连接后即可派遣任务。',
        'task.empty': '（无任务描述）',
        'meta.elapsed': '计时',
        'meta.output': '输出',
        'meta.exit': '退出码',
        'meta.started': '出发',
        'meta.ended': '收队',
        'meta.duration': '耗时',
        'meta.chars': '字',
        'tail.empty': '（暂无输出）',
        'hint.dispatch': '等待派活',
        'hint.idle': '（还没出过海）',
        'detail.title': '战报详情',
        'detail.id': '编号',
        'detail.agent': '船员',
        'detail.cwd': '工作目录',
        'detail.argv': '命令',
        'detail.task': '任务',
        'detail.stdout': '标准输出（尾部）',
        'detail.stderr': '标准错误（尾部）',
        'detail.error': '错误',
        'detail.none': '（无）',
        'detail.loading': '正在读取战报…',
        'detail.missing': '这条战报不存在，可能已被清理。',
        'detail.running': '任务仍在执行，输出会持续更新。',
        'settings.label': '航海日志保留',
        'settings.unit': '条',
        'settings.hint': '1–200，保存后立即生效',
        'notice.cancelled': '已请求终止：{name}',
        'notice.saved': '保留条数已保存为 {n}。',
        'notice.invalid': '保留条数需为 1–200 的整数。',
        'notice.error': '操作失败：{message}',
        'confirm.cancel': '确定要终止「{name}」正在执行的任务吗？这会结束整个进程树。',
        'avatar.alt': '{name} 的二次元头像',
        'unit.seconds': '秒',
        'time.justNow': '刚刚',
        'time.secondsAgo': '{n} 秒前',
        'time.minutesAgo': '{n} 分钟前',
        'time.hoursAgo': '{n} 小时前',
        'footer.note': '同源只读轮询 · 数据留在本机 · 输出默认保留尾部',
      },
      en: {
        ...GROUP_EN,
        panel: 'Commander · Chats & Bots',
        'nav.bots': 'Bots',
        title: 'Big Fat Fish Commander',
        subtitle: 'Deep-Sea War Room · live fleet dispatches',
        'chips.active': 'Active {n}',
        'chips.done': 'Returned {n}',
        'chips.failed': 'Lost {n}',
        'chips.cancelled': 'Recalled {n}',
        'chips.timeout': 'Overdue {n}',
        'chips.terminated': 'Interrupted {n}',
        'section.fleet': 'Fleet',
        'section.log': 'Ship log',
        'section.log.empty': 'Calm seas — no dispatches yet. Fire the first task with conductor_dispatch.',
        'section.log.hint': 'Last {n} dispatches, click for details',
        'state.offline': 'Cannot reach host: {message}',
        'state.offline.hint': 'Check that the Web service is running, then retry.',
        'btn.refresh': 'Refresh',
        'btn.detail': 'Details',
        'btn.connect': 'Connect',
        'btn.checkLogin': 'Check sign-in',
        'btn.dispatch': 'Dispatch',
        'btn.recheck': 'Check again',
        'btn.openChat': 'Open a draft chat',
        'availability.available': 'CLI found · sign-in unverified',
        'availability.missing': 'Awaiting connection · CLI not found',
        'availability.unsupported': 'Awaiting connection · unsupported entry point',
        'availability.unknown': 'Connection not yet verified',
        'availability.loading': 'Checking CLI…',
        'connect.title': 'Connect {name}',
        'connect.intro': 'Check the local CLI, then use a DSH chat for installation or sign-in. Nothing is installed or executed automatically.',
        'connect.skill': 'Skill',
        'connect.skillName': 'Conductor · external agent dispatch',
        'connect.found': 'Executable found; confirm sign-in in the chat.',
        'connect.missing': 'No usable executable found. Open a chat for installation and sign-in guidance.',
        'connect.unsupported': 'The Windows entry point is not supported by the bundle; ask in chat about alternatives.',
        'connect.unknown': 'The CLI status could not be determined. Check again or troubleshoot in chat.',
        'connect.install': 'Installation reference',
        'connect.note': 'Check the selected workspace, review and send the draft yourself; installation and sign-in follow DSH approval.',
        'dispatch.title': 'Dispatch to {name}',
        'dispatch.intro': 'Describe the task. Check the workspace and edit the example in chat before sending it.',
        'dispatch.task': 'Task',
        'guide.title': 'Group chat quick start',
        'guide.members': '{n} members',
        'guide.lead': 'Supervisor · {name}',
        'guide.details': 'Open group details',
        'guide.ask': 'Ask the supervisor',
        'guide.askHelp': 'Send a message and the supervisor will pick it up.',
        'guide.mention': '@ a member',
        'guide.mentionHelp': 'Type @ in the composer and choose the Bot you want to answer.',
        'guide.delegate': 'Delegate a task',
        'guide.delegateHelp': 'Give the supervisor a goal. It can assign work and summarize the replies.',
        'guide.delegateSingle': 'Invite more Bots so the supervisor can assign work and summarize the replies.',
        'guide.privacy': 'Group and direct chats keep separate histories.',
        'guide.try': 'Use an example',
        'guide.draft': 'Build a checklist for reviewing a weekly report. Delegate structure and word choice to the group members, then summarize their recommendations.',
        'guide.singleDraft': 'I’m writing a weekly report. Please suggest a short outline and tell me what information to gather first.',
        'guide.draftError': 'You can type the message in the composer below.',
        'direct.title': 'Bot direct chat',
        'direct.edit': 'Edit Bot',
        'direct.model': 'Reply model',
        'direct.cli': 'Runs with',
        'direct.intro': 'Send a message to start. This conversation has its own history, separate from group chats.',
        'direct.cliIntro': 'Describe a task in text for this CLI Bot. This conversation has its own history, separate from group chats.',
        'direct.example': 'Ask what I am trying to do, then help me turn my requirements into three concrete steps.',
        'direct.cliExample': 'Make a project review checklist and prioritize the recommendations. Start with analysis only.',
        'direct.loading': 'Loading Bot details…',
        'recipients.lead': 'Supervisor reply',
        'recipients.label': 'Replies from',
        'recipients.loading': 'Identifying recipients',
        'recipients.unavailable': 'Recipient preview unavailable',
        'recipients.error': 'Check your mentions',
        'dispatch.timeout': 'Time limit',
        'dispatch.minutes': '{n} minutes',
        'dispatch.example': 'Read the README in the current workspace and summarize the project, its main features and how to run it locally. Analyze only; do not edit files.',
        'dispatch.note': 'Dispatch uses the target CLI account quota. The target cannot see this conversation, so include the necessary context.',
        'chat.unavailable': 'This DSH version cannot open a draft chat. Use the conductor skill in a conversation.',
        'chat.connectPrompt': 'Use the conductor skill to check whether {name} CLI is installed and signed in, and explain how to connect it. If installation is needed, explain the steps and wait for my confirmation; do not install it automatically.',
        'chat.dispatchPrompt': 'Use conductor_dispatch with timeoutMinutes: {timeoutMinutes} to delegate the task below to {name} ({id}) and summarize the result. If it times out, report the partial output. First check the workspace and required permissions.\n\nTask: {task}',
        'btn.cancel': 'Terminate',
        'btn.cancelling': 'Returning…',
        'btn.close': 'Close',
        'btn.save': 'Save',
        'btn.saving': 'Saving…',
        'status.running': 'Underway',
        'status.cancelling': 'Returning',
        'status.done': 'Returned',
        'status.failed': 'Lost',
        'status.cancelled': 'Recalled',
        'status.timeout': 'Overdue',
        'status.terminated': 'Interrupted',
        'status.missing': 'Not installed',
        'status.unsupported': 'Unsupported entry',
        'status.unknown': 'Unverified',
        'status.idle': 'Standing by',
        'status.unconnected': 'Awaiting connection',
        'status.checking': 'Checking',
        'task.idle': 'Standing by, ready to sail.',
        'task.connect': 'Connect to start dispatching.',
        'task.empty': '(no task text)',
        'meta.elapsed': 'Elapsed',
        'meta.output': 'Output',
        'meta.exit': 'Exit',
        'meta.started': 'Cast off',
        'meta.ended': 'Docked',
        'meta.duration': 'Duration',
        'meta.chars': 'chars',
        'tail.empty': '(no output yet)',
        'hint.dispatch': 'Awaiting dispatch',
        'hint.idle': '(has not sailed yet)',
        'detail.title': 'Dispatch detail',
        'detail.id': 'ID',
        'detail.agent': 'Crew',
        'detail.cwd': 'Working dir',
        'detail.argv': 'Command',
        'detail.task': 'Task',
        'detail.stdout': 'stdout (tail)',
        'detail.stderr': 'stderr (tail)',
        'detail.error': 'Error',
        'detail.none': '(none)',
        'detail.loading': 'Reading dispatch…',
        'detail.missing': 'This dispatch no longer exists.',
        'detail.running': 'Still running — output updates live.',
        'settings.label': 'Ship-log retention',
        'settings.unit': 'runs',
        'settings.hint': '1–200, applies immediately',
        'notice.cancelled': 'Termination requested: {name}',
        'notice.saved': 'Retention saved: {n}.',
        'notice.invalid': 'Retention must be an integer between 1 and 200.',
        'notice.error': 'Action failed: {message}',
        'confirm.cancel': 'Terminate “{name}”? This ends the whole process tree.',
        'avatar.alt': 'Chibi avatar of {name}',
        'unit.seconds': 's',
        'time.justNow': 'just now',
        'time.secondsAgo': '{n}s ago',
        'time.minutesAgo': '{n}m ago',
        'time.hoursAgo': '{n}h ago',
        'footer.note': 'Same-origin polling · data stays on this machine · tails only',
      },
    }

    const CREW = [
      { id: 'codex', name: 'Codex', accent: '#9fe3b5' },
      { id: 'claude-code', name: 'Claude Code', accent: '#ffb27a' },
      { id: 'trae', name: 'TraeCode', accent: '#ff8f8a' },
      { id: 'opencode', name: 'OpenCode', accent: '#7fb3ff' },
      { id: 'gemini', name: 'Gemini CLI', accent: '#9fc2ff' },
      { id: 'cursor', name: 'Cursor CLI', accent: '#c9d3e3' },
      { id: 'kimi', name: 'Kimi CLI', accent: '#ffb3d1' },
      { id: 'qwen', name: 'Qwen Code', accent: '#c9b3ff' },
      { id: 'copilot', name: 'Copilot CLI', accent: '#7fd0ff' },
      { id: 'workbuddy', name: 'WorkBuddy', accent: '#a6e1b9' },
      { id: 'grok', name: 'Grok CLI', accent: '#9aa0a6' },
      { id: 'omp', name: 'Oh My Pi', accent: '#f2ad62' },
      // Append so the persisted numeric avatar indices of the original twelve CLIs stay stable.
      { id: 'antigravity', name: 'Antigravity CLI', accent: '#7aa2ff' },
    ]
    const CLI_EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']

    let t = (key, vars) => interpolate(COPY.zh[key] ?? key, vars)

    function interpolate(template, vars) {
      if (vars === undefined || template === undefined) return template
      return String(template).replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])))
    }

    function ensureStyles() {
      if (typeof document === 'undefined') return
      const existing = document.getElementById(STYLE_ID)
      const style = existing ?? document.createElement('style')
      style.id = STYLE_ID
      style.textContent = `
.dshc-directory,.dshc-room-details,.dshc-dialog,.dshc-conductor-dock,.dshc-room-page,.dshc-bot-card {
  --group-ink:var(--dsw-alias-label-primary,#17212f);
  --group-muted:var(--dsw-alias-label-secondary,#5f6976);
  --group-line:var(--dsw-alias-border-l1,#dbe2eb);
  --group-sheet:var(--dsw-alias-bg-base,#fff);
  --group-well:var(--dsw-alias-bg-layer-2,#f2f5f8);
  font-family:var(--dsw-font-family,-apple-system,"PingFang SC",system-ui,sans-serif);
  color:var(--group-ink); font-size:13px; line-height:1.5;
}
.dshc-directory {max-width:730px;margin:22px auto 0}
.dshc-directory-head,.dshc-dialog-head,.dshc-dialog-actions {display:flex;align-items:center;justify-content:space-between;gap:12px}
.dshc-directory-head {margin-bottom:12px}
.dshc-directory-head h2 {margin:0;font-size:17px;font-weight:650}
.dshc-segmented {display:inline-flex;align-self:start;flex-wrap:wrap;gap:2px;padding:3px;border-radius:9px;background:var(--group-well)}
.dshc-segmented button,.dshc-text-btn,.dshc-avatar-edit {border:0;background:transparent;color:var(--group-muted);font:inherit;cursor:pointer}
.dshc-segmented button {padding:4px 12px;border-radius:7px}
.dshc-segmented button[aria-pressed=true] {color:var(--group-ink);background:var(--group-sheet);box-shadow:0 1px 3px #0002;font-weight:650}
.dshc-directory-list {list-style:none;padding:0;margin:0;border:1px solid var(--group-line);border-radius:12px;overflow:hidden}
.dshc-directory-list li+li {border-top:1px solid var(--group-line)}
.dshc-directory-row {display:flex;align-items:center;width:100%;gap:12px;min-height:63px;padding:9px 13px;border:0;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer}
.dshc-directory-row:hover,.dshc-bot-pick:hover {background:var(--group-well)}
.dshc-row-copy {flex:1;min-width:0;display:grid;gap:2px}
.dshc-row-copy strong,.dshc-row-copy small {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshc-row-tail, .dshc-directory small, .dshc-dialog small, .dshc-room-details small {color:var(--group-muted);font-size:12px}
.dshc-directory-empty {padding:34px 16px;text-align:center;border:1px dashed var(--group-line);border-radius:12px;color:var(--group-muted)}
.dshc-legacy-row {display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dshc-legacy-row>span {margin-inline-end:auto}
.dshc-text-btn {padding:4px 6px;border-radius:6px}
.dshc-text-btn:hover,.dshc-avatar-edit:hover {background:var(--group-well);color:var(--group-ink)}
/* DSH applies a superellipse to every element, including the background behind a clipped photo. */
.dshc-bot-face,.dshc-avatar {
  position:relative;display:inline-grid;place-items:center;box-sizing:border-box;aspect-ratio:1;flex:none;overflow:hidden;
  border-radius:50%;corner-shape:round;vertical-align:middle;line-height:1
}
.dshc-avatar {background:var(--dsw-alias-bg-layer-2,#d5edf7);color:var(--dsw-alias-label-secondary,#536077);font-weight:650}
.dshc-bot-face>.dshc-avatar-photo {display:block;width:100%;height:100%;object-fit:cover;background:var(--dsw-alias-bg-layer-2,#eef2f8)}
.dshc-bot-face>.dshc-model-portrait,.dshc-avatar>.dshc-avatar-atlas {
  display:block;position:absolute;max-width:none;max-height:none;object-fit:fill;border-radius:0
}
.dshc-bot-picks .dshc-bot-search {flex-basis:100%;color:inherit;font:inherit;background:var(--group-sheet);border:1px solid var(--group-line);border-radius:8px;padding:6px 8px}
.dshc-face-stack {display:inline-flex;align-items:center;padding:2px;flex:none}
.dshc-face-stack .dshc-bot-face {box-shadow:0 0 0 2px var(--dsw-alias-bg-base,#fff)}
.dshc-face-stack .dshc-bot-face+.dshc-bot-face {margin-inline-start:-7px}
.dshc-bot-picks {display:flex;flex-wrap:wrap;align-items:center;gap:7px}
.dshc-bot-pick {display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:4px 9px 4px 5px;border-radius:99px;corner-shape:round;border:1px solid var(--group-line);background:var(--group-sheet);color:inherit;font:inherit;cursor:pointer}
.dshc-bot-pick>span:nth-child(2) {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dshc-bot-pick[aria-pressed=true],.dshc-lead-tag,.dshc-chat-mention {background:color-mix(in srgb,#739cfa 19%,transparent);color:inherit}
.dshc-bot-pick[aria-pressed=true] {border-color:#7095ef}
.dshc-bot-pick:disabled {opacity:.55;cursor:default}
.dshc-picked,.dshc-lead-tag {flex:none;font-size:11px}
.dshc-lead-tag {padding:2px 6px;border-radius:5px}
.dshc-dialog {box-sizing:border-box;width:min(480px,calc(100% - 24px));max-height:calc(100dvh - 36px);padding:16px 20px 20px;background:var(--group-sheet);border:1px solid var(--group-line);border-radius:16px;box-shadow:0 20px 64px #0004}
.dshc-dialog::backdrop {background:#1219225c}
.dshc-dialog .dshc-dialog-head h2,.dshc-room-details-head h2 {font-size:17px;line-height:1.35;margin:0}
.dshc-dialog-head {margin-bottom:14px}
.dshc-dialog-head .dshc-text-btn {font-size:21px;line-height:1}
.dshc-dialog fieldset,.dshc-room-details fieldset {border:0;margin:0;padding:0;min-inline-size:0}
.dshc-dialog-actions {justify-content:flex-end;margin-top:10px}
.dshc-profile-form {display:grid;gap:12px}
.dshc-profile-form label {display:grid;gap:4px;font-weight:550}
.dshc-profile-form :is(input,textarea,select) {width:100%;box-sizing:border-box;font:inherit;font-weight:400;color:inherit;background:var(--group-sheet);border:1px solid var(--group-line);border-radius:8px;padding:7px 9px}
.dshc-profile-form textarea {min-height:68px;resize:vertical}
.dshc-profile-form>.dshc-btn {justify-self:start}
.dshc-profile-hero {display:flex;align-items:center;gap:12px}
.dshc-profile-hero small {display:block}
.dshc-avatar-edit {display:inline-flex;align-items:center;justify-content:center;padding:3px;border-radius:50%;corner-shape:round}
.dshc-settings-block {display:grid;gap:7px;border:1px solid var(--group-line);border-radius:10px;padding:10px}
.dshc-directory>.dshc-settings-block,.dshc-room-details fieldset>.dshc-btn,.dshc-room-details fieldset>.dshc-settings-block {margin-top:12px}
.dshc-settings-block h3 {font-size:13px;margin:0}
.dshc-settings-block summary {cursor:pointer}
.dshc-settings-block p {margin:0;overflow-wrap:anywhere}
.dshc-review-toggle {display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px;padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:600;cursor:pointer}
.dshc-review-toggle span {display:flex;flex:none;align-items:center;width:34px;height:20px;box-sizing:border-box;padding:3px;background:var(--group-muted);border-radius:99px}
.dshc-review-toggle span::after {content:"";width:14px;height:14px;border-radius:50%;corner-shape:round;background:#fff}
.dshc-review-toggle[aria-checked=true] span {background:var(--dsw-alias-label-info,#2c55d9);justify-content:flex-end}
.dshc-profile-form .dshc-review-mode {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 10px}
.dshc-profile-form .dshc-review-mode select {width:auto;max-width:100%;min-width:0}
.dshc-review-toggle:disabled {opacity:.6;cursor:default}
.dshc-review-permission {display:grid;gap:4px;padding-top:7px;border-top:1px solid var(--group-line)}
.dshc-profile-form .dshc-attempt-limit {grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}
.dshc-room-header-button {display:inline-flex;align-items:center;gap:6px;padding:1px 8px 1px 3px;min-height:27px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,#dbe2eb);background:none;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
/* DSH sizes the conversation column. Let both grid tracks shrink below Markdown's intrinsic width. */
.dshc-group-replies {display:grid;grid-template-columns:minmax(0,1fr);min-width:0;width:100%;gap:16px}
.dshc-group-progress {font-size:12px;color:var(--dsw-alias-label-secondary,#58677b);line-height:1.5;overflow-wrap:anywhere}
.dshc-group-reply {display:grid;grid-template-columns:32px minmax(0,1fr);align-items:start;gap:6px 12px;min-width:0}
.dshc-group-reply>.dshc-bot-face,.dshc-group-reply>.dshc-reply-avatar {grid-column:1;grid-row:1/span 2}
.dshc-group-reply-main {display:contents}
.dshc-group-reply-name {grid-column:2;grid-row:1;min-width:0;overflow-wrap:anywhere;font:600 13px/1.5 var(--dsw-font-family,system-ui);color:var(--dsw-alias-label-primary,#1a2231)}
.dshc-group-bubble {grid-column:2;grid-row:2;justify-self:start;min-width:0;max-width:100%;box-sizing:border-box;padding:11px 15px;border-radius:4px 16px 16px 16px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#17212f) 6%,var(--dsw-alias-bg-base,#fff));overflow-wrap:anywhere}
.dshc-group-bubble>:first-child>:first-child {margin-top:0}
.dshc-group-bubble>:first-child>:last-child {margin-bottom:0}
.dshc-group-bubble pre {box-sizing:border-box;max-width:100%;overflow-x:auto}
.dshc-group-bubble img {max-width:100%;height:auto}
.dshc-group-bubble .md-table-wide {max-width:100%;overflow-x:auto;padding-bottom:0}
.dshc-group-bubble .md-table-wide>table {width:auto;max-width:none}
.dshc-room-short-title {max-width:150px;overflow:hidden;text-overflow:ellipsis}
.dshc-model-label {font-weight:550}
.dshc-model-field {margin-top:4px}
.dshc-model-trigger,.dshc-model-menu {box-sizing:border-box;width:100%;background:var(--group-sheet);color:inherit;border:1px solid var(--group-line);border-radius:9px}
.dshc-model-trigger {display:flex;align-items:center;gap:7px;padding:6px 9px;text-align:left;cursor:pointer;font:inherit}
.dshc-model-icon {
  display:grid;place-items:center;flex:none;width:26px;height:26px;overflow:hidden;
  border-radius:50%;corner-shape:round;background:#fff;color:#344155;font-size:13px;font-weight:650
}
.dshc-model-icon img {display:block;width:18px;height:18px;object-fit:contain}
.dshc-model-menu {margin-top:4px;padding:6px}
.dshc-model-results {max-height:200px;overflow:auto;padding-top:2px}
.dshc-model-results h3,.dshc-model-results p {font-size:11px;padding:3px 6px;margin:2px;color:var(--group-muted)}
.dshc-model-results .dshc-directory-row {min-height:38px;padding:5px 6px;border-radius:7px}
.dshc-model-results button[aria-pressed=true] {background:color-mix(in srgb,#739cfa 19%,transparent)}
.dshc-inline-create {justify-self:start}
.dshc-room-header-button:hover {background:var(--dsw-alias-bg-layer-2,#f2f5f8)}
.dshc-room-header-actions {display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px}
.dshc-room-header-button.dshc-project-trigger {padding-inline:8px;max-width:clamp(100px,15vw,180px)}
.dshc-project-trigger svg {flex:none}
/* Match the native title bar's available space, including when either sidebar moves. */
@container (max-width:760px) {
  .dshc-room-header-actions {gap:4px;flex-wrap:nowrap}
  .dshc-room-header-actions .dshc-member-count {display:none}
  .dshc-room-header-actions .dshc-room-header-button {padding-inline:5px}
  .dshc-room-header-actions .dshc-project-trigger {max-width:110px}
}
@container (max-width:600px) {
  .dshc-room-header-actions .dshc-project-trigger .dshc-room-short-title,
  .dshc-room-header-actions .dshc-duty-trigger>span {display:none}
}
@container (max-width:465px) {
  .dshc-room-header-actions .dshc-room-extra {display:none}
  .dshc-room-header-actions .dshc-face-stack .dshc-bot-face:not(:first-child) {display:none}
}
.dshc-project-link {min-width:0;grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere}
.dshc-project-link label,.dshc-project-link select {min-width:0}
.dshc-project-path {display:block;font-family:ui-monospace,monospace;overflow-wrap:anywhere;user-select:text}
.dshc-project-route {display:grid;grid-template-columns:minmax(0,1fr);border:1px solid var(--group-line);border-radius:10px;overflow:hidden;margin:0 0 12px;overflow-wrap:anywhere}
.dshc-project-route+p,.dshc-project-route+p+p {margin:4px 0;line-height:1.55}
.dshc-project-route+p+p {color:var(--group-muted)}
.dshc-project-route>div {padding:10px 12px}
.dshc-project-route>div+div {border-top:1px solid var(--group-line);background:var(--group-well)}
.dshc-project-route dt {color:var(--group-muted);font-size:12px}
.dshc-project-route dd {margin:2px 0 0}
.dshc-project-boundary {display:grid;gap:3px;border-inline-start:2px solid var(--group-line);padding-inline-start:10px;margin-bottom:12px;overflow-wrap:anywhere}
.dshc-project-boundary strong {font-size:12px;font-weight:600}
.dshc-project-boundary time {font-size:11px;font-variant-numeric:tabular-nums;color:var(--group-muted)}
.dshc-duty-trigger {padding-inline:8px}
.dshc-duty-trigger[data-active=true] {
  border-color:color-mix(in srgb,#307e9b 36%,transparent);
  background:color-mix(in srgb,#2887a7 11%,var(--dsw-alias-bg-base,#fff))
}
.dshc-duty-trigger b {font-size:11px;font-variant-numeric:tabular-nums}
.dshc-room-details {box-sizing:border-box;display:grid;align-content:start;gap:12px;padding:14px 12px;overflow:auto;width:100%;height:100%;min-width:0}
.dshc-room-details-head {display:grid;justify-items:center;gap:4px;text-align:center;padding-bottom:4px}
.dshc-room-details .dshc-directory-row {gap:8px;padding:8px}
.dshc-duty {display:grid;gap:16px}
.dshc-duty-board {border:1px solid var(--group-line);border-radius:12px;background:var(--group-sheet);overflow:hidden}
.dshc-duty-title {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;
  padding:10px 12px;background:color-mix(in srgb,#2887a7 9%,var(--group-sheet))
}
.dshc-duty h3 {margin:0;font-size:14px;font-weight:650}
.dshc-duty-board ul {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,148px),1fr));list-style:none;margin:0;padding:0}
.dshc-duty-board li {display:grid;align-content:start;gap:6px;min-width:0;padding:10px 9px;border-block-start:1px solid var(--group-line)}
.dshc-duty-board li + li {border-inline-start:1px solid var(--group-line)}
.dshc-duty-goal {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshc-duty-board .dshc-fleet-filters {margin:0;padding:9px;border-top:1px solid var(--group-line)}
.dshc-duty-person {display:flex;align-items:center;gap:6px;min-width:0}
.dshc-duty-person strong {font-size:12px;overflow-wrap:anywhere}
.dshc-duty-person .dshc-row-copy small {white-space:normal;overflow-wrap:anywhere}
.dshc-duty-status {display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px;font-variant-numeric:tabular-nums}
.dshc-duty-state {padding:2px 6px;border-radius:5px;background:var(--group-well)}
.dshc-duty-state[data-state=running] {background:color-mix(in srgb,#2887a7 14%,var(--group-sheet));color:var(--group-ink)}
.dshc-duty-state:is([data-state=done],[data-state=approved]) {background:color-mix(in srgb,#278869 12%,var(--group-sheet));color:var(--group-ink)}
.dshc-duty-state:is([data-state=failed],[data-state=rejected],[data-state=escalated],[data-state=cli_confirmation],[data-state=unreviewed],[data-state=suggested]) {background:color-mix(in srgb,#d46b49 13%,var(--group-sheet));color:var(--group-ink)}
.dshc-duty-receipts {display:grid;gap:8px;min-width:0}
.dshc-duty-receipts > p {margin:2px 0;color:var(--group-muted)}
.dshc-duty-receipt {min-width:0;padding:10px 11px;border:1px solid var(--group-line);border-radius:10px;background:var(--group-sheet)}
.dshc-duty-receipt > header,.dshc-duty-history > section > header {display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px 12px;overflow-wrap:anywhere}
.dshc-duty-history > section {border-top:1px solid var(--group-line);padding-top:8px;margin-top:8px}
.dshc-duty-note {white-space:pre-wrap;overflow-wrap:anywhere;color:var(--group-muted);font-size:12px;margin:6px 0 0}
.dshc-duty-receipt > p {margin:7px 0 0;overflow-wrap:anywhere}
.dshc-duty-receipt details {margin-block-start:6px}
.dshc-duty-receipt summary {cursor:pointer;color:var(--group-muted)}
.dshc-duty-receipt details .dshc-text-btn {margin-block-start:6px}
.dshc-duty-actions {display:flex;flex-wrap:wrap;align-items:center;gap:7px;padding-top:9px;margin-top:9px;border-top:1px solid var(--group-line)}
.dshc-duty-actions small {flex-basis:100%}
.dshc-star-note {margin-top:10px;border-top:1px solid var(--group-line);padding:9px 0 0;font-size:12px;line-height:1.6}
.dshc-star-note a {color:var(--dsw-alias-label-info,#3969e6);text-decoration:none;font-weight:550}
.dshc-star-note a:hover {text-decoration:underline}
.dshc-star-note button {margin-inline-start:8px;padding:4px}
.dshc-archive-list {margin-top:10px;overflow-wrap:anywhere}
.dshc-archive-list article {padding:8px 0;border-bottom:1px solid var(--group-line)}

/* The Commander welcome views occupy the host's empty conversation options seat. The native
   composer stays mounted and its draft survives the first message. */
[data-slot="conversation.hero.frame"]:has([data-dshc-conversation-guide]) [data-home-whale] {display:none}
[data-conversation-scroll]:has([data-dshc-conversation-guide]) {display:flex;flex-direction:column}
[data-composer-seat]:has([data-dshc-conversation-guide]) {
  flex:1 0 auto;display:flex;flex-direction:column;justify-content:stretch;position:relative;min-block-size:100%
}
[data-composer-seat]:has([data-dshc-conversation-guide]) :is(
  [data-slot="conversation.composer"],[data-chain-overlay-fallback="conversation.composer"]
) {display:flex;flex:1 0 auto;flex-direction:column}
[data-chain-overlay-fallback="conversation.composer"]:has([data-dshc-conversation-guide]) > div {
  display:flex;flex:1 0 auto;flex-direction:column;max-inline-size:760px;inline-size:100%;
  box-sizing:border-box;margin-inline:auto;padding:16px clamp(12px,3vw,26px) 16px;transform:none
}
[data-chain-overlay-fallback="conversation.composer"]:has([data-dshc-conversation-guide]) > div > :has([data-slot="conversation.hero.brand.mark"]),
[data-composer-seat]:has([data-dshc-conversation-guide]) :has(> [data-slot="conversation.hero.workspace"]) > :not(:has([data-dshc-conversation-guide])) {display:none}
[data-composer-seat]:has([data-dshc-conversation-guide]) :is([data-slot="conversation.hero.workspace"],[data-slot="conversation.hero.agentPreset"]) > * {display:none}
[data-composer-seat]:has([data-dshc-conversation-guide]) :has(> [data-slot="conversation.hero.workspace"]) {
  display:grid;flex:1 0 auto;place-items:center;box-sizing:border-box;inline-size:100%;margin:0;padding:22px 0
}
[data-composer-seat]:has([data-dshc-conversation-guide]) :has(> [data-slot="conversation.hero.options"]),
[data-composer-seat]:has([data-dshc-conversation-guide]) [data-slot="conversation.hero.options"] {display:block;inline-size:100%;margin:0}
.dshc-group-guide {
  --guide-base:var(--dsw-alias-bg-base,#fcfdff);
  --guide-ink:var(--dsw-alias-label-primary,#142d3b);
  --guide-muted:var(--dsw-alias-label-secondary,#4a626c);
  --guide-line:var(--dsw-alias-border-l1,#d4e1e8);
  --guide-tint:color-mix(in srgb,#2887a7 9%,var(--guide-base));
  box-sizing:border-box;container-type:inline-size;inline-size:min(100%,640px);min-inline-size:0;margin-inline:auto;color:var(--guide-ink);
  font-size:13px;line-height:1.55;text-align:start;white-space:normal
}
.dshc-guide-cover {
  display:flex;align-items:center;justify-content:space-between;gap:8px;min-block-size:144px;
  box-sizing:border-box;padding:18px clamp(14px,3vw,24px);border:1px solid var(--guide-line);
  border-radius:15px 15px 0 0;background:var(--guide-tint);overflow:hidden
}
.dshc-guide-cover > div:first-child {min-inline-size:0;position:relative;z-index:1}
.dshc-guide-eyebrow {margin:0 0 5px;font-size:11px;letter-spacing:.08em;font-weight:650;color:var(--guide-muted)}
.dshc-guide-cover h2 {margin:0;font-size:clamp(20px,3vw,31px);font-weight:720;line-height:1.2;letter-spacing:-.025em;overflow-wrap:anywhere}
.dshc-guide-roster {
  display:inline-flex;align-items:center;gap:6px 8px;margin-block-start:11px;padding:4px 7px;
  border:1px solid var(--guide-line);border-radius:8px;background:var(--guide-base);color:var(--guide-ink);
  font:inherit;font-size:11px;cursor:pointer;text-align:start
}
.dshc-guide-roster:hover {border-color:var(--dsw-alias-label-info,#3776a2)}
.dshc-guide-roster small {color:var(--guide-muted);font-size:11px}
.dshc-guide-roster {max-inline-size:100%;box-sizing:border-box;flex-wrap:nowrap;white-space:nowrap}
.dshc-guide-roster strong {min-width:0;overflow:hidden;text-overflow:ellipsis}
@container (max-width:365px) {
  .dshc-guide-roster small {display:none}
  .dshc-guide-figure .dshc-captain-wrap {max-width:64px}
}
.dshc-guide-figure {
  flex:none;position:relative;display:grid;place-items:center;inline-size:clamp(70px,13vw,150px);min-block-size:106px;
  background:radial-gradient(circle at center,transparent 39%,#2887a72b 40%,transparent 41%,transparent 59%,#2887a724 60%,transparent 61%);
  margin-block:-10px
}
.dshc-guide-figure .dshc-captain-wrap {max-inline-size:100%;max-block-size:100%;aspect-ratio:1}
.dshc-guide-figure .dshc-captain {object-fit:contain}
.dshc-guide-routes {
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,162px),1fr));list-style:none;margin:0;
  padding:0;border-inline:1px solid var(--guide-line);border-block-end:1px solid var(--guide-line);background:var(--guide-base)
}
.dshc-guide-routes li {padding:13px 14px;min-inline-size:0;border-inline-end:1px solid var(--guide-line)}
.dshc-guide-routes li:last-child {border-inline-end:0}
.dshc-guide-route-head {display:flex;align-items:center;gap:7px;font-size:13px;font-weight:650}
.dshc-guide-icon {
  inline-size:23px;block-size:23px;display:inline-grid;place-items:center;flex:none;
  border-radius:6px;background:var(--guide-tint);color:var(--guide-ink);font-size:14px;line-height:1
}
.dshc-guide-routes p {margin:7px 0 0;color:var(--guide-muted);font-size:12px}
.dshc-guide-footer {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 12px;
  border:1px solid var(--guide-line);border-block-start:0;border-radius:0 0 15px 15px;background:var(--guide-base)
}
.dshc-guide-footer small,.dshc-guide-error {margin:0;color:var(--guide-muted);font-size:11px}
.dshc-guide-error {margin-block-start:6px}
.dshc-guide-action {
  padding:4px 10px;border-radius:7px;border:1px solid var(--guide-line);background:var(--guide-tint);
  color:var(--guide-ink);font:inherit;font-weight:650;cursor:pointer
}
.dshc-guide-action:hover {border-color:var(--dsw-alias-label-info,#3776a2)}
.dshc-direct-guide {max-inline-size:540px}
.dshc-direct-guide .dshc-guide-cover {justify-content:flex-start;gap:15px;min-block-size:0;padding-block:20px}
.dshc-direct-identity {min-inline-size:0}
.dshc-direct-guide h2 {font-size:clamp(20px,3vw,27px)}
.dshc-direct-guide .dshc-direct-copy {margin:6px 0 0;color:var(--guide-muted);overflow-wrap:anywhere}
.dshc-direct-intro {margin:0;padding:12px 16px;color:var(--guide-muted);background:var(--guide-base);border:1px solid var(--guide-line);border-block-start:0}
[data-composer-card]:has([data-dshc-recipient-seat]) [data-slot="conversation.input.model"] {display:none!important}
:is(.dshc-direct-binding,.dshc-group-recipients) {display:inline-flex;align-items:center;gap:6px;min-width:0;max-inline-size:clamp(100px,26vw,290px);padding:4px 7px;color:var(--dsw-alias-label-secondary,#5d687a);background:var(--dsw-alias-bg-layer-2,#f2f5f8);border-radius:7px;font-size:12px;white-space:nowrap;line-height:1.5}
:is(.dshc-direct-binding,.dshc-group-recipients) strong {overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary,#181e28)}
.dshc-group-recipients .dshc-face-stack {flex:none}
.dshc-group-recipients[data-error] {color:var(--dsw-alias-label-danger,#b73535)}
.dshc-recipient-summary {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-block:8px}
.dshc-recipient-summary .dshc-text-btn,.dshc-mention-tabs .dshc-recipient-multi {color:var(--dsw-alias-label-info,#315bed);font-size:12px}
.dshc-mention-tabs .dshc-recipient-multi {margin-inline-start:auto;padding-inline:4px}
.dshc-recipient-list {display:grid;grid-template-columns:minmax(0,1fr);gap:4px;max-height:46dvh;overflow-y:auto;overscroll-behavior:contain}
.dshc-recipient-list .dshc-directory-row {gap:8px;min-width:0}
.dshc-dialog-actions .dshc-recipient-clear {margin-inline-end:auto}
.dshc-recipient-list [aria-pressed=true] {background:color-mix(in srgb,#739cfa 16%,transparent)}
.dshc-recipient-tick {display:grid;place-items:center;flex:none;border:1px solid var(--group-line);border-radius:5px;width:16px;height:16px;line-height:1}
[aria-pressed=true]>.dshc-recipient-tick {border-color:#315bed;background:#315bed;color:white}
.dshc-group-questions {display:grid;gap:8px;margin-block-end:8px}
.dshc-group-question:focus,[data-dshc-attention-target]:focus {outline:2px solid #7095ef;outline-offset:-2px;border-radius:10px}
.dshc-group-question {border:1px solid color-mix(in srgb,#7297ff 30%,var(--group-line));border-radius:14px;background:linear-gradient(110deg,color-mix(in srgb,#7297ff 6%,var(--group-sheet)),var(--group-sheet));padding:14px;max-block-size:36vh;overflow:auto}
.dshc-group-question p {margin:4px 0;color:var(--group-muted)}
.dshc-group-question form {display:grid;gap:7px}
.dshc-group-question fieldset {display:grid;gap:4px;min-width:0;margin:0;padding:6px 0;border:0}
.dshc-group-question fieldset label {display:flex;align-items:baseline;gap:6px}
.dshc-group-question fieldset small {color:var(--group-muted)}
.dshc-group-question textarea {width:100%;box-sizing:border-box;padding:6px;border:1px solid var(--group-line);border-radius:7px;color:inherit;background:var(--group-sheet);font:inherit}
.dshc-group-question button {justify-self:start}
@media(max-width:800px) {.dshc-group-recipients .dshc-face-stack {display:none}}
@media(max-width:540px) {.dshc-group-recipients>span {display:none}}
.dshc-group-guide button:focus-visible {outline:2px solid var(--dsw-alias-label-info,#3776a2);outline-offset:2px}
@container (max-width:500px) {
  .dshc-guide-routes {grid-template-columns:minmax(0,1fr)}
  .dshc-guide-routes li {padding:9px 12px;border-inline-end:0}
  .dshc-guide-routes li + li {border-block-start:1px solid var(--guide-line)}
  .dshc-guide-routes p {margin-block-start:4px;margin-inline-start:30px}
}
.dshc-archive-list article small {display:block}
.dshc-archive-text {white-space:pre-wrap}
.dshc-chat-mention {border-radius:5px;padding:1px 4px;box-decoration-break:clone}
.dshc-group-error {color:var(--dsw-alias-label-danger,#b73535);margin:8px 0}
:is(.dshc-directory,.dshc-dialog,.dshc-room-details,.dshc-room-header) button:focus-visible {outline:2px solid #7095ef;outline-offset:-2px}
@media(max-width:540px) { .dshc-directory-head {gap:6px} .dshc-room-header-button {max-width:116px;overflow:hidden} }
[data-dshc-main-with-dock] {box-sizing:border-box;padding-inline-start:var(--dshc-conductor-width)}
button[aria-current="page"]:has([data-dshc-current-launcher]) {background-color:var(--dsw-alias-interactive-bg-hover,#739cfa28)!important}
.dshc-dock-seat {position:absolute;inset-block:0;overflow:visible;pointer-events:auto}
.dshc-dock-seat[data-floating] {box-shadow:0 8px 26px #0002}
.dshc-splitter {position:absolute;inset-block:0;inset-inline-end:-4px;width:9px;cursor:col-resize;touch-action:none;user-select:none;-webkit-app-region:no-drag;outline:0}
.dshc-splitter::before,.dshc-splitter::after {content:"";position:absolute;inset-block:0;inset-inline-start:3px;width:3px;border-radius:3px;background:var(--dsw-alias-label-info,#4874ef);opacity:0}
.dshc-splitter::after {margin:auto 0;height:34px}
.dshc-splitter:is(:hover,:focus-visible)::before {opacity:.3}
.dshc-splitter:is(:hover,:focus-visible)::after,.dshc-splitter:active::before {opacity:1}
@media(prefers-reduced-motion:no-preference){.dshc-splitter::before,.dshc-splitter::after {transition:opacity .12s}}
.dshc-conductor-dock[hidden] {display:none}
.dshc-conductor-dock {container:dshc-dock / inline-size}
.dshc-conductor-dock {box-sizing:border-box;display:flex;flex-direction:column;width:100%;height:100%;min-width:0;min-height:0;padding:var(--dsh-frame-top-clearance,0px) 8px 12px;border-inline-end:1px solid var(--group-line);background:var(--group-sheet);overflow:hidden}
.dshc-dock-head {display:flex;align-items:center;gap:5px;min-height:62px;padding:10px 6px;box-sizing:border-box}
.dshc-dock-head h2 {margin:0 0 0 3px;flex:1;font-size:17px;line-height:1.45}
.dshc-dock-head span,.dshc-dock-head button {color:var(--group-muted);font-size:12px}
.dshc-dock-head button,.dshc-folded button {display:grid;place-items:center;min-height:32px;padding:5px}
.dshc-dock-head img {object-fit:contain}
.dshc-conductor-dock.dshc-folded {padding:calc(var(--dsh-frame-top-clearance,0px) + 12px) 4px}
.dshc-dock-subhead {display:flex;align-items:center;justify-content:space-between;padding:1px 6px 4px;gap:4px;min-height:30px;font-size:12px}
.dshc-dock-subhead h3 {margin:0 0 0 3px;color:var(--group-muted);font-size:12px;font-weight:550}
.dshc-dock-subhead [aria-pressed=true],.dshc-attention {color:var(--dsw-alias-label-info,#335ed9);background:color-mix(in srgb,#6394ff 13%,var(--dsw-alias-bg-base,#fff))}
.dshc-attention {font-weight:550;font-size:11px;border-radius:6px;padding:2px 6px;white-space:nowrap}
.dshc-attention[data-reason=delivery] {background:color-mix(in srgb,#f7ae3e 17%,var(--dsw-alias-bg-base,#fff));color:var(--dsw-alias-label-primary,#894405)}
.dshc-linked {background:#20ad79;flex:none;width:7px;height:7px;border-radius:50%;corner-shape:round}
.dshc-conductor-dock svg {flex:none}
.dshc-conductor-dock button:focus-visible {outline:2px solid #7195fc;outline-offset:-2px}
.dshc-dock-results .dshc-face-stack {flex:none;width:38px;height:38px;position:relative;display:grid;place-items:center}
.dshc-rail-items {display:flex;flex-direction:column;gap:4px;overflow:auto;scrollbar-width:none;margin-top:12px;overscroll-behavior:contain}
.dshc-rail-items .dshc-face-stack {display:grid;place-items:center;position:relative;width:29px;height:29px}
.dshc-rail-items button {position:relative;flex:none;padding:2px 0;height:37px;border-radius:9px}
.dshc-rail-items [aria-current=page] {background:color-mix(in srgb,#739cfa 23%,transparent)}
.dshc-rail-items [data-pending]::after {content:"";position:absolute;inset-block-start:2px;inset-inline-end:2px;width:7px;height:7px;background:#e68a18;border-radius:50%;corner-shape:round;border:1px solid var(--group-sheet)}
.dshc-conductor-dock .dshc-face-stack .dshc-bot-face {position:absolute;margin:0}
.dshc-conductor-dock .dshc-face-stack .dshc-bot-face:first-child:not(:only-child) {inset-block-start:1px;inset-inline-start:1px}
.dshc-conductor-dock .dshc-face-stack:has(:nth-child(3)) .dshc-bot-face:first-child {inset-inline-start:9px}
.dshc-conductor-dock .dshc-face-stack .dshc-bot-face:nth-child(2) {inset-block-end:1px;inset-inline-end:0}
.dshc-conductor-dock .dshc-face-stack .dshc-bot-face:nth-child(3) {inset-block-end:1px;inset-inline-start:0}
.dshc-dock-tabs {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));flex:none;gap:2px;margin:0 8px 12px;padding:3px;border-radius:10px;background:color-mix(in srgb,var(--group-ink) 6%,var(--group-sheet))}
.dshc-dock-tabs button {min-height:33px;padding:4px 0;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--group-muted);font:inherit;cursor:pointer}
.dshc-dock-tabs button:hover {color:var(--group-ink)}
.dshc-dock-tabs [aria-selected=true] {border-color:var(--group-line);background:var(--group-sheet);color:var(--group-ink);font-weight:650;box-shadow:0 1px 2px #0001}
.dshc-dock-panel {display:flex;flex:1;flex-direction:column;min-height:0;min-width:0}
.dshc-dock-panel[hidden] {display:none}
.dshc-mention-menu {position:absolute;inset-inline-start:0;bottom:calc(100% + 8px);z-index:100;box-sizing:border-box;display:flex;flex-direction:column;width:min(100%,400px);max-height:min(380px,42dvh,max(156px,100dvh - 418px));padding:9px;border:1px solid var(--dsw-alias-border-l2,#d7deea);border-radius:12px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#181e28);box-shadow:0 8px 28px #111a3322}
.dshc-mention-tabs {display:flex;gap:4px;padding:0 0 6px;border-bottom:1px solid var(--dsw-alias-border-l1,#e9edf4)}
.dshc-mention-tabs button {border:0;border-radius:7px;background:none;color:var(--dsw-alias-label-secondary,#5d687a);padding:5px 10px;font:inherit;cursor:pointer}
.dshc-mention-tabs button[aria-pressed=true] {color:var(--dsw-alias-label-info,#2c55d9);background:color-mix(in srgb,#6a8bff 15%,transparent);font-weight:650}
.dshc-mention-viewport {flex:1;min-height:0;overflow:auto;padding-block:3px;overscroll-behavior:contain}
.dshc-mention-viewport p,.dshc-mention-menu footer {margin:0;padding:6px;font-size:11px;color:var(--dsw-alias-label-secondary,#5d687a)}
.dshc-mention-menu footer {border-top:1px solid var(--dsw-alias-border-l1,#e9edf4)}
.dshc-mention-option {display:flex;align-items:center;gap:7px;min-height:48px;padding-inline:9px;border-radius:10px}
.dshc-mention-option[aria-selected=true] {background:color-mix(in srgb,#6a8bff 15%,transparent)}
.dshc-mention-option>button:first-child {display:flex;align-items:center;gap:8px;min-width:0;flex:1;padding:4px 0;border:0;background:none;text-align:start;color:inherit;font:inherit;cursor:pointer}
.dshc-mention-option small {color:var(--dsw-alias-label-secondary,#5d687a);font-size:11px}
.dshc-mention-option .dshc-row-copy {min-width:0}
.dshc-mention-option strong,.dshc-mention-option small {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshc-mention-icon {flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-bg-layer-2,#eef2f7);color:var(--dsw-alias-label-secondary,#5d687a)}
[data-composer-card]:has(.dshc-mention-menu) {margin-block-start:var(--dshc-mention-space,0px)}
.dshc-room-page .dshc-room-details:has(.dshc-review) {width:min(100%,1040px);max-width:1040px;box-sizing:border-box}
.dshc-review {display:grid;gap:14px;container-type:inline-size}
.dshc-review-head,.dshc-review-tools {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dshc-review-head label {display:flex;align-items:center;gap:8px;min-width:0}
.dshc-review-head select,.dshc-review-tools select {min-width:0;max-width:100%;padding:5px;border:1px solid var(--group-line);border-radius:7px;color:inherit;background:var(--group-sheet);font:inherit}
.dshc-review-grid {display:grid;grid-template-columns:minmax(0,1.25fr) minmax(240px,1fr);gap:14px}
.dshc-review-grid>section {min-width:0;border:1px solid var(--group-line);border-radius:10px;padding:12px}
.dshc-review-grid h3 {margin:0 0 12px}
.dshc-review-paragraph {display:grid;grid-template-columns:auto minmax(0,1fr);gap:9px;width:100%;padding:10px 8px;border:1px solid transparent;border-radius:8px;text-align:start;background:none;color:inherit;font:inherit;cursor:pointer}
.dshc-review-paragraph[aria-pressed=true] {border-color:color-mix(in srgb,#7095ef 52%,transparent);background:var(--group-well)}
.dshc-review-paragraph span:last-child,.dshc-review-text {overflow-wrap:anywhere;white-space:pre-wrap}
.dshc-review-notes {display:grid;gap:8px;margin:0 0 13px}
.dshc-review-note {border:1px solid var(--group-line);border-radius:8px;padding:9px}
.dshc-review-note header {display:flex;align-items:center;gap:6px}
.dshc-review-note p {margin:5px 0}
.dshc-review-note .dshc-tag {margin-inline-start:auto}
.dshc-review-note[data-accepted] .dshc-tag {color:var(--dsw-alias-state-success-primary,#186945)}
.dshc-review-note blockquote {margin:7px 0;padding:6px 8px;border-inline-start:2px solid var(--group-line);background:var(--group-well)}
.dshc-review-form {margin-top:12px}
@container(max-width:560px) {.dshc-review-grid {grid-template-columns:1fr}}
.dshc-dock-search {display:flex;align-items:center;gap:6px;margin:0 6px 7px;padding:0 10px;border:1px solid var(--group-line);border-radius:10px;color:var(--group-muted);background:color-mix(in srgb,var(--group-ink) 2%,var(--group-sheet))}
.dshc-dock-search:focus-within {outline:2px solid #7095ef;outline-offset:-1px}
.dshc-dock-search input {min-width:0;width:100%;height:36px;box-sizing:border-box;color:var(--group-ink);background:transparent;border:0;outline:none;font:inherit}
.dshc-search {width:100%;box-sizing:border-box;padding:8px 10px;margin-bottom:12px;background:var(--group-sheet);color:inherit;border:1px solid var(--group-line);border-radius:8px;font:inherit}
.dshc-dock-results {min-height:0;flex:1;overflow:auto;overscroll-behavior:contain}
.dshc-dock-results h3 {margin:16px 9px 6px;font-size:12px;font-weight:600;color:var(--group-muted)}
.dshc-dock-results p {margin:10px 8px;color:var(--group-muted)}
.dshc-dock-results .dshc-directory-row {gap:10px;min-height:57px;padding:8px 9px;border-radius:11px}
.dshc-dock-results small {color:var(--group-muted);font-size:12px}
.dshc-dock-results strong {font-size:14px;font-weight:580}
.dshc-dock-results [data-highlight] {background:var(--group-well);box-shadow:inset 0 0 0 1px color-mix(in srgb,#658bf2 56%,transparent)}
.dshc-dock-bot-row {display:flex;align-items:center;gap:2px;border-radius:11px;margin:2px 1px}
.dshc-dock-bot-row[data-current] {background:color-mix(in srgb,#739cfa 17%,transparent)}
.dshc-dock-bot-row[data-current] [aria-current=page] {background:transparent}
.dshc-dock-bot-row .dshc-directory-row {flex:1;min-width:0}
.dshc-dock-bot-row>.dshc-text-btn {min-height:36px;padding-inline:6px;white-space:nowrap}
.dshc-dock-legacy {display:flex;justify-content:space-between;width:100%;margin-top:6px;padding:9px 8px;border-radius:0;border-top:1px solid var(--group-line);text-align:start}
.dshc-fleet-filters {display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.dshc-fleet-filters button[aria-pressed=true] {color:var(--dsw-alias-label-info,#2c55d9);background:color-mix(in srgb,#6a8bff 13%,transparent)}
.dshc-dock-footer {display:flex;align-items:center;flex:none;padding:8px 0 0;border-top:1px solid var(--group-line)}
.dshc-dock-footer button {display:flex;align-items:center;gap:7px;min-height:34px;padding-inline:8px;color:var(--group-ink)}
.dshc-dock-footer button:first-child {flex:1;min-width:0}
.dshc-dock-footer button:last-child {color:var(--group-muted)}
.dshc-dock-results .dshc-row-copy {grid-template-columns:minmax(0,1fr)}
.dshc-row-title {display:flex;align-items:baseline;justify-content:space-between;gap:6px}
.dshc-row-title time {color:var(--group-muted);font-size:11px;font-variant-numeric:tabular-nums;flex:none}
.dshc-dock-bot-row>.dshc-attention {border:0;cursor:pointer;margin-inline-end:4px;min-height:24px;max-width:34%;overflow:hidden;text-overflow:ellipsis}
.dshc-dock-bot-row>.dshc-attention:hover {outline:1px solid currentColor}
@container dshc-dock (max-width:245px) {
  .dshc-dock-head {padding-inline:2px;gap:2px}
  .dshc-dock-head h2 {font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .dshc-dock-head img,.dshc-dock-footer small,.dshc-row-title time {display:none}
  .dshc-dock-head button,.dshc-dock-results .dshc-directory-row {padding-inline:4px;gap:6px}
  .dshc-dock-search,.dshc-dock-tabs {margin-inline:1px}
  .dshc-dock-bot-row>.dshc-attention {max-width:28%;padding-inline:4px}
}
@container dshc-dock (min-width:330px) {
  .dshc-dock-results .dshc-row-copy small {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere}
}
.dshc-dock-footer small {margin-inline-start:auto;color:var(--group-muted);font-size:11px}
.dshc-dialog[data-side] {margin:0;margin-inline-start:auto;width:min(450px,96vw);height:100dvh;max-height:100dvh;border-radius:17px 0 0 17px;overflow:auto;padding-block-start:calc(16px + var(--dsh-frame-top-clearance,0px));box-shadow:0 0 50px #14213b1f}
.dshc-dialog[data-side]::backdrop {background:#15244326}
.dshc-dialog[data-side]>.dshc-dialog-head {position:sticky;top:calc(-16px - var(--dsh-frame-top-clearance,0px));padding-block:8px 14px;background:var(--group-sheet);z-index:2;border-bottom:1px solid var(--group-line)}
.dshc-dialog[data-side]>.dshc-room-details {height:auto;overflow:visible;padding:0}
.dshc-dialog[data-side] .dshc-segmented {flex-wrap:wrap}
.dshc-dialog[data-side]>.dshc-directory {margin-top:0}
.dshc-dialog[data-side] .dshc-profile-hero {flex-wrap:wrap}
.dshc-dialog[data-side] .dshc-settings-block {overflow-wrap:anywhere;min-width:0;grid-template-columns:minmax(0,1fr)}
.dshc-cli-links {display:grid;gap:5px;min-width:0;padding-top:8px;border-top:1px solid var(--group-line)}
.dshc-cli-links button {display:flex;align-items:center;gap:7px;text-align:start;color:var(--group-ink)}
.dshc-cli-links button:last-child {color:var(--dsw-alias-label-info,#315bed)}
.dshc-new-actions .dshc-directory-row {border-radius:10px;min-height:48px;padding:8px 10px}
.dshc-new-actions .dshc-directory-row:disabled {opacity:.6;cursor:default}
.dshc-new-actions .dshc-directory-row>svg {color:var(--group-muted)}
.dshc-dialog .dshc-btn-primary,.dshc-group-question .dshc-btn-primary {background:#315bed;color:white;border-color:transparent}
.dshc-dialog .dshc-btn-primary:hover:not(:disabled),.dshc-group-question .dshc-btn-primary:hover:not(:disabled) {background:#224ad4}
button.dshc-group-recipients,button.dshc-direct-binding {border:0;cursor:pointer;font-family:inherit}
button.dshc-group-recipients:hover,button.dshc-direct-binding:hover {background:color-mix(in srgb,#739cfa 15%,transparent)}
.dshc-group-recipients svg {flex:none}
@media(max-height:780px){.dshc-dock-results .dshc-directory-row {min-height:49px;padding-block:5px}}
@media(prefers-reduced-motion:no-preference){
  .dshc-dialog[data-side][open] {animation:dshc-reveal .16s ease-out}
  @keyframes dshc-reveal {from {opacity:0;transform:translateX(18px)}}
}
.dshc-dock-footer small {padding-inline:5px}
.dshc-room-page {display:flex;flex-direction:column;min-height:0;flex:1;padding-top:var(--dsh-frame-top-clearance,0px)}
.dshc-room-page-head {display:flex;align-items:center;gap:4px;min-height:44px;padding:0 12px;border-bottom:1px solid var(--dsw-alias-border-l1,#dbe2eb)}
.dshc-room-page-head>span {display:inline-flex;align-items:center;gap:5px;border-radius:7px;background:var(--dsw-alias-bg-layer-2,#edf0f4);padding-inline-start:8px}
.dshc-room-page .dshc-room-details {max-width:682px;align-self:center;padding:22px 20px}
.dshc-room-page [role=status] {margin:16px}
.dshc-bot-card {position:fixed;inset:auto;margin:0;padding:13px;box-sizing:border-box;background:var(--group-sheet);border:1px solid var(--group-line);border-radius:14px;box-shadow:0 12px 36px #0003;max-height:calc(100dvh - 20px);overflow:auto}
.dshc-bot-card small {color:var(--group-muted);font-size:11px}
@media(max-width:600px) { .dshc-conductor-dock {padding-inline:5px} }
.dshc-room-details .dshc-segmented {justify-self:start}
.dshc-bot-directory-item {display:flex;align-items:center;gap:8px}
.dshc-bot-directory-item>.dshc-text-btn {margin-inline-end:12px;white-space:nowrap}
.dshc-tag {display:inline-block;padding:1px 5px;color:var(--dsw-alias-label-secondary,#536077);border-radius:4px;background:var(--dsw-alias-bg-layer-2,#ebeff5);font-size:10px;font-weight:550;line-height:1.5}
.dshc-create-steps {display:flex;gap:8px;align-items:center;color:var(--group-muted);font-size:12px}
.dshc-create-steps [data-active=true] {color:var(--group-ink);font-weight:660}
.dshc-room-template {display:flex;flex-wrap:wrap;gap:5px}
.dshc-room-template button {border:1px solid var(--group-line);background:var(--group-sheet);color:var(--group-ink);font:inherit;font-size:12px;padding:5px 9px;cursor:pointer;border-radius:8px}
.dshc-room-template button:hover {background:var(--group-well)}
.dshc-room-template button[aria-pressed=true] {border-color:#739cfa;background:color-mix(in srgb,#739cfa 14%,transparent);font-weight:600}
.dshc-room-template small {flex-basis:100%;padding-top:3px}
.dshc-settings-block.dshc-room-roles {grid-template-columns:minmax(0,1fr)}
.dshc-room-roles label {grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px}
.dshc-room-roles label strong {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:550;font-size:12px}
.dshc-room-roles input {grid-column:2;min-width:0;font-size:12px}
.dshc-first-use {min-width:0;padding:24px clamp(12px,4%,52px);overflow:auto;flex:1;display:flex;flex-direction:column}
.dshc-first-use>section {margin:auto;width:min(100%,540px)}
.dshc-first-use .dshc-directory-empty {border:none}
.dshc-first-use .dshc-directory-empty strong {display:block;margin-block:10px 16px;color:var(--group-ink);font-size:18px}
.dshc-walkthrough {display:grid;gap:18px;line-height:1.6;overflow-wrap:anywhere}
.dshc-walkthrough ol {display:flex;list-style:none;gap:6px;padding:0;margin:0;color:var(--group-muted);font-size:12px}
.dshc-walkthrough li {flex:1;min-width:0;padding-top:6px;border-top:3px solid var(--group-line)}
.dshc-walkthrough li[data-reached] {border-color:#739cfa}
.dshc-walkthrough li[aria-current] {border-color:#315bed;color:var(--group-ink);font-weight:650}
.dshc-walkthrough h3 {margin:0;font-size:clamp(18px,2vw,23px);line-height:1.25;text-wrap:balance}
.dshc-walkthrough p {margin:4px 0 0}
.dshc-walkthrough article,.dshc-walkthrough header {display:flex;gap:11px;align-items:flex-start}
.dshc-walkthrough header {align-items:center}
.dshc-walkthrough article p,.dshc-walkthrough .dshc-example {background:var(--group-well);padding:10px 12px;border-radius:4px 12px 12px}
.dshc-walkthrough .dshc-example {border-radius:12px;background:color-mix(in srgb,#739cfa 11%,var(--group-sheet));padding:15px}
.dshc-walkthrough .dshc-tag {margin-inline-start:6px}
.dshc-walkthrough small {color:var(--group-muted);font-size:12px}
.dshc-walkthrough footer {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshc-walkthrough footer .dshc-text-btn {margin-inline-end:auto}
.dshc-first-use .dshc-btn-primary {background:#315bed;color:#fff;border-color:transparent}
.dshc-first-use .dshc-btn-primary:hover:not(:disabled) {background:#224ad4}
.dshc-walkthrough :focus-visible,.dshc-room-template :focus-visible {outline:2px solid #739cfa;outline-offset:2px}
.dshc-profile-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.dshc-avatar-dialog-choices {display:flex;gap:8px;flex-wrap:wrap}
.dshc-reply-avatar {display:grid;place-items:center;width:32px;height:32px;border:0;padding:0;background:none;border-radius:50%;corner-shape:round;cursor:pointer}
.dshc-reply-avatar:hover,.dshc-reply-avatar:focus-visible {outline:2px solid #7095ef;outline-offset:2px}
.dshc-group-reply-name {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshc-group-progress {display:grid;grid-template-columns:minmax(0,1fr);justify-self:start;min-width:0;gap:4px;margin-inline-start:44px;padding:8px 12px;border:1px solid var(--dsw-alias-border-l1,#dbe2eb);border-radius:10px}
.dshc-group-progress>div {display:flex;flex-wrap:wrap;gap:8px}
.dshc-group-progress p,.dshc-delivery-failure p {margin:0}
.dshc-group-progress button,.dshc-delivery-failure button {justify-self:start;padding-inline:0;color:inherit;text-decoration:underline;text-underline-offset:2px}
.dshc-delivery-failure {display:grid;gap:4px}
.dshc-bot-card {width:min(314px,calc(100vw - 16px))}
.dshc-bot-card dl {display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;padding-block:8px;border-block:1px solid var(--group-line)}
.dshc-bot-card dt {color:var(--group-muted)}
.dshc-bot-card dd {margin:0;overflow-wrap:anywhere}
.dshc-bot-card footer {justify-content:flex-start}
.dshc-bot-picks:has(.dshc-bot-search) {max-height:260px;overflow:auto}
:is(.dshc-conductor-dock,.dshc-bot-card,.dshc-room-page) :is(button,input):focus-visible {outline:2px solid #7095ef;outline-offset:-2px}
.dshc-dock-search input:focus-visible {outline:none}
@media(max-width:480px) { .dshc-profile-grid {grid-template-columns:1fr} }
.dshc-page {
  height: 100%; overflow: auto; box-sizing: border-box;
  padding: calc(var(--dsh-frame-top-clearance, 48px) + 20px) 40px 40px;
  color: var(--dsw-alias-label-primary, #0f1115);
  font-family: var(--dsw-font-family, -apple-system, "PingFang SC", system-ui, sans-serif);
}
.dshc-inner { max-width: 1120px; margin: 0 auto; }
.dshc-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
.dshc-headline { display: flex; align-items: center; gap: 14px; min-width: 0; }
.dshc-headtext h1 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: .01em; }
.dshc-headtext p { margin: 6px 0 0; font-size: 13px; color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.dshc-chip {
  display: inline-flex; align-items: center; gap: 6px; font-size: 12px;
  color: var(--dsw-alias-label-secondary, #5c6169);
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.035));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06));
  border-radius: 999px;corner-shape:round; padding: 3px 10px;
}
.dshc-dot { width: 7px; height: 7px; border-radius: 50%;corner-shape:round; background: var(--dshc-status, #8b949e); box-shadow: 0 0 0 2px var(--dshc-status-soft, rgba(139,148,158,.22)); }
.dshc-header-actions { display: flex; align-items: center; gap: 10px; flex: none; }
.dshc-settings {
  display: flex; align-items: center; gap: 8px; font-size: 12px; white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, #81858c);
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.035));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06));
  border-radius: 999px;corner-shape:round; padding: 4px 6px 4px 12px;
}
.dshc-settings input {
  width: 54px; font: inherit; font-size: 12px; text-align: right; box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12)); border-radius: 7px;
  background: var(--dsw-alias-bg-base, #fff); color: inherit; padding: 3px 6px; outline: none;
}
.dshc-settings input:focus { border-color: var(--dsw-alias-label-secondary, #5c6169); }
.dshc-btn {
  font: inherit; font-size: 12.5px; cursor: pointer; border-radius: 8px; padding: 5px 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12));
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.02));
  color: var(--dsw-alias-label-primary, #0f1115);
  transition: background .15s ease, border-color .15s ease;
}
.dshc-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.05)); }
.dshc-btn:disabled { opacity: .55; cursor: default; }
.dshc-btn-primary { background: var(--dsw-alias-button-primary-fill, #0f1115); color: var(--dsw-alias-label-primary-foreground, #fff); border-color: transparent; }
.dshc-btn-danger { color: #e5534b; border-color: rgba(229,83,75,.35); }
.dshc-banner {
  margin-top: 16px; padding: 10px 14px; border-radius: 10px; font-size: 12.5px;
  color: var(--dsw-alias-state-error-primary, #b23b34);
  background: rgba(229,83,75,.09);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5534b) 9%, transparent);
  border: 1px solid rgba(229,83,75,.24);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5534b) 24%, transparent);
}
.dshc-notice {
  margin-top: 16px; padding: 8px 14px; border-radius: 10px; font-size: 12.5px;
  color: var(--dsw-alias-label-secondary, #5c6169);
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.035));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06));
}
.dshc-section-title {
  display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
  margin: 30px 0 12px;
}
.dshc-section-title h2 { margin: 0; font-size: 15px; font-weight: 600; }
.dshc-section-title span { font-size: 12px; color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-fleet { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.dshc-card {
  position: relative; display: flex; flex-direction: column; gap: 9px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12));
  border-radius: 14px; padding: 14px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03));
  transition: border-color .16s ease, box-shadow .16s ease;
}
.dshc-card[data-status="running"] {
  border-color: rgba(57,185,128,.55);
  box-shadow: inset 0 0 0 1px rgba(57,185,128,.16), 0 0 26px rgba(57,185,128,.08);
}
.dshc-card[data-status="failed"] { border-color: rgba(229,83,75,.38); }
.dshc-card[data-status="terminated"] { border-color: rgba(217,119,87,.42); }
.dshc-cardhead { display: flex; align-items: center; gap: 10px; }
.dshc-id { min-width: 0; flex: 1; }
.dshc-name { font-size: 14px; font-weight: 600; line-height: 1.25; }
.dshc-callsign { margin-top: 1px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #81858c); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.dshc-pill {
  flex: none; display: inline-flex; align-items: center; gap: 5px;
  font-size: 11.5px; font-weight: 500; border-radius: 999px;corner-shape:round; padding: 2px 9px;
  color: var(--dshc-status, #8b949e);
  background: var(--dshc-status-soft, rgba(139,148,158,.13));
  border: 1px solid var(--dshc-status-ring, rgba(139,148,158,.32));
}
.dshc-pill .dshc-dot { width: 6px; height: 6px; box-shadow: none; }
.dshc-task {
  font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #5c6169);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  min-height: 39px;
}
.dshc-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-tail {
  margin: 0; padding: 8px 10px; max-height: 52px; overflow: hidden; white-space: pre-wrap; word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.5;
  color: var(--dsw-alias-label-caption, #8b9097);
  background: var(--dsw-alias-bg-base, rgba(0,0,0,.03));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06)); border-radius: 8px;
}
.dshc-tail-empty { color: var(--dsw-alias-label-caption, #a6abb2); font-style: normal; }
.dshc-actions { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 2px; }
.dshc-actions-hint { font-size: 11.5px; color: var(--dsw-alias-label-caption, #a6abb2); }
.dshc-log {
  border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06));
  border-radius: 14px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.02));
}
.dshc-logrow {
  display: flex; align-items: center; gap: 10px; width: 100%; text-align: left;
  padding: 10px 14px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.05));
  background: none; color: inherit; font: inherit; cursor: pointer;
}
.dshc-logrow:last-child { border-bottom: 0; }
.dshc-logrow:hover { background: var(--dsw-alias-bg-base, rgba(0,0,0,.04)); }
.dshc-logtime {
  flex: none; width: 68px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px; color: var(--dsw-alias-label-tertiary, #81858c);
}
.dshc-logtext { flex: 1; min-width: 0; font-size: 12.5px; }
.dshc-logtext b { font-weight: 600; }
.dshc-logtext span { color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-logrow .dshc-pill { font-size: 11px; }
.dshc-empty { padding: 26px 14px; text-align: center; font-size: 13px; color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-foot { margin-top: 26px; font-size: 11.5px; color: var(--dsw-alias-label-caption, #a6abb2); text-align: center; }
.dshc-mask {
  position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center;
  background: rgba(8, 14, 20, .42); backdrop-filter: blur(2px); padding: 24px;
}
.dshc-drawer {
  width: min(760px, 94vw); max-height: 86vh; overflow: auto; box-sizing: border-box;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2, #fff)); color: var(--dsw-alias-label-primary, #0f1115);
  border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12)); border-radius: 16px;
  box-shadow: 0 28px 70px rgba(0,0,0,.32); padding: 20px 22px;
}
.dshc-drawer-head { display: flex; align-items: center; gap: 12px; }
.dshc-drawer-head h3 { margin: 0; font-size: 16px; font-weight: 600; flex: 1; }
.dshc-drawer-head .dshc-btn { flex: none; }
.dshc-kv { display: grid; grid-template-columns: 96px 1fr; gap: 6px 12px; margin-top: 16px; font-size: 12.5px; }
.dshc-kv dt { color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-kv dd { margin: 0; word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.dshc-block { margin-top: 16px; }
.dshc-block h4 { margin: 0 0 6px; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-secondary, #5c6169); }
.dshc-block pre {
  margin: 0; max-height: 220px; overflow: auto; padding: 10px 12px; white-space: pre-wrap; word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 1.55;
  color: var(--dsw-alias-label-secondary, #5c6169);
  background: var(--dsw-alias-bg-base, rgba(0,0,0,.03));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.07)); border-radius: 9px;
}
.dshc-taskquote {
  margin: 0; padding: 10px 12px; font-size: 12.5px; line-height: 1.65;
  color: var(--dsw-alias-label-secondary, #5c6169);
  background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03));
  border-left: 3px solid var(--dsw-alias-border-l3, rgba(0,0,0,.18)); border-radius: 0 8px 8px 0;
  max-height: 160px; overflow: auto;
}
@media (max-width: 760px) {
  .dshc-page { padding: calc(var(--dsh-frame-top-clearance, 48px) + 14px) 18px 30px; }
  .dshc-head { flex-direction: column; }
}

/* Naval field journal: retain host theme tokens for the working surfaces. */
.dshc-page { padding-left: 36px; padding-right: 36px; }
.dshc-inner { max-width: 1380px; }
.dshc-head { position: relative; overflow: hidden; align-items: center; min-height: 184px; padding: 26px 30px; border-radius: 20px; color: #f4f8f7; background: radial-gradient(ellipse at 17% 5%, #2a6873 0, transparent 42%), linear-gradient(115deg, #102d3a, #0c2333 68%, #163e4a); box-shadow: 0 18px 42px rgba(14,42,53,.16); }
.dshc-head::after { content: ''; position: absolute; right: -90px; bottom: -160px; width: 380px; height: 380px; border: 1px solid rgba(173,224,221,.16); border-radius: 50%;corner-shape:round; box-shadow: 0 0 0 35px rgba(173,224,221,.035), 0 0 0 70px rgba(173,224,221,.025), 0 0 0 105px rgba(173,224,221,.02); pointer-events: none; }
.dshc-headline, .dshc-header-actions { position: relative; z-index: 1; }
.dshc-headline { gap: 22px; }
.dshc-captain-wrap { position: relative; flex: none; display: block; }
.dshc-captain-wrap .dshc-mascot { position: absolute; inset: 0; width: 100%; height: 100%; }
.dshc-captain { position: absolute; z-index: 1; width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 8px 18px rgba(0,0,0,.24)); }
.dshc-eyebrow, .dshc-section-kicker { font: 700 10px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .16em; }
.dshc-eyebrow { color: #90c6c4; margin-bottom: 10px; }
.dshc-headtext h1 { font-size: 27px; font-weight: 700; letter-spacing: .04em; }
.dshc-headtext p { color: #b4ccce; margin-top: 7px; }
.dshc-chips { margin-top: 16px; }
.dshc-chip { color: #edf7f4; border-color: rgba(218,246,240,.14); background: rgba(255,255,255,.08); padding: 5px 10px; }
.dshc-header-actions { align-self: flex-end; flex-wrap: wrap; justify-content: flex-end; }
.dshc-head .dshc-settings { color: #d4e6e3; background: rgba(5,24,32,.34); border-color: rgba(218,246,240,.16); }
.dshc-head .dshc-settings input { background: rgba(255,255,255,.10); color: white; border-color: rgba(255,255,255,.17); }
.dshc-head .dshc-btn { color: #e7f3f1; background: rgba(255,255,255,.1); border-color: rgba(255,255,255,.17); }
.dshc-head .dshc-btn-primary { background: #d7ede3; color: #123b3d; border-color: transparent; }
.dshc-head .dshc-btn:hover:not(:disabled) { background: #badbd1; color: #123b3d; }
.dshc-section-title { align-items: end; margin: 34px 2px 14px; }
.dshc-section-title h2 { font-size: 19px; margin-top: 6px; letter-spacing: .02em; }
.dshc-section-kicker { color: var(--dsw-alias-label-tertiary, #508b8c); color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #508b8c) 72%, var(--dsw-alias-label-primary, #0f1115)); }
.dshc-section-title > span { font: 600 10px/1.2 ui-monospace, monospace; letter-spacing: .12em; }
.dshc-fleet { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.dshc-card { min-width: 0; gap: 11px; padding: 16px; border-radius: 14px; background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2, #fff)); box-shadow: 0 3px 14px rgba(17,43,52,.035); }
.dshc-card::before { content: ''; position: absolute; top: 0; left: 16px; width: 34px; height: 3px; border-radius: 0 0 3px 3px; background: var(--crew-accent, #87a7a4); opacity: .85; }
.dshc-card:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(0,0,0,.16); }
.dshc-card { transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease; }
.dshc-card[data-status="running"] { border-color: #65bfa7; box-shadow: 0 0 0 1px rgba(57,185,128,.12), 0 10px 24px rgba(57,185,128,.10); }
.dshc-card[data-status="running"] .dshc-avatar { animation: dshc-float 2.8s ease-in-out infinite; }
.dshc-card[data-status="running"] .dshc-pill .dshc-dot { animation: dshc-pulse 1.6s ease-in-out infinite; }
.dshc-cardhead { gap: 12px; }
.dshc-name { font-size: 14px; }
.dshc-callsign { margin-top: 4px; font-size: 10px; letter-spacing: .04em; }
.dshc-task { min-height: 0; line-height: 1.55; }
.dshc-card[data-status="idle"] .dshc-meta { display: none; }
.dshc-card[data-status="idle"] .dshc-actions { padding-top: 0; border-top: 0; }
.dshc-actions { border-top: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06)); padding-top: 10px; }
.dshc-actions-hint { color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-availability { display: flex; align-items: center; gap: 6px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-availability-dot { width: 6px; height: 6px; flex: none; border-radius: 50%;corner-shape:round; background: #d3a35a; }
.dshc-availability[data-availability="available"] .dshc-availability-dot { background: #39b980; }
.dshc-availability[data-availability="loading"] .dshc-availability-dot { background: #9aa4ad; }
.dshc-dispatch {
  color: var(--dsw-alias-state-success-primary, #16745f);
  border-color: rgba(42,155,126,.3);
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2a9b7e) 30%, transparent);
  background: rgba(68,177,143,.08);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #44b18f) 10%, transparent);
}
.dshc-action-dialog { width: min(560px, 94vw); }
.dshc-dialog-intro { font-size: 13px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #5c6169); margin: 18px 0; }
.dshc-dialog-note { font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, #81858c); }
.dshc-skill-choice { display: flex; align-items: center; gap: 12px; border: 1px solid rgba(52,151,131,.35); background: rgba(64,171,146,.07); border-radius: 12px; padding: 13px; }
.dshc-skill-choice small, .dshc-skill-choice b, .dshc-install small { display: block; }
.dshc-skill-choice small, .dshc-install small { font-size: 11px; color: var(--dsw-alias-label-tertiary, #81858c); margin-bottom: 4px; }
.dshc-skill-choice b { font-size: 13px; }
.dshc-skill-symbol { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2, #d8eee7); color: var(--dsw-alias-state-success-primary, #247f6a); }
.dshc-install { padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.035)); overflow-wrap: anywhere; font-size: 12px; }
.dshc-task-label { display: block; margin-bottom: 7px; font-size: 12px; font-weight: 600; }
.dshc-task-input { box-sizing: border-box; width: 100%; resize: vertical; min-height: 120px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.15)); border-radius: 10px; padding: 12px; font: inherit; font-size: 13px; line-height: 1.6; background: var(--dsw-alias-bg-base, #fff); color: inherit; }
.dshc-task-input:focus-visible { outline: 2px solid #51bda9; outline-offset: 2px; }
.dshc-timeout-field { display: flex; align-items: center; gap: 12px; margin-top: 12px; font-size: 13px; }
.dshc-timeout-field select { min-height: 32px; padding: 3px 8px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.15)); border-radius: 8px; background: var(--dsw-alias-bg-base, #fff); font: inherit; color: inherit; }
.dshc-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.dshc-log { border-radius: 14px; background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2, #fff)); }
.dshc-empty { padding: 30px 20px; }
.dshc-foot { text-align: left; margin: 26px 2px; }
.dshc-btn:focus-visible, .dshc-logrow:focus-visible, .dshc-settings input:focus-visible { outline: 2px solid #51bda9; outline-offset: 2px; }
@keyframes dshc-float { 50% { transform: translateY(-3px); } }
@keyframes dshc-pulse { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .dshc-card, .dshc-avatar, .dshc-dot { animation: none !important; transition: none !important; } }
@media (max-width: 900px) { .dshc-head { align-items: flex-start; flex-direction: column; gap: 18px; } .dshc-header-actions { align-self: flex-start; justify-content: flex-start; } }
@media (max-width: 760px) { .dshc-page { padding-left: 18px; padding-right: 18px; } .dshc-head { padding: 22px; } .dshc-headline { gap: 12px; } .dshc-captain-wrap { width: 88px !important; height: 88px !important; } .dshc-headtext h1 { font-size: 22px; } .dshc-settings { white-space: normal; flex-wrap: wrap; } .dshc-fleet { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); } }

.dshc-tabs { display:flex; gap:4px; margin:24px 0 4px; border-bottom:1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
.dshc-tab { font:inherit; font-size:13px; padding:8px 14px; border:none; background:none; cursor:pointer; color:var(--dsw-alias-label-tertiary,#81858c); border-bottom:2px solid transparent; margin-bottom:-1px; }
.dshc-tab[data-active="true"] { color:var(--dsw-alias-label-primary,#0f1115); border-bottom-color:var(--dsw-alias-label-primary,#0f1115); font-weight:600; }
.dshc-bar { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:54px; border-bottom:1px solid var(--dsw-alias-border-l2,#cbd9d8); }
.dshc-brand { display:flex; align-items:center; gap:8px; min-width:0; }
.dshc-brand h1 { font:700 18px/1.25 var(--dsw-font-family,system-ui); margin:0; letter-spacing:.02em; }
.dshc-brand .dshc-captain-wrap { width:38px !important; height:38px !important; }
.dshc-bar .dshc-tabs { margin:0; border:0; }
.dshc-bar .dshc-tab { margin:0; border:0; border-radius:8px; padding:7px 12px; }
.dshc-bar .dshc-tab[data-active="true"] { color:var(--dsw-alias-label-primary,#173f44); background:var(--dsw-alias-bg-layer-2,#e5f0ec); }
.dshc-page { padding:calc(var(--dsh-frame-top-clearance,48px) + 4px) clamp(12px,2.4vw,32px) 16px; }
.dshc-portraits button { box-sizing:border-box;width:40px;height:40px;display:inline-flex; justify-content:center; align-items:center; background:none; color:inherit; border:1px solid transparent; border-radius:50%;corner-shape:round; cursor:pointer; padding:2px; }
.dshc-portraits button:hover {background:var(--group-well)}
.dshc-avatar-dialog-choices button[aria-pressed="true"],.dshc-portraits button[aria-pressed="true"] {border-color:#5684f7;box-shadow:0 0 0 1px #5684f7}
.dshc-portraits button:focus-visible {outline:2px solid #5684f7;outline-offset:1px}
.dshc-portrait-groups {display:flex;flex-wrap:wrap;gap:16px 20px}
.dshc-portraits {display:grid;grid-template-columns:repeat(3,40px);gap:9px;margin-top:10px}
.dshc-portrait-groups>div+div .dshc-portraits {grid-template-columns:repeat(4,40px)}
.dshc-portrait-groups>div+div {padding-inline-start:20px;border-inline-start:1px solid var(--group-line)}
@media(max-width:460px) {
  .dshc-portrait-groups {flex-direction:column}
  .dshc-portrait-groups .dshc-portraits,.dshc-portrait-groups>div+div .dshc-portraits {grid-template-columns:repeat(auto-fit,minmax(40px,1fr));justify-items:center;max-width:288px}
  .dshc-portrait-groups>div+div {padding-inline-start:0;border-inline-start:0}
}
.dshc-fleet-tools { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin:12px 0; }
@media(max-width:720px) { .dshc-brand h1 { font-size:16px; } .dshc-bar .dshc-tab { padding:7px 8px; } }
      `
      if (existing === null) document.head.appendChild(style)
    }

    /* ------------------------------ artwork ------------------------------ */

    function PanelIcon() {
      // A compact naval cap: the same currentColor outline weight as the
      // surrounding DSH navigation icons, with a small anchor at its centre.
      return h('svg', {
        viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
        h('path', { d: 'M4.6 12 2.5 7.2c-.4-.9 0-1.7.9-2.1l4.5-2a10.2 10.2 0 0 1 8.2 0l4.5 2c.9.4 1.3 1.2.9 2.1L19.4 12' }),
        h('path', { d: 'M4.6 12h14.8v2.4H4.6z' }),
        h('path', { d: 'M4.6 14.4c-1.1.8-1.6 1.5-1.6 2.3 0 1.9 4 3.3 9 3.3s9-1.4 9-3.3c0-.8-.5-1.5-1.6-2.3' }),
        h('path', { d: 'M12 5.7v4.5m-1.5-2.8h3M9.8 9.3c0 1.1 1 1.9 2.2 1.9s2.2-.8 2.2-1.9', strokeWidth: 1.45 }))
    }

    function CommanderMascot({ size = 92 }) {
      return h('span', { className: 'dshc-captain-wrap', style: { width: size, height: size } },
        h('img', { className: 'dshc-captain', src: '/conductor/assets/captain.webp', alt: '', onError: (event) => { event.currentTarget.style.display = 'none' } }),
        h('svg', { viewBox: '0 0 96 96', width: size, height: size, 'aria-hidden': 'true', className: 'dshc-mascot' },
        h('defs', null,
          h('linearGradient', { id: 'dshc-sea', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#1d6f8c' }),
            h('stop', { offset: '100%', stopColor: '#0b3d55' }))),
        h('circle', { cx: 48, cy: 50, r: 42, fill: 'url(#dshc-sea)', opacity: 0.9 }),
        h('path', { d: 'M14 68c8-6 16-6 24 0s16 6 24 0 16-6 22-1v10c-6 5-14 5-22 1s-16-6-24 0-16 6-22 0Z', fill: '#7fd0ff', opacity: 0.16 }),
        h('path', { d: 'M48 26c14 0 25 10 25 24 0 15-11 27-25 27S23 65 23 50c0-14 11-24 25-24Z', fill: '#ffd9a8' }),
        h('path', { d: 'M28 35c-9-3-15-9-16-17 8 1 14 4 19 9Z', fill: '#ff9f68' }),
        h('path', { d: 'M68 35c9-3 15-9 16-17-8 1-14 4-19 9Z', fill: '#ff9f68' }),
        h('path', { d: 'M48 70c-2 8-7 12-14 13 5-5 7-10 7-15Z', fill: '#ff9f68' }),
        h('path', { d: 'M48 70c2 8 7 12 14 13-5-5-7-10-7-15Z', fill: '#ff9f68' }),
        h('path', { d: 'M25 38c2-13 12-20 23-20s21 7 23 20c-7-4-15-6-23-6s-16 2-23 6Z', fill: '#12384a' }),
        h('path', { d: 'M31 24c4-9 12-13 17-13s13 4 17 13c-5-3-11-4-17-4s-12 1-17 4Z', fill: '#1b4f66' }),
        h('path', { d: 'M25 38c-4-16 5-26 23-26s27 10 23 26l-7-4c1-11-6-16-16-16s-17 5-16 16Z', fill: '#f3f6f9' }),
        h('path', { d: 'M24 35h48l-3 6H27Z', fill: '#0f2a3a' }),
        h('circle', { cx: 26, cy: 38, r: 4, fill: '#e8b84b' }),
        h('path', { d: 'M38 48c1.6 2 4.4 2 6 0M56 48c1.6 2 4.4 2 6 0', fill: 'none', stroke: '#12384a', strokeWidth: 2.6, strokeLinecap: 'round' }),
        h('circle', { cx: 39, cy: 47, r: 4.4, fill: '#fff' }),
        h('circle', { cx: 59, cy: 47, r: 4.4, fill: '#fff' }),
        h('circle', { cx: 40, cy: 47.5, r: 2.7, fill: '#12374a' }),
        h('circle', { cx: 60, cy: 47.5, r: 2.7, fill: '#12374a' }),
        h('circle', { cx: 41.2, cy: 46.2, r: 1, fill: '#fff' }),
        h('circle', { cx: 61.2, cy: 46.2, r: 1, fill: '#fff' }),
        h('ellipse', { cx: 33, cy: 56, rx: 4, ry: 2.2, fill: '#ff8fa6', opacity: 0.5 }),
        h('ellipse', { cx: 65, cy: 56, rx: 4, ry: 2.2, fill: '#ff8fa6', opacity: 0.5 }),
        h('path', { d: 'M44 57c2.6 2.6 6.4 2.6 9 0', fill: 'none', stroke: '#a35c3f', strokeWidth: 2.2, strokeLinecap: 'round' }),
        h('circle', { cx: 72, cy: 24, r: 3.2, fill: '#d9f0ff', opacity: 0.55 }),
        h('circle', { cx: 80, cy: 17, r: 2.1, fill: '#d9f0ff', opacity: 0.4 })))
    }

    // Measure the painted disks inside each sheet. Percentages keep the same crop
    // at every UI size and keep the paper between adjacent portraits out of view.
    function diskCrop(width, height, x, y, diameter) {
      const percent = n => n * 100 / diameter + '%'
      return { width: percent(width), height: percent(height), left: percent(diameter / 2 - x), top: percent(diameter / 2 - y) }
    }

    function CrewAvatar({ crew, size = 46 }) {
      // The OpenCode and Cursor portraits occupy each other's atlas cells.
      const atlasId = crew.id === 'opencode' ? 'cursor' : crew.id === 'cursor' ? 'opencode' : crew.id
      const index = CREW.findIndex((item) => item.id === atlasId)
      // The atlas only paints the original twelve crew cells; newer CLIs use the initial fallback.
      const hasAtlas = index >= 0 && index < 12
      return h('span', { className: 'dshc-avatar', style: { width: size, height: size, fontSize: Math.round(size * .46) },
        role: 'img', 'aria-label': t('avatar.alt', { name: crew.name }) },
        h('span', { 'aria-hidden': true }, crew.id === 'omp' ? 'π' : crew.name[0]),
        hasAtlas && h('img', { className: 'dshc-avatar-atlas', src: '/conductor/assets/crew-atlas.webp', alt: '',
          style: diskCrop(1448, 1086, 181 + (index % 4) * 362, 181 + Math.floor(index / 4) * 362, 332),
          onError: event => { event.currentTarget.style.display = 'none' } }))
    }

    /* ------------------------------ helpers ------------------------------ */

    function statusStyle(status) {
      const color = STATUS_COLORS[status] ?? STATUS_COLORS.idle
      return {
        '--dshc-status': color,
        '--dshc-status-soft': hexToRgba(color, 0.18),
        '--dshc-status-ring': hexToRgba(color, 0.40),
      }
    }

    function statusKey(run) {
      if (run === null) return 'idle'
      if (run.status === 'running' && run.cancelRequested) return 'cancelling'
      return run.status
    }

    function statusLabel(run) {
      return t(`status.${statusKey(run)}`)
    }

    function formatDuration(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—'
      const total = Math.floor(ms / 1000)
      const h = Math.floor(total / 3600)
      const m = Math.floor((total % 3600) / 60)
      const s = total % 60
      if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      return `${m}:${String(s).padStart(2, '0')}`
    }

    function formatClock(ts) {
      if (typeof ts !== 'number' || !Number.isFinite(ts)) return '—'
      const date = new Date(ts)
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
    }

    function formatAgo(ts, nowMs) {
      if (typeof ts !== 'number' || !Number.isFinite(ts)) return t('time.justNow')
      const diff = Math.max(0, nowMs - ts)
      if (diff < 10_000) return t('time.justNow')
      if (diff < 60_000) return t('time.secondsAgo', { n: Math.floor(diff / 1000) })
      if (diff < 3_600_000) return t('time.minutesAgo', { n: Math.floor(diff / 60_000) })
      return t('time.hoursAgo', { n: Math.floor(diff / 3_600_000) })
    }

    function elapsedOf(run, nowMs) {
      if (run === null) return null
      if (run.endedAt !== null && typeof run.endedAt === 'number') return run.durationMs
      return Math.max(0, nowMs - run.startedAt)
    }

    /** Newest run per agent id: live runs win over history. */
    function crewState(state) {
      const map = new Map()
      const history = Array.isArray(state?.history) ? state.history : []
      for (const run of history) {
        if (run && typeof run.agentId === 'string' && !map.has(run.agentId)) map.set(run.agentId, run)
      }
      const active = Array.isArray(state?.active) ? state.active : []
      for (const run of active) {
        if (run && typeof run.agentId === 'string') map.set(run.agentId, run)
      }
      return map
    }

    async function api(path, init) {
      const response = await fetch(`/conductor${path}`, { cache: 'no-store', ...init })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(translateDeliveryMessage(body.message) ?? `HTTP ${response.status}`)
      return body
    }

    /* ------------------------------ widgets ------------------------------ */

    function StatusPill({ status, label }) {
      return h('span', { className: 'dshc-pill', style: statusStyle(status) },
        h('span', { className: 'dshc-dot' }), label)
    }

    function FleetCard({ crew, run, availability, nowMs, busyId, onDetail, onCancel, onConnect, onDispatch }) {
      const status = statusKey(run)
      const pillStatus = run !== null ? status : availability === null || availability?.status === 'loading'
        ? 'checking'
        : availability.status === 'available' ? 'idle'
          : availability.status === 'missing' ? 'missing'
            : availability.status === 'unsupported' ? 'unsupported' : 'unknown'
      const pillLabel = run !== null ? statusLabel(run) : t(`status.${pillStatus}`)
      const elapsed = elapsedOf(run, nowMs)
      return h('div', { className: 'dshc-card', 'data-fleet-agent': crew.id, tabIndex: -1,
        'data-status': status === 'idle' ? 'idle' : status, style: { '--crew-accent': crew.accent } },
        h('div', { className: 'dshc-cardhead' },
          h(CrewAvatar, { crew, size: 62 }),
          h('div', { className: 'dshc-id' },
            h('div', { className: 'dshc-name' }, crew.name),
            h('div', { className: 'dshc-callsign' }, crew.id)),
          h(StatusPill, { status: pillStatus, label: pillLabel })),
        h('div', { className: 'dshc-availability', 'data-availability': availability?.status ?? 'loading' },
          h('span', { className: 'dshc-availability-dot' }), t(availability ? `availability.${availability.status}` : 'availability.loading')),
        h('div', { className: 'dshc-task' }, run === null ? t(availability?.status === 'available' ? 'task.idle' : 'task.connect') : (run.taskPreview || t('task.empty'))),
        run === null
          ? h('div', { className: 'dshc-meta' }, h('span', null, t('hint.idle')))
          : h('div', { className: 'dshc-meta' },
              h('span', null, `${t('meta.elapsed')} ${formatDuration(elapsed)}`),
              h('span', null, `${t('meta.output')} ${(run.outputChars ?? 0).toLocaleString()} ${t('meta.chars')}`),
              typeof run.exitCode === 'number' ? h('span', null, `${t('meta.exit')} ${run.exitCode}`) : null,
              run.status !== 'running' ? h('span', null, formatAgo(run.endedAt, nowMs)) : null),
        run !== null ? h('pre', { className: run.outputTail ? 'dshc-tail' : 'dshc-tail dshc-tail-empty' },
          run.outputTail || t('tail.empty')) : null,
        h('div', { className: 'dshc-actions' },
          availability?.status === 'available' && status !== 'running' && status !== 'cancelling'
            ? h('button', { type: 'button', className: 'dshc-btn dshc-dispatch', onClick: () => onDispatch(crew) }, t('btn.dispatch'))
            : availability?.status !== 'available'
              ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => onConnect(crew) }, t('btn.connect')) : null,
          availability?.status === 'available' && status !== 'running' && status !== 'cancelling' ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => onConnect(crew) }, t('btn.checkLogin')) : null,
          run !== null ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => onDetail(run.id) }, t('btn.detail')) : null,
          status === 'running'
            ? h('button', {
                type: 'button',
                className: 'dshc-btn dshc-btn-danger',
                disabled: busyId === run.id,
                onClick: () => onCancel(run),
              }, busyId === run.id ? t('btn.cancelling') : t('btn.cancel'))
            : null))
    }

    function LogRow({ event, nowMs, onDetail }) {
      const type = event.type === 'start' ? 'running' : event.type
      const label = type === 'running'
        ? t('status.running')
        : (type === 'done' ? t('status.done')
          : type === 'failed' ? t('status.failed')
            : type === 'cancelled' ? t('status.cancelled')
              : type === 'timeout' ? t('status.timeout')
                : type === 'terminated' ? t('status.terminated') : t('status.idle'))
      return h('button', { type: 'button', className: 'dshc-logrow', onClick: () => onDetail(event.runId) },
        h('span', { className: 'dshc-logtime' }, formatClock(event.at)),
        h('span', { className: 'dshc-pill', style: statusStyle(type) }, h('span', { className: 'dshc-dot' }), label),
        h('span', { className: 'dshc-logtext' },
          h('b', null, event.agentName || event.agentId || '—'), ' ',
          h('span', null, event.taskPreview || t('task.empty'))),
        type !== 'running' && typeof event.durationMs === 'number'
          ? h('span', { className: 'dshc-logtime' }, formatDuration(event.durationMs))
          : h('span', { className: 'dshc-logtime' }, formatAgo(event.at, nowMs)))
    }

    function DetailDrawer({ open, run, error, busyId, onClose, onCancel }) {
      if (!open) return null
      return h('div', { className: 'dshc-mask', onClick: onClose },
        h('div', { className: 'dshc-drawer', onClick: (event) => event.stopPropagation() },
          h('div', { className: 'dshc-drawer-head' },
            run === null
              ? h('h3', null, t('detail.title'))
              : h(CrewAvatar, { crew: CREW.find((crew) => crew.id === run.agentId) ?? CREW[0], size: 42 }),
            run === null ? null : h('h3', null, `${run.agentName || run.agentId} · ${statusLabel(run)}`),
            h('button', { type: 'button', className: 'dshc-btn', onClick: onClose }, t('btn.close'))),
          error !== null
            ? h('div', { className: 'dshc-banner' }, error)
            : run === null ? h('div', { className: 'dshc-notice' }, t('detail.loading')) : [
                run.status === 'running' ? h('div', { className: 'dshc-notice', style: { marginTop: '12px' } }, t('detail.running')) : null,
                h('dl', { className: 'dshc-kv' },
                  h('dt', null, t('detail.id')), h('dd', null, run.id),
                  h('dt', null, t('detail.cwd')), h('dd', null, run.cwd || '—'),
                  h('dt', null, t('meta.started')), h('dd', null, `${formatClock(run.startedAt)} (${formatAgo(run.startedAt, Date.now())})`),
                  h('dt', null, t('meta.duration')), h('dd', null, run.endedAt !== null ? formatDuration(run.durationMs) : formatDuration(Math.max(0, Date.now() - run.startedAt))),
                  h('dt', null, t('meta.output')), h('dd', null, `${(run.outputChars ?? 0).toLocaleString()} ${t('meta.chars')}`),
                  run.exitCode === null ? null : h('dt', null, t('meta.exit')),
                  run.exitCode === null ? null : h('dd', null, String(run.exitCode))),
                h('div', { className: 'dshc-block' },
                  h('h4', null, t('detail.task')),
                  h('p', { className: 'dshc-taskquote' }, run.taskPreview || t('detail.none'))),
                h('div', { className: 'dshc-block' },
                  h('h4', null, t('detail.argv')),
                  h('pre', null, Array.isArray(run.argv) ? run.argv.join(' ') : '—')),
                h('div', { className: 'dshc-block' },
                  h('h4', null, t('detail.stdout')),
                  h('pre', null, run.outputTail || t('detail.none'))),
                run.stderrTail
                  ? h('div', { className: 'dshc-block' },
                      h('h4', null, t('detail.stderr')),
                      h('pre', null, run.stderrTail))
                  : null,
                run.error
                  ? h('div', { className: 'dshc-block' },
                      h('h4', null, t('detail.error')),
                      h('pre', null, run.error))
                  : null,
                run.status === 'running'
                  ? h('div', { className: 'dshc-actions', style: { marginTop: '18px' } },
                      h('button', {
                        type: 'button',
                        className: 'dshc-btn dshc-btn-danger',
                        disabled: busyId === run.id,
                        onClick: () => onCancel(run),
                      }, busyId === run.id ? t('btn.cancelling') : t('btn.cancel')))
                  : null,
              ]))
    }

    function ActionDialog({ action, info, task, checking, onTask, onTimeout, onClose, onRecheck, onOpenChat }) {
      if (action === null) return null
      const { kind, crew } = action
      const connect = kind === 'connect'
      return h('div', { className: 'dshc-mask', onClick: onClose },
        h('div', { className: 'dshc-drawer dshc-action-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t(connect ? 'connect.title' : 'dispatch.title', { name: crew.name }), onClick: (event) => event.stopPropagation() },
          h('div', { className: 'dshc-drawer-head' },
            h(CrewAvatar, { crew, size: 54 }),
            h('h3', null, t(connect ? 'connect.title' : 'dispatch.title', { name: crew.name })),
            h('button', { type: 'button', className: 'dshc-btn', onClick: onClose }, t('btn.close'))),
          h('p', { className: 'dshc-dialog-intro' }, t(connect ? 'connect.intro' : 'dispatch.intro')),
          connect ? [
            h('div', { className: 'dshc-skill-choice' },
              h('span', { className: 'dshc-skill-symbol', 'aria-hidden': 'true' }, '✦'),
              h('span', null, h('small', null, t('connect.skill')), h('b', null, t('connect.skillName')))),
            h('p', { className: 'dshc-dialog-note' }, t(info?.status === 'available' ? 'connect.found' : info?.status === 'missing' ? 'connect.missing' : info?.status === 'unsupported' ? 'connect.unsupported' : 'connect.unknown')),
            info?.install ? h('div', { className: 'dshc-install' }, h('small', null, t('connect.install')), h('code', null, info.install)) : null,
            h('p', { className: 'dshc-dialog-note' }, t('connect.note')),
          ] : [
            h('label', { className: 'dshc-task-label', htmlFor: 'dshc-dispatch-task' }, t('dispatch.task')),
            h('textarea', { id: 'dshc-dispatch-task', className: 'dshc-task-input', value: task, onChange: (event) => onTask(event.target.value), rows: 5 }),
            h('label', { className: 'dshc-timeout-field' }, t('dispatch.timeout'),
              h('select', { value: action.timeoutMinutes, onChange: (event) => onTimeout(Number(event.target.value)) },
                [30, 60, 120].map((n) => h('option', { key: n, value: n }, t('dispatch.minutes', { n }))))),
            h('p', { className: 'dshc-dialog-note' }, t('dispatch.note')),
          ],
          h('div', { className: 'dshc-dialog-actions' },
            connect ? h('button', { type: 'button', className: 'dshc-btn', disabled: checking, onClick: () => onRecheck(crew.id) }, checking ? t('availability.loading') : t('btn.recheck')) : null,
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: !connect && task.trim() === '', onClick: onOpenChat }, t('btn.openChat')))))
    }

    /* ------------------------------ page ------------------------------ */


    /* ---------------------------- 指挥室 · 群聊 ---------------------------- */

    function roomAuthorLabel(group, message) {
      if (!group || !message) return ''
      const author = message.author
      if (author === 'user') return t('你')
      if (author === 'lead') return t('主管')
      if (author === 'system') return ''
      if (typeof author === 'string' && author.startsWith('member:')) {
        const id = author.slice(7)
        const member = (group.members ?? []).find((item) => item.id === id)
        return member?.name ?? t('成员')
      }
      return '?'
    }

    // These model keys and the original numeric crew choices are both persisted.
    // Reuse the exact same artwork and expose each portrait only once in the gallery.
    const classicFaces = new Map([
      ['gpt', 'codex'], ['claude', 'claude-code'], ['gemini', 'gemini'], ['grok', 'grok'],
      ['kimi', 'kimi'], ['qwen', 'qwen'], ['generic', 'workbuddy'],
    ].map(([key, id]) => [key, CREW.findIndex(crew => crew.id === id)]))
    // Centers in the 1254 x 1254 chibi sheet. The painted circles are not on a uniform grid.
    const MODEL_FACES = [
      ['deepseek', 'DeepSeek', 220, 211], ['glm', 'GLM', 626, 211], ['hunyuan', 'Hunyuan', 1033, 211],
      ['llama', 'Llama', 220, 628], ['mimo', 'MiMo', 626, 628], ['stepfun', 'StepFun', 1033, 628],
      ['doubao', 'Doubao', 218, 1042], ['minimax', 'MiniMax', 624, 1042], ['ark', 'Ark Code', 1033, 1042],
    ]
    const faceCrops = new Map(MODEL_FACES.map(([key, , x, y]) => [key, diskCrop(1254, 1254, x, y, 384)]))

    function PortraitChoices({ value, onChoose, disabled }) {
      const selected = classicFaces.get(value) ?? value
      const choice = (key, label) => h('button', {
        key, type: 'button', disabled, title: label, 'aria-label': label + t(' 头像'),
        'aria-pressed': selected === key, onClick: () => onChoose(key),
      }, h(BotAvatar, { bot: { avatar: key }, size: 34 }))
      const group = (title, choices) => h('div', null, h('h3', null, t(title)),
        h('div', { className: 'dshc-portraits', role: 'group', 'aria-label': t(title) }, ...choices))
      return h('div', { className: 'dshc-portrait-groups' },
        group('模型头像', MODEL_FACES.map(([key, label]) => choice(key, label))),
        group('经典头像', CREW.map((crew, index) => choice(index, crew.name))))
    }

    const nativePost = (action, data, signal) => api('/native/' + action, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), signal,
    })
    const botLabel = bot => bot.name || [bot.nickname, bot.modelName || bot.model].filter(Boolean).join('-')
    const workspaceLabel = workspace => workspace?.title === 'default-workspace' ? t('默认工作区') : workspace?.title || workspace?.path
    const option = (value, label) => h('option', { key: value, value }, label)
    const roomChanges = new Set()

    // Shared by the CLI connection editor and the CLI Bot form. Only agents
    // whose metadata opts into modelsDiscovery trigger a request; failures
    // surface a hint and leave the manual input path available.
    function useCliModelDiscovery({ enabled, agentId, connectionId, executable, manual = false }) {
      const scope = JSON.stringify([agentId, connectionId, executable])
      const [state, setState] = React.useState({ scope: '', models: [], loading: false, loaded: false, error: '' })
      const requestRef = React.useRef(0)
      const load = async (refresh, reset = false) => {
        if (!enabled) return
        const request = ++requestRef.current
        setState(previous => {
          const base = previous.scope === scope ? previous : { scope, models: [], loaded: false, error: '' }
          return { ...base, scope, loading: true, ...(reset ? { models: [], loaded: false, error: '' } : { error: '' }) }
        })
        try {
          const payload = { agentId, refresh }
          if (connectionId) payload.connectionId = connectionId
          else if (executable) payload.executable = executable
          const result = await nativePost('cli-models', payload)
          if (requestRef.current !== request) return
          setState(previous => {
            const base = previous.scope === scope ? previous : { scope, models: [], loaded: false, error: '' }
            const failed = !result || result.ok === false
            const fallback = t('未能自动获取模型列表，可手动输入')
            const reason = failed
              ? (typeof result?.error === 'string' && result.error ? `${result.error} · ${t('可继续手动输入')}` : fallback)
              : ''
            return { ...base, scope, models: failed ? base.models : Array.isArray(result.models) ? result.models : [],
              loading: false, loaded: true, error: reason }
          })
        } catch (error) {
          if (requestRef.current !== request) return
          const message = error instanceof Error ? error.message : String(error || '')
          setState(previous => {
            const base = previous.scope === scope ? previous : { scope, models: [], loaded: false, error: '' }
            return { ...base, scope, models: base.models, loading: false, loaded: true,
              error: message ? `${t('未能自动获取模型列表，可手动输入')}（${message}）` : t('未能自动获取模型列表，可手动输入') }
          })
        }
      }
      React.useEffect(() => {
        // Typing a draft executable path must never launch it. Clear stale choices
        // and wait for the user to explicitly request a refresh.
        if (!enabled || manual) {
          setState(previous => previous.scope === '' && !previous.loading && !previous.loaded && previous.models.length === 0 && !previous.error
            ? previous : { scope: '', models: [], loading: false, loaded: false, error: '' })
        } else {
          load(false, true)
        }
        return () => { requestRef.current += 1 }
      }, [enabled, scope, manual])
      const visible = enabled && state.scope === scope ? state : { models: [], loading: false, loaded: false, error: '' }
      return { ...visible, refresh: () => load(true, false) }
    }

    // Match the dispatcher's final model, including a Bot that only overrides effort.
    // Unknown models and failed discovery must leave manual settings available.
    const cliKey = value => typeof value === 'string' ? value.trim().toLowerCase() : ''
    const cliEffortChoices = (discovery, model) => {
      const key = cliKey(model)
      if (!key || discovery.error) return CLI_EFFORT_LEVELS
      const entry = discovery.models.find(item => cliKey(item.id) === key)
      const offered = Array.isArray(entry?.efforts) ? entry.efforts.map(cliKey) : []
      const choices = CLI_EFFORT_LEVELS.filter(level => offered.includes(level))
      return choices.length ? choices : CLI_EFFORT_LEVELS
    }

    function renderCliEffort({ discovery, connection, model, custom, effort, onChange, reset, uncontrolled }) {
      const effectiveModel = model.trim() || connection?.model?.trim() || ''
      const choices = cliEffortChoices(discovery, effectiveModel)
      const inherited = cliKey(connection?.effort)
      const fallback = inherited && !choices.includes(inherited)
      const unsupported = effort && !choices.includes(cliKey(effort))
      const explicit = Boolean(connection && unsupported)
      // Keep a saved override selectable while explaining what dispatch will do.
      // Loading or refreshing a model list must never edit a saved value.
      const levels = custom ? CLI_EFFORT_LEVELS : choices
      const options = levels.includes(effort) || !effort ? levels : [...levels, effort]
      const message = explicit
        ? t('{model} 不支持 {effort}。建议选择其他强度或清空。保留此设置仍会发送 {effort}，任务可能失败。', { model: effectiveModel, effort })
        : unsupported || (!effort && fallback)
          ? t('{model} 不支持连接默认的 {effort}。派工时将使用模型默认强度。', { model: effectiveModel, effort: effort || inherited })
          : reset && t('原思考强度不受新模型支持，已重置为默认')
      const defaultLabel = connection ? (fallback ? t('模型默认') : t('跟随连接默认')) : t('跟随默认')
      return h(React.Fragment, null,
        h('label', null, t(connection ? '推理强度' : '推理强度（可选）'), h('select', {
          name: connection ? 'reasoningEffort' : 'effort',
          ...(uncontrolled ? { defaultValue: effort } : { value: effort, onChange: e => onChange(e.target.value) }),
        }, option('', defaultLabel), ...options.map(level => option(level,
          choices.includes(level) ? level : t('{effort}（不兼容）', { effort: level }))))),
        message && h('p', { role: explicit ? 'alert' : 'status', className: explicit ? 'dshc-group-error' : 'dshc-dialog-note' }, message))
    }

    function BotAvatar({ bot, size = 36 }) {
      const cli = bot.kind === 'cli' ? CREW.findIndex(crew => crew.id === bot.agentId) : -1
      const key = bot.avatar ?? (cli >= 0 ? cli : bot.portrait)
      const crop = faceCrops.get(key)
      const crewIndex = Number.isInteger(key) ? key : classicFaces.get(key)
      const crew = CREW[crewIndex] ?? CREW[classicFaces.get('generic')]
      return h('span', { className: 'dshc-bot-face', style: { width: size, height: size }, 'aria-hidden': true },
        bot.avatarUrl ? h('img', { className: 'dshc-avatar-photo', src: bot.avatarUrl, width: size, height: size, alt: '' })
          : !crop ? h(CrewAvatar, { crew, size })
            : h('img', { className: 'dshc-model-portrait', 'data-portrait': key,
              src: '/conductor/assets/models/chibi.webp', alt: '', style: crop }))
    }

    function AvatarStack({ members, leadId, size = 28 }) {
      const lead = members.find(m => m.id === leadId)
      const ordered = lead ? [lead, ...members.filter(m => m !== lead)] : members
      return h('span', { className: 'dshc-face-stack', 'aria-hidden': true },
        ...ordered.slice(0, 3).map(bot => h(BotAvatar, { key: bot.id, bot, size })))
    }

    function BotPicker({ bots, selected, onPick, label, limit, searchable = false }) {
      const [query, setQuery] = React.useState('')
      const needle = query.trim().toLowerCase()
      const matches = bots.filter(bot => selected.includes(bot.id) ||
        [botLabel(bot), bot.role, bot.provider].some(value => value?.toLowerCase().includes(needle)))
      const pick = id => { onPick(id); setQuery('') }
      return h('div', { className: 'dshc-bot-picks', role: 'group', 'aria-label': label },
        searchable && bots.length > 0 && h('input', { className: 'dshc-bot-search', value: query, type: 'search',
          'aria-label': t('搜索') + label, placeholder: t('按名称、模型或分工搜索'), onChange: event => setQuery(event.target.value),
          onKeyDown: event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            const first = matches.find(bot => !selected.includes(bot.id))
            if (first && (limit === undefined || selected.length < limit)) pick(first.id)
          } }),
        matches.length === 0 && h('p', { role: 'status' }, t('没有匹配的 Bot')),
        ...matches.map(bot => {
          const checked = selected.includes(bot.id)
          return h('button', { type: 'button', key: bot.id, className: 'dshc-bot-pick', 'aria-pressed': checked,
            disabled: !checked && limit !== undefined && selected.length >= limit, onClick: () => pick(bot.id) },
          h(BotAvatar, { bot, size: 24 }), h('span', null, botLabel(bot)), checked && h('span', { className: 'dshc-picked' }, '✓'))
        }))
    }

    function Dialog({ title, close, children, side = false }) {
      const ref = React.useRef(null)
      React.useEffect(() => {
        const dialog = ref.current
        dialog.showModal()
        return () => { if (dialog.open) dialog.close() }
      }, [])
      return h('dialog', { ref, className: 'dshc-dialog', 'data-side': side || undefined, 'aria-label': title,
        onCancel: e => { e.preventDefault(); e.stopPropagation(); close() } },
        h('header', { className: 'dshc-dialog-head' }, h('h2', null, title),
          h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('关闭'), onClick: close }, '×')),
        children)
    }

    // Adapted from DS-Bot src/client/avatar-library.js, avatarImage, under Apache-2.0.
    async function cropAvatar(file) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw Error(t('请选择 PNG、JPEG、WebP 或 GIF'))
      if (file.size > 25 * 1024 * 1024) throw Error(t('请选择小于 25 MB 的图片'))
      const bitmap = await createImageBitmap(file)
      const side = 160
      const canvas = document.createElement('canvas')
      canvas.width = side
      canvas.height = side
      const context = canvas.getContext('2d')
      try {
        context.imageSmoothingQuality = 'high'
        const crop = Math.min(bitmap.width, bitmap.height)
        context.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, side, side)
      } finally { bitmap.close?.() }
      for (const quality of [0.9, 0.75, 0.6]) {
        const image = canvas.toDataURL('image/webp', quality)
        if (image.startsWith('data:image/webp') && image.length < 150000) return image
      }
      const image = canvas.toDataURL('image/png')
      if (image.length < 150000) return image
      throw Error(t('图片过大，请换一张'))
    }

    // Keep the model identity independent of a Bot's custom portrait. Some of
    // the bundled marks use black ink, so give them a light circular surface.
    function ModelIcon({ model }) {
      const [failed, setFailed] = React.useState(null)
      return h('span', { className: 'dshc-model-icon', 'aria-hidden': true },
        model.logo && failed !== model.logo
          ? h('img', { key: model.logo, src: '/conductor/logo/' + encodeURIComponent(model.logo), alt: '',
            onError: () => setFailed(model.logo) })
          : (model.name || model.id || '?').slice(0, 1).toUpperCase())
    }

    function ModelPicker({ catalog, selection, choose, partial }) {
      const [open, setOpen] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const search = React.useRef(null)
      React.useEffect(() => { if (open) search.current?.focus() }, [open])
      const model = catalog.find(item => JSON.stringify([item.provider, item.id]) === selection)
      const needle = query.trim().toLowerCase()
      const matches = catalog.filter(item => [item.name, item.id, item.provider, item.providerName]
        .some(value => value?.toLowerCase().includes(needle)))
      const groups = new Map()
      for (const item of matches.slice(0, 60)) {
        const rows = groups.get(item.provider) || []
        rows.push(item)
        groups.set(item.provider, rows)
      }
      const select = item => {
        choose(JSON.stringify([item.provider, item.id]))
        setOpen(false)
        setQuery('')
      }
      return h('div', { className: 'dshc-model-field', onKeyDown: event => {
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
      } },
        h('button', { type: 'button', className: 'dshc-model-trigger', 'aria-label': t('模型与连接') + (model ? ' · ' + model.name + ' · ' + (model.providerName || model.provider) : ''), 'aria-expanded': open,
          onClick: () => setOpen(!open) },
          model && h(ModelIcon, { model }),
          h('span', { className: 'dshc-row-copy' },
            h('strong', null, model?.name || (selection && !partial ? t('当前目录中没有此模型') : t('选择模型'))),
            model && h('small', null, model.providerName || model.provider)),
          h('span', { 'aria-hidden': true }, open ? '⌃' : '⌄')),
        open && h('div', { className: 'dshc-model-menu' },
          h('input', { ref: search, type: 'search', placeholder: t('搜索模型或连接'), 'aria-label': t('搜索模型或连接'),
            value: query, onChange: e => setQuery(e.target.value), onKeyDown: event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              if (matches[0]) select(matches[0])
            } }),
          h('div', { className: 'dshc-model-results', 'aria-label': t('可用模型') },
            ...[...groups].map(([provider, items]) => h('section', { key: provider },
              h('h3', null, items[0].providerName || provider),
              ...items.map(item => h('button', { type: 'button', key: item.id, className: 'dshc-directory-row',
                'aria-pressed': JSON.stringify([item.provider, item.id]) === selection, onClick: () => select(item) },
                h(ModelIcon, { model: item }),
                h('span', { className: 'dshc-row-copy' }, h('strong', null, item.name), item.name !== item.id && h('small', null, item.id)))))),
            matches.length === 0 && h('p', null, catalog.length || partial ? t('没有匹配的模型') : t('请先在 DSH 设置中配置模型连接')),
            matches.length > 60 && h('p', null, t('输入型号或连接名称可缩小范围')))))
    }

    function AvatarChooser({ value, profile, bots, onSave, close }) {
      const [choice, setChoice] = React.useState(value)
      const [error, setError] = React.useState('')
      const [uploading, setUploading] = React.useState(false)
      const fileRef = React.useRef(null)
      const select = avatar => { setChoice({ avatar, image: null, avatarFrom: null }); setError('') }
      const reused = bots.find(bot => bot.id === choice.avatarFrom)
      const preview = { ...profile, avatar: choice.avatar,
        avatarUrl: reused?.avatarUrl || (choice.image === undefined ? profile.avatarUrl : choice.image) }
      const upload = async event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        setUploading(true)
        setError('')
        try {
          setChoice({ avatar: null, image: await cropAvatar(file), avatarFrom: null })
        } catch (failure) { setError(failure.message) } finally { setUploading(false) }
      }
      return h(Dialog, { title: t('更换头像'), close },
        h('div', { className: 'dshc-profile-form' },
          h('div', { className: 'dshc-profile-hero' }, h(BotAvatar, { bot: preview, size: 54 }),
            h('div', null, h('strong', null, botLabel(profile)), h('small', null, t('当前选择')))),
          h('section', { className: 'dshc-settings-block', 'aria-label': t('头像图库') },
            h(PortraitChoices, { value: choice.avatar, onChoose: select, disabled: uploading }),
            bots.some(bot => bot.avatarUrl) && h('div', { className: 'dshc-avatar-dialog-choices', 'aria-label': t('已上传头像') },
              ...bots.filter(bot => bot.avatarUrl).map(bot => h('button', { key: bot.id, type: 'button', className: 'dshc-avatar-edit',
                disabled: uploading, 'aria-label': t('使用 ') + botLabel(bot) + t(' 的头像'), 'aria-pressed': choice.avatarFrom === bot.id,
                onClick: () => setChoice({ avatar: null, image: null, avatarFrom: bot.id }) }, h(BotAvatar, { bot, size: 30 }))))),
          h('div', { className: 'dshc-avatar-dialog-choices' },
            h('button', { type: 'button', className: 'dshc-btn', disabled: uploading, onClick: () => fileRef.current?.click() }, uploading ? t('正在处理图片…') : t('上传头像')),
            h('button', { type: 'button', className: 'dshc-btn', disabled: uploading,
              'aria-pressed': choice.avatar == null && !preview.avatarUrl, onClick: () => select(null) },
              t(profile.kind === 'cli' ? '跟随 CLI' : '跟随模型'))),
          h('input', { ref: fileRef, hidden: true, type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', 'aria-label': t('上传头像文件'), onChange: upload }),
          error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: uploading, onClick: () => onSave(choice) }, t('使用头像')))))
    }

    function BotForm({ bot, initialConnection, bots = [], connections = [], cliAgents = [], run, close, openCli }) {
      const [appearance, setAppearance] = React.useState({ avatar: bot?.avatar ?? null })
      const [kind, setKind] = React.useState(bot?.kind || (initialConnection ? 'cli' : 'model'))
      // Fetch when the form opens, so changes to DSH connections are picked up
      // without remounting the dock. CLI profiles do not need this service.
      const [directory, setDirectory] = React.useState(null)
      const [revision, setRevision] = React.useState(0)
      React.useEffect(() => {
        if (kind !== 'model') return
        let live = true
        api('/catalog').then(result => { if (live) setDirectory(result) })
          .catch(() => { if (live) setDirectory({ failed: true }) })
        return () => { live = false }
      }, [kind, revision])
      const reload = () => { setDirectory(null); setRevision(value => value + 1) }
      const { models: catalog = [], current, failures = [] } = directory || {}
      const [pickedModel, setSelection] = React.useState(bot ? JSON.stringify([bot.provider, bot.model]) : '')
      const selection = pickedModel || (current ? JSON.stringify([current.provider, current.model]) : '')
      const [nickname, setNickname] = React.useState(bot?.nickname || '')
      const [editingAvatar, setEditingAvatar] = React.useState(false)
      const [effort, setEffort] = React.useState(bot?.reasoningEffort || '')
      const [cliModel, setCliModel] = React.useState(bot?.cliModel || '')
      const [connectionId, setConnection] = React.useState(bot?.connectionId || initialConnection?.id || '')
      const [customModel, setCustomModel] = React.useState(false)
      const [effortNotice, setEffortNotice] = React.useState(false)
      const model = kind === 'model' ? catalog.find(m => JSON.stringify([m.provider, m.id]) === selection) : undefined
      const connection = kind === 'cli' ? connections.find(item => item.id === connectionId) : undefined
      const cliAgent = connection && cliAgents.find(item => item.id === connection.agentId)
      const discovery = useCliModelDiscovery({ enabled: kind === 'cli' && cliAgent?.modelsDiscovery === true && Boolean(connection),
        agentId: connection?.agentId || '', connectionId: connection?.id || '', executable: connection?.executable || '' })
      const modelIsCustom = customModel || (cliModel !== '' && !discovery.models.some(item => item.id === cliModel))
      const cliModelSelectValue = modelIsCustom ? '__custom__' : cliModel
      const updateCliModel = (value, typing = false) => {
        if (!typing && value === '__custom__') { setCustomModel(true); setEffortNotice(false); return }
        setCustomModel(typing)
        setCliModel(value)
        const reset = !typing && Boolean(effort) && !cliEffortChoices(discovery, value || connection?.model).includes(effort)
        if (reset) setEffort('')
        setEffortNotice(reset)
      }
      const saved = bots.find(b => b.id === appearance.avatarFrom)
      const profile = { ...bot, kind, agentId: connection?.agentId, avatar: appearance.avatar, nickname, name: '',
        modelName: model?.name || cliAgent?.name || bot?.modelName, logo: model ? model.logo : bot?.logo,
        portrait: model ? model.portrait : bot?.portrait,
        avatarUrl: saved?.avatarUrl || (appearance.image === undefined ? bot?.avatarUrl : appearance.image) }
      const save = async event => {
        event.preventDefault()
        if (!model && !connection) return
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        const result = await run('bot', { ...fields, kind, nickname, id: bot?.id, provider: model?.provider, model: model?.id, connectionId: connection?.id,
          cliModel, reasoningEffort: effort, avatar: appearance.avatar, avatarImage: appearance.image, avatarFrom: appearance.avatarFrom })
        if (result) close(result.bot)
      }
      return h(React.Fragment, null,
        h('form', { className: 'dshc-profile-form', onSubmit: save },
          h('div', { className: 'dshc-profile-hero' },
            h(BotAvatar, { bot: profile, size: 52 }),
            h('div', null, h('strong', null, botLabel(profile) || (kind === 'cli' ? t('选择 CLI 连接') : t('选择模型'))), ' ',
              h('span', { className: 'dshc-tag' }, kind === 'cli' ? 'CLI Bot' : 'Bot'),
              h('div', null, h('button', { type: 'button', className: 'dshc-text-btn', 'aria-haspopup': 'dialog', onClick: () => setEditingAvatar(true) }, t('更换头像'))))),
          !bot && h('label', null, t('Bot 类型'), h('select', { value: kind, onChange: e => {
            setKind(e.target.value)
            setEffort('')
            setCliModel('')
            setCustomModel(false)
            setEffortNotice(false)
          } },
            option('model', t('模型 Bot')), option('cli', 'CLI Bot'))),
          kind === 'model'
            ? h('div', { className: 'dshc-model-label' }, t('模型与连接'),
              !directory ? h('p', { role: 'status' }, t('正在加载模型列表…'))
                : !directory.failed && h(ModelPicker, { catalog, selection, partial: failures.some(failure => failure.id === (selection && JSON.parse(selection)[0])),
                  choose: value => { setSelection(value); setEffort('') } }),
              (directory?.failed || failures.length > 0 || (directory && !model)) && h('div', null,
                (directory.failed || failures.length > 0) && h('p', { role: 'alert', className: 'dshc-group-error' },
                  t(directory.failed ? '无法读取 DSH 模型列表，原有绑定已保留。' : '部分连接的模型列表未能加载。')),
                h('button', { type: 'button', className: 'dshc-text-btn', onClick: reload }, t('重新加载模型'))))
            : h('div', null,
              h('label', null, t('CLI 连接'), h('select', { value: connectionId, onChange: e => {
                setConnection(e.target.value)
                setCliModel('')
                setEffort('')
                setCustomModel(false)
                setEffortNotice(false)
              } },
                option('', t('选择已保存的连接')), ...connections.map(c => option(c.id, c.name)))),
              ['codex', 'gemini', 'antigravity'].includes(connection?.agentId) && h(React.Fragment, null,
                h('label', null,
                  t(connection.agentId === 'gemini' ? 'Gemini 模型或思考别名（可选）' : connection.agentId === 'antigravity' ? '模型（可选）' : 'Codex 模型（可选）'),
                  discovery.models.length > 0
                    ? h(React.Fragment, null,
                      h('select', { name: 'cliModel', value: cliModelSelectValue, onChange: e => updateCliModel(e.target.value) },
                        option('', t('沿用连接默认')),
                        ...discovery.models.map(item => option(item.id, item.label || item.id)),
                        option('__custom__', t('自定义输入…'))),
                      modelIsCustom && h('input', {
                        name: 'cliModel', value: cliModel, onChange: e => updateCliModel(e.target.value, true), maxLength: 160,
                        placeholder: t('自定义输入…'),
                      }))
                    : h('input', {
                      name: 'cliModel',
                      value: cliModel,
                      onChange: e => setCliModel(e.target.value),
                      maxLength: 160,
                      placeholder: connection.agentId === 'gemini'
                        ? t('留空跟随连接默认；可填 pro / flash 或 settings.json 自定义别名')
                        : connection.agentId === 'antigravity'
                          ? t('留空跟随连接默认；如 gemini-4-neon')
                          : t('留空跟随连接默认'),
                    }),
                  cliAgent?.modelsDiscovery === true && h('button', {
                    type: 'button', className: 'dshc-text-btn', disabled: discovery.loading, onClick: () => discovery.refresh(),
                  }, discovery.loading ? t('正在刷新模型…') : t('刷新模型'))),
                discovery.error && h('p', { role: 'alert', className: 'dshc-group-error' }, discovery.error)),
              connection?.agentId === 'antigravity' && renderCliEffort({
                discovery, connection, model: cliModel, custom: modelIsCustom, effort, reset: effortNotice,
                onChange: value => { setEffort(value); setEffortNotice(false) },
              }),
              h('p', { className: 'dshc-dialog-note' }, t('CLI Bot 可作为普通成员被 @ 或由主管派工。任务文字会交给所选 CLI。')),
              !connections.length && openCli && h('button', { type: 'button', className: 'dshc-text-btn', onClick: openCli }, t('前往 CLI 连接'))),
          h('div', { className: 'dshc-profile-grid' },
            h('label', null, t('昵称'), h('input', { maxLength: 40, value: nickname, onChange: e => setNickname(e.target.value), placeholder: t('例如小审') })),
            model?.reasoning?.efforts?.length > 0 && h('label', null, t('推理强度'), h('select', { value: effort, onChange: e => setEffort(e.target.value) },
              option('', t('模型默认')), ...model.reasoning.efforts.map(item => option(item.id, item.name))))),
          h('label', null, t('默认分工'), h('input', { name: 'role', maxLength: 200, defaultValue: bot?.role })),
          h('label', null, t('通用偏好'), h('textarea', { name: 'preference', maxLength: 2000, defaultValue: bot?.preference,
            placeholder: t('例如先给结论，再说明修改理由') })),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => close() }, t('取消')),
            h('button', { className: 'dshc-btn dshc-btn-primary', disabled: !model && !connection }, bot ? t('保存 Bot') : t('创建 Bot')))),
        editingAvatar && h(AvatarChooser, { value: appearance, profile, bots: bots.filter(item => item.id !== bot?.id),
          onSave: choice => { setAppearance(choice); setEditingAvatar(false) }, close: () => setEditingAvatar(false) }))
    }

    const roomTemplates = {
      '空白': [],
      '文稿审校': ['核对数据和出处', '检查措辞与结构'],
      '代码评审': ['检查改动与兼容性', '核对测试覆盖与遗漏'],
      '资料研究': ['整理来源和主要观点', '核对证据与反例'],
      '发布检查': ['审校发布说明', '核对回归测试结果'],
    }

    function CreateRoom({ spaces, bots, connections, cliAgents, legacy, initialTitle = '', run, saveBot, close, notice }) {
      const [step, setStep] = React.useState(legacy ? 'review' : 'members')
      const [leadId, setLead] = React.useState('')
      const [members, setMembers] = React.useState([])
      const [template, setTemplate] = React.useState('空白')
      const [customTitle, setTitle] = React.useState(legacy?.title || initialTitle || null)
      const [editedRoles, setEditedRoles] = React.useState({})
      const title = customTitle ?? (template === '空白' ? '' : t(template))
      const [workspaceId, setWorkspace] = React.useState('')
      const [addingBot, setAddingBot] = React.useState(false)
      const [changingLead, setChangingLead] = React.useState(false)
      const imported = legacy?.ids || []
      const roster = [...new Set([...imported, ...members, leadId].filter(Boolean))]
      const profiles = roster.map(id => bots.find(bot => bot.id === id)).filter(Boolean)
      const leadOptions = (legacy && (!profiles.length || roster.length < 8) ? bots : profiles).filter(bot => bot.kind !== 'cli')
      const lead = bots.find(bot => bot.id === leadId)
      const teammates = profiles.filter(bot => bot.id !== leadId)
      const roleRows = lead ? [lead, ...teammates] : teammates
      const roles = {}
      if (!legacy) for (const bot of roleRows) {
        const suggestion = bot === lead && template !== '空白' ? '统筹分工并汇总结论' : roomTemplates[template][teammates.indexOf(bot)]
        const role = editedRoles[template]?.[bot.id] ?? (suggestion ? t(suggestion) : '')
        if (role.trim()) roles[bot.id] = role
      }
      const editRole = (id, value) => setEditedRoles(previous => ({
        ...previous, [template]: { ...previous[template], [id]: value },
      }))
      const setPicked = id => {
        if (leadId === id) setLead('')
        setMembers(picked => roster.includes(id) ? picked.filter(member => member !== id) : [...picked, id])
      }
      const chooseLead = id => {
        setLead(id)
        setMembers(picked => [...new Set([...picked.filter(member => member !== id), leadId].filter(Boolean))])
        setChangingLead(false)
      }
      const save = async event => {
        event.preventDefault()
        if (step === 'members') {
          if (!roster.length) return
          if (!leadId && leadOptions.length) chooseLead(leadOptions[0].id)
          setStep('review')
          return
        }
        if (!leadId) return
        const name = title.trim() || profiles.map(bot => bot.nickname || bot.modelName).join('、').slice(0, 60) || t('群聊会话')
        const payload = { title: name, workspaceId, leadId, memberIds: members, legacyId: legacy?.id }
        if (Object.keys(roles).length) payload.roles = roles
        if (await run('create', payload)) close()
      }
      return h(React.Fragment, null,
        h('form', { className: 'dshc-profile-form', onSubmit: save },
          !legacy && h('div', { className: 'dshc-create-steps', 'aria-label': t('建群步骤') },
            h('span', { 'data-active': step === 'members' }, t('选成员')),
            h('span', { 'aria-hidden': true }, '›'),
            h('span', { 'data-active': step === 'review' }, t('确认主管与工作区'))),
          step === 'members' && h('div', { className: 'dshc-room-template', role: 'group', 'aria-label': t('选择模板') },
            ...Object.keys(roomTemplates).map(key => h('button', { key, type: 'button', 'aria-pressed': key === template,
              onClick: () => setTemplate(key) }, t(key))),
            h('small', null, t('本群分工可在下一步调整，不影响 Bot 的默认分工。'))),
          h('label', null, t('群名'), h('input', { value: title, onChange: e => setTitle(e.target.value), maxLength: 60, placeholder: t('留空则使用所选成员名称') })),
          step === 'members'
            ? h('section', { className: 'dshc-settings-block' }, h('h3', null, t('成员 · 已选 ') + roster.length + ' / 8'),
              bots.length ? h(BotPicker, { bots, selected: roster, label: t('选群成员'), searchable: true, limit: 8, onPick: setPicked })
                : h('p', null, t('先创建一只 Bot，就可以开始建群。')))
            : h(React.Fragment, null,
              h('label', null, t('关联工作区（可选）'), h('select', { value: workspaceId, onChange: e => setWorkspace(e.target.value) },
                option('', t('不关联工作区')), ...spaces.map(w => option(w.workspaceId, workspaceLabel(w))))),
              h('section', { className: 'dshc-settings-block' },
                h('h3', null, t('群主管')),
                lead && !changingLead
                  ? h('div', { className: 'dshc-profile-hero' }, h(BotAvatar, { bot: lead, size: 34 }),
                    h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(lead)), h('small', null, t('普通消息由这只 Bot 接手'))),
                    h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => setChangingLead(true) }, t('更换')))
                  : leadOptions.length
                    ? h(BotPicker, { bots: leadOptions, selected: leadId ? [leadId] : [], label: t('选主管'), searchable: true, onPick: chooseLead })
                    : h('p', null, t('请先选入或创建一只模型 Bot 担任主管。'))),
              legacy ? h('section', { className: 'dshc-settings-block' }, h('h3', null, t('群成员 · ') + roster.length + ' / 8'),
                ...teammates.map(bot => h('div', { className: 'dshc-profile-hero', key: bot.id },
                  h(BotAvatar, { bot, size: 26 }),
                  h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)), h('small', null, bot.role || 'Bot')))))
                : h('section', { className: 'dshc-settings-block dshc-room-roles' },
                  h('h3', null, t('本群分工') + ' · ' + roster.length + ' / 8'),
                  ...roleRows.map(bot => h('label', { key: bot.id },
                    h(BotAvatar, { bot, size: 24 }), h('strong', { title: botLabel(bot) }, botLabel(bot),
                      bot === lead ? ' · ' + t('主管') : bot.kind === 'cli' ? ' · CLI Bot' : ''),
                    h('input', { 'aria-label': t('{name} 的本群分工', { name: botLabel(bot) }), maxLength: 200,
                      value: roles[bot.id] || '', placeholder: bot.role || t('沿用 Bot 默认分工'),
                      onChange: event => editRole(bot.id, event.target.value) }))),
                  h('small', null, t('本群分工可随时调整。未点名时由主管接手。')))),
          roster.length < 8 && h('button', { type: 'button', className: 'dshc-text-btn dshc-inline-create', onClick: () => setAddingBot(true) }, t('＋ 创建 Bot 并选入')),
          legacy && h('p', null, t('升级后仍可在群详情查看旧消息和任务卡。')),
          h('footer', { className: 'dshc-dialog-actions' },
            step === 'review' && !legacy && h('button', { type: 'button', className: 'dshc-btn', onClick: () => setStep('members') }, t('上一步')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
            h('button', { className: 'dshc-btn dshc-btn-primary', disabled: step === 'members' ? roster.length === 0 : !leadId },
              step === 'members' ? t('下一步') : legacy ? t('升级并打开') : t('创建并打开')))),
        addingBot && h(Dialog, { title: t('创建并选入 Bot'), close: () => setAddingBot(false) },
          h(BotForm, { bots, connections, cliAgents, run: saveBot, close: bot => {
            setAddingBot(false)
            if (bot) setMembers(list => [...list, bot.id])
          } }),
          notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice)))
    }

    function ArchiveView({ archive }) {
      const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives')
      const labels = { code: { copyLabel: t('复制'), copiedLabel: t('已复制') }, footnotes: t('脚注') }
      const [tab, select] = React.useState('messages')
      const tasks = archive.tasks || []
      const messages = archive.messages || []
      return h(React.Fragment, null,
        h('div', { className: 'dshc-segmented', role: 'group', 'aria-label': t('旧群记录') },
          ...[['messages', t('消息')], ['tasks', t('任务卡')]].map(([id, label]) =>
            h('button', { type: 'button', key: id, 'aria-pressed': tab === id, onClick: () => select(id) }, label))),
        h('div', { className: 'dshc-archive-list' }, tab === 'tasks'
          ? tasks.length ? tasks.map(task => h('article', { key: task.id }, h('strong', null, task.title),
            h('small', null, [task.assignee, task.status].filter(Boolean).join(' · ')))) : h('p', null, t('旧群没有任务卡'))
          : messages.length ? messages.map(message => h('article', { key: message.id },
            h('small', null, [roomAuthorLabel(archive, message), formatClock(message.at)].filter(Boolean).join(' · ')),
            message.author === 'user' || message.author === 'system'
              ? h('div', { className: 'dshc-archive-text' }, message.text)
              : h(MarkdownText, { text: message.text, labels, variant: 'compact' }))) : h('p', null, t('旧群没有聊天记录'))))
    }

    function useNativeData(sessionId, enabled = true, view = 'view') {
      const [data, setData] = React.useState(null)
      const [notice, setNotice] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const inFlight = React.useRef(false)
      React.useEffect(() => {
        if (!enabled) return
        let live = true
        let revision = 0
        const load = async () => {
          const request = ++revision
          try {
            const result = sessionId ? await nativePost(view, { roomId: sessionId }) : await api('/native/list')
            if (live && request === revision) setData(result)
          } catch (error) {
            if (live && request === revision) setNotice(error.message)
          }
        }
        load()
        roomChanges.add(load)
        const timer = sessionId && setInterval(() => { if (document.visibilityState !== 'hidden') load() }, POLL_MS)
        return () => {
          live = false
          if (timer) clearInterval(timer)
          roomChanges.delete(load)
        }
      }, [sessionId, enabled, view])
      const run = async (action, payload) => {
        if (inFlight.current) return null
        inFlight.current = true
        setBusy(true)
        setNotice('')
        try {
          const result = await nativePost(action, payload)
          await Promise.all([...roomChanges].map(refresh => refresh()))
          return result
        } catch (e) { setNotice(e.message); return null } finally { inFlight.current = false; setBusy(false) }
      }
      return { data, notice, busy, run }
    }

    function CliConnections({ data, run, busy, notice, focusAgent, createBot, editBot }) {
      const { connections = [], cliAgents = [] } = data
      const saved = focusAgent ? connections.filter(item => item.agentId === focusAgent) : connections
      const [editor, setEditor] = React.useState(null)
      const [agentId, setAgent] = React.useState(focusAgent || '')
      const [checks, setChecks] = React.useState({})
      const [model, setModel] = React.useState('')
      const [effort, setEffort] = React.useState('')
      const [executable, setExecutable] = React.useState('')
      const [customModel, setCustomModel] = React.useState(false)
      const [effortNotice, setEffortNotice] = React.useState(false)
      const agent = cliAgents.find(item => item.id === agentId)
      const discoveryEnabled = Boolean(editor) && agent?.modelsDiscovery === true
      const pathChanged = executable.trim() !== (editor?.executable || '')
      const discovery = useCliModelDiscovery({
        enabled: discoveryEnabled, agentId, executable: executable.trim(),
        connectionId: pathChanged ? '' : editor?.id || '', manual: pathChanged,
      })
      const modelIsCustom = customModel || (model !== '' && !discovery.models.some(item => item.id === model))
      const modelSelectValue = modelIsCustom ? '__custom__' : model
      const updateModel = (value, typing = false) => {
        if (!typing && value === '__custom__') { setCustomModel(true); setEffortNotice(false); return }
        setCustomModel(typing)
        setModel(value)
        const reset = !typing && Boolean(effort) && !cliEffortChoices(discovery, value).includes(effort)
        if (reset) setEffort('')
        setEffortNotice(reset)
      }
      const start = connection => {
        setAgent(connection?.agentId || focusAgent || cliAgents[0]?.id || '')
        setModel(connection?.model || '')
        setEffort(connection?.effort || '')
        setExecutable(connection?.executable || '')
        setCustomModel(false)
        setEffortNotice(false)
        setEditor(connection || {})
      }
      const save = async event => {
        event.preventDefault()
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        const payload = { ...fields, id: editor.id, agentId, timeoutMinutes: Number(fields.timeoutMinutes) }
        if (discoveryEnabled) {
          payload.model = model
          payload.effort = agentId === 'antigravity' ? effort : ''
        }
        const result = await run('cli-save', payload)
        if (!result) return
        setChecks(previous => ({ ...previous, [result.connection.id]: undefined }))
        setEditor(null)
      }
      const check = async id => {
        const result = await run('cli-check', { id })
        if (result) setChecks(previous => ({ ...previous, [id]: result.availability.status }))
      }
      const status = { available: t('可执行 · 登录待确认'), missing: t('未找到可执行文件'), unsupported: t('当前不支持此执行入口'), unknown: t('无法确认状态') }
      return h('section', { className: 'dshc-directory' },
        h('div', { className: 'dshc-directory-head' },
          h('h2', null, focusAgent ? cliAgents.find(item => item.id === focusAgent)?.name : t('CLI 连接')),
          h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: () => start(), disabled: !cliAgents.length }, focusAgent && !saved.length ? t('配置连接') : t('＋ 添加连接'))),
        !saved.length && h('p', { className: 'dshc-directory-empty' }, t('添加本机 CLI 连接，供多个 CLI Bot 复用。')),
        h('ul', { className: 'dshc-directory-list', 'aria-label': t('已保存的 CLI 连接') },
          ...saved.map(connection => {
            const linked = data.bots.filter(bot => bot.connectionId === connection.id)
            const type = cliAgents.find(cli => cli.id === connection.agentId)
            return h('li', { className: 'dshc-settings-block', key: connection.id },
              h('div', { className: 'dshc-profile-hero' },
                h(BotAvatar, { bot: { kind: 'cli', agentId: connection.agentId, modelName: type?.name }, size: 40 }),
                h('div', { className: 'dshc-row-copy' }, h('strong', null, connection.name),
                  h('small', null, [type?.name, connection.timeoutMinutes + t(' 分钟'), connection.model].filter(Boolean).join(' · '))),
                h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => check(connection.id) }, t('检测')),
                h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => start(connection) }, t('编辑'))),
              h('small', null, connection.executable || t('通过 PATH 查找 ') + (type?.bin || connection.agentId)),
              createBot && h('div', { className: 'dshc-cli-links' },
                h('small', null, t('已绑定 {count} 个 Bot', { count: linked.length })),
                ...linked.map(bot => h('button', { key: bot.id, type: 'button', className: 'dshc-text-btn',
                  onClick: () => editBot(bot) }, h(BotAvatar, { bot, size: 22 }), botLabel(bot))),
                h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => createBot(connection) },
                  h(DockIcon, { name: 'plus' }), t('创建 CLI Bot'))),
              checks[connection.id] && h('p', { role: 'status', className: 'dshc-dialog-note' }, status[checks[connection.id]]))
          })),
        !editor && notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
        editor && h(Dialog, { title: editor.id ? t('编辑 CLI 连接') : t('添加 CLI 连接'), close: () => setEditor(null) },
          h('form', { className: 'dshc-profile-form', onSubmit: save },
            h('fieldset', { disabled: busy, className: 'dshc-profile-form' },
              h('label', null, 'CLI', h('select', { value: agentId, disabled: Boolean(editor.id || focusAgent), onChange: e => {
                setAgent(e.target.value)
                setExecutable('')
                setModel('')
                setEffort('')
                setCustomModel(false)
                setEffortNotice(false)
              } },
                ...cliAgents.map(item => option(item.id, item.name)))),
              h('label', null, t('连接名称'), h('input', { name: 'name', defaultValue: editor.name, maxLength: 60, placeholder: agent?.name })),
              h('label', null, t('可执行文件路径（可选）'), h('input', { name: 'executable', value: executable, onChange: e => { setExecutable(e.target.value); setEffortNotice(false) }, placeholder: t('留空，从 PATH 查找 ') + (agent?.bin || '') })),
              discoveryEnabled && pathChanged && !discovery.loaded && !discovery.loading &&
                h('p', { role: 'status', className: 'dshc-dialog-note' }, t('路径已更改，点击「刷新模型」读取新列表。')),
              h('label', null, t('默认任务时限'), h('select', { name: 'timeoutMinutes', defaultValue: editor.timeoutMinutes || 30 },
                ...[30, 60, 120].map(n => option(n, n + t(' 分钟'))))),
              ['codex', 'gemini', 'antigravity'].includes(agentId) && h(React.Fragment, null,
                h('label', null,
                  t(agentId === 'gemini' ? 'Gemini 模型或思考别名（可选）' : agentId === 'antigravity' ? '模型（可选）' : 'Codex 模型（可选）'),
                  discoveryEnabled && discovery.models.length > 0
                    ? h(React.Fragment, null,
                      h('select', { name: 'model', value: modelSelectValue, onChange: e => updateModel(e.target.value) },
                        option('', t('默认（CLI 自行决定）')),
                        ...discovery.models.map(item => option(item.id, item.label || item.id)),
                        option('__custom__', t('自定义输入…'))),
                      modelIsCustom && h('input', {
                        name: 'model', value: model, onChange: e => updateModel(e.target.value, true), maxLength: 160, placeholder: t('自定义输入…'),
                      }))
                    : h('input', {
                        name: 'model', value: model, onChange: e => setModel(e.target.value), maxLength: 160,
                        placeholder: t(agentId === 'gemini' ? '留空使用默认；可填 pro / flash 或 customAliases 别名' : agentId === 'antigravity' ? '留空使用默认；如 gemini-4-neon、gemini-4-carbon' : '留空，使用 Codex 默认配置'),
                      }),
                  discoveryEnabled && h('button', {
                    type: 'button', className: 'dshc-text-btn', disabled: discovery.loading, onClick: () => discovery.refresh(),
                  }, discovery.loading ? t('正在刷新模型…') : t('刷新模型'))),
                discoveryEnabled && discovery.error && h('p', { role: 'alert', className: 'dshc-group-error' }, discovery.error)),
              agentId === 'antigravity' && renderCliEffort({
                discovery, model, custom: modelIsCustom, effort, reset: effortNotice, uncontrolled: !discoveryEnabled,
                onChange: value => { setEffort(value); setEffortNotice(false) },
              }),
              h('p', { className: 'dshc-dialog-note' }, t('登录和工具权限由 CLI 自己管理。检测仅确认可执行文件可用。')),
              agent?.install && h('div', { className: 'dshc-install' }, h('small', null, t('安装参考')), h('code', null, agent.install)),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
              h('footer', { className: 'dshc-dialog-actions' },
                h('button', { type: 'button', className: 'dshc-btn', onClick: () => setEditor(null) }, t('取消')),
                h('button', { className: 'dshc-btn dshc-btn-primary', disabled: !agentId }, t('保存连接')))))))
    }

    function GroupDirectory({ host, view }) {
      const { data, notice, busy, run } = useNativeData()
      const [actionError, setActionError] = React.useState('')
      const [botQuery, setBotQuery] = React.useState('')
      const [dialog, setDialog] = React.useState(null)
      const [archive, setArchive] = React.useState(null)
      const { hiddenWorkspaceIds } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const spaces = (host?.get?.('workspaces')?.list?.getSnapshot()?.items || [])
        .filter(workspace => !hiddenWorkspaceIds.includes(workspace.workspaceId))
      const showBot = () => setDialog({ kind: 'bot' })
      const showRoom = async id => {
        try { await openNativeRoom(host, id) } catch (failure) { setActionError(failure.message) }
      }
      const close = () => { setDialog(null); setArchive(null) }
      const upgrade = async entry => {
        const result = await run('import', { legacyId: entry.id })
        if (result) setDialog({ kind: 'create', legacy: { ...entry, ids: result.ids } })
      }
      const readArchive = async entry => {
        try {
          const result = await api('/group?id=' + encodeURIComponent(entry.id))
          setArchive(result.group)
          setDialog({ kind: 'archive' })
        } catch (error) { setArchive({ title: entry.title, messages: [{ id: 'error', author: 'system', text: error.message }] }); setDialog({ kind: 'archive' }) }
      }
      const open = async (action, payload) => {
        const result = await run(action, payload)
        if (result?.room) await showRoom(result.room.id)
        return result
      }
      if (!data) return h('div', { className: 'dshc-directory', role: 'status' }, notice || t('正在载入群聊…'))
      if (view === 'cli') return h(CliConnections, { data, run, busy, notice })
      const legacyTab = view === 'legacy'
      const botNeedle = botQuery.trim().toLowerCase()
      const filteredBots = data.bots.filter(bot => [botLabel(bot), bot.modelName, bot.role, bot.provider]
        .some(value => value?.toLowerCase().includes(botNeedle)))
      return h('section', { className: 'dshc-directory' },
        h('div', { className: 'dshc-directory-head' },
          h('h2', null, legacyTab ? t('待升级的旧群') : t('Bot 列表')),
          !legacyTab && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: showBot }, t('＋ 创建 Bot'))),
        legacyTab ? h(React.Fragment, null,
          !data.legacy.length && h('div', { className: 'dshc-directory-empty' }, t('没有待升级的旧群')),
          data.legacy.length > 0 && h('div', { className: 'dshc-settings-block' },
            h('h3', null, t('待升级的旧群')),
            ...data.legacy.map(entry => h('div', { className: 'dshc-legacy-row', key: entry.id },
              h('span', null, entry.title),
              h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => readArchive(entry) }, t('查看记录')),
              h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => upgrade(entry) }, t('升级群聊'))))))
          : h(React.Fragment, null,
            data.bots.length > 0 && h('input', { className: 'dshc-search', type: 'search', value: botQuery,
              placeholder: t('搜索昵称、模型或分工'), 'aria-label': t('搜索 Bot'), onChange: event => setBotQuery(event.target.value) }),
            filteredBots.length ? h('ul', { className: 'dshc-directory-list', 'aria-label': t('Bot 列表') },
              ...filteredBots.map(bot => h('li', { key: bot.id, className: 'dshc-bot-directory-item' },
                h('button', { type: 'button', className: 'dshc-directory-row', onClick: () => setDialog({ kind: 'bot', bot }) },
                  h(BotAvatar, { bot }), h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)), h('small', null, bot.role || bot.modelName)),
                  h('span', { className: 'dshc-tag' }, bot.kind === 'cli' ? 'CLI Bot' : 'Bot'), h('span', { className: 'dshc-row-tail' }, t('编辑 ›'))),
                h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => openBotChat(host, bot.id).catch(failure => setActionError(failure.message)),
                  'aria-label': t('私聊 ') + botLabel(bot) }, t('私聊')))))
              : h('div', { className: 'dshc-directory-empty' }, data.bots.length ? t('没有匹配的 Bot') : t('创建 Bot 后，可以在这里私聊或把它加入群聊'))),
        (notice || actionError) && !dialog && h('p', { role: 'alert', className: 'dshc-group-error' }, notice || actionError),
        dialog && h(Dialog, { key: dialog.kind, close, title: dialog.kind === 'archive' ? archive.title
          : dialog.kind === 'bot' ? dialog.bot ? t('编辑 Bot') : t('创建 Bot') : dialog.legacy ? t('升级群聊') : t('新建群聊') },
          h('fieldset', { disabled: busy },
            dialog.kind === 'archive' ? h(ArchiveView, { archive })
              : dialog.kind === 'bot' ? h(BotForm, { bot: dialog.bot, bots: data.bots,
                connections: data.connections, cliAgents: data.cliAgents, run, close,
                openCli: () => { close(); openDirectory(host, 'cli') } })
                : h(CreateRoom, { spaces, bots: data.bots, connections: data.connections, cliAgents: data.cliAgents,
                  legacy: dialog.legacy, run: open, saveBot: run, close, notice }),
            notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))))
    }

    function RoomReview({ room, host, draftSource }) {
      const { data, busy, notice, run } = useNativeData(room.id, true, 'review-view')
      const [draftId, setDraftId] = React.useState('')
      const [paragraphId, setParagraphId] = React.useState('')
      const [addingDraft, setAddingDraft] = React.useState(Boolean(draftSource))
      const [noteRevision, setNoteRevision] = React.useState(null)
      const [replyTo, setReplyTo] = React.useState(null)
      const [reviewerId, setReviewer] = React.useState(room.leadId)
      const [error, setError] = React.useState('')
      const reviews = data?.room.reviews || []
      const archived = data?.room.archivedReviews || []
      const draft = reviews.find(item => item.id === draftId) || reviews.at(-1)
      const selected = draft?.paragraphs.find(item => item.id === paragraphId) || draft?.paragraphs[0]
      const index = draft?.paragraphs.indexOf(selected)
      const reviewers = room.members.filter(bot => bot.kind !== 'cli')
      const reviewer = reviewers.find(bot => bot.id === reviewerId) || reviewers[0]
      const changeParagraph = id => { setParagraphId(id); setReplyTo(null); setNoteRevision(null) }
      const update = (action, fields) => run(action, { roomId: room.id, expectedEpoch: room.projectEpoch, ...fields })
      const submit = (event, action, fields, done) => {
        event.preventDefault()
        return update(action, { ...Object.fromEntries(new FormData(event.currentTarget)), ...fields }).then(result => {
          if (result) done(result)
        })
      }
      const askForReview = async () => {
        if (!reviewer || !selected) return
        setError('')
        try {
          const prompt = '@' + reviewer.mention + ' ' + t(
            '请审校本群稿件第 {n} 段。先用 conductor_review_paragraph 读取该段落（paragraphId: {id}），再用 conductor_review_note 写入具体意见。可以附上完整的替换段落，最后只在群里确认批注已留下。',
            { n: index + 1, id: selected.id })
          appendRoomDraft(host, room.id, prompt)
          await openNativeRoom(host, room.id)
        } catch (failure) { setError(failure.message) }
      }
      const source = draftSource || ''
      return h('section', { className: 'dshc-review', 'aria-label': t('稿件批点') },
        h('header', { className: 'dshc-review-head' },
          draft && h('label', null, t('审校稿'), h('select', { value: draft.id, onChange: event => { setDraftId(event.target.value); changeParagraph('') } },
            ...reviews.map(item => option(item.id, item.title)))),
          h('button', { type: 'button', className: 'dshc-btn', onClick: () => setAddingDraft(true) }, t('＋ 添加审校稿'))),
        !data && h('p', { role: 'status' }, notice || t('正在读取稿件…')),
        archived.length > 0 && h('details', { className: 'dshc-review-notes' },
          h('summary', null, t('历史审校稿（只读）'), ' · ', archived.length),
          ...archived.map(item => h('details', { key: item.id, className: 'dshc-review-note' },
            h('summary', null, item.title),
            ...item.paragraphs.map(section => h('section', { key: section.id },
              h('p', { className: 'dshc-review-text' }, section.text),
              ...section.notes.map(note => h('blockquote', { key: note.id, className: 'dshc-review-text' },
                h('p', null, note.text),
                note.replacement && h('p', null, note.accepted ? t('已改') : t('建议'), ' · ', note.replacement),
                ...note.replies.map(reply => h('p', { key: reply.id }, t('你 '), reply.text))))))))),
        data && !draft && h('p', null, t('粘贴一份稿件，或从 Bot 的长回复中选稿。按空行分段，批注会附在对应段落。')),
        addingDraft && h(Dialog, { title: t('添加审校稿'), close: () => setAddingDraft(false) },
          h('form', { className: 'dshc-profile-form', onSubmit: event => submit(event, 'review-create', {}, result => {
            setDraftId(result.reviewId); changeParagraph(''); setAddingDraft(false)
          }) },
          h('label', null, t('稿件名称'), h('input', { name: 'title', maxLength: 80 })),
          h('label', null, t('稿件正文'), h('textarea', { name: 'text', maxLength: 24000, rows: 9, required: true, defaultValue: source,
            placeholder: t('粘贴正文，用空行分段') })),
          notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
          h('footer', { className: 'dshc-dialog-actions' }, h('button', { className: 'dshc-btn dshc-btn-primary', disabled: busy }, t('保存审校稿'))))),
        selected && h('div', { className: 'dshc-review-grid' },
          h('section', { 'aria-label': t('稿件正文') }, h('h3', null, draft.title),
            ...draft.paragraphs.map((item, position) => h('button', { key: item.id, type: 'button',
              className: 'dshc-review-paragraph', 'aria-pressed': item.id === selected.id,
              'aria-label': t(item.revision ? '第 {n} 段（已改）' : '第 {n} 段', { n: position + 1 }),
              onClick: () => changeParagraph(item.id) }, h('span', { className: 'dshc-tag' }, position + 1), h('span', null, item.text)))),
          h('section', { 'aria-label': t('当前段落批注') }, h('h3', null, t('第 {n} 段批注', { n: index + 1 })),
            !selected.notes.length && h('p', null, t('本段还没有批注。')),
            h('div', { className: 'dshc-review-notes' }, ...selected.notes.map(note => {
              const bot = room.members.find(item => item.id === note.botId)
              const status = note.accepted ? t('已改') : note.revision !== selected.revision ? t('旧版本') : note.replacement ? t('待确认') : t('建议')
              return h('article', { key: note.id, className: 'dshc-review-note', 'data-accepted': note.accepted || undefined },
                h('header', null, bot && h(BotAvatar, { bot, size: 22 }),
                  h('strong', null, bot ? botLabel(bot) : note.botId ? t('已离群的 Bot') : t('你')), h('small', { className: 'dshc-tag' }, status)),
                h('p', { className: 'dshc-review-text' }, note.text),
                note.replacement && h('blockquote', { className: 'dshc-review-text' }, note.replacement),
                ...note.replies.map(reply => h('p', { key: reply.id, className: 'dshc-review-text' }, h('strong', null, t('你 ')), reply.text)),
                note.replacement && !note.accepted && note.revision === selected.revision && h('button', { type: 'button', className: 'dshc-btn', disabled: busy,
                  onClick: () => update('review-accept', { paragraphId: selected.id, noteId: note.id }) }, t('采纳')),
                h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => { setNoteRevision(null); setReplyTo(note.id) } }, t('回复')),
                replyTo === note.id && h('form', { className: 'dshc-profile-form dshc-review-form',
                  onSubmit: event => submit(event, 'review-reply', { paragraphId: selected.id, noteId: note.id }, () => setReplyTo(null)) },
                  h('label', null, t('续批'), h('textarea', { name: 'text', maxLength: 2000, required: true, rows: 2, autoFocus: true })),
                  h('button', { className: 'dshc-btn', disabled: busy }, t('保存回复'))))
            })),
            h('div', { className: 'dshc-review-tools' },
              h('button', { type: 'button', className: 'dshc-btn', onClick: () => { setReplyTo(null); setNoteRevision(selected.revision) } }, t('新增批注')),
              reviewer && h('div', { className: 'dshc-review-tools' },
                h('select', { 'aria-label': t('选择审校 Bot'), value: reviewer.id, onChange: event => setReviewer(event.target.value) },
                  ...reviewers.map(bot => option(bot.id, botLabel(bot)))),
                h('button', { type: 'button', className: 'dshc-text-btn', onClick: askForReview }, t('请 Bot 批注')))),
            noteRevision !== null && h('form', { key: selected.id, className: 'dshc-profile-form dshc-review-form',
              onSubmit: event => submit(event, 'review-note', { paragraphId: selected.id, revision: noteRevision }, () => setNoteRevision(null)) },
              h('label', null, t('批注意见'), h('textarea', { name: 'text', maxLength: 2000, required: true, rows: 2, autoFocus: true })),
              h('label', null, t('建议改文（可选）'), h('textarea', { name: 'replacement', maxLength: 4000, rows: 2 })),
              h('footer', { className: 'dshc-dialog-actions' },
                h('button', { type: 'button', className: 'dshc-btn', onClick: () => setNoteRevision(null) }, t('取消')),
                h('button', { className: 'dshc-btn dshc-btn-primary', disabled: busy }, t('保存批注')))))),
        !addingDraft && (notice || error) && h('p', { role: 'alert', className: 'dshc-group-error' }, error || notice))
    }

    function reviewModeOf(item) {
      if (item.reviewMode === undefined) return item.autoReview === true ? 'auto' : 'summary'
      return ['auto', 'suggest'].includes(item.reviewMode) ? item.reviewMode : 'summary'
    }

    function projectName(spaces, workspaceId, cwd) {
      if (!workspaceId) return t('群独立目录')
      return workspaceLabel(spaces.find(space => space.workspaceId === workspaceId))
        || cwd?.split(/[\\/]/).filter(Boolean).at(-1) || workspaceId
    }

    function projectBoundary(room, spaces) {
      if (!room.projectChangedAt) return null
      const date = new Date(room.projectChangedAt)
      const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
      const from = room.projectChangedFrom
      const previous = from === '' || spaces.some(space => space.workspaceId === from) ? projectName(spaces, from) : ''
      const current = projectName(spaces, room.workspaceId, room.workerCwd)
      const title = room.projectChangedReason === 'upgrade' ? t('升级后已隔离旧记录')
        : previous && previous !== current ? previous + ' → ' + current : t('已切换项目') + ' · ' + current
      return h('aside', { className: 'dshc-project-boundary', role: 'status' },
        h('time', { dateTime: date.toISOString() }, day + ' ' + formatClock(room.projectChangedAt)),
        h('strong', null, title), h('small', null, t('Bot 不再自动引用旧对话。旧记录可回看，旧任务无法重试。')))
    }

    function ProjectLink({ room, spaces, update, notice }) {
      const current = room.workspaceId || ''
      const [workspaceId, select] = React.useState(current)
      const [target, setTarget] = React.useState(null)
      const same = current === workspaceId && (!current || (room.resolvedCwd && room.resolvedCwd === room.workerCwd))
      const cancel = () => { setTarget(null); select(current) }
      const preview = async () => {
        if (same) return
        // DSH 0.4 resolves a workspace's environment on the host. The path
        // on the client workspace object may refer to an older environment.
        const result = await update('project-preview', { workspaceId })
        if (result?.workerCwd && (current !== workspaceId || result.workerCwd !== room.workerCwd)) {
          setTarget({ workspaceId, expectedCwd: result.workerCwd })
        }
      }
      const location = (label, id, cwd) => h('div', null, h('dt', null, label),
        h('dd', null, h('strong', null, projectName(spaces, id, cwd)),
          cwd && h('small', { className: 'dshc-project-path' }, cwd)))
      return h('section', { className: 'dshc-settings-block dshc-project-link' },
        h('label', null, t('关联工作区'),
          h('select', { name: 'workspaceId', value: workspaceId, onChange: e => select(e.target.value) },
            option('', t('不关联工作区')),
            current && !spaces.some(space => space.workspaceId === current) && option(current, projectName(spaces, current, room.workerCwd)),
            ...spaces.map(space => option(space.workspaceId, workspaceLabel(space))))),
        room.workerCwd && h('small', null, t('detail.cwd'), h('span', { className: 'dshc-project-path' }, room.workerCwd)),
        current && room.resolvedCwd && room.resolvedCwd !== room.workerCwd &&
          h('small', null, t('工作区主目录已变更，请在群设置中重新保存关联')),
        h('button', { className: 'dshc-btn', type: 'button', disabled: Boolean(same), onClick: preview }, t('保存关联')),
        target && h(Dialog, { title: t('为「{title}」切换项目？', { title: room.title }), close: cancel },
          h('dl', { className: 'dshc-project-route' },
            location(t('当前项目'), current, room.workerCwd),
            location(t('目标项目'), target.workspaceId, target.expectedCwd)),
          h('p', null, t('旧记录可以回看。Bot 将从新上下文开始，旧任务无法重试。')),
          h('p', null, t('切换后，CLI 自动返工需要重新授权。')),
          notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', onClick: cancel }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: async () => {
              if (await update('project', target)) setTarget(null)
            } }, t('确认切换')))))
    }

    function RoomDetails({ room, run, busy, notice, host, initialPanel = 'members', draftSource, attentionId }) {
      const { data } = useNativeData()
      const [panel, setPanel] = React.useState(initialPanel)
      const [selected, setSelected] = React.useState(null)
      const [invites, setInvites] = React.useState([])
      const [adding, setAdding] = React.useState(false)
      const [editingRules, setEditingRules] = React.useState(false)
      const [confirming, setConfirming] = React.useState(null)
      const [leadId, setLead] = React.useState(null)
      const update = (action, fields) => {
        const guarded = ['project-preview', 'project', 'retry'].includes(action)
          || (room.projectEpoch != null && ['rules', 'max-attempts', 'accept-assignment'].includes(action))
        return run(action, { roomId: room.id, ...fields, ...(guarded ? { expectedEpoch: room.projectEpoch || '' } : {}) })
      }
      const reviewMode = reviewModeOf(room)
      const limit = room.maxAttempts ?? 3
      const member = room.members.find(m => m.id === selected)
      const suggestion = (room.suggestions || []).find(item => item.id === confirming)
      const suggestingBot = room.members.find(bot => bot.id === suggestion?.botId)
      const targetRef = React.useRef(null)
      const inView = attentionId && (panel === 'settings' ? room.suggestions?.some(item => item.id === attentionId)
        : panel === 'deliveries' && room.deliveries?.some(item => item.attentionId === attentionId))
      React.useEffect(() => {
        if (!inView) return
        // Wait for the surrounding dialog to enter the top layer.
        const frame = requestAnimationFrame(() => focusAttentionCard(targetRef.current))
        return () => cancelAnimationFrame(frame)
      }, [attentionId, inView])
      const highlight = id => id && id === attentionId ? { ref: targetRef, tabIndex: -1, 'data-dshc-attention-target': true } : {}
      const editImageBot = item => {
        if (!imageErrorReason(item.error)) return null
        const bot = room.members.find(member => member.id === item.id && member.kind !== 'cli')
        return bot && h(BotProfileButton, { host, bot, className: 'dshc-text-btn' })
      }
      const choices = data?.bots.filter(b => !room.members.some(m => m.id === b.id)) || []
      const { hiddenWorkspaceIds } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const spaces = projectSpaces(host, hiddenWorkspaceIds)
      const tabs = [['members', t('成员')], ['work', t('分工')], ['review', t('批点')], ['settings', t('设置')],
        ...(room.failed || panel === 'deliveries' ? [['deliveries', t('投递')]] : []), ...(room.archive ? [['archive', t('旧群记录')]] : [])]
      return h('section', { className: 'dshc-room-details' },
        h('header', { className: 'dshc-room-details-head' },
          h(AvatarStack, { members: room.members, leadId: room.leadId, size: 42 }),
          h('h2', null, room.title), h('small', null, t('{count} 位成员', { count: room.members.length }))),
        h('div', { className: 'dshc-segmented', role: 'group', 'aria-label': t('群详情') },
          ...tabs.map(([id, label]) => h('button', { type: 'button', key: id, 'aria-pressed': panel === id, onClick: () => setPanel(id) }, label))),
        h('fieldset', { disabled: busy },
          projectBoundary(room, spaces),
          panel === 'members' && h(React.Fragment, null,
            h('ul', { className: 'dshc-directory-list', 'aria-label': t('群成员') },
              ...room.members.map(bot => h('li', { key: bot.id }, h('button', { type: 'button', className: 'dshc-directory-row', onClick: () => setSelected(bot.id) },
                h(BotAvatar, { bot }), h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)),
                  h('small', null, [bot.role, bot.working ? t('正在回复') : ''].filter(Boolean).join(' · '))),
                h('span', { className: 'dshc-tag' }, bot.kind === 'cli' ? 'CLI Bot' : 'Bot'),
                room.leadId === bot.id && h('span', { className: 'dshc-lead-tag' }, t('主管')),
                h('span', { className: 'dshc-row-tail', 'aria-hidden': true }, '›'))))),
            adding ? h(Dialog, { title: t('添加成员'), close: () => { setInvites([]); setAdding(false) } },
              h('p', null, t('还能加入 {count} 位成员', { count: Math.max(0, 8 - room.members.length) })),

              h(BotPicker, { bots: choices, selected: invites, label: t('添加成员'), searchable: true, limit: 8 - room.members.length,
                onPick: id => setInvites(current => current.includes(id) ? current.filter(m => m !== id) : [...current, id]) }),
              h('footer', { className: 'dshc-dialog-actions' },
                h('button', { type: 'button', className: 'dshc-btn', onClick: () => { setInvites([]); setAdding(false) } }, t('取消')),
                h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: !invites.length, onClick: async () => {
                  if (await update('members', { ids: invites })) { setInvites([]); setAdding(false) }
                } }, t('加入本群') + (invites.length ? '（' + invites.length + '）' : ''))),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))
              : choices.length > 0 && room.members.length < 8 && h('button', { type: 'button', className: 'dshc-btn', onClick: () => setAdding(true) }, t('＋ 添加成员')),
            room.activity?.length > 0 && h('section', { className: 'dshc-archive-list', 'aria-label': t('群记录') },
              h('h3', null, t('群记录')), ...room.activity.slice().reverse().map(item => h('article', { key: item.id },
                h('span', null, item.text), h('small', null, formatClock(item.at)))))),
          panel === 'work' && h(RoomWork, { room, host, update }),
          panel === 'review' && h(RoomReview, { room, host, draftSource }),
          panel === 'settings' && h('div', { className: 'dshc-profile-form' },
            h(ProjectLink, { room, spaces, update, notice }),
            notice && !editingRules && !confirming && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => setEditingRules(true) },
              room.workspaceId ? t('打开工作区项目规则') : t('编辑群规则')),
            h('form', { className: 'dshc-profile-form', onSubmit: e => {
              e.preventDefault(); update('title', { title: new FormData(e.currentTarget).get('title') })
            } }, h('label', null, t('群名'), h('input', { name: 'title', key: room.title, defaultValue: room.title, maxLength: 60, required: true })),
              h('button', { className: 'dshc-btn' }, t('保存群名'))),
            h('section', { className: 'dshc-settings-block' }, h('h3', null, t('谁来回答')),
              h('small', null, t('没点名时由主管回答。')),
              h(BotPicker, { bots: room.members.filter(bot => bot.kind !== 'cli'), selected: [leadId || room.leadId], label: t('选择新主管'), onPick: setLead }),
              leadId && leadId !== room.leadId && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: async () => {
                if (await update('lead', { id: leadId })) setLead(null)
              } }, t('更换主管'))),
            h('section', { className: 'dshc-settings-block' },
              h('label', { className: 'dshc-review-mode' }, t('主管审查'),
                h('select', { name: 'reviewMode', value: reviewMode,
                  onChange: e => update('max-attempts', { reviewMode: e.target.value }) },
                  option('summary', t('仅汇总')), option('suggest', t('审查并提出建议')), option('auto', t('自动审查与返工')))),
              h('small', { 'aria-live': 'polite' }, reviewMode === 'auto' ? t('主管逐项审查，需要修改时自动安排返工。')
                : reviewMode === 'suggest' ? t('主管逐项审查并给出建议，由你决定是否修改。') : t('主管汇总成员的结果，跳过逐项审查。')),
              reviewMode === 'auto' && h(React.Fragment, null,
                h('label', { className: 'dshc-attempt-limit' }, t('每项最多提交（含首稿）'),
                  h('select', { name: 'maxAttempts', value: limit,
                    onChange: e => update('max-attempts', { maxAttempts: Number(e.target.value) }) },
                  ...[1, 2, 3, 4, 5].map(n => option(n, String(n))))),
                h('small', null, t('每条消息最多执行 7 项分工，含返工。达到任一上限后停止返工。')),
                h('div', { className: 'dshc-review-permission' },
                  h('button', { type: 'button', role: 'switch', name: 'allowCliRework', className: 'dshc-review-toggle',
                    disabled: limit <= 1, 'aria-checked': limit > 1 && room.allowCliRework === true,
                    onClick: () => update('max-attempts', { allowCliRework: !room.allowCliRework }) },
                    t('允许 CLI 自动返工'), h('span', { 'aria-hidden': true })),
                  h('small', null, limit <= 1 ? t('上限为 1 时只交首稿。提高上限后可单独授权。') : t('本群的 CLI Bot 返工时可能再次运行命令、修改文件。关闭后立即撤销授权。')))),
              h('small', null, t('审查模式从本群下一条消息起生效。'))),
            ...(room.suggestions || []).map(item => h('div', { className: 'dshc-settings-block', key: item.id, ...highlight(item.id) },
              h('h3', null, t('待确认的通用偏好')),
              h('p', null, item.rule),
              h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => setConfirming(item.id) }, t('查看建议'))))),
          panel === 'deliveries' && h('section', { className: 'dshc-archive-list' },
            room.deliveries?.length ? h(React.Fragment, null,
              ...room.deliveries.map(item => h('article', { key: item.id, ...highlight(item.attentionId) },
                h('strong', null, item.name), h('small', null, item.error ? t('投递失败') : item.delivered ? t('已投递') : t('待接收')),
                item.error && h('p', { className: 'dshc-group-error' }, translateDeliveryMessage(item.error)),
                editImageBot(item),
                item.partial && h('details', null, h('summary', null, t('查看已有输出')), h(MarkdownResult, { text: item.partial })))),
              h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: async () => {
                const expectedDeliveryIds = room.deliveries.filter(item => item.error).map(item => item.attentionId)
                if (await update('retry', { expectedDeliveryIds })) setPanel('members')
              } }, t('重试失败投递')))
              : h('p', null, t('当前没有待重试的投递。'))),
          editingRules && h(Dialog, { title: room.workspaceId ? t('工作区项目规则') : t('群规则'), close: () => setEditingRules(false) },
            h('form', { className: 'dshc-profile-form', onSubmit: async e => {
              e.preventDefault()
              if (await update('rules', { rules: new FormData(e.currentTarget).get('rules') })) setEditingRules(false)
            } },
              h('p', null, room.workspaceId ? (workspaceLabel(spaces.find(item => item.workspaceId === room.workspaceId)) || t('当前工作区')) + t(' · 适用于此工作区内关联的群聊') : t('适用于当前群聊')),
              h('small', null, t('这些规则优先于 Bot 的通用偏好。')),
              h('label', null, room.workspaceId ? t('工作区共享的项目规则') : t('规则正文'),
                h('textarea', { name: 'rules', defaultValue: room.rules, maxLength: 4000, rows: 5 })),
              room.workspaceId && h('div', { className: 'dshc-settings-block' }, h('h3', null, t('适用群聊')),
                ...(data?.rooms || []).filter(other => other.workspaceId === room.workspaceId).map(other => h('p', { key: other.id }, other.title))),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
              h('footer', { className: 'dshc-dialog-actions' },
                h('button', { type: 'button', className: 'dshc-btn', onClick: () => setEditingRules(false) }, t('取消')),
                h('button', { className: 'dshc-btn dshc-btn-primary' }, t('保存规则'))))),
          suggestion &&
            h(Dialog, { title: t('确认通用偏好'), close: () => setConfirming(null) },
              h('p', null, t('来源 · ') + room.title),
              suggestingBot && h('div', { className: 'dshc-profile-hero' }, h(BotAvatar, { bot: suggestingBot, size: 35 }), h('strong', null, botLabel(suggestingBot))),
              h('p', null, suggestion.rule),
              h('small', null, t('确认后，只同步这条偏好文字。')),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
              h('footer', { className: 'dshc-dialog-actions' }, ...[false, true].map(accept =>
                h('button', { key: String(accept), type: 'button', className: 'dshc-btn' + (accept ? ' dshc-btn-primary' : ''),
                  onClick: async () => { if (await update('decide', { suggestionId: confirming, accept })) setConfirming(null) } },
                accept ? t('同步为 Bot 偏好') : t('忽略'))))),
          panel === 'archive' && room.archive && h(ArchiveView, { archive: room.archive }),
          member && h(Dialog, { title: t('成员资料'), close: () => setSelected(null) },
            h('fieldset', { disabled: busy },
              h('form', { className: 'dshc-profile-form', onSubmit: async e => {
                e.preventDefault()
                if (await update('member', { id: member.id, role: new FormData(e.currentTarget).get('role') })) setSelected(null)
              } },
                h('div', { className: 'dshc-profile-hero' }, h(BotAvatar, { bot: member, size: 48 }), h('strong', null, botLabel(member))),
                h('label', null, t('本群分工'), h('input', { name: 'role', maxLength: 200, defaultValue: member.role })),
                h('footer', { className: 'dshc-dialog-actions' },
                  member.id !== room.leadId && h('button', { type: 'button', className: 'dshc-btn', onClick: async () => {
                    if (await update('remove', { id: member.id })) setSelected(null)
                  } }, t('移出群聊')), h('button', { className: 'dshc-btn dshc-btn-primary' }, t('保存分工')))),
              data && h('details', { className: 'dshc-settings-block' }, h('summary', null, t('编辑 Bot 资料')),
                h(BotForm, { bot: data?.bots.find(b => b.id === member.id) || member, bots: data?.bots,
                  connections: data?.connections, cliAgents: data?.cliAgents, run, close: () => setSelected(null) })),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))),
          notice && panel !== 'settings' && !member && !adding && h('p', { role: 'alert', className: 'dshc-group-error' }, notice)))
    }

    function MarkdownResult({ text }) {
      const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives')
      return h(MarkdownText, { text, labels: groupMarkdownLabels(), variant: 'compact' })
    }

    const activeWork = task => task.status === 'queued' || task.status === 'running'

    // Attempts arrive in creation order. A recent-history window may start mid-task.
    function workThreads(work = []) {
      const roots = new Map()
      const threads = new Map()
      for (const task of work) {
        const root = roots.get(task.parentTaskId) ?? task.parentTaskId ?? task.id
        roots.set(task.id, root)
        const thread = threads.get(root) || []
        thread.push(task)
        threads.delete(root)
        threads.set(root, thread)
      }
      return [...threads.values()].reverse()
    }

    const reviewLabels = { pending: '待审查', approved: '已通过', rejected: '已退回', escalated: '已到上限',
      suggested: '建议修改', cli_confirmation: 'CLI 返工未授权', unreviewed: '未完成审查' }
    const needsDecision = new Set(['suggested', 'cli_confirmation', 'unreviewed', 'escalated'])

    const starPromptKey = 'dsh-agent-conductor.star-prompt.v1'
    function claimStarPrompt(result, room, taskId) {
      // Only a confirmed server-side acceptance counts. Practice never calls this action.
      const accepted = result?.room
      if (!accepted || accepted.id !== room.id || accepted.projectEpoch !== room.projectEpoch ||
        !taskId || result.acceptedTaskId !== taskId) return false
      try {
        if (window.localStorage.getItem(starPromptKey)) return false
        window.localStorage.setItem(starPromptKey, 'seen')
        return true
      } catch { return false }
    }

    function RoomWork({ room, host, update }) {
      const [error, setError] = React.useState('')
      const [now, setNow] = React.useState(Date.now)
      const [invitation, setInvitation] = React.useState(null)
      const accept = async taskId => {
        const result = await update('accept-assignment', { taskId })
        if (claimStarPrompt(result, room, taskId)) setInvitation(taskId)
      }
      const threads = workThreads(room.work)
      const tasks = threads.map(thread => thread.at(-1))
      const active = tasks.filter(activeWork)
      const running = active.some(task => task.status === 'running')
      React.useEffect(() => {
        if (!running) return
        setNow(Date.now())
        const ticker = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(ticker)
      }, [running])
      const draftPrompt = async prompt => {
        try {
          appendRoomDraft(host, room.id, prompt)
          await openNativeRoom(host, room.id)
        } catch (failure) { setError(failure.message) }
      }
      const excerpt = value => String(value).slice(0, 1400).replaceAll('@', '＠')
      const quote = value => excerpt(value).split('\n').map(line => '> ' + line).join('\n')
      const revise = task => {
        const sections = [
          [t('分工'), task.goal], [t('验收标准'), task.acceptanceCriteria],
          [t('审查意见'), task.reviewNote], [t('修改要求'), task.fixInstructions], [t('回执摘录'), task.reply],
        ]
        return draftPrompt([t('请主管根据以下分工和反馈安排修改，并汇总修改结果。'),
          ...sections.filter(([, value]) => value).map(([label, value]) => label + '\n' + quote(value))].join('\n\n'))
      }
      const followUp = task => {
        const quoted = quote(task.reply)
        const prompt = t('请根据本群的这条分工回执继续分析，并给出下一步建议。\n\n分工：{goal}\n\n回执摘录：\n{excerpt}', {
          goal: excerpt(task.goal), excerpt: quoted,
        })
        return draftPrompt(prompt)
      }
      const member = room.members.find(item => item.id !== room.leadId)
      const shortcuts = [
        ...(member ? [[t('派工给 ') + (member.nickname || botLabel(member)),
          t('请主管把以下任务分配给「{name}」，收到回执后汇总。\n\n任务：', { name: botLabel(member) })]] : []),
        [t('整理待核实项'), t('请列出本轮仍待核实的结论及需要补齐的依据。')],
        [t('起草收工总结'), t('请汇总本轮已完成事项、未解决问题和当前能交付的结果。')],
      ]
      const status = (task, working = false) => {
        const state = task?.status || (working ? 'running' : 'idle')
        const review = state === 'done' && reviewModeOf(task) !== 'summary' ? task.reviewStatus || 'pending' : null
        const caption = review === 'approved' && task.acceptedByUser ? t('你已接受')
          : task ? t(review ? reviewLabels[review] || '待审查' : workLabels[state] || '未完成')
          : working ? t('正在回复') : t('待分工')
        const end = task && (state === 'running' ? Math.max(now, task.startedAt) : task.endedAt)
        const elapsed = end - task?.startedAt
        return h('span', { className: 'dshc-duty-status' },
          h('small', { className: 'dshc-duty-state', 'data-state': review || state }, caption),
          Number.isFinite(elapsed) && h('small', null, formatDuration(elapsed)))
      }
      const submission = (task, current, previous, archived = false) => h(React.Fragment, null,
        h('header', null, h('strong', null, task.name), status(task)),
        reviewModeOf(task) === 'auto' && h('small', null, t('第 {n}/{max} 次提交', { n: task.attempt || 1, max: task.maxAttempts || 3 })),
        current && h('p', null, task.goal),
        task.reviewNote && h('p', { className: 'dshc-duty-note' }, h('strong', null, t('审查意见')), ' · ', task.reviewNote),
        task.fixInstructions && h('p', { className: 'dshc-duty-note' }, h('strong', null, t('修改要求')), ' · ', task.fixInstructions),
        !task.reviewNote && previous?.reviewNote && h('p', { className: 'dshc-duty-note' },
          h('strong', null, t('上次退回原因')), ' · ', previous.reviewNote),
        task.error && h('p', { className: 'dshc-group-error' }, translateDeliveryMessage(task.error)),
        task.reply && h('details', null, h('summary', null, t('查看结果')),
          task.originalReplyChars > task.reply.length && h('small', null, t('仅显示已保存的部分内容')),
          h(MarkdownResult, { text: task.reply }),
          !archived && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => followUp(task) }, t('带回群里追问'))),
        !archived && current && task.status === 'done' && reviewModeOf(task) !== 'summary' && needsDecision.has(task.reviewStatus) &&
          h('div', { className: 'dshc-duty-actions' },
            h('button', { type: 'button', className: 'dshc-btn',
              onClick: () => accept(task.id) }, t('接受当前稿')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => revise(task) }, t('继续修改')),
            h('small', null, t('继续修改会将要求填入群聊草稿，由你确认发送。'))),
        !archived && current && invitation === task.id && task.acceptedByUser &&
          h('aside', { className: 'dshc-star-note' },
            h('div', { role: 'status' }, t('接受成功。如果指挥官帮到了你，欢迎给项目一颗星。')),
            h('a', { href: 'https://github.com/MJorgin/dsh-agent-conductor', target: '_blank',
              rel: 'noopener noreferrer', onClick: () => setInvitation(null) }, '☆ ', t('前往 GitHub')),
            h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => setInvitation(null) }, t('不再提示'))))
      return h('div', { className: 'dshc-duty' },
        h('section', { className: 'dshc-duty-board', 'aria-label': t('值班板') },
          h('header', { className: 'dshc-duty-title' }, h('h3', null, t('值班板')),
            h('small', null, active.length ? active.length + t(' 项进行中') : t('暂无进行中的分工'))),
          h('ul', null, ...room.members.map(bot => {
            const task = active.find(item => item.memberId === bot.id)
              || (!bot.working ? tasks.find(item => item.memberId === bot.id) : null)
            return h('li', { key: bot.id },
              h('div', { className: 'dshc-duty-person' }, h(BotAvatar, { bot, size: 26 }),
                h('span', { className: 'dshc-row-copy' }, h('strong', null, bot.nickname || botLabel(bot)),
                  h('small', null, [bot.id === room.leadId && t('主管'), bot.role].filter(Boolean).join(' · ') || bot.modelName))),
              task && h('small', { className: 'dshc-duty-goal', title: task.goal }, task.goal),
              status(task, bot.working))
          })),
          h('div', { className: 'dshc-fleet-filters', 'aria-label': t('准备群聊指令') }, ...shortcuts.map(([label, prompt]) =>
            h('button', { key: label, type: 'button', className: 'dshc-btn', onClick: () => draftPrompt(prompt) }, label)))),
        h('section', { className: 'dshc-duty-receipts', 'aria-label': t('分工回执') },
          h('h3', null, t('分工回执')),
          !tasks.length && h('p', null, t('主管派工后，可以在这里查看每位成员的任务和结果。')),
          ...threads.map(thread => h('article', { className: 'dshc-duty-receipt', key: thread[0].id },
            submission(thread.at(-1), true, thread.at(-2)),
            thread.length > 1 && h('details', { className: 'dshc-duty-history' },
              h('summary', null, t('之前的提交（{count}）', { count: thread.length - 1 })),
              ...thread.slice(0, -1).reverse().map(task => h('section', { key: task.id }, submission(task, false)))))),
          room.archivedWork?.length > 0 && h('details', { className: 'dshc-duty-history' },
            h('summary', null, t('历史分工（{count}）· 只读', { count: room.archivedWork.length })),
            ...room.archivedWork.slice().reverse().map(task => h('article', { key: task.id }, submission(task, true, null, true)))),
          error && h('p', { role: 'alert', className: 'dshc-group-error' }, error)))
    }

    // Keep native chat and the draft mounted during review. Hosts without the shell slot
    // still have the full details page as a fallback.
    const roomDrawers = new Map()
    const questionLists = new Map()
    let pendingAttention

    function focusAttentionCard(card) {
      card?.focus({ preventScroll: true })
      card?.scrollIntoView({ block: 'nearest' })
    }

    // The host opens a session before React mounts its drawer and question
    // slot. Consume one navigation intent only when its exact destination is
    // available. A later session change must never steal focus back.
    function focusRoomAttention(room) {
      if (!room.attentionId) return
      pendingAttention = { sessionId: room.id, sourceEpoch: room.projectEpoch, attentionId: room.attentionId,
        kind: room.attention, expires: Date.now() + 8000 }
      revealAttention(room.id)
    }

    function revealAttention(sessionId) {
      const jump = pendingAttention
      if (!jump || jump.sessionId !== sessionId) return
      const room = readNavigation().rooms.find(item => item.id === sessionId)
      if (Date.now() > jump.expires || !room || room.projectEpoch !== jump.sourceEpoch ||
          room.attentionId !== jump.attentionId || room.attention !== jump.kind) {
        pendingAttention = undefined
        return
      }
      if (jump.kind === 'question') {
        const card = Array.from(questionLists.get(sessionId)?.children || []).find(item => item.dataset.questionId === jump.attentionId)
        if (!card) return
        focusAttentionCard(card)
      } else {
        const show = roomDrawers.get(sessionId)
        if (!show) return
        show({ panel: jump.kind === 'delivery' ? 'deliveries' : 'settings', sourceEpoch: jump.sourceEpoch, attentionId: jump.attentionId })
      }
      pendingAttention = undefined
    }

    function RoomDrawer({ host, sessionId }) {
      const [request, show] = React.useState(null)
      React.useEffect(() => {
        roomDrawers.set(sessionId, show)
        revealAttention(sessionId)
        return () => {
          roomDrawers.delete(sessionId)
          if (pendingAttention?.sessionId === sessionId) pendingAttention = undefined
        }
      }, [sessionId])
      const { data, busy, notice, run } = useNativeData(sessionId, Boolean(request))
      if (!request) return null
      const close = () => show(null)
      return h(Dialog, { side: true, title: t('群详情'), close },
        data?.room?.id === sessionId
          ? h(RoomDetails, { key: sessionId + '/' + data.room.projectEpoch + '/' + (request.attentionId || ''), room: data.room, busy, notice, run, host,
            attentionId: request.sourceEpoch === data.room.projectEpoch ? request.attentionId : undefined,
            initialPanel: request.panel, draftSource: request.sourceEpoch === data.room.projectEpoch ? request.draftSource : undefined })
          : h('p', { role: 'status' }, notice || t('正在载入…')))
    }

    let roomDetailRequest

    function openRoomDetails(host, sessionId, panel = 'members', draftSource, sourceEpoch) {
      const show = roomDrawers.get(sessionId)
      if (show) return show({ panel, draftSource, sourceEpoch })
      roomDetailRequest = { sessionId, panel, draftSource, sourceEpoch }
      host.get('layout').selectPanel(DETAILS_PANEL_ID)
    }

    function RoomPage({ host }) {
      const { sessionId, panel, draftSource, sourceEpoch } = roomDetailRequest || {}
      const { data, busy, notice, run } = useNativeData(sessionId, Boolean(sessionId))
      const [error, setError] = React.useState('')
      const close = () => sessionId
        ? openNativeRoom(host, sessionId).catch(failure => setError(failure.message))
        : host.get('layout').selectPanel(null)
      return h('section', { className: 'dshc-room-page', 'aria-label': t('群详情') },
        h('header', { className: 'dshc-room-page-head' },
          h('button', { type: 'button', className: 'dshc-text-btn', onClick: close }, t('对话')),
          h('span', null, t('群详情'),
            h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('关闭群详情'), onClick: close }, '×'))),
        error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
        data?.room && (!sessionId || data.room.id === sessionId)
          ? h(RoomDetails, { key: sessionId + '/' + panel + '/' + data.room.projectEpoch, room: data.room, busy, notice, run, host,
            initialPanel: panel, draftSource: sourceEpoch === data.room.projectEpoch ? draftSource : undefined })
          : h('p', { role: 'status' }, t('正在加载群详情…')))
    }

    function EditBotProfile({ host, bot, close }) {
      const { data, busy, notice, run } = useNativeData()
      return h(Dialog, { title: t('direct.edit'), close },
        data
          ? h('fieldset', { disabled: busy },
            h(BotForm, { bot: data.bots.find(item => item.id === bot.id) || bot, bots: data.bots,
              connections: data.connections, cliAgents: data.cliAgents, run, close,
              openCli: () => { close(); openDirectory(host, 'cli') } }))
          : !notice && h('p', { role: 'status' }, t('direct.loading')),
        notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))
    }

    function BotProfileButton({ host, bot, className, children, ...attrs }) {
      const [editing, setEditing] = React.useState(false)
      return h(React.Fragment, null,
        h('button', { ...attrs, type: 'button', className, 'aria-label': t('direct.edit'), 'aria-haspopup': 'dialog',
          onClick: () => setEditing(true) }, children || t('direct.edit')),
        editing && h(EditBotProfile, { host, bot, close: () => setEditing(false) }))
    }

    function RoomHeader({ host, sessionId, showTitle }) {
      const { rooms, directs, hiddenWorkspaceIds } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const { data } = useNativeData(sessionId, rooms.some(item => item.id === sessionId))
      const room = data?.room
      const direct = directs.find(item => item.id === sessionId)
      if (direct) return h(BotProfileButton, { host, bot: direct.bot, className: 'dshc-room-header-button' },
        h(BotAvatar, { bot: direct.bot, size: 22 }), h('span', { className: 'dshc-room-short-title' }, botLabel(direct.bot)),
        h('span', { className: 'dshc-tag' }, direct.bot.kind === 'cli' ? 'CLI Bot' : 'Bot'))
      if (!room || room.id !== sessionId) return null
      const project = projectName(projectSpaces(host, hiddenWorkspaceIds), room.workspaceId, room.workerCwd)
      const projectInfo = [t('当前项目') + ' · ' + project, room.workerCwd,
        room.projectChangedAt && t('Bot 不再自动引用旧对话。旧记录可回看，旧任务无法重试。')].filter(Boolean).join('\n')
      const running = room.members.filter(bot => bot.working).length
      const label = running ? running + t(' 位 Bot 正在回复') : t('{count} 位成员', { count: room.members.length })
      const tasks = workThreads(room.work).map(thread => thread.at(-1))
      const activeCount = tasks.filter(activeWork).length
      const completed = tasks.filter(task => task.status === 'done' && (reviewModeOf(task) === 'summary' || task.reviewStatus === 'approved')).length
      return h('div', { className: 'dshc-room-header-actions' },
        h('button', { type: 'button', className: 'dshc-room-header-button', title: room.title + ' · ' + label,
          'aria-label': t('群详情') + ' · ' + label,
          onClick: () => openRoomDetails(host, sessionId) },
          h(AvatarStack, { members: room.members, leadId: room.leadId, size: 21 }),
          showTitle && h('span', { className: 'dshc-room-short-title' }, room.title),
          h('span', { className: 'dshc-member-count' }, label)),
        h('button', { type: 'button', className: 'dshc-room-header-button dshc-project-trigger',
          title: projectInfo, 'aria-label': projectInfo, onClick: () => openRoomDetails(host, sessionId, 'settings') },
          h(DockIcon, { name: 'folder', size: 15 }), h('span', { className: 'dshc-room-short-title' }, project)),
        h('button', { type: 'button', className: 'dshc-room-header-button dshc-duty-trigger', 'aria-label': t('分工'), 'data-active': activeCount > 0,
          title: activeCount ? t('值班板，') + activeCount + t(' 项分工进行中') : t('展开分工'),
          onClick: () => openRoomDetails(host, sessionId, 'work') },
          h(DockIcon, { name: 'tasks', size: 16 }), h('span', null, t('分工')),
          tasks.length > 0 && h('b', null, completed + '/' + tasks.length)),
        room.failed && h('button', { type: 'button', className: 'dshc-room-header-button dshc-attention',
          'data-reason': 'delivery', onClick: () => openRoomDetails(host, sessionId, 'deliveries') }, t('待重试')),
        h('button', { type: 'button', className: 'dshc-room-header-button dshc-room-extra',
          onClick: () => openRoomDetails(host, sessionId, 'review') }, t('批点')),
        room.suggestions?.length > 0 && h('button', { type: 'button', className: 'dshc-room-header-button dshc-room-extra',
          onClick: () => openRoomDetails(host, sessionId, 'settings') }, t('待确认偏好')))
    }

    function DirectGuide({ host, sessionId, bot }) {
      const [error, setError] = React.useState('')
      const cli = bot.kind === 'cli'
      const useExample = () => {
        try {
          appendRoomDraft(host, sessionId, t(cli ? 'direct.cliExample' : 'direct.example'))
          setError('')
        } catch { setError(t('guide.draftError')) }
      }
      return h('section', { className: 'dshc-group-guide dshc-direct-guide', 'data-dshc-conversation-guide': true,
        'data-dshc-direct-guide': true, 'aria-label': t('direct.title') },
        h('div', { className: 'dshc-guide-cover' },
          h(BotAvatar, { bot, size: 62 }),
          h('div', { className: 'dshc-direct-identity' },
            h('p', { className: 'dshc-guide-eyebrow' }, t('direct.title')),
            h('h2', null, bot.nickname || botLabel(bot)),
            h('p', { className: 'dshc-direct-copy' }, [bot.modelName || bot.model, bot.role].filter(Boolean).join(' · ')))),
        h('p', { className: 'dshc-direct-intro' }, t(cli ? 'direct.cliIntro' : 'direct.intro')),
        h('div', { className: 'dshc-guide-footer' },
          h(BotProfileButton, { host, bot, className: 'dshc-guide-action' }),
          h('button', { type: 'button', className: 'dshc-guide-action', onClick: useExample }, t('guide.try'))),
        error && h('p', { className: 'dshc-guide-error', role: 'status' }, error))
    }

    function GroupHero({ host, sessionId }) {
      const { rooms, directs } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const [error, setError] = React.useState('')
      const direct = directs.find(item => item.id === sessionId)
      if (direct) return h(DirectGuide, { key: sessionId, host, sessionId, bot: direct.bot })
      const room = rooms.find(item => item.id === sessionId)
      if (!room) return h(RoomHeader, { host, sessionId, showTitle: true })
      const lead = room.members.find(bot => bot.id === room.leadId)
      const hasTeam = room.members.length > 1
      const rules = [
        ['↳', 'guide.ask', 'guide.askHelp'],
        ['@', 'guide.mention', 'guide.mentionHelp'],
        ['⇄', 'guide.delegate', hasTeam ? 'guide.delegateHelp' : 'guide.delegateSingle'],
      ]
      const useExample = () => {
        try {
          appendRoomDraft(host, sessionId, t(hasTeam ? 'guide.draft' : 'guide.singleDraft'))
          setError('')
        } catch { setError(t('guide.draftError')) }
      }
      return h('section', { className: 'dshc-group-guide', 'data-dshc-group-guide': true, 'data-dshc-conversation-guide': true, 'aria-label': t('guide.title') },
        h('div', { className: 'dshc-guide-cover' },
          h('div', null, h('p', { className: 'dshc-guide-eyebrow' }, t('guide.title')),
            h('h2', null, room.title),
            h('button', { type: 'button', className: 'dshc-guide-roster', 'aria-label': t('guide.details'),
              onClick: () => openRoomDetails(host, sessionId) },
              h(AvatarStack, { members: room.members.slice(0, 4), leadId: room.leadId, size: 18 }),
              lead && h('strong', null, t('guide.lead', { name: lead.nickname || botLabel(lead) })),
              h('small', null, t('guide.members', { n: room.members.length })),
              h('span', { 'aria-hidden': 'true' }, '›'))),
          h('div', { className: 'dshc-guide-figure', 'aria-hidden': 'true' }, h(CommanderMascot, { size: 104 }))),
        h('ul', { className: 'dshc-guide-routes' }, ...rules.map(([icon, title, help]) =>
          h('li', { key: title },
            h('div', { className: 'dshc-guide-route-head' }, h('span', { className: 'dshc-guide-icon', 'aria-hidden': 'true' }, icon), t(title)),
            h('p', null, t(help))))),
        h('div', { className: 'dshc-guide-footer' }, h('small', null, t('guide.privacy')),
          h('button', { type: 'button', className: 'dshc-guide-action', onClick: useExample }, t('guide.try'))),
        error && h('p', { className: 'dshc-guide-error', role: 'status' }, error))
    }

    function MentionChip({ node }) {
      return h('span', { className: 'dshc-chat-mention' }, '@' + node.data.label)
    }

    const mentionRule = {
      id: 'conductor-mention', order: 5,
      match(text, from) {
        const pattern = /@([^@\n〔〕]{1,160})〔(?:[\da-f]{8}|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})〕/gi
        pattern.lastIndex = from
        const hit = pattern.exec(text)
        return hit ? { id: 'conductor-mention', start: hit.index, end: pattern.lastIndex, data: { label: hit[1] } } : undefined
      },
    }

    function useActiveSession(host) {
      const list = host.get?.('sessions')?.list
      return React.useSyncExternalStore(
        callback => list?.subscribe(callback) || (() => {}),
        () => {
          const snapshot = list?.getSnapshot()
          return Object.values(snapshot?.byId || {}).find(session => session?.retainedBy?.mainView > 0)?.id
            ?? snapshot?.current
        },
      )
    }

    function useCommanderView(host) {
      const { rooms, directs } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const sessionId = useActiveSession(host)
      const layout = host.get?.('layout')?.panelInfo
      const panel = React.useSyncExternalStore(
        callback => layout?.subscribe(callback) || (() => {}),
        () => layout?.getSnapshot()?.activePanelId || null,
      )
      const room = rooms.find(item => item.id === sessionId)
      const direct = directs.find(item => item.id === sessionId)
      const visible = [PANEL_ID, GROUP_PANEL_ID, FLEET_PANEL_ID, DETAILS_PANEL_ID].includes(panel)
        || (!panel && Boolean(room || direct))
      return { sessionId, panel, room, direct, visible }
    }

    function CommanderSidebarIcon({ host, active }) {
      const { visible } = useCommanderView(host)
      const anchor = React.useRef(null)
      React.useLayoutEffect(() => {
        const button = anchor.current?.closest('button')
        if (!button) return
        if (visible || active) button.setAttribute('aria-current', 'page')
        else button.removeAttribute('aria-current')
        if (visible && !active) return () => button.removeAttribute('aria-current')
      }, [visible, active])
      return h('span', { ref: anchor, style: { display: 'contents' },
        'data-dshc-current-launcher': visible && !active || undefined }, h(PanelIcon))
    }

    function projectSpaces(host, hiddenWorkspaceIds = []) {
      return (host?.get?.('workspaces')?.list?.getSnapshot()?.items || [])
        .filter(workspace => !hiddenWorkspaceIds.includes(workspace.workspaceId))
    }

    let directoryView = 'bots'
    const directoryListeners = new Set()
    const subscribeDirectory = callback => {
      directoryListeners.add(callback)
      return () => directoryListeners.delete(callback)
    }
    const setDirectoryView = view => {
      directoryView = view
      for (const notify of directoryListeners) notify()
    }
    function openDirectory(host, view) {
      setDirectoryView(view)
      host.get('layout').selectPanel(GROUP_PANEL_ID)
    }

    async function openBotChat(host, id, signal = host.get?.('layout')?.beginNavigation?.()) {
      const { sessionId } = await nativePost('direct', { id }, signal)
      if (signal?.aborted) return false
      await Promise.all([...roomChanges].map(refresh => refresh()))
      return openNativeRoom(host, sessionId, signal)
    }

    // Examples stay entirely in this component. They never create a session,
    // invoke a Bot, populate a real draft or trigger the GitHub invitation.
    const guideKey = 'dsh-agent-conductor.guide.v1'
    const createRoomListeners = new Set()
    function rememberGuide() {
      try { window.localStorage.setItem(guideKey, 'seen') } catch { /* storage may be disabled */ }
    }
    function CommanderGuide({ close, create }) {
      const [step, setStep] = React.useState(0)
      const labels = ['预览任务', '成员回复', '主管汇总']
      const reply = (name, badge, bot, body) => h('article', null,
        h(BotAvatar, { bot, size: 32 }),
        h('div', null, h('strong', null, t(name)), h('span', { className: 'dshc-tag' }, t(badge)), h('p', null, t(body))))
      const task = t('检查发布说明里的平台支持情况，给我一句能直接用的文案。')
      const start = () => { rememberGuide(); create() }
      const leave = () => { rememberGuide(); close() }
      const next = () => {
        if (step === 2) rememberGuide()
        setStep(step + 1)
      }
      return h('section', { className: 'dshc-walkthrough', 'aria-label': t('快速上手') },
        h('ol', null, ...labels.map((label, index) => h('li', { key: label, 'data-reached': index <= step || undefined,
          'aria-current': index === step ? 'step' : undefined }, (index < step ? '✓' : index + 1) + ' ' + t(label)))),
        h('div', { 'aria-live': 'polite', 'aria-atomic': true },
          step === 0 || step === 3
            ? h('header', null, h(CommanderMascot, { size: 68 }), h('div', null,
              h('h3', null, t(step === 0 ? '把第一件事交给小队' : '练习完成')),
              h('p', null, t(step === 0 ? '说出目标，主管可以分派任务。只想问某位成员时，输入 @ 点名。' : '下次在中栏打开「快速上手」，就能再试一次。'))))
            : h('h3', null, t(labels[step]))),
        step === 0 && h('div', { className: 'dshc-example' }, h('strong', null, t('发布练习群')), h('p', null, task)),
        step === 1 && h(React.Fragment, null,
          reply('小 A', '主管', { portrait: 'deepseek' }, '@Pro 鱼 核对发布说明，@验收鱼 查看测试报告。我来汇总。'),
          reply('Pro 鱼', '模型 Bot', { portrait: 'claude' }, '原稿写了「全平台支持」，没有列出具体平台。'),
          reply('验收鱼', 'CLI Bot', { kind: 'cli', agentId: 'opencode' }, '报告里只有 macOS 和 Windows 的通过记录。')),
        step === 2 && reply('小 A', '主管', { portrait: 'deepseek' }, '建议改为「本次更新已在 macOS 和 Windows 上通过测试」。'),
        step < 3 && h('small', null, t('本地示例，不调用模型或 CLI，不读取项目文件。')),
        h('footer', null,
          h('button', { type: 'button', className: 'dshc-text-btn', onClick: leave }, t(['跳过引导', '退出练习', '退出练习', '关闭'][step])),
          step === 0 && h('button', { type: 'button', className: 'dshc-btn', onClick: start }, t('直接建群')),
          h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: step === 3 ? start : next },
            t(['试试示例任务', '查看主管汇总', '确认示例结果', '创建群聊'][step]))))
    }

    function EmptyGroups() {
      const [showGuide, setShowGuide] = React.useState(() => {
        if (readNavigation().directs?.length) return false
        try { return window.localStorage.getItem(guideKey) !== 'seen' } catch { return true }
      })
      const create = () => {
        setShowGuide(false)
        for (const open of createRoomListeners) open()
      }
      return h('div', { className: 'dshc-first-use' },
        showGuide ? h(CommanderGuide, { close: () => setShowGuide(false), create })
          : h('section', { className: 'dshc-directory-empty' },
            h('strong', null, t('还没有群聊')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: create }, t('创建群聊')),
            h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => setShowGuide(true) }, t('重看引导'))))
    }

    function EnterConductor({ host }) {
      const [status, setStatus] = React.useState('loading')
      const [error, setError] = React.useState('')
      const [attempt, setAttempt] = React.useState(0)
      const sessionId = useActiveSession(host)
      React.useEffect(() => {
        const lifetime = new AbortController()
        const navigation = host.get?.('layout')?.beginNavigation?.()
        const signal = navigation ? AbortSignal.any([lifetime.signal, navigation]) : lifetime.signal
        const enter = async () => {
          const { rooms } = await refreshNavigation(signal)
          if (signal.aborted) return
          const room = rooms.find(item => item.id === sessionId) || rooms[0]
          if (room) await openNativeRoom(host, room.id, signal)
          else setStatus('empty')
        }
        enter().catch(failure => {
          if (!signal.aborted) { setStatus('failed'); setError(failure.message) }
        })
        return () => lifetime.abort()
      }, [host, attempt, sessionId])
      return h('section', { className: 'dshc-room-page', 'aria-label': t('群聊') },
        status === 'loading' ? h('p', { role: 'status' }, t('正在打开群聊…'))
          : status === 'empty' ? h(EmptyGroups)
            : h('div', { className: 'dshc-directory-empty' }, h('p', { role: 'alert' }, error),
              h('button', { className: 'dshc-btn', type: 'button', onClick: () => {
                setStatus('loading')
                setAttempt(value => value + 1)
              } }, t('btn.refresh'))))
    }

    const dockPaths = {
      folder: 'M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
      plus: 'M5 12h14M12 5v14',
      fold: 'M3 4h18v16H3zM9 4v16',
      help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.83c-1 .5-1 1-1 2M12 17h.01',
      search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
      terminal: 'M3 4h18v16H3zM7 9l3 3-3 3M13 15h4',
      tasks: 'M3 6l2 2 4-5M3 16l2 2 4-5M12 6h9M12 16h9',
      chat: 'M3 21V5h18v13H7zM7 9h10M7 13h6',
      edit: 'M4 16 17 3l4 4L8 20l-5 1Z M14 6l4 4',
      down: 'M6 9l6 6 6-6',
    }
    function DockIcon({ name, size = 17 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none', 'aria-hidden': true }, h('path', { d: dockPaths[name] }))
    }

    const DOCK = { rail: 44, min: 200, max: 420, initial: 274, chat: 405 }
    const dockKey = 'dsh-agent-conductor.dock.v1'
    function readDockPreference() {
      let value
      try { value = JSON.parse(window.localStorage.getItem(dockKey)) } catch {}
      const width = Number.isInteger(value?.width) && value.width >= DOCK.min && value.width <= DOCK.max
        ? value.width : DOCK.initial
      return { width, folded: value?.folded === true }
    }

    // Window constraints are transient. Only a deliberate resize changes the preferred width.
    function dockLayout(available, preference, peek) {
      const narrow = available < DOCK.min + DOCK.chat
      const limit = Math.max(DOCK.min, Math.min(DOCK.max, Math.floor(available - (narrow ? 24 : DOCK.chat))))
      const folded = narrow ? !peek : preference.folded
      const width = folded ? DOCK.rail : Math.min(preference.width, limit)
      return { narrow, folded, limit, width, reserved: narrow ? DOCK.rail : width }
    }

    function draggedDock(start, delta, limit) {
      const next = Math.round(start.width + delta)
      if (next < (start.folded ? 72 : 132)) return { width: start.preference.width, folded: true }
      return { width: Math.min(limit, Math.max(DOCK.min, next)), folded: false }
    }

    function ConductorShell({ host }) {
      const { sessionId, panel, room, visible } = useCommanderView(host)
      const seat = React.useRef(null)
      const drag = React.useRef(null)
      const mainColumn = React.useRef(null)
      // Keep search text out of local storage. Only the dock geometry survives a restart.
      const browse = React.useRef({ scroll: {} })
      const [preference, setPreference] = React.useState(readDockPreference)
      const [available, setAvailable] = React.useState(Infinity)
      const [peek, setPeek] = React.useState(false)
      const { narrow, folded, limit, width, reserved } = dockLayout(available, preference, peek)
      const floating = narrow && !folded

      React.useLayoutEffect(() => {
        mainColumn.current?.style?.setProperty?.('--dshc-conductor-width', reserved + 'px')
      }, [reserved])
      React.useLayoutEffect(() => {
        if (!visible) return
        const element = seat.current
        const overlay = element?.closest('[data-shell-overlay]')
        const frame = overlay?.parentElement
        // DSH mounts the main column immediately before its right sidebar.
        const main = frame?.querySelector(':scope > [data-rightbar-col]')?.previousElementSibling
        if (!main || !overlay) return
        mainColumn.current = main
        const measure = () => {
          const box = main.getBoundingClientRect()
          const boundary = overlay.getBoundingClientRect()
          element.style.insetInlineStart = (getComputedStyle(frame).direction === 'rtl' ? boundary.right - box.right : box.left - boundary.left) + 'px'
          setAvailable(box.width)
        }
        main.setAttribute('data-dshc-main-with-dock', '')
        main.style.setProperty('--dshc-conductor-width', reserved + 'px')
        element.style.width = width + 'px'
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(main, { box: 'border-box' })
        observer.observe(frame)
        return () => {
          observer.disconnect()
          mainColumn.current = null
          main.removeAttribute('data-dshc-main-with-dock')
          main.style.removeProperty('--dshc-conductor-width')
          if (drag.current) setPreference(drag.current.preference)
          drag.current = null
        }
      }, [visible])
      React.useEffect(() => { setPeek(false) }, [visible, narrow, sessionId, panel])
      React.useEffect(() => {
        if (!floating) return
        const dismiss = event => {
          if (seat.current?.querySelector('dialog[open]')) return
          if (event.type === 'keydown' ? event.key === 'Escape' && !event.defaultPrevented
            : !seat.current?.contains(event.target)) setPeek(false)
        }
        document.addEventListener('pointerdown', dismiss)
        document.addEventListener('keydown', dismiss)
        return () => {
          document.removeEventListener('pointerdown', dismiss)
          document.removeEventListener('keydown', dismiss)
        }
      }, [floating])

      const resize = (next, commit = true) => {
        if (narrow) setPeek(!next.folded)
        const value = narrow ? { ...next, folded: preference.folded } : next
        setPreference(value)
        if (commit) {
          try { window.localStorage.setItem(dockKey, JSON.stringify(value)) } catch {}
        }
      }
      const toggle = () => resize({ ...preference, folded: !folded })
      const reset = () => resize({ width: DOCK.initial, folded: false })
      const direction = () => getComputedStyle(seat.current).direction === 'rtl' ? -1 : 1
      const down = event => {
        if (event.button !== 0 || !event.isPrimary || drag.current) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, x: event.clientX, direction: direction(), preference, width, folded }
      }
      const move = event => {
        const start = drag.current
        if (start?.id !== event.pointerId) return
        const delta = (event.clientX - start.x) * start.direction
        if (!start.changed && Math.abs(delta) < 3) return
        start.changed = true
        resize(draggedDock(start, delta, limit), false)
      }
      const end = event => {
        const start = drag.current
        if (start?.id !== event.pointerId) return
        drag.current = null
        if (!start.changed) return
        if (event.type === 'pointerup') resize(draggedDock(start, (event.clientX - start.x) * start.direction, limit))
        else { setPreference(start.preference); setPeek(!start.folded && narrow) }
      }
      const onKey = event => {
        if (drag.current || event.altKey || event.metaKey || event.ctrlKey) return
        const step = event.shiftKey ? 32 : 8
        if (event.key === 'Home') reset()
        else if (event.key === 'End') resize({ width: limit, folded: false })
        else if (event.key === 'Enter') toggle()
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          const delta = (event.key === 'ArrowLeft' ? -step : step) * direction()
          if (folded || (width === DOCK.min && delta < 0)) {
            if (folded === (delta > 0)) toggle()
          } else resize({ width: Math.min(limit, Math.max(DOCK.min, width + delta)), folded: false })
        } else return
        event.preventDefault()
        event.stopPropagation()
      }
      return visible && h('div', { ref: seat, className: 'dshc-dock-seat', style: { width }, 'data-floating': floating || undefined },
        room && !panel && h(RoomDrawer, { key: room.id, host, sessionId: room.id }),
        h(ConductorDock, { host, sessionId, activePanel: panel, folded, toggle, browse: browse.current, onNavigate: () => setPeek(false) }),
        h('div', { className: 'dshc-splitter', role: 'separator', tabIndex: 0, 'aria-orientation': 'vertical',
          'aria-label': t('调整指挥官宽度'), 'aria-valuemin': DOCK.rail, 'aria-valuemax': limit, 'aria-valuenow': width,
          'aria-valuetext': folded ? t('已折叠') : width + ' px', title: t('拖动调整宽度，双击恢复默认宽度'),
          onPointerDown: down, onPointerMove: move, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
          onDoubleClick: reset, onKeyDown: onKey }))
    }


    const DOCK_TABS = [['rooms', '群聊'], ['bots', 'nav.bots'], ['fleet', '舰队']]
    const fleetJumps = new Set()

    const attentionLabels = { question: '待确认', delivery: '待重试', preference: '待确认偏好建议' }

    function dockTimestamp(value, now) {
      if (!Number.isFinite(value) || value <= 0) return ''
      const date = new Date(value)
      if (!Number.isFinite(date.getTime())) return ''
      if (now - value < 60000) return t('time.justNow')
      if (date.toDateString() === new Date(now).toDateString()) return formatClock(value).slice(0, 5)
      return (date.getFullYear() === new Date(now).getFullYear() ? '' : date.getFullYear() + '/') +
        (date.getMonth() + 1) + '/' + date.getDate()
    }

    function ConductorDock({ host, sessionId, activePanel, folded, toggle, onNavigate, browse = {} }) {
      const { data, notice, busy, run } = useNativeData()
      const { hiddenWorkspaceIds, rooms, directs } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const view = React.useSyncExternalStore(subscribeDirectory, () => directoryView)
      const directBot = directs.find(item => item.id === sessionId)?.bot.id
      const roomId = activePanel === DETAILS_PANEL_ID ? roomDetailRequest?.sessionId : sessionId
      const initialTab = activePanel === FLEET_PANEL_ID ? 'fleet'
        : directBot || (activePanel === GROUP_PANEL_ID && view !== 'legacy') ? 'bots' : 'rooms'
      const [tab, setTab] = React.useState(initialTab)
      const [queries, setQueries] = React.useState(browse.queries || { rooms: '', bots: '', fleet: '' })
      const [cursor, setCursor] = React.useState(-1)
      const [pendingOnly, setPendingOnly] = React.useState(browse.pendingOnly || false)
      const [dialog, setDialog] = React.useState(null)
      const [opening, setOpening] = React.useState(false)
      const [error, setError] = React.useState('')
      const dock = React.useRef(null)
      const tabs = React.useRef(null)
      const list = React.useRef(null)
      const scroll = React.useRef(browse.scroll || {})
      React.useEffect(() => {
        browse.queries = queries
        browse.pendingOnly = pendingOnly
      }, [browse, queries, pendingOnly])
      const [now, setNow] = React.useState(Date.now())
      React.useEffect(() => {
        const tick = setInterval(() => setNow(Date.now()), 30000)
        return () => clearInterval(tick)
      }, [])
      React.useEffect(() => {
        const open = () => setDialog({ kind: 'room' })
        createRoomListeners.add(open)
        return () => { createRoomListeners.delete(open) }
      }, [])
      const dockId = React.useId()
      const tabId = id => dockId + '-' + id + '-tab'
      const panelId = id => dockId + '-' + id + '-panel'
      const query = queries[tab]
      const needle = query.trim().toLowerCase()
      const matches = (...values) => !needle || values.some(value => value?.toLowerCase().includes(needle))
      const bots = data?.bots || []
      const connections = data?.connections || []
      const agents = data?.cliAgents || []
      const pending = rooms.filter(room => room.attention)
      const roomRows = (pendingOnly ? pending : rooms)
        .filter(room => matches(room.title, ...room.members.map(botLabel)))
        .map(value => ({ type: 'room', value }))
      const botRows = tab === 'rooms' && pendingOnly ? [] : bots
        .filter(bot => matches(botLabel(bot), bot.role, bot.model, bot.provider, bot.kind))
        .map(value => ({ type: 'bot', value }))
      const fleet = agents.map(value => ({ type: 'cli', value, links: connections.filter(c => c.agentId === value.id) }))
        .sort((a, b) => Number(!!b.links.length) - Number(!!a.links.length))
      const rows = tab === 'rooms' ? [...roomRows, ...botRows] : tab === 'bots' ? botRows
        : fleet.filter(row => matches(row.value.name, ...row.links.map(link => link.name)))
      const scrollKey = tab === 'rooms' && pendingOnly ? 'pending' : tab
      React.useLayoutEffect(() => {
        if (!folded && list.current) list.current.scrollTop = scroll.current[scrollKey] || 0
      }, [folded, scrollKey, query, Boolean(data)])
      const changeQuery = value => {
        scroll.current[scrollKey] = 0
        setQueries(previous => ({ ...previous, [tab]: value }))
        setCursor(-1)
      }
      const changeTab = id => {
        setCursor(-1)
        setError('')
        setTab(id)
        if (id === 'rooms' && activePanel === FLEET_PANEL_ID) host.get('layout').selectPanel(PANEL_ID)
      }
      React.useEffect(() => {
        // Opening a DM from the group list keeps its group context in sight.
        if (!directBot || activePanel || tab !== 'rooms' || pendingOnly) changeTab(initialTab)
        setDialog(null)
      }, [sessionId, activePanel, initialTab])
      const onTabKey = event => {
        const index = DOCK_TABS.findIndex(([id]) => id === tab)
        const count = DOCK_TABS.length
        const next = { Home: 0, End: count - 1, ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count }[event.key]
        if (typeof next !== 'number') return
        event.preventDefault()
        changeTab(DOCK_TABS[next][0])
        tabs.current?.children[next]?.focus()
      }
      const dismiss = () => { setDialog(null); setError('') }
      const showCli = agentId => setDialog({ kind: 'cli', agentId })
      const editBot = bot => setDialog({ kind: 'bot', bot })
      const activate = async (row, jump = false) => {
        if (opening || !row) return
        if (row.type === 'cli') {
          if (activePanel === FLEET_PANEL_ID) for (const jump of fleetJumps) jump(row.value.id)
          showCli(row.value.id)
          return
        }
        setOpening(true)
        setError('')
        const signal = host.get('layout')?.beginNavigation?.()
        try {
          const opened = row.type === 'room' ? await openNativeRoom(host, row.value.id, signal)
            : await openBotChat(host, row.value.id, signal)
          // openSession itself selects the conversation panel and aborts
          // beginNavigation's signal. openNativeRoom checks it before commit.
          if (opened) {
            setCursor(-1)
            onNavigate()
            if (jump && row.type === 'room') focusRoomAttention(row.value)
          }
        } catch (failure) {
          if (!signal?.aborted) {
            if (folded) toggle()
            setError(failure.message)
          }
        } finally { setOpening(false) }
      }
      const onSearchKey = event => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (query) changeQuery('')
          else if (pendingOnly) setPendingOnly(false)
          else event.currentTarget.blur()
        } else if (event.key === 'Enter') {
          event.preventDefault()
          if (rows.length) activate(rows[cursor] || rows[0], tab === 'rooms' && pendingOnly)
          else if (tab === 'rooms' && needle && !pendingOnly && data) setDialog({ kind: 'room', initialTitle: query.trim() })
        } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && rows.length) {
          event.preventDefault()
          const next = cursor < 0 ? (event.key === 'ArrowDown' ? 0 : rows.length - 1)
            : (cursor + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length
          setCursor(next)
          dock.current?.querySelector('[data-dshc-result="' + next + '"]')?.scrollIntoView({ block: 'nearest' })
        }
      }
      const result = (row, index) => {
        const { type, value, links } = row
        const isRoom = type === 'room'
        const isBot = type === 'bot'
        const selected = isRoom ? value.id === roomId : isBot && value.id === directBot
        const label = isRoom ? value.title : isBot ? value.nickname || botLabel(value) : value.name
        const linked = isBot && value.kind === 'cli' && connections.find(item => item.id === value.connectionId)
        const time = isRoom && dockTimestamp(value.updatedAt, now)
        const reason = isRoom && value.attention
        const actionLabel = reason && t({ question: '查看提问', delivery: '查看投递', preference: '查看偏好' }[reason])
        const delivery = value.timedOut ? value.hasPartial ? '{name} 回复超时，已保留部分输出' : '{name} 回复超时' : '发给{name}的消息投递失败'
        const hint = reason && t({ question: '{name} 正等你回答', delivery,
          preference: '{name} 提出了偏好建议' }[reason], { name: value.attentionName || t('群成员') })
        const detail = isRoom ? (pendingOnly && hint) || value.preview || hint || t('{count} 位成员', { count: value.members.length })
          : isBot ? [linked?.name || value.modelName || value.model, value.role].filter(Boolean).join(' · ')
            : !links.length ? t('未配置') : links.length > 1 ? t('共 {count} 个连接', { count: links.length })
              : links[0].timeoutMinutes + t(' 分钟') + ' · ' + t('已绑定 {count} 个 Bot', {
                count: bots.filter(bot => bot.connectionId === links[0].id).length })
        const title = isBot ? t('私聊 ') + botLabel(value) : label
        const button = h('button', { 'data-dshc-result': index, type: 'button', className: 'dshc-directory-row',
          'aria-current': selected ? 'page' : undefined, 'data-highlight': cursor === index || undefined,
          title, disabled: opening, onClick: () => activate(row, pendingOnly && isRoom) },
          isRoom ? h(AvatarStack, { members: value.members, leadId: value.leadId, size: 24 })
            : h(BotAvatar, { bot: isBot ? value : { kind: 'cli', agentId: value.id, modelName: label }, size: 34 }),
          h('span', { className: 'dshc-row-copy' },
            h('span', { className: 'dshc-row-title' }, h('strong', null, label),
              time && !reason && h('time', { dateTime: new Date(value.updatedAt).toISOString() }, time)),
            h('small', { title: detail }, detail)),
          isBot && value.kind === 'cli' && h('span', { className: 'dshc-tag' }, 'CLI'),
          links && (links.length ? h('span', { className: 'dshc-linked' }) : h(DockIcon, { name: 'plus' })))
        return h('div', { key: type + value.id, className: 'dshc-dock-bot-row', 'data-current': selected || undefined },
          button, reason && h('button', { type: 'button', className: 'dshc-attention', 'data-reason': reason,
            disabled: opening, title: hint, 'aria-label': label + ' · ' + actionLabel, 'aria-description': hint,
            onClick: () => activate(row, true) }, t(attentionLabels[reason])),
          tab === 'bots' && h('button', { type: 'button', className: 'dshc-text-btn',
            title: t('编辑 ') + botLabel(value), 'aria-label': t('编辑 ') + botLabel(value),
            onClick: () => editBot(value) }, h(DockIcon, { name: 'edit', size: 15 })))
      }
      const searchLabel = t({ rooms: '搜索群聊或成员', bots: '搜索 Bot', fleet: '搜索 CLI' }[tab])
      const action = (label, icon, show) => h('button', { type: 'button', className: 'dshc-directory-row', onClick: show },
        h(DockIcon, { name: icon }), t(label))
      const shared = { bots, connections, cliAgents: agents, run, close: dismiss }
      const spaces = dialog ? projectSpaces(host, hiddenWorkspaceIds).filter(item => item.workspaceId) : []
      const openWorkspace = async id => {
        if (opening) return
        setOpening(true)
        setError('')
        try {
          // Supplying a visible workspace avoids DSH reusing an empty Bot session.
          await host.uiWorkspace.startSession(id)
          dismiss()
        } catch (failure) { setError(failure.message) } finally { setOpening(false) }
      }
      const title = dialog && t({ new: '新建', workspace: '新建普通会话', guide: '快速上手', room: '创建群聊', cli: 'CLI 连接', bot: dialog.bot ? '编辑 Bot' : '创建 Bot' }[dialog.kind])
      return h(React.Fragment, null,
        folded && h('aside', { className: 'dshc-conductor-dock dshc-folded', 'aria-label': t('指挥官列') },
          h('button', { type: 'button', className: 'dshc-text-btn', title: t('展开指挥官'),
            'aria-label': t('展开指挥官'), onClick: toggle }, h(DockIcon, { name: 'fold' })),
          h('div', { className: 'dshc-rail-items' },
            ...rooms.map(value => h('button', { key: value.id, type: 'button', className: 'dshc-text-btn',
              'aria-label': value.title, title: value.title, 'aria-current': value.id === roomId ? 'page' : undefined,
              'data-pending': value.attention || undefined, disabled: opening, onClick: () => activate({ type: 'room', value }) },
              h(AvatarStack, { members: value.members, leadId: value.leadId, size: 18 }))),
            ...bots.map(value => h('button', { key: 'dm-' + value.id, type: 'button', className: 'dshc-text-btn',
              'aria-label': t('私聊 ') + botLabel(value), title: t('私聊 ') + botLabel(value),
              'aria-current': value.id === directBot ? 'page' : undefined, disabled: opening,
              onClick: () => activate({ type: 'bot', value }) }, h(BotAvatar, { bot: value, size: 27 }))))),
        h('aside', { ref: dock, hidden: folded, className: 'dshc-conductor-dock', 'aria-label': t('指挥官列') },
        h('header', { className: 'dshc-dock-head' },
          h('img', { src: '/conductor/assets/captain.webp', width: 33, height: 33, alt: '' }),
          h('h2', null, t('指挥官')),
          h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('新建群聊或 Bot'),
            title: t('新建群聊或 Bot'), disabled: !data, onClick: () => setDialog({ kind: 'new' }) }, h(DockIcon, { name: 'plus', size: 20 })),
          h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('收起指挥官'),
            title: t('收起指挥官'), onClick: toggle }, h(DockIcon, { name: 'fold' }))),
        h('div', { ref: tabs, className: 'dshc-dock-tabs', role: 'tablist', 'aria-label': t('指挥官视图'), onKeyDown: onTabKey },
          ...DOCK_TABS.map(([id, label]) => h('button', { key: id, id: tabId(id), type: 'button', role: 'tab',
            'aria-controls': panelId(id), 'aria-selected': tab === id, tabIndex: tab === id ? 0 : -1, onClick: () => changeTab(id) }, t(label)))),
        h('label', { className: 'dshc-dock-search' }, h(DockIcon, { name: 'search', size: 16 }),
          h('input', { value: query, type: 'search', placeholder: searchLabel, 'aria-label': searchLabel,
            onChange: event => changeQuery(event.target.value), onKeyDown: onSearchKey })),
        ...DOCK_TABS.map(([id, label]) => h('div', { key: id, id: panelId(id), role: 'tabpanel', 'aria-labelledby': tabId(id),
          className: 'dshc-dock-panel', hidden: tab !== id }, tab === id && h(React.Fragment, null,
          h('div', { className: 'dshc-dock-subhead' }, h('h3', null, tab === 'fleet' ? 'CLI' : t(label)),
            tab === 'rooms' && h('button', { type: 'button', className: 'dshc-text-btn', 'aria-pressed': pendingOnly,
              onClick: () => { setPendingOnly(!pendingOnly); setCursor(-1) } }, t('待处理 {count}', { count: pending.length })),
            tab === 'bots' && h('button', { type: 'button', className: 'dshc-text-btn', disabled: !data,
              onClick: () => editBot() }, t('创建 Bot')),
            tab === 'fleet' && h('button', { type: 'button', className: 'dshc-text-btn',
              onClick: () => host.get('layout').selectPanel(FLEET_PANEL_ID) }, t('派工记录'))),
          h('div', { key: tab, className: 'dshc-dock-results', ref: list, onScroll: event => {
            if (!folded) scroll.current[scrollKey] = event.currentTarget.scrollTop
          } },
            !data && h('p', { role: 'status' }, notice || t('正在载入…')),
            data && !rows.length && h('p', { role: 'status' }, t(tab === 'fleet' ? '没有匹配的 CLI'
              : tab === 'bots' ? '没有匹配的 Bot' : pendingOnly ? '没有待处理的群聊'
                : needle ? '没有匹配的群聊或 Bot。按回车创建同名群聊。' : '创建群聊，或先在 Bot 页添加成员。')),
            data && !rows.length && tab === 'rooms' && !pendingOnly &&
              action('创建群聊', 'plus', () => setDialog({ kind: 'room', initialTitle: query.trim() })),
            data && !rows.length && (needle || (tab === 'rooms' && pendingOnly)) &&
              h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => needle ? changeQuery('') : setPendingOnly(false) },
                t(needle ? '清除搜索' : '显示全部群聊')),
            ...rows.map((row, index) => tab === 'rooms' && index === roomRows.length
              ? h(React.Fragment, { key: 'direct-' + row.value.id }, h('h3', null, t('成员私聊')), result(row, index)) : result(row, index)),
            tab === 'rooms' && !pendingOnly && data?.legacy?.length > 0 && h('button', { type: 'button', className: 'dshc-text-btn dshc-dock-legacy',
              onClick: () => openDirectory(host, 'legacy') }, t('待升级的旧群'), h('small', null, data.legacy.length + t(' 个'))))))),
        error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
        h('footer', { className: 'dshc-dock-footer' },
          h('button', { type: 'button', className: 'dshc-text-btn', disabled: !data, onClick: () => showCli() },
            h(DockIcon, { name: 'terminal' }), t('CLI 连接'),
            h('small', null, t('已配置 {count}/{total}', { count: fleet.filter(row => row.links.length).length, total: agents.length }))),
          h('button', { type: 'button', className: 'dshc-text-btn', disabled: !data, title: t('快速上手'), 'aria-label': t('快速上手'),
            onClick: () => setDialog({ kind: 'guide' }) }, h(DockIcon, { name: 'help' })))),
        dialog && data && h(Dialog, { key: dialog.kind, title, side: dialog.kind === 'cli', close: dismiss },
          dialog.kind === 'guide' && h(CommanderGuide, { close: dismiss, create: () => setDialog({ kind: 'room' }) }),
          dialog.kind === 'new' && h('div', { className: 'dshc-new-actions' },
            action('创建群聊', 'chat', () => setDialog({ kind: 'room' })),
            action('创建 Bot', 'plus', () => editBot()),
            action('CLI 连接', 'terminal', () => showCli()),
            spaces.length > 0 && host.uiWorkspace?.startSession &&
              action('新建普通会话', 'folder', () => setDialog({ kind: 'workspace' }))),
          dialog.kind === 'workspace' && h('div', { className: 'dshc-new-actions' },
            h('small', null, t('选择会话所在的工作区')),
            ...spaces.map(space => h('button', { type: 'button', key: space.workspaceId, className: 'dshc-directory-row',
              disabled: opening, onClick: () => openWorkspace(space.workspaceId) }, h(DockIcon, { name: 'folder' }),
              workspaceLabel(space) || space.workspaceId)),
            error && h('p', { role: 'alert', className: 'dshc-group-error' }, error)),
          dialog.kind === 'cli' ? h(CliConnections, { data, busy, run, notice, focusAgent: dialog.agentId, editBot,
            createBot: initialConnection => setDialog({ kind: 'bot', initialConnection }) })
            : h('fieldset', { disabled: busy },
              dialog.kind === 'room' && h(CreateRoom, { ...shared, spaces,
                initialTitle: dialog.initialTitle, saveBot: run, notice,
                run: async (action, payload) => {
                  const created = await run(action, payload)
                  if (created?.room) {
                    scroll.current.rooms = 0
                    setQueries(previous => ({ ...previous, rooms: '' }))
                    setPendingOnly(false)
                    await activate({ type: 'room', value: created.room })
                  }
                  return created
                } }),
              dialog.kind === 'bot' && h(BotForm, { ...shared, bot: dialog.bot, initialConnection: dialog.initialConnection,
                openCli: () => showCli() }),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))))
    }

    function GroupsHome({ host }) {
      const view = React.useSyncExternalStore(subscribeDirectory, () => directoryView)
      const { room, direct } = useCommanderView(host)
      const back = () => host.get('layout').selectPanel(room || direct ? null : PANEL_ID)
      return h('div', { className: 'dshc-page' }, h('div', { className: 'dshc-inner' },
        h('header', { className: 'dshc-room-page-head' },
          h('button', { type: 'button', className: 'dshc-text-btn', onClick: back }, t('对话')),
          h('span', null, view === 'legacy' ? t('旧群升级') : view === 'cli' ? t('CLI 连接') : t('Bot 列表'),
            h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('关闭当前页'),
              onClick: back }, '×'))),
        h(GroupDirectory, { host, view })))
    }

    let navigation = { rooms: [], directs: [], hiddenSessionIds: [], hiddenWorkspaceIds: [] }
    const navigationListeners = new Set()
    const readNavigation = () => navigation
    const subscribeNavigation = callback => {
      navigationListeners.add(callback)
      return () => navigationListeners.delete(callback)
    }

    async function openNativeRoom(host, roomId, signal) {
      const sessions = host.get?.('sessions')
      if (sessions?.refresh && !sessions.list.getSnapshot().byId?.[roomId]) {
        for (let attempt = 0; attempt < 5 && !signal?.aborted; attempt += 1) {
          await sessions.refresh()
          if (sessions.list.getSnapshot().byId?.[roomId]) break
          if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 150))
        }
        if (!signal?.aborted && !sessions.list.getSnapshot().byId?.[roomId]) throw Error(t('会话无法打开'))
      }
      if (signal?.aborted) return false
      pendingAttention = undefined
      roomDrawers.get(roomId)?.(null)
      host.uiWorkspace.openSession(roomId)
      return true
    }

    let latestNavigationRequest = 0
    let appliedNavigationRequest = 0

    async function refreshNavigation(signal) {
      const revision = ++latestNavigationRequest
      const next = await nativePost('navigation', {}, signal)
      if (!signal?.aborted && revision > appliedNavigationRequest) {
        appliedNavigationRequest = revision
        if (JSON.stringify(next) !== JSON.stringify(navigation)) {
          navigation = next
          for (const listener of navigationListeners) listener()
        }
      }
      return navigation
    }

    const groupMarkdownLabels = () => ({ code: { copyLabel: t('复制'), copiedLabel: t('已复制') }, footnotes: t('脚注') })

    const workLabels = { queued: '待开始', running: '执行中', done: '已交回', failed: '未完成', interrupted: '上次中断' }

    function appendRoomDraft(host, sessionId, prompt) {
      const binding = host.get?.('sessions')?.binding?.(sessionId)
      const input = host.get?.('conversation')?.input
      if (!binding || !input?.requestDraftInitialization) throw Error(t('当前无法打开群聊草稿。'))
      const result = input.requestDraftInitialization(binding, { prompt, whenDraftExists: 'append' })
      if (result === 'blocked') throw Error(t('发送栏暂时无法插入，请打开群聊后重试。'))
    }

    function GroupQuestions({ sessionId }) {
      const { data, busy, notice, run } = useNativeData(sessionId, true, 'questions')
      const list = React.useRef(null)
      React.useEffect(() => {
        if (!list.current) return
        questionLists.set(sessionId, list.current)
        revealAttention(sessionId)
        return () => { questionLists.delete(sessionId) }
      }, [sessionId, data])
      if (!data?.questions.length) return null
      return h('section', { ref: list, className: 'dshc-group-questions dshc-directory', 'aria-label': t('群内待回答的问题') },
        ...data.questions.map(entry => h('article', { className: 'dshc-group-question', key: entry.id, tabIndex: -1, 'data-question-id': entry.id },
          h('strong', null, entry.botName + t(' 有问题需要你确认')),
          h('form', { onSubmit: event => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            const answers = entry.questions.map((question, index) => {
              const custom = form.get('custom-' + index).trim()
              return { id: question.id, custom, selected: custom && !question.multiSelect ? [] : form.getAll('option-' + index) }
            })
            run('answer-question', { roomId: sessionId, questionId: entry.id, answers })
          } }, ...entry.questions.map((question, index) => h('fieldset', { key: index, disabled: busy },
            h('legend', null, question.question),
            question.detail && h('p', null, question.detail),
            ...((question.options || []).map((option, optionIndex) => h('label', { key: optionIndex },
              h('input', { type: question.multiSelect ? 'checkbox' : 'radio', name: 'option-' + index, value: option.label }),
              h('span', null, option.label, option.description && h('small', null, ' · ' + option.description))))),
            h('textarea', { 'aria-label': question.question, name: 'custom-' + index, maxLength: 4000, rows: 2,
              placeholder: question.options?.length ? t('或输入自己的答案') : t('输入你的答案') }))),
          h('button', { type: 'submit', className: 'dshc-btn dshc-btn-primary', disabled: busy }, t('回答 Bot'))))),
        notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))
    }

    function GroupQuestionDock({ sessionId }) {
      const { rooms } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      return rooms.some(room => room.id === sessionId) && h(GroupQuestions, { key: sessionId, sessionId })
    }

    // DSH already draws the @ marker for references. Keep it only in the
    // serialized form, with the stable id used to disambiguate Bot names.
    function botMentionReference(ref, label) {
      return { source: 'conductor-members', ref, label, clipboardText: '@' + ref + ' ' }
    }

    function insertBotMention(host, sessionId, bot) {
      const scope = host.get?.('sessions')?.scope?.(sessionId)
      const editor = scope && host.get?.('conversation')?.input?.for?.(scope)
      const reference = botMentionReference(bot.mention, bot.name || botLabel(bot))
      if (!editor?.addReferences) return appendRoomDraft(host, sessionId, reference.clipboardText)
      if (!editor.addReferences([reference])) throw Error(t('发送栏暂时无法插入，请打开群聊后重试。'))
      editor.focus?.()
    }

    function ReplyAvatar({ bot, room, host, direct, lead }) {
      const anchor = React.useRef(null)
      const card = React.useRef(null)
      const [error, setError] = React.useState('')
      const [opening, setOpening] = React.useState(false)
      if (direct || !bot.id) return h(BotAvatar, { bot, size: 32 })
      const open = () => {
        setError('')
        card.current?.showPopover()
        const box = anchor.current.getBoundingClientRect()
        const panel = card.current
        panel.style.left = Math.max(8, Math.min(box.right + 8, window.innerWidth - panel.offsetWidth - 8)) + 'px'
        panel.style.top = Math.max(8, Math.min(box.top, window.innerHeight - panel.offsetHeight - 8)) + 'px'
      }
      return h(React.Fragment, null,
        h('button', { ref: anchor, type: 'button', className: 'dshc-reply-avatar',
          'aria-label': t('查看 {name} 的名片', { name: botLabel(bot) }), 'aria-haspopup': 'dialog', onClick: open },
          h(BotAvatar, { bot, size: 32 })),
        h('section', { ref: card, className: 'dshc-bot-card', popover: 'auto', role: 'dialog', 'aria-label': botLabel(bot) + t(' 名片') },
          h('header', { className: 'dshc-profile-hero' },
            h(BotAvatar, { bot, size: 40 }),
            h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)), h('small', null, [lead && t('主管'), bot.role].filter(Boolean).join(' · ') || 'Bot'))),
          h('dl', null, h('dt', null, t('模型')), h('dd', null, bot.modelName), h('dt', null, t('会话')), h('dd', null, room.title)),
          error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: opening, onClick: async () => {
              setOpening(true)
              try {
                await openBotChat(host, bot.id)
                card.current?.hidePopover()
              } catch (failure) { setError(failure.message) } finally { setOpening(false) }
            } }, t('单独对话')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => {
              try {
                insertBotMention(host, room.id, bot)
                card.current?.hidePopover()
              } catch (failure) { setError(failure.message) }
            } }, t('提及')),
            h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => {
              card.current?.hidePopover()
              openRoomDetails(host, room.id, 'work')
            } }, t('查看分工')))))
    }

    function RoomReplyCell({ original, host, sessionId, ...props }) {
      const { rooms, directs } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const direct = directs.find(item => item.id === sessionId)
      const room = rooms.find(item => item.id === sessionId)
      if ((!room && !direct) || props.groupPart === 'reasoning') return h(original, props)
      const blocks = props.node?.data?.blocks
      if (!Array.isArray(blocks) || blocks.some(block => !['text', 'reasoning'].includes(block.kind))) return h(original, props)
      const members = room?.members || [direct.bot]
      const lines = blocks.filter(block => block.kind === 'text' && block.text?.trim()).map(block => {
        const marker = /^(?:\[conductor-bot:([a-z0-9_-]+)(?::([a-z0-9_-]+))?\]: #|<!--conductor-bot:([a-z0-9_-]+)-->)\n+/i.exec(block.text)
        // Older replies have no epoch. After a project boundary only replies
        // explicitly marked for the current project may offer actions.
        const archived = Boolean(room && (marker?.[2] ? marker[2] !== room.projectEpoch : room.projectChangedAt))
        const text = marker ? block.text.slice(marker[0].length) : block.text
        const heading = /^\*\*([^\n]+?)\*\*(?:\n\n|$)/.exec(text)
        const label = heading?.[1].replace(/\\([\\*`_<>{}\[\]])/g, '$1')
        const identity = label?.replace(/^分工 · /, '').replace(/ · (?:已交回结果|未完成)$/, '')
        const bot = marker ? members.find(item => item.id === (marker[1] || marker[3]))
          : members.find(item => botLabel(item) === identity)
        return { bot, label, identity, archived, progress: label?.startsWith('分工 · '), text: heading ? text.slice(heading[0].length) : text }
      })
      if (room && lines.length === 1 && !lines[0].bot && !lines[0].label && lines[0].text.startsWith('群聊：')) {
        const reason = lines[0].text.slice(3)
        if (reason === '这条消息属于之前的项目，不能在当前项目重试' || reason === '这条消息的投递记录已过期，请重新发送') {
          return h('p', { role: 'status', className: 'dshc-project-boundary' }, t(reason))
        }
      }
      if (!lines.length || lines.every(line => !line.bot && !line.label)) return h(original, props)
      const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives')
      return h('div', { className: 'dshc-group-replies' }, ...lines.map((line, index) => {
        const isLead = Boolean(room && !line.archived && line.bot?.id === room.leadId)
        const history = line.archived && h('span', { className: 'dshc-tag' }, t('历史记录 · 只读'))
        if (line.progress) return h('div', { key: index, className: 'dshc-group-progress' },
          h('div', null, h('strong', null, t('主管分工')), h('span', null, line.identity)),
          h('p', null, line.text),
          history || h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => openRoomDetails(host, sessionId, 'work') }, t('查看分工')))
        const body = line.text
        const [, kind, reason] = /^(投递失败|未完成)：([\s\S]+)$/.exec(body) || []
        const failure = (room && kind === '投递失败') || imageErrorReason(reason)
        const showDeliveries = kind === '投递失败' && room?.attention === 'delivery' && !line.archived &&
          reason !== '这条消息属于之前的项目，不能在当前项目重试' && reason !== '这条消息的投递记录已过期，请重新发送'
        const avatar = line.bot || { modelName: line.identity || t('群聊会话') }
        return h('article', { key: index, className: 'dshc-group-reply', 'data-bot-message': line.identity || undefined },
          line.archived ? h(BotAvatar, { bot: avatar, size: 32 }) : h(ReplyAvatar, { bot: avatar, host, room, direct, lead: isLead }),
          h('div', { className: 'dshc-group-reply-main' },
            h('div', { className: 'dshc-group-reply-name' }, line.archived && line.identity || (line.bot ? botLabel(line.bot) : line.label || t('群聊会话')),
              h('span', { className: 'dshc-tag' }, line.bot?.kind === 'cli' ? 'CLI Bot' : 'Bot'), isLead && h('span', { className: 'dshc-lead-tag' }, t('主管')),
              history,
              line.label?.endsWith(' · 已交回结果') && h('span', { className: 'dshc-tag' }, t('已交回结果'))),
            body && h('div', { className: 'dshc-group-bubble' }, failure
              ? h('div', { className: 'dshc-delivery-failure' }, h('strong', null, t(kind)), h('p', null, translateDeliveryMessage(reason)),
                showDeliveries && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => openRoomDetails(host, sessionId, 'deliveries') }, t('查看最新一轮投递')))
              : h(React.Fragment, null,
                h(MarkdownText, { text: body, labels: groupMarkdownLabels(), streaming: props.node.data.status === 'running' }),
                room && !line.archived && line.bot && props.node.data.status !== 'running' && body.length <= 24000 && /\n[\t \r]*\n/.test(body)
                  && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => openRoomDetails(host, sessionId, 'review', body, room.projectEpoch) },
                    t('审校此稿'))))))
      }))
    }

    const MENTION_TABS = [['members', '成员'], ['files', '文件'], ['sessions', '对话']]
    const NO_MEMBER_MATCH = 'conductor:no-member-match'
    const BROADCAST_MENTIONS = new Set(['所有人', 'everyone'])

    function MentionPopover({ room, state, headers, onPick, onCrumb, onHover, onDismiss }) {
      const [tab, setTab] = React.useState(state.hit?.quoted ? 'files' : 'members')
      const root = React.useRef(null)
      const groups = state.groups || []
      const rows = groups.filter(group => group.status === 'ready')
        .flatMap(group => group.items.flatMap((item, index) => item.value === NO_MEMBER_MATCH ? [] : [{ item, index, source: group.source }]))
        .filter(row => (row.source === 'conductor-members' ? 'members' : row.item.icon === 'session' ? 'sessions' : 'files') === tab)
      const highlight = rows.findIndex(row => row.source === state.highlight?.source && row.index === state.highlight?.index)
      const selected = Math.max(0, highlight)
      const first = rows[0]
      const pending = groups.some(group => group.status === 'pending' && (tab === 'members') === (group.source === 'conductor-members'))
      const crumbs = tab === 'files' ? headers?.getSnapshot().get('reference') : null
      const focus = index => {
        const row = rows[index]
        if (row) onHover?.(row.source, row.index)
      }
      const badge = value => {
        const bot = room.members.find(member => member.mention === value)
        return bot?.id === room.leadId ? t('主管') : bot?.kind === 'cli' ? 'CLI Bot' : 'Bot'
      }
      const pick = (row, action) => {
        if (row) onPick(row.source, row.index, action)
      }
      const multi = tab === 'members' && rows.length > 0 && !state.hit?.quoted && state.hit?.span && recipientPickers.has(room.id)
      const openMulti = () => {
        recipientPickers.get(room.id)?.(state.hit)
        onDismiss()
      }
      React.useLayoutEffect(() => {
        const element = root.current
        const card = element?.closest('[data-composer-card]')
        if (!card) return
        const reserve = () => card.style.setProperty('--dshc-mention-space', element.offsetHeight + 8 + 'px')
        const observer = new ResizeObserver(reserve)
        reserve()
        observer.observe(element)
        return () => { observer.disconnect(); card.style.removeProperty('--dshc-mention-space') }
      }, [])
      React.useEffect(() => {
        if (highlight < 0 && first) onHover?.(first.source, first.index)
        root.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
      }, [highlight, tab, first?.source, first?.index, onHover])
      React.useEffect(() => {
        if (state.hit?.quoted) setTab('files')
      }, [state.hit?.quoted])
      React.useEffect(() => {
        const card = root.current?.closest('[data-composer-card]')
        if (!card) return
        const press = event => {
          if (event.isComposing || event.keyCode === 229 || !(event.target instanceof Element)
            || !card.contains(event.target) || !event.target.closest('[contenteditable=true],textarea')) return
          const { key } = event
          if ((key === 'ArrowLeft' || key === 'ArrowRight') && event.altKey) {
            const current = MENTION_TABS.findIndex(([id]) => id === tab)
            const next = (current + (key === 'ArrowLeft' ? 2 : 1)) % MENTION_TABS.length
            setTab(MENTION_TABS[next][0])
          } else if (key === 'ArrowDown' || key === 'ArrowUp') {
            if (rows.length) focus((selected + (key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
          } else if (key === 'Enter' && event.altKey && multi) openMulti()
          else if (key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) pick(rows[selected])
          else if (key === 'Tab' && !event.shiftKey && rows[selected]?.item.drill) pick(rows[selected], 'drill')
          else if (key === 'Escape') onDismiss()
          else return
          event.preventDefault()
          event.stopPropagation()
        }
        const outside = event => {
          if (event.target instanceof Node && !card.contains(event.target)) onDismiss()
        }
        document.addEventListener('keydown', press, true)
        document.addEventListener('pointerdown', outside, true)
        return () => {
          document.removeEventListener('keydown', press, true)
          document.removeEventListener('pointerdown', outside, true)
        }
      })
      return h('div', { ref: root, className: 'dshc-mention-menu', 'data-trigger-menu': '', 'aria-label': t('群聊提及') },
        h('div', { className: 'dshc-mention-tabs', role: 'group', 'aria-label': t('提及类型') },
          ...MENTION_TABS.map(([id, label]) => h('button', { key: id, type: 'button', 'aria-pressed': tab === id,
            onMouseDown: event => event.preventDefault(), onClick: () => setTab(id) }, t(label))),
          multi && h('button', { type: 'button', className: 'dshc-recipient-multi', 'aria-haspopup': 'dialog',
            title: t('Alt + Enter 多选'), 'aria-keyshortcuts': 'Alt+Enter',
            onMouseDown: event => event.preventDefault(), onClick: openMulti }, t('多选'))),
        crumbs?.length > 0 && h('nav', { className: 'dshc-mention-tabs', 'aria-label': t('文件路径') }, ...crumbs.map((crumb, index) =>
          h('button', { key: crumb.value, type: 'button', disabled: crumb.current, onMouseDown: event => event.preventDefault(),
            onClick: () => onCrumb?.('reference', index) }, crumb.label))),
        h('div', { className: 'dshc-mention-viewport', role: 'listbox', 'aria-label': t('提及候选') },
          !rows.length && h('p', { role: 'status' }, pending ? t('正在查找…') : t(tab === 'members' ? '没有匹配的群成员' : tab === 'files' ? '没有匹配的文件' : '没有匹配的对话')),
          ...rows.map((row, index) => h('div', { key: row.source + '/' + row.index, role: 'option',
            id: 'dsh-slash-option-' + row.source + '-' + row.index, 'aria-selected': index === selected,
            className: 'dshc-mention-option', onMouseMove: () => focus(index) },
            h('button', { type: 'button', tabIndex: -1, onMouseDown: event => event.preventDefault(), onClick: () => pick(row) },
              typeof row.item.icon === 'function' ? h(row.item.icon) : h('span', { className: 'dshc-mention-icon', 'aria-hidden': true },
                tab === 'members' ? '@' : tab === 'sessions' ? '▤' : row.item.icon === 'folder' ? '▱' : '▧'),
              h('span', { className: 'dshc-row-copy' }, h('strong', null, row.item.name), row.item.description && h('small', null, row.item.description)),
              tab === 'members' && !BROADCAST_MENTIONS.has(row.item.value) && h('span', { className: 'dshc-tag' }, badge(row.item.value))),
            row.item.drill && h('button', { type: 'button', tabIndex: -1, className: 'dshc-text-btn', 'aria-label': t('打开文件夹'),
              onMouseDown: event => event.preventDefault(), onClick: () => pick(row, 'drill') }, '›')))),
        h('footer', null, t('↑↓ 选择 · Enter 插入 · Esc 收起')))
    }

    function GroupInputMenu({ sessionId, original, ...props }) {
      const { rooms } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const state = React.useSyncExternalStore(fn => props.menu.subscribe(fn), () => props.menu.getSnapshot())
      const room = rooms.find(item => item.id === sessionId)
      if (!state.open || state.hit?.trigger !== '@' || !room) return h(original, props)
      return h(MentionPopover, { ...props, state, room })
    }

    function installGroupInputMenu(ctx) {
      if (!ctx.slots.subscribe || !ctx.slots.entries) return
      const name = 'conversation.input.overlay'
      let unregister
      let disposed = false
      const sync = () => {
        if (disposed || unregister) return
        const original = ctx.slots.entries(name).find(entry => entry.options.id === 'slash-menu' && (entry.options.priority ?? 0) === 0)
        if (!original) return
        unregister = ctx.slots.register({ ...original.options, name, priority: -5, locale: original.locale,
          inject: (...args) => ({ ...original.inject?.(...args), sessionId: args[0] }),
        }, props => h(GroupInputMenu, { ...props, original: original.component }))
      }
      const off = ctx.slots.subscribe(name, () => queueMicrotask(sync))
      queueMicrotask(sync)
      return () => { disposed = true; off(); unregister?.() }
    }

    let recipientModule
    const recipientPickers = new Map()

    function updateRecipientDraft(host, room, editor, routing, choice) {
      const sessions = host.get('sessions')
      const input = host.get('conversation').input
      const current = editor.state.getSnapshot()
      if (room.projectEpoch !== choice.epoch) throw Error(t('项目关联已变更，请刷新后重试'))
      if (current.draft !== choice.text || current.draftRev !== choice.rev ||
        input.for(sessions.scope(room.id)) !== editor) throw Error(t('草稿已变化，请重新选择。'))
      if (current.phase && current.phase !== 'plain') throw Error(t('请先完成当前指令。'))
      const snapshot = editor.draftSnapshot
      if (snapshot?.command) throw Error(t('请先完成当前指令。'))
      const original = snapshot || { text: current.draft, references: current.occurrences || [] }
      if (original.text !== choice.text) throw Error(t('草稿已变化，请重新选择。'))
      const next = routing.editDraftRecipients(original, room.members, choice.ids, choice.hit)
      if (next === original) return
      // Recent DSH shells accept their semantic draft document. Replacing
      // only its text would strip file references, quotes and session chips.
      if (snapshot && Array.isArray(snapshot.references) && editor.setDraft) {
        editor.setDraft(next)
        return
      }
      // Older DSH shells only have text initialization. Avoid flattening
      // existing non-member chips there, even when changing a single Bot.
      if (original.references.some(ref => ref.source !== 'conductor-members')) throw Error(t('请先在发送栏调整引用。'))
      const binding = sessions.binding?.(room.id)
      if (!binding || input.requestDraftInitialization?.(binding, { prompt: next.text, whenDraftExists: 'replace' }) !== 'applied') {
        throw Error(t('发送栏暂时无法插入，请打开群聊后重试。'))
      }
    }

    function GroupRecipientSeat({ host, room }) {
      const scope = host.get?.('sessions')?.scope?.(room.id)
      const input = host.get?.('conversation')?.input
      const editor = scope && input?.for?.(scope)
      const state = editor?.state
      const subscribe = React.useCallback(listener => state?.subscribe(listener) || (() => {}), [state])
      const draft = React.useSyncExternalStore(subscribe, () => state?.getSnapshot()?.draft ?? null)
      const [routing, setRouting] = React.useState(null)
      const [chooser, setChooser] = React.useState(null)
      const [error, setError] = React.useState('')
      React.useEffect(() => {
        let live = true
        recipientModule ??= import('/conductor/conductor-recipients.js')
        recipientModule.then(
          module => { if (live) setRouting(module) },
          () => { if (live) setRouting(false) },
        )
        return () => { live = false }
      }, [])
      let explicit = [], issue
      try {
        if (draft?.includes('@') && routing) explicit = routing.draftRecipients(draft, room.members, null).filter(Boolean)
      } catch (err) { issue = translateDeliveryMessage(err.message) }
      const open = hit => {
        const current = state.getSnapshot()
        const rev = hit ? hit.span.draftRev : current.draftRev
        setChooser({ text: draft, rev, hit, ids: explicit, epoch: room.projectEpoch })
        setError('')
      }
      React.useLayoutEffect(() => {
        if (!routing || issue || draft === null) return
        recipientPickers.set(room.id, open)
        return () => { if (recipientPickers.get(room.id) === open) recipientPickers.delete(room.id) }
      })
      const labelProps = { className: 'dshc-group-recipients', 'data-dshc-group-recipients': true, 'data-dshc-recipient-seat': true, role: 'status' }
      if (draft === null || routing === null) return h('span', labelProps, t('recipients.loading'))
      if (!routing) return h('span', labelProps, t('recipients.unavailable'))
      if (issue) return h('span', { ...labelProps, 'data-error': true, title: issue }, t('recipients.error'))
      const ids = explicit.length ? explicit : [room.leadId]
      const targets = ids.map(id => room.members.find(bot => bot.id === id)).filter(Boolean)
      const lead = targets.length === 1 && targets[0].id === room.leadId
      const names = targets.map(bot => bot.nickname && room.members.filter(other => other.nickname === bot.nickname).length === 1
        ? bot.nickname : botLabel(bot))
      const caption = t(lead ? 'recipients.lead' : 'recipients.label')
      const title = caption + ' · ' + targets.map(botLabel).join('、')
      const choose = ids => { setChooser({ ...chooser, ids }); setError('') }
      const close = () => {
        setChooser(null)
        requestAnimationFrame(() => editor.focus?.())
      }
      const apply = () => {
        try {
          updateRecipientDraft(host, room, editor, routing, chooser)
          close()
        } catch (failure) { setError(translateDeliveryMessage(failure.message)) }
      }
      const all = chooser?.ids.length === room.members.length && room.members.every(bot => chooser.ids.includes(bot.id))
      return h(React.Fragment, null,
        h('button', { type: 'button', className: labelProps.className, 'data-dshc-group-recipients': true,
          'data-dshc-recipient-seat': true, title, 'aria-label': title, 'aria-haspopup': 'dialog',
          onClick: () => open() },
          h(AvatarStack, { members: targets, size: 21 }), h('span', null, caption),
          h('strong', null, names.join('、')), h(DockIcon, { name: 'down', size: 14 })),
        chooser && h(Dialog, { title: t('本条消息的回复对象'), close },
          h('div', { className: 'dshc-recipient-summary' },
            h('span', { role: 'status' }, chooser.ids.length ? t('已选 {count} 位成员', { count: chooser.ids.length }) : t('未点名，由主管回复')),
            h('button', { type: 'button', disabled: all, className: 'dshc-text-btn', onClick: () => choose(room.members.map(bot => bot.id)) },
              t('全选成员'))),
          h('div', { className: 'dshc-new-actions dshc-recipient-list', onKeyDown: event => {
            if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
            event.preventDefault()
            const buttons = [...event.currentTarget.querySelectorAll('button')]
            buttons[(buttons.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
          } }, ...room.members.map(bot => {
            const picked = chooser.ids.includes(bot.id)
            return h('button', { key: bot.id, type: 'button', className: 'dshc-directory-row', 'aria-pressed': picked,
              title: botLabel(bot), onClick: () => choose(picked ? chooser.ids.filter(id => id !== bot.id) : [...chooser.ids, bot.id]) },
              h(BotAvatar, { bot, size: 32 }), h('span', { className: 'dshc-row-copy' },
                h('strong', null, botLabel(bot)), h('small', null, bot.role || bot.modelName)),
              bot.id === room.leadId && h('span', { className: 'dshc-lead-tag' }, t('主管')),
              h('span', { className: 'dshc-tag' }, bot.kind === 'cli' ? 'CLI Bot' : 'Bot'),
              h('span', { className: 'dshc-recipient-tick', 'aria-hidden': true }, picked && '✓'))
          })),
          h('p', { className: 'dshc-dialog-note' }, t('仅更新草稿，确认发送后才会通知成员。')),
          error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
          h('div', { className: 'dshc-dialog-actions' },
            chooser.ids.length > 0 && h('button', { type: 'button', className: 'dshc-text-btn dshc-recipient-clear',
              onClick: () => choose([]) }, t('清空选择')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: apply }, t('更新草稿')))))
    }

    function ConductorModelSeat({ host, sessionId }) {
      const { directs, rooms } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const room = rooms.find(item => item.id === sessionId)
      if (room) return h(GroupRecipientSeat, { key: room.id, host, room })
      const bot = directs.find(item => item.id === sessionId)?.bot
      if (!bot) return null
      const binding = bot.modelName || bot.model
      return h(BotProfileButton, { host, bot, className: 'dshc-direct-binding', 'data-dshc-direct-binding': true, 'data-dshc-recipient-seat': true, title: binding },
        t(bot.kind === 'cli' ? 'direct.cli' : 'direct.model'), h('strong', null, binding))
    }

    function installGroupReplies(ctx) {
      const name = 'conversation.chat.node'
      const sessions = ctx.get?.('sessions')?.list
      if (!sessions) return undefined
      let live = true
      let unregister
      const sync = () => {
        if (!live) return
        const byId = sessions.getSnapshot()?.byId || {}
        const isGroup = [...navigation.rooms, ...navigation.directs].some(room => (byId[room.id]?.retainedBy?.mainView ?? 0) > 0)
        if (!isGroup) {
          unregister?.()
          unregister = undefined
          return
        }
        if (unregister) return
        const original = ctx.slots.entries(name).find(entry =>
          entry.options.key === 'assistant-step' && (entry.options.priority ?? 0) === 0)
        if (!original) return
        unregister = ctx.slots.register({
          name, key: 'assistant-step', priority: -5, locale: original.locale,
          inject: (...args) => ({ ...original.inject?.(...args), sessionId: args[0] }),
        }, props => h(RoomReplyCell, { ...props, host: ctx, original: original.component }))
      }
      const schedule = () => queueMicrotask(sync)
      const offSlots = ctx.slots.subscribe(name, schedule)
      const offSessions = sessions.subscribe(schedule)
      const offNavigation = subscribeNavigation(schedule)
      schedule()
      return () => { live = false; offSlots(); offSessions(); offNavigation(); unregister?.() }
    }

    function installGroupNavigation() {
      const style = document.createElement('style')
      style.id = 'dsh-conductor-native-session-rows'
      document.head.appendChild(style)
      const lifetime = new AbortController()
      const refresh = () => refreshNavigation(lifetime.signal).catch(() => {})
      const update = () => {
        const { hiddenSessionIds, hiddenWorkspaceIds } = readNavigation()
        style.textContent = [
          ...hiddenSessionIds.filter(id => /^[a-z0-9_-]+$/i.test(id)).map(id => '[data-row-key="session:' + id + '"]'),
          ...hiddenWorkspaceIds.filter(id => /^[a-z0-9_-]+$/i.test(id)).flatMap(id => [
            '[data-row-key="workspace:' + id + '"]', '[data-row-key="workspace:workspace:' + id + '"]',
          ]),
        ].map(selector => selector + '{display:none!important}').join('\n')
      }
      const unsubscribe = subscribeNavigation(update)
      update()
      refresh()
      roomChanges.add(refresh)
      const timer = setInterval(() => { if (document.visibilityState !== 'hidden') refresh() }, POLL_MS)
      return () => {
        lifetime.abort()
        unsubscribe()
        roomChanges.delete(refresh)
        clearInterval(timer)
        navigation = { rooms: [], directs: [], hiddenSessionIds: [], hiddenWorkspaceIds: [] }
        style.remove()
      }
    }

    function App({ host, startSession } = {}) {
      const [state, setState] = React.useState(null)
      const [loadError, setLoadError] = React.useState(null)
      const [tick, setTick] = React.useState(0)
      const [nowMs, setNowMs] = React.useState(Date.now())
      const [detailId, setDetailId] = React.useState(null)
      const [detail, setDetail] = React.useState(null)
      const [detailError, setDetailError] = React.useState(null)
      const [busyId, setBusyId] = React.useState(null)
      const [limitDraft, setLimitDraft] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [availability, setAvailability] = React.useState(null)
      const [checking, setChecking] = React.useState(false)
      const [action, setAction] = React.useState(null)
      const [taskDraft, setTaskDraft] = React.useState('')
      const [filter, setFilter] = React.useState('all')
      const page = React.useRef(null)

      React.useEffect(() => {
        let frame
        const jump = id => {
          setFilter('all')
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(() => {
            const card = page.current?.querySelector('[data-fleet-agent="' + id + '"]')
            card?.scrollIntoView({ block: 'nearest' })
            card?.focus({ preventScroll: true })
          })
        }
        fleetJumps.add(jump)
        return () => { fleetJumps.delete(jump); cancelAnimationFrame(frame) }
      }, [])

      React.useEffect(() => {
        const id = setInterval(() => setNowMs(Date.now()), 1000)
        return () => clearInterval(id)
      }, [])

      React.useEffect(() => {
        let alive = true
        let timer = null
        const load = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          api('/state')
            .then((body) => {
              if (!alive) return
              setState(body)
              setLoadError(null)
              setLimitDraft((previous) => (previous === '' ? String(body?.settings?.historyLimit ?? '') : previous))
            })
            .catch((error) => { if (alive) setLoadError(error.message ?? String(error)) })
        }
        load()
        timer = setInterval(load, POLL_MS)
        const onVisible = () => {
          if (document.visibilityState === 'visible') load()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          alive = false
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [tick])

      React.useEffect(() => {
        if (notice === '') return undefined
        const id = setTimeout(() => setNotice(''), 4200)
        return () => clearTimeout(id)
      }, [notice])

      const refresh = () => setTick((value) => value + 1)

      const checkAvailability = React.useCallback(async () => {
        setChecking(true)
        try {
          const body = await api('/availability')
          setAvailability(Object.fromEntries((body.agents ?? []).map((item) => [item.id, item])))
        } catch {
          setAvailability(Object.fromEntries(CREW.map((crew) => [crew.id, { id: crew.id, status: 'unknown' }])))
        } finally { setChecking(false) }
      }, [])
      React.useEffect(() => { checkAvailability() }, [checkAvailability])

      const openAction = (kind, crew) => {
        setTaskDraft(kind === 'dispatch' ? t('dispatch.example') : '')
        setAction({ kind, crew, timeoutMinutes: 30 })
      }
      const openActionChat = () => {
        if (!action) return
        if (typeof startSession !== 'function') { setNotice(t('chat.unavailable')); setAction(null); return }
        const prompt = action.kind === 'connect'
          ? t('chat.connectPrompt', { name: action.crew.name })
          : t('chat.dispatchPrompt', { name: action.crew.name, id: action.crew.id, timeoutMinutes: action.timeoutMinutes, task: taskDraft.trim() })
        startSession(prompt)
        setAction(null)
      }

      // Keep an open report current; ignore late replies after it is closed or changed.
      React.useEffect(() => {
        if (detailId === null) return undefined
        let alive = true
        let timer
        const load = async () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            if (alive) timer = setTimeout(load, POLL_MS)
            return
          }
          try {
            const body = await api(`/run?id=${encodeURIComponent(detailId)}`)
            if (alive) { setDetail(body.run ?? null); setDetailError(body.run ? null : t('detail.missing')) }
          } catch (error) {
            if (alive) setDetailError(error.message ?? String(error))
          } finally {
            if (alive) timer = setTimeout(load, POLL_MS)
          }
        }
        load()
        return () => { alive = false; clearTimeout(timer) }
      }, [detailId])

      const openDetail = (id) => {
        setDetail(null)
        setDetailError(null)
        setDetailId(id)
      }

      const closeDetail = () => {
        setDetailId(null)
        setDetail(null)
        setDetailError(null)
      }

      const cancelRun = async (run) => {
        const name = run.agentName || run.agentId || '?'
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(t('confirm.cancel', { name }))) return
        setBusyId(run.id)
        try {
          await api('/cancel', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: run.id }),
          })
          setNotice(t('notice.cancelled', { name }))
          refresh()
        } catch (error) {
          setNotice(t('notice.error', { message: error.message ?? String(error) }))
        } finally {
          setBusyId(null)
        }
      }

      const saveLimit = async () => {
        const value = Number(limitDraft)
        if (!Number.isInteger(value) || value < 1 || value > 200) {
          setNotice(t('notice.invalid'))
          return
        }
        setBusyId('settings')
        try {
          await api('/settings', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ historyLimit: value }),
          })
          setNotice(t('notice.saved', { n: value }))
          refresh()
        } catch (error) {
          setNotice(t('notice.error', { message: error.message ?? String(error) }))
        } finally {
          setBusyId(null)
        }
      }

      const runs = crewState(state)
      const fleetFilters = [
        ['all', t('全部'), () => true],
        ['active', t('执行中'), status => status === 'running' || status === 'cancelling'],
        ['ready', t('已完成'), status => status === 'success'],
        ['attention', t('需处理'), status => ['failed', 'timeout', 'terminated'].includes(status)],
      ]
      const matchesStatus = fleetFilters.find(([id]) => filter === id)[2]
      const visibleCrew = CREW.filter(crew => matchesStatus(statusKey(runs.get(crew.id) ?? null)))
      const historyLimit = Number(state?.settings?.historyLimit) || 50
      // One row per run: do not count both the start and completion as two logs.
      const events = [...(Array.isArray(state?.active) ? state.active : []),
        ...(Array.isArray(state?.history) ? state.history : [])]
        .sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt))
        .slice(0, historyLimit)
        .map((run) => ({ type: run.status, runId: run.id, agentId: run.agentId,
          agentName: run.agentName, taskPreview: run.taskPreview,
          at: run.endedAt ?? run.startedAt, durationMs: run.durationMs }))

      return h('div', { ref: page, className: 'dshc-page' },
        h('div', { className: 'dshc-inner' },
          h('header', { className: 'dshc-bar' },
            h('div', { className: 'dshc-brand' }, h(CommanderMascot, { size: 38 }), h('h1', null, t('title'))),
          h('div', { className: 'dshc-tabs' },
            host?.get?.('layout') && h('button', { type: 'button', className: 'dshc-tab', onClick: () => host.get('layout').selectPanel(PANEL_ID) }, t('群聊与 Bot')),
            h('span', { className: 'dshc-tab', 'data-active': true }, t('舰队状态')))),
          loadError !== null
            ? h('div', { className: 'dshc-banner' }, `${t('state.offline', { message: loadError })} ${t('state.offline.hint')}`)
            : null,
          notice !== ''
            ? h('div', { className: 'dshc-notice' }, notice)
            : null,
          h('div', { className: 'dshc-view' },
          h('div', { className: 'dshc-section-title' },
            h('h2', null, t('section.fleet'))),
          host?.get?.('layout') && h('div', { className: 'dshc-fleet-filters', role: 'group', 'aria-label': t('筛选舰队状态') },
            ...fleetFilters.map(([id, label]) => h('button', { key: id, type: 'button', className: 'dshc-btn',
              'aria-pressed': filter === id, onClick: () => setFilter(id) }, label))),
          !visibleCrew.length && h('p', { role: 'status', className: 'dshc-empty' }, t('没有处于此状态的 CLI。')),
          h('div', { className: 'dshc-fleet' },
            visibleCrew.map((crew) => h(FleetCard, {
              key: crew.id,
              crew,
              run: runs.get(crew.id) ?? null,
              availability: availability?.[crew.id] ?? null,
              onConnect: (item) => openAction('connect', item),
              onDispatch: (item) => openAction('dispatch', item),
              nowMs,
              busyId,
              onDetail: openDetail,
              onCancel: cancelRun,
            }))),
            h('div', { className: 'dshc-fleet-tools' },
              h('div', { className: 'dshc-settings' },
                h('span', null, `${t('settings.label')}`),
                h('input', {
                  value: limitDraft,
                  inputMode: 'numeric',
                  min: 1,
                  max: 200,
                  onChange: (event) => setLimitDraft(event.target.value),
                  'aria-label': t('settings.label'),
                }),
                h('span', null, t('settings.unit')),
                h('button', {
                  type: 'button',
                  className: 'dshc-btn dshc-btn-primary',
                  disabled: busyId === 'settings',
                  onClick: saveLimit,
                }, busyId === 'settings' ? t('btn.saving') : t('btn.save'))),
              h('button', { type: 'button', className: 'dshc-btn', onClick: refresh }, t('btn.refresh'))),
          h('div', { className: 'dshc-section-title' },
            h('h2', null, t('section.log')),
            h('span', null, events.length === 0 ? '' : t('section.log.hint', { n: historyLimit }))),
          h('div', { className: 'dshc-log' },
            events.length === 0
              ? h('div', { className: 'dshc-empty' }, t('section.log.empty'))
              : events.map((event, index) => h(LogRow, {
                  key: `${event.runId}-${event.type}-${index}`,
                  event,
                  nowMs,
                  onDetail: openDetail,
                }))),
          ),
          h('div', { className: 'dshc-foot' },
            [t('footer.note'), state?.version ? `v${state.version}` : null].filter(Boolean).join(' · '))),
        h(ActionDialog, {
          action, info: action ? availability?.[action.crew.id] : null, task: taskDraft, checking,
          onTask: setTaskDraft, onTimeout: (timeoutMinutes) => setAction({ ...action, timeoutMinutes }),
          onClose: () => setAction(null), onRecheck: checkAvailability, onOpenChat: openActionChat,
        }),
        h(DetailDrawer, {
          open: detailId !== null,
          run: detail,
          error: detailError,
          busyId,
          onClose: closeDetail,
          onCancel: (run) => {
            cancelRun(run)
            closeDetail()
          },
        })
      )
    }

    function apply(ctx) {
      ensureStyles()
      if (ctx.locale !== undefined) {
        ctx.effect(() => ctx.locale.register(NS, COPY), 'dsh-agent-conductor: dictionaries')
        t = ctx.locale.bind(NS)
      }
      ctx.inject?.(['inputTriggers'], scope => scope.effect(() => scope.inputTriggers.registerSource({
        name: 'conductor-members', trigger: '@', order: -21,
        async candidates(session, { query }) {
          const room = readNavigation().rooms.find(item => item.id === session.sessionId)
          const members = room?.members || []
          if (!members.length) return []
          const rows = members.map(m => ({ name: m.name, icon: () => h(BotAvatar, { bot: m, size: 32 }), description: m.role || m.modelName || (m.id === room.leadId ? t('主管') : 'Bot'),
            section: t('群成员 · Bot'), value: m.mention }))
          const broadcast = t('所有人')
          rows.push({ name: broadcast, section: t('群成员 · Bot'), value: broadcast === '所有人' ? '所有人' : 'everyone' })
          const needle = query.trim().toLowerCase()
          const matches = rows.filter(row => (row.label || row.name).toLowerCase().includes(needle))
          // The host closes a fully empty picker, which makes Enter submit the draft.
          return matches.length ? matches : [{ name: t('没有匹配的群成员'), section: t('群成员 · Bot'), value: NO_MEMBER_MATCH }]
        },
        onPick: ({ candidate }) => candidate.value === NO_MEMBER_MATCH ? undefined : ({
          insert: botMentionReference(candidate.value, candidate.label || candidate.name),
        }),
        codec: {
          clipboardText: ref => '@' + ref + ' ',
          serialize: async ref => '@' + ref + ' ',
        },
      }), 'conductor: group mentions'))
      if (ctx.inject) {
        ctx.inject(['uiConversation'], scope => {
          scope.effect(() => scope.uiConversation.userText.register(mentionRule), 'conductor: bot mention chips')
          ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({
            name: 'conversation.user.text.node', key: mentionRule.id,
          }, MentionChip))
        })
        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions', id: 'conductor-members', order: 60,
          inject: sessionId => ({ host: ctx, sessionId }),
        }, RoomHeader))
        ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
          name: 'conversation.hero.options', id: 'conductor-new-room', order: 60,
          inject: sessionId => ({ host: ctx, sessionId }),
        }, GroupHero))
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'conductor-questions', order: 0,
          inject: sessionId => ({ sessionId }),
        }, GroupQuestionDock))
      }
      if (typeof document !== 'undefined') ctx.effect(installGroupNavigation, 'conductor: hide internal session rows')
      if (ctx.inject) {
        ctx.effect(() => installGroupReplies(ctx), 'conductor: group reply renderer')
        ctx.effect(() => installGroupInputMenu(ctx), 'conductor: group mention categories')
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right', id: 'conductor-recipients', order: 100,
          inject: sessionId => ({ host: ctx, sessionId }),
        }, ConductorModelSeat))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'conductor-dock', inject: () => ({ host: ctx }),
        }, ConductorShell))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: GROUP_PANEL_ID, inject: () => ({ host: ctx }),
        }, GroupsHome))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: DETAILS_PANEL_ID, inject: () => ({ host: ctx }),
        }, RoomPage))
      }
      // Only the launcher lives in the DSH sidebar.
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 1000,
        label: () => t('panel'),
        locale: NS, inject: () => ({ host: ctx }),
      }, ctx.inject ? CommanderSidebarIcon : PanelIcon))
      // Route the launcher to a native group session, or show the empty group view.
      const fleetPanel = ctx.inject ? FLEET_PANEL_ID : PANEL_ID
      if (ctx.inject) ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main', key: PANEL_ID, inject: () => ({ host: ctx }),
      }, EnterConductor))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: fleetPanel,
        inject: () => ({ host: ctx, startSession: (prompt) => ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' }) }),
      }, App))
    }

    exports.name = 'dsh-agent-conductor'
    exports.apply = apply
    exports.inject = ['slots', 'locale', 'uiWorkspace']
    return module.exports
  },
})
