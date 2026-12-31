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
      '三位 Bot 都会收到任务。通常分 6 步，返工会增加调用。': 'All three Bots receive the task. Usually six steps, with additional calls for revisions.',
      '三位 Bot 都会收到任务。通常分 4 步，返工会增加调用。': 'All three Bots receive the task. Usually four steps, with additional calls for revisions.',
      '要求已变化，尚未执行的步骤已停止，请按最新补充继续。': 'Requirements changed. Pending steps stopped. Continue with the latest updates.',
      "状态": "Status",
      "正在启动": "Starting",
      "正在执行": "Working",
      "正在使用工具": "Using a tool",
      "正在协调分工": "Coordinating",
      "正在汇总": "Summarizing",
      "审批超时": "Approval timed out",
      "较早一轮": "Earlier round",
      "{n} 项待处理": "{n} need attention",
      "{n} 项进行中": "{n} active",
      "已完成 {n}/{total}": "{n}/{total} finished",
      "任务状态暂时无法更新": "Task status unavailable",
      "正在自动重连。连接恢复前，请勿重复派工。": "Reconnecting automatically. Wait for the connection before assigning work again.",
      "重新连接": "Reconnect",
      "本群暂无任务": "No tasks in this group",
      "在群里 @ 成员或请主管派工后，这里会显示每个人的进度。": "Mention a member or ask your supervisor to delegate work to see progress here.",
      "需要你处理": "Needs attention",
      "进行中": "In progress",
      "已结束": "Finished",
      "查看并处理": "Review issue",
      "查看失败投递": "Review failed delivery",
      "暂未收到输出": "No output yet",
      "没有收到执行回执。请先核对工作区和外部任务，确认未执行后再重新发送。": "No execution receipt arrived. Check the workspace and external tasks first. Resend only if the task did not run.",
      "群任务状态": "Group task status",
      "全部成员": "All members",
      "本群角色": "Role in group",
      "开始时间": "Started",
      "已用时间": "Elapsed",
      "最近输出": "Last output",
      "提交次数": "Attempts",
      "已有一段时间没有新输出。部分工具只在结束时回复。": "No recent output. Some tools reply only when finished.",
      "已保留部分输出。重试前请核对上次结果。": "Partial output preserved. Check the previous attempt before retrying.",
      "状态待刷新": "Status unavailable",
      "Codex、Claude Code、OpenCode": "Codex, Claude Code, OpenCode",
      "正在添加…": "Adding…",
      "选择程序文件": "Choose program file",
      "无法读取位置，请手动填写完整路径。": "Couldn’t read the location. Enter the full path manually.",
      "{name} 的更多操作": "More actions for {name}",
      "使用新位置会单独保存，原有设置不变。": "A new location is saved separately. Your current settings stay intact.",
      "修改昵称和分工": "Edit nickname and role",
      "停止试聊": "Stop test",
      "共用「{name}」的设置，聊天记录各自保留。": "Shares settings with “{name}” and keeps its own chat history.",
      "其他工具": "Other tools",
      "再建一位": "Create another",
      "创建后会预先选中，点「加入本群」再确认。": "New Bots will be selected for you. Choose “Add to group” to confirm.",
      "创建模型 Bot": "Create model Bot",
      "加入群聊": "Join a group",
      "只发送上面这句话，不附带聊天记录或项目文件。工具会使用自己的账户和设置，可能消耗额度。": "Only this message will be sent. No chat history or project files are attached. The tool uses its own account and settings and may consume credits.",
      "可以直接私聊，也可以邀请它加入群聊。": "Start a private chat or invite this assistant to a group.",
      "可用额度不足，请检查工具的账户。": "Insufficient credits. Check your account in the tool.",
      "启动方式不受支持": "Unsupported launcher",
      "帮我接入": "Help me set up",
      "检查连接": "Check connection",
      "其他助手": "Other assistants",
      "可以直接添加": "Ready to add",
      "需要接入": "Setup needed",
      "已找到程序": "Program found",
      "部分位置未能检查，已找到的程序仍可使用。": "Some locations couldn’t be checked. You can still use a program we found.",
      "需要登录": "Sign-in required",
      "上次试聊未成功": "Last test unsuccessful",
      "暂无任务": "Idle",
      "选择程序位置": "Choose a program",
      "添加 {name}": "Add {name}",
      "搜索助手": "Search assistants",
      "没有匹配的助手": "No matching assistants",
      "还没有添加本机助手": "No local assistants yet",
      "添加助手": "Add assistants",
      "选择要添加的程序": "Choose the program to add",
      "找到了其他位置": "Other locations found",
      "当前没有进行中的任务": "No tasks in progress",
      "本机程序": "Local program",
      "上次试聊": "Last test",
      "本次未试聊": "Not tested this session",
      "最长用时": "Longest running",
      "仅统计指挥官群聊和私聊任务。不会在后台试聊。": "Only group and private tasks in Commander are counted. No tests are sent in the background.",
      "运行状态": "Activity",
      "预览接入请求": "Review the setup request",
      "安装前请核对": "Check before installing",
      "程序来源": "Source",
      "安装位置": "Location",
      "所需权限": "Access",
      "具体改动": "Changes",
      "安装步骤": "Steps",
      "安装后检查": "Verification",
      "需要帮忙接入吗？": "Need help connecting?",
      "让 DSH 先在电脑里找一遍。如果需要安装，它会列出来源和改动，等你确认。": "Ask DSH to search your computer first. If installation is needed, review the source and changes before you approve.",
      "先预览消息，不会直接安装。": "Review the message first. Nothing is installed automatically.",
      "更换程序位置？": "Change the program location?",
      "原位置": "Current location",
      "自动查找": "Automatic discovery",
      "新位置": "New location",
      "只更换这条连接的程序位置。共用它的助手会一起切换，模型、分工和聊天记录保持不变。": "All assistants sharing this connection will use the new location. Models, roles and chat history stay intact.",
      "确认更换": "Confirm change",
      "已更新程序位置": "Program location updated",
      "更换程序位置": "Change location",
      "全部助手": "All assistants",
      "这条连接正在处理任务，请稍后再更换": "This connection is busy. Wait until its tasks finish to change the location.",
      "处理中…": "Working…",
      "请先确认更换程序位置": "Confirm the location change first.",
      "返回": "Back",
      "可以让 DSH 帮你检查和安装。已经装好？点「重新查找」。": "DSH can help you check and install a tool. Already installed it? Choose “Search again”.",
      "在 DSH 中填写": "Open draft in DSH",
      "复制请求": "Copy request",
      "只填写草稿，由你发送。完成后回来点「重新查找」。": "You decide when to send the draft. Come back and choose “Search again” when done.",
      "复制后粘贴到 DSH 对话里。完成后回来点「重新查找」。": "Paste the request into a DSH chat. When done, come back and choose “Search again”.",
      "无法打开对话，请复制请求。": "Couldn’t open a chat. Copy the request instead.",
      "正在处理 {count} 项任务": "Tasks in progress: {count}",
      "上次未能刷新任务状态": "Couldn’t refresh task activity",
      "完成": "Done",
      "已停止试聊。": "Test stopped.",
      "已加入本群": "Already in group",
      "已添加": "Added",
      "已添加 {name}": "Added {name}",
      "已找到 {name}": "Found {name}",
      "已选": "Selected",
      "手动指定程序": "Enter location manually",
      "找到的工具都已列出。": "All detected tools are already listed.",
      "找到的工具都已添加。": "All detected tools have been added.",
      "收到了其他内容，未能确认试聊成功。": "The reply was unexpected. The test could not be verified.",
      "昵称、分工和偏好（可选）": "Nickname, role and preferences (optional)",
      "暂时无法检查": "Couldn’t check",
      "暂时无法检查，稍后可以重新查找。": "Couldn’t check right now. Try searching again later.",
      "暂时没有找到其他工具。": "No other tools found yet.",
      "本机助手": "Local assistants",
      "本机助手可以接任务。请选择一位模型 Bot 当主管。": "Local assistants can take assignments. Choose a model Bot to lead.",
      "本机找到的工具": "Found on this computer",
      "查看安装方法": "How to install",
      "查看官方指引": "Open official guide",
      "正在准备试聊…": "Preparing test…",
      "正在检查电脑里的工具…": "Looking for tools on this computer…",
      "没有找到": "Not found",
      "没有找到这个工具，请检查安装位置后重试": "Tool not found. Check the installation path and try again.",
      "没有收到文字回复，请检查工具设置。": "No text reply. Check the tool settings.",
      "添加": "Add",
      "添加其他工具": "Add another tool",
      "添加到「{name}」": "Add to “{name}”",
      "添加完成": "Assistant added",
      "添加并加入": "Add to group",
      "添加并选入": "Add and select",
      "添加时不会发送消息。首次使用可能需要登录。": "Adding doesn’t send a message. You may need to sign in on first use.",
      "添加本机助手": "Add local assistant",
      "用 DSH 模型创建助手": "Use a DSH model instead",
      "确认发送": "Confirm and send",
      "确认已过期或设置已变更，请重新确认。": "This confirmation expired or settings changed. Review the message again.",
      "程序的完整路径": "Full path to program",
      "程序路径、默认模型和任务时限": "Program path, default model and task timeout",
      "等待助手回复…": "Waiting for a reply…",
      "等待回复超时，可以稍后重试。": "The reply timed out. Try again later.",
      "继续添加": "Add another",
      "群成员已满（8/8）": "Group full (8/8)",
      "试聊一句": "Send a test message",
      "试聊成功": "Test succeeded",
      "试聊未成功，请检查登录和网络后重试。": "Test failed. Check your sign-in and connection, then try again.",
      "请先在工具里登录，再回来试聊。": "Sign in to the tool first, then come back and try again.",
      "请先确认试聊内容。": "Review the test message first.",
      "请填写昵称": "Enter a nickname",
      "还没有其他 Bot，可以在这里创建。": "No more Bots available. You can create one here.",
      "还没有群聊。新建群聊时可以直接选它。": "No groups yet. Select this assistant when creating a group.",
      "这个工具正在试聊，请稍后重试。": "This tool is already running a test. Try again shortly.",
      "选入": "Select",
      "选择电脑里已有的工具，就能开始聊天。": "Choose a tool on this computer to start chatting.",
      "重新查找": "Search again",
      "重新试聊": "Try again",
      "高级设置": "Advanced settings",
      "有多个连接，请先选择一个": "Choose one of the saved connections.",
      "这个连接已有多位助手，请选择一位": "Several assistants use this connection. Choose one.",
      "已有同名助手，请换个昵称": "That name is taken. Try a different nickname.",
      "连接已变更，请重新选择": "Connection changed. Select it again.",
      "无法检查这个工具，请稍后重试": "Couldn’t check this tool. Please try again later.",
      "请先保存或取消正在编辑的内容。": "Save or cancel your edits first.",
      "正在查看较早的一轮。": "You’re viewing an earlier round.",
      "查看最新分工": "View latest assignments",
      "已检测": "Detected",
      "Bot 默认分工": "Bot default role",
      "{count} 条批注": "Comments · {count}",
      "{name} 的分工待验收": "Review {name}’s work",
      "{name} 的分工未完成": "{name}’s assignment is incomplete",
      "{name} 的分工超时": "{name}’s assignment timed out",
      "{name} 的执行结果待核对": "Check {name}’s last run",
      "{n} 项待核对": "To check · {n}",
      "{n} 项未完成": "Incomplete · {n}",
      "{n} 项未核验": "Unverified · {n}",
      "{n} 项超时": "Timed out · {n}",
      "{paragraphs} 段有 {count} 条建议": "Suggestions · {count}　Paragraphs · {paragraphs}",
      "↑↓ 选择 · Enter 勾选 · Esc 取消": "↑↓ Navigate · Enter Select · Esc Cancel",
      "主管派工": "Assigned by lead",
      "仅确认稿件，未核验项仍会保留。": "Only the text will be confirmed. Unverified work stays flagged.",
      "以下建议不会写入定稿": "These suggestions will be left out",
      "保留原文": "Keep original",
      "保留自填分工": "Keep custom role",
      "其他成员的结果会保留。重试将重新执行这一整项。": "Retry runs this entire assignment again. Other results stay in place.",
      "其他段落保持不变。": "Leave the other paragraphs unchanged.",
      "原文已变，请重新核对": "The original changed. Check this suggestion again.",
      "只影响后续任务，已有任务和回执保持原样。": "Only future assignments change. Existing tasks and results stay intact.",
      "只执行一次，不开启自动返工。工具权限仍需单独审批。": "Run once without enabling automatic revisions. Tool permissions still require separate approval.",
      "只重试这一项": "Retry only this task",
      "只重试这一项？": "Retry only this task?",
      "将在光标后插入，保留原文、附件和引用。": "Insert at the cursor and keep the current text, attachments and references.",
      "将在草稿末尾追加，保留原文、附件和引用。": "Append to your draft and keep the current text, attachments and references.",
      "将重新执行整项任务。已保存的部分输出不是续跑点，请先确认上次进程已结束，避免重复写入。": "The entire task will run again from the start. Check that the last process has stopped to avoid duplicate changes.",
      "已保留原文": "Original kept",
      "已按现有结果继续，此项未核验。": "Continued with available results. This task is unverified.",
      "已补回": "Recovered",
      "已补回 {n} 项": "Recovered · {n}",
      "已补回回执，原汇总和确认稿未改动。": "Result recovered. The original summary and confirmed text are unchanged.",
      "已超时": "Timed out",
      "待核对": "Needs checking",
      "待验收": "Needs review",
      "手动重试第 {n} 次": "Manual retry {n}",
      "打开私聊": "Open private chat",
      "按已有结果继续": "Use available results",
      "按当前正文定稿": "Confirm current text",
      "按段审阅": "Review paragraphs",
      "插入示例": "Insert example",
      "搜索昵称或本群分工": "Search by name or group role",
      "更换后的本群分工": "Roles after changing lead",
      "未核验": "Unverified",
      "未核验的分工": "Unverified assignments",
      "尚未手动检测程序位置": "Program location not checked manually yet",
      "最早开始时间 {time}": "Earliest start time {time}",
      "未设置分工": "No role set",
      "本轮参考": "Supporting results",
      "本轮回执已不可用": "Results for this round are no longer available",
      "本轮改动": "Changes this round",
      "本轮有 {count} 项未核验": "Unverified this round · {count}",
      "查看 {count} 条建议": "Review suggestions ({count})",
      "查看缺项": "Check missing results",
      "查看部分输出": "View partial output",
      "模板分工": "Template role",
      "此前分工（{count}）": "Earlier assignments ({count})",
      "独立私聊": "Private chat",
      "确认当前正文": "Confirm this version",
      "稍后处理": "Decide later",
      "稿件或待办已变化，请重新查看。": "The draft or pending items changed. Review them again.",
      "稿件有修改建议待处理": "New edits to review",
      "第 {n} 段建议": "Paragraph {n} · Suggestions",
      "第 {n} 段改动": "Paragraph {n} · Changes",
      "等待汇总": "Awaiting summary",
      "继续后会标注这项未核验。已有汇总和稿件不变。": "Continue to mark this task unverified. The summary and draft will stay unchanged.",
      "继续审阅": "Continue review",
      "群工作目录": "Group folder",
      "草稿接收人": "Draft recipient",
      "请先核对上次执行结果": "Check the previous run first",
      "请整理这个主题的主要观点和来源，核对证据与反例后汇总结论。": "List the main arguments and sources for this topic. Check the evidence and counterexamples, then summarize.",
      "请核对发布说明与回归测试记录，列出发布前仍需确认的事项。": "Check the release notes against the regression results and list what still needs checking before release.",
      "请核对这份文稿的数据和出处，再检查措辞与结构，汇总修改建议。": "Verify the data and sources in this draft, review wording and structure, then summarize the suggested edits.",
      "请检查这次改动的兼容性和测试覆盖，按风险排序并给出验证步骤。": "Review compatibility and test coverage for this change. Rank risks and include verification steps.",
      "返回审阅": "Back to review",
      "返回第 {n} 段": "Back to paragraph {n}",
      "返工到限": "Revision limit reached",
      "这份稿件的分工": "Assignments for this draft",
      "这项分工未完成": "Assignment incomplete",
      "这项分工超时了": "Assignment timed out",
      "重新核对": "Check again",
      "重试一次": "Retry once",
      "重试中": "Retrying",
      "上次执行结果不明，请先核对工作区和外部进程": "The last result is unknown. Check the workspace and external processes first.",
      "主管或分工已变化，请重新确认。": "The lead or roles changed. Review them again.",
      "原消息引用已变更，请重新派工": "The original references changed. Reassign the task.",
      "原返工要求已不可用，请重新派工": "Original revision instructions are unavailable. Reassign the task.",
      "成员正在补做，请稍后再试": "An assignment is being retried. Try again later.",
      "旧分工没有保存执行配置，请核对后重新派工": "No execution settings were saved for this assignment. Check and reassign it.",
      "稿件建议或分工已变化，请重新确认": "Suggestions or assignments changed. Review them before confirming.",
      "群成员、模型或 CLI 连接已变更，请重新派工": "The group, model or CLI connection changed. Reassign the task.",
      "该成员正在工作，请稍后重试": "This member is busy. Try again later.",
      "分工状态已变更，请刷新后重新确认": "Assignment status changed. Refresh and confirm again.",
      "补做期间分工或执行配置已变更，请先核对原任务": "The assignment or execution settings changed during retry. Check the original task.",
      "上次执行中断，请先核对外部执行情况": "The previous run was interrupted. Check external processes first.",
      "宿主无法读取原消息": "The host cannot load the original message.",
      "【稿件 #{id} · v{version} · 第 {n} 段】": "【Draft #{id} · v{version} · §{n}】",
      "请选择一位模型 Bot 审阅稿件": "Select one model Bot to review this draft.",
      "此请求只允许审阅指定段落": "This request is limited to the selected paragraph.",
      "审阅": "Review",
      "查看审校稿": "Open reviewed version",
      "这次仅请所选成员改段，不安排其他分工。": "Only the selected Bot will review this paragraph. No assignments will be made.",
      "主管回复": "Supervisor reply",
      "建议改文最多 4000 字": "A replacement suggestion can contain up to 4,000 characters.",
      "稿件版本已变化，请重新查看": "This draft has changed. Review the current version.",
      "找不到这次主管交付": "This supervisor delivery is unavailable.",
      "请填写修改后的段落": "Enter a revised paragraph.",
      "查看改动": "Compare edits",
      "收起原文": "Hide original",
      "第 {n} 段有改动": "Paragraph {n} edited",
      "审阅稿件": "Review draft",
      "等你确认": "Awaiting confirmation",
      "继续调整": "Keep editing",
      "本轮有未完成的分工": "Some assignments are incomplete",
      "仅确认稿件，分工仍需单独验收。": "This confirms only the draft. Assignments require separate review.",
      "查看原始汇总": "Show original summary",
      "重新加载稿件": "Reload draft",
      "查看第 {n} 段建议": "Review paragraph {n}",
      "查看分工回执": "See assignment result",
      "本轮已收齐 {count} 项回执": "Received all {count} results",
      "本轮回执 {count}/{total}": "Results {count}/{total}",
      "本轮已回 {count}/{total}": "Replies {count}/{total}",
      "本轮交回 {count}/{total}": "Results {count}/{total}",
      "本轮进度": "Round progress",
      "本次点名": "Direct mention",
      "本轮未参与": "Not in this round",
      "已回复": "Replied",
      "本轮分工": "This round",
      "查看 {name} 的进度": "View progress for {name}",
      "个人进度": "Progress",
      "等待回复": "Waiting for reply",
      "待审批": "Needs approval",
      "待回答": "Needs an answer",
      "回复失败": "Reply failed",
      "查看本轮投递": "Check delivery",
      "新建普通会话": "New DSH chat",
      "选择会话所在的工作区": "Choose a workspace for this chat",
      "调整指挥官宽度": "Resize Commander",
      "已折叠": "Collapsed",
      "拖动调整宽度，双击恢复默认宽度": "Drag to resize. Double-click to reset.",
      "显示全部群聊": "Show all groups",
      "清除搜索": "Clear search",
      "查看提问": "Question",
      "查看审批": "Review approval",
      "{name} 正等你审批": "{name} is waiting for your approval",
      "允许一次": "Allow once",
      "拒绝": "Reject",
      "在 DSH 中查看": "View in DSH",
      "待审批和待回答的请求": "Pending approvals and questions",
      "{name} 需要确认工作文件夹": "{name} needs folder confirmation",
      "Codex 未通过 Git 目录检查。请确认你信任这个文件夹。": "Codex could not verify a Git repository. Confirm that you trust this folder.",
      "只为这项任务跳过一次目录检查，文件和工具权限不变。": "Skip the folder check once for this task. File and tool permissions stay the same.",
      "取消并更换项目": "Cancel and change project",
      "仅允许本次重试": "Allow this retry only",
      "文件夹确认已失效，请查看最新请求。": "This folder request expired. Check for a new one.",
      "文件夹已变更，请重新派工。": "The folder changed. Dispatch the task again.",
      "等待文件夹确认超时，Codex 未重试。": "Folder confirmation timed out. Codex did not retry.",
      "已取消本次文件夹确认，Codex 未重试。": "Folder confirmation cancelled. Codex did not retry.",
      "这条审批已失效，请查看最新请求。": "This approval is no longer active. Check for a new request.",
      "请在收到请求的 DSH 窗口核对详情并审批。": "Review and answer in the DSH window that received the request.",
      "等待审批超时：累计等待超过 {duration}": "Approval timed out after {duration} of total waiting time",
      "查看投递": "Delivery",
      "查看偏好": "Preference",
      "{name} 正等你回答": "{name} is waiting for your answer",
      "{name} 回复超时，已保留部分输出": "{name} timed out. Partial output saved.",
      "{name} 回复超时": "{name} timed out",
      "{name} 等待审批超时": "{name} timed out waiting for approval",
      "发起于 {time}": "Requested at {time}",
      "发给{name}的消息投递失败": "Delivery to {name} failed",
      "{name} 提出了偏好建议": "{name} suggested a preference",
      "如果指挥官帮到了你，欢迎给项目点个星。": "If Commander helped, a star would mean a lot.",
      "去 GitHub 点星": "Star on GitHub",
      "在 GitHub 上给指挥官点星": "Star Commander on GitHub",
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
      "待重试": "Retry",
      "待确认偏好建议": "Preference",
      "没有待处理的会话": "No chats need attention",
      "搜索 CLI": "Search CLIs",
      "未配置": "Not configured",
      "已配置 {count}/{total}": "{count}/{total} configured",
      "已绑定 {count} 个 Bot": "Bots linked · {count}",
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
      "确认此版": "Confirm version",
      "已确认": "Confirmed",
      "复制文案": "Copy text",
      "复制失败，请手动复制正文。": "Couldn’t copy. Select the draft text and copy it manually.",
      "撤回这次修改": "Undo this change",
      "已撤回": "Undone",
      "自己改": "Edit myself",
      "原文": "Original",
      "修改后": "Revised",
      "建议改文": "Proposed",
      "请 Bot 修改": "Ask a Bot to revise",
      "只写批注，不提供改文": "Comment without rewriting",
      "只改这一段": "Revise this paragraph",
      "保存修改": "Save changes",
      "请保留为一个段落，去掉段间空行。": "Keep this as one paragraph by removing blank lines.",
      "放入群聊草稿": "Add to group draft",
      "交给谁修改": "Choose a Bot",
      "请先处理群聊发送栏里的内容。": "Finish the existing group draft first.",
      "修改要求中请勿点名其他成员。": "Don’t mention other members in your instructions.",
      "请只修改这一段，保留其他内容。": "Revise only this paragraph. Keep the rest unchanged.",
      "选中段落后可修改或批注。": "Select a paragraph to edit or comment.",
      "先前批注": "Earlier comments",
      "有修改建议": "Changes proposed",
      "仅确认当前稿件，不会采纳待处理的建议。": "Only the current draft is confirmed. Pending suggestions aren’t applied.",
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
      "群默认协作方式": "Default collaboration",
      "本次协作方式": "Collaboration for this task",
      "本次": "This task",
      "本次协作": "Task mode",
      "点名优先": "Mentions first",
      "仅本次使用": "Use for this task",
      "沿用群默认": "Use group default",
      "等你发送后才开始。删除草稿开头的标记即可恢复群默认。": "Starts when you send. Remove the marker at the start of the draft to restore the group default.",
      "已点名成员，优先按点名发送。清除点名后才能应用协作方式。": "Mentions take priority. Clear them before applying a collaboration mode.",
      "仅本次继续原任务": "Continue the previous task",
      "正在准备…": "Preparing…",
      "未能更新协作方式，请重试。": "Could not update the collaboration mode. Try again.",
      "当前 DSH 版本不能安全更新这份草稿。": "This DSH version cannot safely update this draft.",
      "请选择协作方式": "Choose a collaboration mode.",
      "请先选择一位模型 Bot 担任主管": "Choose a model Bot as supervisor first.",
      "汉堡需要三位不同的 Bot，策划和验收须由模型 Bot 担任": "Burger needs three different Bots. The planner and reviewer must be model Bots.",
      "没有收到完整的文字结果": "No complete text response was received.",
      "结果超过 2 万字，无法完整核对，请缩小范围或拆分任务": "The result exceeds 20,000 characters. Narrow the scope or split the task for a complete review.",
      "上次协作中断，请先核对已交付的内容和外部执行情况。": "The previous run was interrupted. Check the delivered work and any external actions before continuing.",
      "协作进度已更新，请查看最新消息": "Progress has changed. Check the latest message.",
      "协作成员连接已变化，请检查 Bot 配置": "A member’s connection changed. Check the Bot settings.",
      "原任务或成员已变化，请重新发送完整要求": "The original task or team changed. Send the full requirements again.",
      "请刷新当前群聊": "Refresh this group chat.",
      "未找到这次协作": "This collaboration could not be found.",
      "进度已更新，请确认最新要求": "Progress has changed. Check the latest requirements.",
      "最多补充 5 次，每次 1 至 2000 字": "You can add up to five notes of 1 to 2,000 characters each.",
      "本次协作进行中，结束后再修改成员或协作方式": "Wait for this task to finish before changing members or the collaboration mode.",
      "请先在群设置中更换汉堡分工或关闭汉堡模式": "Reassign the Burger roles or turn off Burger mode in group settings first.",
      "项目、任务或成员已变化，请核对后重新发起": "The project, task or team changed. Check the details before starting again.",
      "本次协作标记已失效，请重新选择协作方式": "The draft marker has expired. Choose a collaboration mode again.",
      "原任务已变化，请刷新后重试": "The original task changed. Refresh and try again.",
      "请写下本次任务要求": "Enter the instructions for this task.",
      "请先查看原协作进度": "Check the original task’s progress first.",
      "成员已变化，请核对协作分工": "The team changed. Check the assigned roles.",
      "本机助手仅支持文字，请粘贴必要内容或改选模型 Bot 执行": "Local assistants accept text only. Paste the relevant text or select a model Bot to execute.",
      "本次结果未包含最新补充。": "This result does not include your latest note.",
      "交稿时收到了新要求，请按最新补充继续。": "A new request arrived during submission. Continue with the latest note.",
      "返工后稿件没有变化，已停止自动重试。": "The draft did not change. Automatic retries have stopped.",
      "要求或稿件已有变化，旧稿的验收不再适用。": "The requirements or draft changed. The previous review no longer applies.",
      "请补充验收资料": "Provide the materials needed for review.",
      "缺少明确结论或核验依据，请查看验收记录。": "The conclusion or evidence is missing. Check the review record.",
      "普通": "Standard",
      "汉堡": "Burger",
      "土豆姐": "Potato",
      "汉堡 + 土豆姐": "Burger + Potato",
      "汉堡模式": "Burger mode",
      "土豆姐模式": "Potato mode",
      "三位 Bot 分别负责策划、执行和验收，可用同一模型。": "Three Bots plan, execute and review. They can share a model.",
      "遇到分歧先比较小样，再验证成品。": "Compare samples when options differ, then check the result.",
      "参考 Pstack · 指挥官独立适配": "Adapted independently by Commander from Pstack",
      "策划": "Planner",
      "执行": "Executor",
      "验收": "Reviewer",
      "验收时机": "Review timing",
      "自动选择": "Automatic",
      "简单文字任务交稿后审，复杂任务先试读小样。通常分 4 或 6 步。": "Simple text tasks go straight to final review. Other tasks include a sample, usually four or six steps in total.",
      "边做边审": "During the work",
      "交稿后审": "After submission",
      "先用土豆姐": "Use Potato for now",
      "调整成员": "Change members",
      "请先选择一位模型 Bot 担任主管。": "Choose a model Bot as supervisor first.",
      "还差 2 位成员，至少一位须是模型 Bot。": "Add two more members, including at least one model Bot.",
      "还差 1 位模型 Bot 负责验收。": "Add one model Bot to review the work.",
      "还差 1 位成员负责执行，可用本机助手。": "Add one more member to execute. A local assistant can do this.",
      "请选择不同的 Bot 负责执行和验收。": "Choose different Bots to execute and review.",
      "CLI 跳过小样，交稿后验收。仅在本群已允许 CLI 自动返工时才能再交稿。": "A CLI skips samples and is reviewed after submission. Further drafts require automatic CLI revisions to be enabled in this group.",
      "中栏群头像跟随本次协作方式，任务结束后恢复群默认。": "The middle column shows the mode for this task. The group avatar returns to its default when the task ends.",
      "保存协作方式": "Save collaboration",
      "尚未保存": "Not saved",
      "已保存群默认协作方式": "Default collaboration saved",
      "请先在群设置中调整汉堡分工或关闭汉堡模式。": "Reassign the Burger roles or turn off Burger mode in group settings first.",
      "选 3 位或更多成员，其中至少 2 位是模型 Bot。": "Choose at least three members, including two model Bots.",
      "下一步可调整协作方式。": "You can change the mode in the next step.",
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
      "CLI 工作区写入": "CLI workspace writes",
      "允许 CLI 成员写入工作区": "Allow CLI members to write to the workspace",
      "请先关联工作区，再放行写入。": "Link a workspace before granting write access.",
      "已放行：Codex 在 workspace-write 沙箱内运行，Claude Code 自动接受工作区内的文件编辑。关闭后下一条消息起恢复只读。": "Allowed: Codex runs in the workspace-write sandbox and Claude Code accepts file edits in the workspace. Turning this off restores read-only from the next message.",
      "默认只读。放行后，本群的 Codex 与 Claude Code 可在关联工作区内创建和修改文件。": "Read-only by default. When allowed, this group's Codex and Claude Code can create and modify files in the linked workspace.",
      "Antigravity CLI 的打印模式本就可写，不受此开关影响。": "Antigravity CLI print mode is already writable and is not controlled by this switch.",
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
      "第 {attempt} 次尝试的部分输出": "Partial output from attempt {attempt}",
      "重试失败投递": "Retry failed deliveries",
      "只重试 {name}": "Retry only {name}",
      "确认重试": "Confirm retry",
      "只重新发送给这位成员，其他人的结果会保留。请先确认上次操作已结束，避免重复写入。": "Only this member receives the task again. Other results are kept. Check that the previous attempt ended to avoid duplicate writes.",
      "重试请求已提交，请稍后查看投递状态": "Retry already submitted. Check delivery status shortly.",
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
      "请只写批注，不附改文。": "Comment only. Do not propose a replacement.",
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
      // Some providers wrap the actual reason in a JSON error envelope.
      // Display text only, and keep non-JSON errors intact.
      const envelope = /^(?:\d{3}:\s*)?(\{.*\})$/su.exec(message)
      if (envelope) {
        try {
          const body = JSON.parse(envelope[1])
          const detail = body?.error?.message ?? body?.message
          if (typeof detail === 'string' && detail.trim()) message = detail.trim()
        } catch { /* A truncated provider error can still be useful. */ }
      }
      const reason = imageErrorReason(message)
      if (reason) return t(imageError) + message.slice(reason.length)
      if (Object.hasOwn(GROUP_EN, message)) return t(message)
      const timeout = /^投递超时：超过 (.+)仍未结束$/u.exec(message)
      const interrupted = /^投递中断：(.+)没有新进展$/u.exec(message)
      const approval = /^等待审批超时：累计等待超过 (.+)$/u.exec(message)
      const match = timeout || interrupted || approval
      if (!match) return message
      const duration = match[1].replace(/(\d+) (分钟|秒)/gu, (_, n, unit) => t('{n} ' + unit, { n }))
      if (approval) return t('等待审批超时：累计等待超过 {duration}', { duration })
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
        'chat.connectPrompt': '请帮我接入 {name}。先只读检查本机和应用自带的程序。已安装就告诉我怎样在指挥官里添加。如果需要安装，请先说明官方来源、安装位置和具体改动，等待我确认，不要直接安装。不要读取登录凭证或改动其他工具。',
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
        'status.missing': '未找到程序',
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
        'chat.connectPrompt': 'Help me connect {name}. Start with a read-only check for local and bundled executables. If already installed, explain how to add it in Commander. Otherwise show the official source, install location and proposed changes. Wait for my confirmation before installing. Do not read credentials or modify other tools.',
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
        'status.missing': 'Program not found',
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
      if (existing?.rel === 'stylesheet') return
      const style = document.createElement('link')
      style.id = STYLE_ID
      style.rel = 'stylesheet'
      style.href = '/conductor/client.css'
      style.fetchPriority = 'high'
      style.onerror = () => style.remove()
      if (existing) existing.replaceWith(style)
      else document.head.appendChild(style)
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

    // Sheet order is independent of saved CREW indices. The last cell in the
    // original sheet belongs to the captain and must never represent a CLI.
    const crewPortraits = new Map()
    function registerCrewSheet(file, columns, rows, cell, diameter, ids) {
      ids.forEach((id, index) => crewPortraits.set(id, {
        src: '/conductor/assets/' + file,
        style: diskCrop(columns * cell, rows * cell, (index % columns + .5) * cell,
          (Math.floor(index / columns) + .5) * cell, diameter),
      }))
    }
    registerCrewSheet('crew-atlas.webp', 4, 3, 362, 332, [
      'codex', 'claude-code', 'trae', 'cursor',
      'gemini', 'opencode', 'kimi', 'qwen',
      'copilot', 'workbuddy', 'grok',
    ])
    registerCrewSheet('crew-extra.webp', 2, 1, 384, 378, ['antigravity', 'omp'])

    function CrewAvatar({ crew, size = 46 }) {
      const portrait = crewPortraits.get(crew.id)
      return h('span', { className: 'dshc-avatar', style: { width: size, height: size, fontSize: Math.round(size * .46) },
        role: 'img', 'aria-label': t('avatar.alt', { name: crew.name }) },
        h('span', { 'aria-hidden': true }, crew.id === 'omp' ? 'π' : crew.name[0]),
        portrait && h('img', { key: crew.id, className: 'dshc-avatar-atlas', alt: '', ...portrait,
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
      const pillLabel = run !== null ? statusLabel(run) : pillStatus === 'idle' ? t('已检测') : t(`status.${pillStatus}`)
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
        h('div', { className: 'dshc-task' }, run === null ? t(availability?.status === 'available' ? 'connect.found' : 'task.connect') : (run.taskPreview || t('task.empty'))),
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

    const collaborationIcon = value => value?.burger ? value.potato ? 'both' : 'burger' : value?.potato ? 'potato' : ''
    const collaborationLabel = value => t(({ both: '汉堡 + 土豆姐', burger: '汉堡', potato: '土豆姐' })[collaborationIcon(value)] || '普通')
    const collaborationTitle = room => collaborationIcon(room.collaboration) ? room.title + ' · ' + collaborationLabel(room.collaboration) : room.title

    // Keep speaker, progress and recipient portraits independent of the group's default.
    function CollaborationAvatar({ room, size = 28, iconSize = size }) {
      const icon = collaborationIcon(room.collaboration)
      return icon
        ? h('img', { className: 'dshc-collaboration-avatar', width: iconSize, height: iconSize,
          src: '/conductor/assets/modes/' + icon + '.svg', alt: collaborationLabel(room.collaboration), title: collaborationTitle(room) })
        : h(AvatarStack, { members: room.members, leadId: room.leadId, size })
    }

    function collaborationRoster(members, leadId) {
      const team = members.filter(item => item.id !== leadId)
      const reviewers = team.filter(item => item.kind !== 'cli')
      // If only one model remains, reserve it for review.
      const executors = reviewers.length > 1 ? team : team.filter(item => item.kind === 'cli')
      return { reviewers, executors }
    }

    function collaborationDefaults(value, members, leadId) {
      const mode = { burger: Boolean(value?.burger), potato: Boolean(value?.potato) }
      if (!mode.burger) return mode
      const { reviewers, executors } = collaborationRoster(members, leadId)
      const preferredReviewer = reviewers.find(item => item.id === value.reviewerId)
      const executor = executors.find(item => item.id === value.executorId) ||
        executors.find(item => item !== preferredReviewer && item.kind !== 'cli') ||
        executors.find(item => item !== preferredReviewer)
      const reviewer = preferredReviewer && preferredReviewer !== executor ? preferredReviewer : reviewers.find(item => item !== executor)
      const timing = executor?.kind === 'cli' || value.timing === 'final' ? 'final' : value.timing === 'live' ? 'live' : 'auto'
      return { ...mode, executorId: executor?.id || '', reviewerId: reviewer?.id || '', timing }
    }

    function collaborationError(value, members, leadId) {
      if (!value?.burger && !value?.potato) return ''
      if (!members.some(item => item.id === leadId && item.kind !== 'cli')) return t('请先选择一位模型 Bot 担任主管。')
      if (!value.burger) return ''
      if (members.length === 1) return t('还差 2 位成员，至少一位须是模型 Bot。')
      const { reviewers, executors } = collaborationRoster(members, leadId)
      if (!reviewers.length) return t('还差 1 位模型 Bot 负责验收。')
      if (!executors.length) return t('还差 1 位成员负责执行，可用本机助手。')
      if (value.executorId === value.reviewerId || !reviewers.some(item => item.id === value.reviewerId) ||
          !executors.some(item => item.id === value.executorId)) return t('请选择不同的 Bot 负责执行和验收。')
      return ''
    }

    function collaborationSwitch(key, checked, hint, onClick, size = 36) {
      const title = t(key === 'burger' ? '汉堡模式' : '土豆姐模式')
      return h('button', { type: 'button', role: 'switch', className: 'dshc-collaboration-switch',
        name: key, 'aria-checked': checked, 'aria-label': title, onClick },
      h('img', { src: '/conductor/assets/modes/' + key + '.svg', alt: '', width: size, height: size }),
      h('span', null, h('strong', null, title), h('small', null, hint)), h('i', { 'aria-hidden': true }))
    }

    function CollaborationPicker({ value, onChange, members, leadId, compact = false, onInvite }) {
      const mode = collaborationDefaults(value, members, leadId)
      const error = collaborationError(mode, members, leadId)
      const lead = members.find(item => item.id === leadId && item.kind !== 'cli')
      const { reviewers, executors } = collaborationRoster(members, leadId)
      const change = patch => onChange(collaborationDefaults({ ...mode, ...patch }, members, leadId))
      const cli = executors.some(bot => bot.id === mode.executorId && bot.kind === 'cli')
      const toggle = (key, hint) => collaborationSwitch(key, mode[key], t(hint), () => change({ [key]: !mode[key] }), compact ? 30 : 36)
      // Choosing the other role swaps the two models in a single action.
      const role = (key, other, label, options) => h('label', null, t(label),
        h('select', { name: key, value: mode[key], 'aria-label': t(label), onChange: event => {
          const id = event.target.value
          change({ [key]: id, ...(id === mode[other] && { [other]: mode[key] }) })
        } }, ...options.map(bot => option(bot.id, botLabel(bot) + (bot.kind === 'cli' ? ' · CLI' : '')))))
      return h('div', { className: 'dshc-collaboration-picker', 'data-compact': compact || undefined },
        toggle('burger', '三位 Bot 分别负责策划、执行和验收，可用同一模型。'),
        toggle('potato', '遇到分歧先比较小样，再验证成品。'),
        mode.potato && h('small', null, t('参考 Pstack · 指挥官独立适配')),
        error && h('div', { className: 'dshc-collaboration-help' },
          h('p', { role: 'status' }, error),
          onInvite && h('button', { type: 'button', className: 'dshc-text-btn', onClick: onInvite }, t(members.length < 8 ? '添加成员' : '调整成员')),
          lead && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => change({ burger: false, potato: true }) }, t('先用土豆姐'))),
        mode.burger && !error && h('div', { className: 'dshc-collaboration-roles' },
          h('div', null, t('策划'), h('strong', null, botLabel(lead), ' · ', t('主管'))),
          role('executorId', 'reviewerId', '执行', executors),
          role('reviewerId', 'executorId', '验收', reviewers),
          cli ? h('small', null, t('CLI 跳过小样，交稿后验收。仅在本群已允许 CLI 自动返工时才能再交稿。'))
            : h('label', null, t('验收时机'), h('select', { name: 'timing', value: mode.timing, 'aria-label': t('验收时机'),
              onChange: event => change({ timing: event.target.value }) }, option('auto', t('自动选择')), option('live', t('边做边审')), option('final', t('交稿后审')))),
          h('small', null, t(cli || mode.timing === 'final' ? '三位 Bot 都会收到任务。通常分 4 步，返工会增加调用。'
            : mode.timing === 'auto' ? '简单文字任务交稿后审，复杂任务先试读小样。通常分 4 或 6 步。'
              : '三位 Bot 都会收到任务。通常分 6 步，返工会增加调用。'))))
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
      const dismiss = h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('关闭'), onClick: close }, '×')
      return h('dialog', { ref, className: 'dshc-dialog', 'data-side': side || undefined, 'aria-label': title,
        onCancel: e => {
          // A file input also emits a bubbling cancel event when the native
          // picker is dismissed or the same file is chosen again.
          if (e.target !== e.currentTarget) return
          e.preventDefault()
          e.stopPropagation()
          close()
        } },
        h('header', { className: 'dshc-dialog-head' }, side && dismiss, h('h2', null, title), !side && dismiss),
        side ? h('div', { className: 'dshc-dialog-body' }, children) : children)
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

    function BotForm({ bot, initialConnection, bots = [], connections = [], cliAgents = [], run, close, modelOnly, host, rooms, notice }) {
      const [appearance, setAppearance] = React.useState({ avatar: bot?.avatar ?? null })
      const kind = bot?.kind || (initialConnection ? 'cli' : 'model')
      const [adding, setAdding] = React.useState(false)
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
          !bot && !modelOnly && h('button', { type: 'button', className: 'dshc-assistant-link dshc-directory-row', 'aria-label': t('添加本机助手'),
            'aria-haspopup': 'dialog', onClick: () => setAdding(true) },
            h(DockIcon, { name: 'terminal', size: 21 }),
            h('span', { className: 'dshc-row-copy' }, h('strong', null, t('添加本机助手')), h('small', null, t('Codex、Claude Code、OpenCode'))),
            h(DockIcon, { name: 'right' })),
          h('div', { className: 'dshc-profile-hero' },
            h(BotAvatar, { bot: profile, size: 52 }),
            h('div', null, h('strong', null, botLabel(profile) || (kind === 'cli' ? t('选择 CLI 连接') : t('选择模型'))), ' ',
              h('span', { className: 'dshc-tag' }, kind === 'cli' ? 'CLI Bot' : 'Bot'),
              h('div', null, h('button', { type: 'button', className: 'dshc-text-btn', 'aria-haspopup': 'dialog', onClick: () => setEditingAvatar(true) }, t('更换头像'))))),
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
              connection && connections.length === 1
                ? h('small', null, t('CLI 连接') + ' · ' + connection.name)
                : h('label', null, t('CLI 连接'), h('select', { value: connectionId, onChange: e => {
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
              bot && host && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => setAdding(true) }, t('添加本机助手'))),
          h(!bot ? 'details' : 'div', { className: 'dshc-assistant-options' },
            !bot && h('summary', null, t('昵称、分工和偏好（可选）')),
            h('div', { className: 'dshc-profile-form' },
              h('div', { className: 'dshc-profile-grid' },
                h('label', null, t('昵称'), h('input', { maxLength: 40, value: nickname, onChange: e => setNickname(e.target.value), placeholder: t('例如小审') })),
                model?.reasoning?.efforts?.length > 0 && h('label', null, t('推理强度'), h('select', { value: effort, onChange: e => setEffort(e.target.value) },
                  option('', t('模型默认')), ...model.reasoning.efforts.map(item => option(item.id, item.name))))),
              h('label', null, t('默认分工'), h('input', { name: 'role', maxLength: 200, defaultValue: bot?.role })),
              h('label', null, t('通用偏好'), h('textarea', { name: 'preference', maxLength: 2000, defaultValue: bot?.preference,
                placeholder: t('例如先给结论，再说明修改理由') })))),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => close() }, t('取消')),
            h('button', { className: 'dshc-btn dshc-btn-primary', disabled: !model && !connection }, bot ? t('保存 Bot') : t('创建 Bot')))),
        adding && h(AssistantPicker, { bots, connections, cliAgents, run, host, rooms, notice,
          onModel: kind === 'model' ? () => setAdding(false) : undefined,
          close: result => { setAdding(false); if (result?.id && !bot) close(result) } }),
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

    function memberActions(open, disabled = false) {
      return h('div', { className: 'dshc-member-actions' },
        h('button', { type: 'button', className: 'dshc-btn', disabled, onClick: () => open('model') },
          h(DockIcon, { name: 'plus' }), t('创建模型 Bot')),
        h('button', { type: 'button', className: 'dshc-btn', disabled, onClick: () => open('assistant') },
          h(DockIcon, { name: 'terminal' }), t('添加本机助手')))
    }

    // Keep the parent form mounted. A model created from the assistant picker
    // returns to that picker on cancel, and is preselected on success.
    function memberDialog(mode, open, options, pick) {
      if (!mode) return null
      const finish = bot => {
        open(!bot?.id && mode === 'assistant-model' ? 'assistant' : null)
        if (bot?.id) pick(bot)
      }
      if (mode === 'assistant') return h(AssistantPicker, { ...options, close: finish, onModel: () => open('assistant-model') })
      const { bots, connections, cliAgents, run, notice } = options
      return h(Dialog, { title: t('创建并选入 Bot'), close: () => finish() },
        h(BotForm, { bots, connections, cliAgents, modelOnly: true, run, close: finish }),
        notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))
    }

    function CreateRoom({ spaces, bots, connections, cliAgents, legacy, initialTitle = '', initialMemberId, initialCollaboration, run, saveBot, close, notice }) {
      const [step, setStep] = React.useState(legacy ? 'review' : 'members')
      const [leadId, setLead] = React.useState('')
      const [members, setMembers] = React.useState(initialMemberId ? [initialMemberId] : [])
      const [template, setTemplate] = React.useState('空白')
      const [customTitle, setTitle] = React.useState(legacy?.title || initialTitle || null)
      const [editedRoles, setEditedRoles] = React.useState({})
      const title = customTitle ?? (template === '空白' ? '' : t(template))
      const [workspaceId, setWorkspace] = React.useState('')
      const [addingBot, setAddingBot] = React.useState(null)
      const [changingLead, setChangingLead] = React.useState(false)
      const [mode, setMode] = React.useState(initialCollaboration)
      const imported = legacy?.ids || []
      const roster = [...new Set([...imported, ...members, leadId].filter(Boolean))]
      const profiles = roster.map(id => bots.find(bot => bot.id === id)).filter(Boolean)
      const pickedLeads = profiles.filter(bot => bot.kind !== 'cli')
      const leadOptions = (legacy || (step === 'review' && !pickedLeads.length)) && roster.length < 8
        ? bots.filter(bot => bot.kind !== 'cli') : pickedLeads
      const lead = bots.find(bot => bot.id === leadId)
      const collaboration = collaborationDefaults(mode, profiles, leadId)
      const modeError = collaborationError(collaboration, profiles, leadId)
      const preview = { title: title.trim() || t('群聊会话'), collaboration, members: profiles, leadId }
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
        if (!bots.some(bot => bot.id === id && bot.kind !== 'cli')) return
        setLead(id)
        setMembers(picked => [...new Set([...picked.filter(member => member !== id), leadId].filter(Boolean))])
        setChangingLead(false)
      }
      const save = async event => {
        event.preventDefault()
        if (step === 'members') {
          if (!roster.length || (roster.length === 8 && !leadOptions.length)) return
          if (!leadId && leadOptions.length) chooseLead(leadOptions[0].id)
          setStep('review')
          return
        }
        if (!lead || lead.kind === 'cli' || modeError) return
        const name = title.trim() || profiles.map(bot => bot.nickname || bot.modelName).join('、').slice(0, 60) || t('群聊会话')
        const payload = { title: name, workspaceId, leadId, memberIds: members, legacyId: legacy?.id }
        if (collaboration.burger || collaboration.potato) payload.collaboration = collaboration
        if (Object.keys(roles).length) payload.roles = roles
        if (!legacy && template !== '空白') {
          payload.template = template
          payload.templateLeadRole = t('统筹分工并汇总结论')
          payload.templateMemberIds = Object.keys(roles).filter(id => editedRoles[template]?.[id] === undefined)
        }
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
              collaborationIcon(collaboration) && h('div', { className: 'dshc-collaboration-preview' },
                h(CollaborationAvatar, { room: preview, size: 32 }),
                h('div', null, h('strong', null, collaborationLabel(collaboration)), h('small', null,
                  collaboration.burger && (roster.length < 3 || pickedLeads.length < 2)
                    ? t('选 3 位或更多成员，其中至少 2 位是模型 Bot。') : t('下一步可调整协作方式。')))),
              bots.length ? h(BotPicker, { bots, selected: roster, label: t('选群成员'), searchable: true, limit: 8, onPick: setPicked })
                : h('p', null, t('先创建一只 Bot，就可以开始建群。')),
              !!roster.length && !leadOptions.length && h('small', { role: 'status' },
                t('本机助手可以接任务。请选择一位模型 Bot 当主管。')))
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
              h('section', { className: 'dshc-settings-block dshc-collaboration-settings', 'aria-label': t('群默认协作方式') },
                h('div', { className: 'dshc-collaboration-preview' },
                  h(CollaborationAvatar, { room: preview, size: 24, iconSize: 42 }),
                  h('div', null, h('h3', null, t('群默认协作方式')), h('small', { role: 'status' }, collaborationLabel(collaboration)))),
                h(CollaborationPicker, { value: collaboration, onChange: setMode, members: profiles, leadId,
                  onInvite: legacy ? roster.length < 8 ? () => setAddingBot('model') : undefined : () => setStep('members') })),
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
          roster.length < 8 ? memberActions(setAddingBot) : h('small', { role: 'status' }, t('群成员已满（8/8）')),
          legacy && h('p', null, t('升级后仍可在群详情查看旧消息和任务卡。')),
          h('footer', { className: 'dshc-dialog-actions' },
            step === 'review' && !legacy && h('button', { type: 'button', className: 'dshc-btn', onClick: () => setStep('members') }, t('上一步')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
            h('button', { className: 'dshc-btn dshc-btn-primary', disabled: step === 'members'
              ? !roster.length || (roster.length === 8 && !leadOptions.length) : !lead || lead.kind === 'cli' || !!modeError },
              step === 'members' ? t('下一步') : legacy ? t('升级并打开') : t('创建并打开')))),
        memberDialog(addingBot, setAddingBot, { bots, connections, cliAgents, run: saveBot, selectedIds: roster, notice }, bot => {
          if (roster.includes(bot.id) || roster.length >= 8) return
          if (step === 'review' && !leadId && bot.kind !== 'cli') setLead(bot.id)
          else setMembers(list => [...new Set([...list, bot.id])])
        }))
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

    // Only snapshot reads have a deadline. Never time out and replay a
    // command that the host may already have accepted. Race cancellation
    // against the whole read, including a stalled or non-abortable JSON body.
    async function readStatus(read, signal) {
      const timeout = new AbortController()
      const request = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal
      request.throwIfAborted()
      let cancel
      const cancelled = new Promise((_, reject) => {
        cancel = () => reject(request.reason)
        request.addEventListener('abort', cancel)
      })
      const timer = setTimeout(() => timeout.abort(Error(t('任务状态暂时无法更新'))), 4 * POLL_MS)
      try {
        return await Promise.race([cancelled, read(request)])
      } finally {
        clearTimeout(timer)
        request.removeEventListener('abort', cancel)
      }
    }

    function useNativeData(sessionId, enabled = true, view = 'view', filter) {
      const [data, setData] = React.useState(null)
      const scope = filter ? JSON.stringify([sessionId, view, filter]) : ''
      const controls = useNativeCommand()
      const [readError, setReadError] = React.useState('')
      const disconnected = React.useRef(false)
      const refresh = React.useRef(null)
      React.useEffect(() => {
        if (!enabled) return
        let live = true
        let active
        // Reset the token on each mount or session change. A late response must
        // never advance the token without applying the corresponding snapshot.
        let ifRevision = ''
        const load = async () => {
          if (!live) return
          active?.abort()
          const request = active = new AbortController()
          try {
            const result = await readStatus(signal => sessionId ? nativePost(view === 'header' ? 'view' : view, {
              ...filter, roomId: sessionId, ifRevision, ...(view === 'header' && { headerOnly: true }),
            }, signal) : api('/native/list', { signal }), request.signal)
            if (!live || request !== active) return
            if (disconnected.current) { disconnected.current = false; setReadError('') }
            if (result.unchanged) return
            ifRevision = result.revision || ''
            setData(scope ? { scope, result } : result)
          } catch (error) {
            if (live && request === active) {
              disconnected.current = true
              setReadError(error.message || t('任务状态暂时无法更新'))
            }
          } finally { if (request === active) active = undefined }
        }
        refresh.current = load
        load()
        roomChanges.add(load)
        const timer = sessionId && setInterval(() => { if (!active && document.visibilityState !== 'hidden') load() }, POLL_MS)
        return () => {
          live = false
          active?.abort()
          refresh.current = null
          if (timer) clearInterval(timer)
          roomChanges.delete(load)
        }
      }, [sessionId, enabled, view, scope])
      // During a selection change never render the previous manuscript under its new title.
      return { data: data?.scope ? data.scope === scope ? data.result : null : data, ...controls,
        stale: Boolean(readError), notice: controls.notice || readError, reload: () => refresh.current?.() }
    }

    function useNativeCommand() {
      const [notice, setNotice] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const inFlight = React.useRef(false)
      const run = async (action, payload, signal) => {
        if (inFlight.current) return null
        inFlight.current = true
        // The assistant picker has its own pending state. Keep its close
        // control usable inside a parent fieldset while checking a program.
        const checkingProgram = action === 'assistant-add' || action === 'cli-relink'
        if (!checkingProgram) setBusy(true)
        setNotice('')
        try {
          const result = await nativePost(action, payload, signal)
          await Promise.all([...roomChanges].map(refresh => refresh()))
          return result
        } catch (e) {
          if (signal?.aborted) return null
          // The picker owns validation errors. Do not leave them in the group or fleet.
          if (checkingProgram) throw e
          setNotice(e.message)
          return null
        } finally { inFlight.current = false; setBusy(false) }
      }
      return { notice, setNotice, busy, run }
    }

    // Only the desktop bridge can supply a real path. Never submit a file
    // or trust the synthetic C:\fakepath a browser exposes in input.value.
    function ProgramChooser({ select }) {
      const input = React.useRef(null)
      const [failed, setFailed] = React.useState(false)
      const paths = globalThis.__DSH_HOST_PATHS__
      if (typeof paths?.pathFor !== 'function') return null
      const choose = ({ currentTarget }) => {
        const file = currentTarget.files?.[0]
        if (!file) return
        let path
        try { path = paths.pathFor(file) } catch { /* manual entry remains available */ }
        currentTarget.value = ''
        const valid = typeof path === 'string' && Boolean(path.trim())
        setFailed(!valid)
        if (valid) select(path)
      }
      return h('div', null,
        h('input', { type: 'file', hidden: true, ref: input, onChange: choose }),
        h('button', { type: 'button', className: 'dshc-btn', onClick: () => input.current?.click() }, t('选择程序文件')),
        failed && h('p', { role: 'alert', className: 'dshc-group-error' }, t('无法读取位置，请手动填写完整路径。')))
    }

    // Links are curated here. Never use a host-supplied command as a URL.
    const assistantGuides = {
      codex: 'https://developers.openai.com/codex/cli/',
      'claude-code': 'https://code.claude.com/docs/en/quickstart',
      trae: 'https://docs.trae.cn/cli_get-started-with-trae-cli?lang=zh',
      opencode: 'https://opencode.ai/docs/',
      gemini: 'https://geminicli.com/docs/get-started/installation/',
      antigravity: 'https://antigravity.google/docs/getting-started/?app=antigravity&tab=cli',
      cursor: 'https://prod.cursor.com/blog/cli',
      kimi: 'https://moonshotai.github.io/kimi-code/en/guides/getting-started.html',
      qwen: 'https://github.com/QwenLM/qwen-code',
      copilot: 'https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli',
      workbuddy: 'https://www.codebuddy.cn/docs/cli/quickstart',
      grok: 'https://x.ai/cli',
      omp: 'https://github.com/can1357/oh-my-pi',
    }

    const trialMessages = {
      loading: '正在准备试聊…', sending: '等待助手回复…', success: '试聊成功',
      busy: '这个工具正在试聊，请稍后重试。', stale: '确认已过期或设置已变更，请重新确认。',
      login: '请先在工具里登录，再回来试聊。', quota: '可用额度不足，请检查工具的账户。',
      missing: '没有找到这个工具，请检查安装位置后重试', unsupported: '当前不支持此执行入口',
      timeout: '等待回复超时，可以稍后重试。', cancelled: '已停止试聊。',
      unexpected: '收到了其他内容，未能确认试聊成功。', empty: '没有收到文字回复，请检查工具设置。',
      confirmation: '请先确认试聊内容。', failed: '试聊未成功，请检查登录和网络后重试。',
    }

    // Results are per Bot and launch configuration, in memory only. A probe or
    // a cancelled preview must never mark a Bot as signed in or overwrite a trial.
    const trialHistory = new Map()
    const trialBinding = (bot, connection) => JSON.stringify([bot.connectionId, connection?.agentId,
      connection?.executable, connection?.model, connection?.effort, bot.cliModel, bot.reasoningEffort])
    function latestTrial(bot, connection) {
      const record = trialHistory.get(bot.id)
      return record?.binding === trialBinding(bot, connection) ? record : null
    }
    function rememberTrial(bot, binding, status) {
      if (!trialMessages[status] || ['cancelled', 'busy', 'stale', 'confirmation'].includes(status)) return
      trialHistory.delete(bot.id)
      if (trialHistory.size >= 128) trialHistory.delete(trialHistory.keys().next().value)
      trialHistory.set(bot.id, { binding, status, time: Date.now() })
    }
    function AssistantTrial({ bot, connection, close, recover }) {
      const [result, setResult] = React.useState({ status: 'loading' })
      const request = React.useRef(null)
      const binding = trialBinding(bot, connection)
      const ids = { botId: bot.id, connectionId: bot.connectionId }
      const call = async send => {
        if (request.current) return
        const controller = new AbortController()
        request.current = controller
        setResult({ status: send ? 'sending' : 'loading' })
        try {
          const response = send
            ? await nativePost('assistant-trial', { ...ids, trialId: result.trialId, confirmed: true }, controller.signal)
            : await nativePost('assistant-trial-preview', { ...ids, lang: t('试聊一句') === '试聊一句' ? 'zh' : 'en' }, controller.signal)
          if (controller.signal.aborted) return
          if (send) rememberTrial(bot, binding, response.status)
          setResult(response)
        } catch {
          if (controller.signal.aborted) return
          if (send) rememberTrial(bot, binding, 'failed')
          setResult({ status: 'failed' })
        } finally {
          if (request.current === controller) request.current = null
        }
      }
      React.useEffect(() => {
        call(false)
        return () => { request.current?.abort(); request.current = null }
      }, [bot.id, binding])
      const { status } = result
      const finish = () => { request.current?.abort(); close() }
      const ready = status === 'ready'
      const guide = assistantGuides[connection?.agentId || bot.agentId]
      const waiting = status === 'loading' || status === 'sending'
      return h(Dialog, { title: t('试聊一句'), close: finish },
        h('div', { className: 'dshc-assistant' },
          h('div', { className: 'dshc-profile-hero' }, h(BotAvatar, { bot, size: 44 }), h('strong', null, botLabel(bot))),
          ready ? h(React.Fragment, null,
            h('blockquote', null, result.prompt),
            h('small', null, t('只发送上面这句话，不附带聊天记录或项目文件。工具会使用自己的账户和设置，可能消耗额度。')))
            : h('p', { role: 'status', 'data-ok': status === 'success' }, t(trialMessages[status] || trialMessages.failed)),
          guide && ['quota', 'login'].includes(status) &&
            h('a', { href: guide, target: '_blank', rel: 'noopener noreferrer' }, t('查看官方指引')),
          h('footer', { className: 'dshc-dialog-actions' },
            recover && ['missing', 'failed', 'unsupported', 'timeout'].includes(status) &&
              h('button', { type: 'button', className: 'dshc-text-btn', onClick: recover }, t('检查连接')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: finish },
              t(status === 'success' ? '完成' : status === 'sending' ? '停止试聊' : '取消')),
            !waiting && status !== 'success' && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary',
              onClick: () => call(ready) }, t(ready ? '确认发送' : '重新试聊')))))
    }

    const programSelection = ({ id, agentId, executable }) => ({ id, agentId, expectedExecutable: executable || '' })
    const matchesProgram = (selection, connection) => selection && connection && selection.id === connection.id &&
      selection.agentId === connection.agentId && selection.expectedExecutable === (connection.executable || '')

    // Lookups check executables only. The model catalog, sign-in and message
    // execution are deliberately separate from this read-only path.
    function useAssistantTools(connections, enabled) {
      const [revision, setRevision] = React.useState(0)
      const [checks, setChecks] = React.useState(null)
      const lang = t('试聊一句') === '试聊一句' ? 'zh' : 'en'
      const custom = JSON.stringify(connections.filter(c => c.executable).map(programSelection))
      React.useEffect(() => {
        if (!enabled) return
        const controller = new AbortController()
        const { signal } = controller
        const check = async () => {
          const [standard, ...saved] = await Promise.all([
            nativePost('assistant-setup', { lang }, signal).catch(() =>
              signal.aborted ? {} : api('/availability', { signal }).catch(() => ({}))),
            ...JSON.parse(custom).map(async selection => {
              const value = await nativePost('cli-check', selection, signal).catch(() => ({}))
              return [selection.id, value.availability?.status || 'unknown']
            }),
          ])
          if (!signal.aborted) setChecks({
            custom, agents: new Map((standard.agents || []).map(a => [a.id, a])), connections: new Map(saved),
          })
        }
        // Returning from an installer or guide should not require a second
        // search. Coalesce focus events and leave a typed path untouched.
        let checking = false
        const recheck = async () => {
          if (checking || signal.aborted) return
          checking = true
          try { await check() } finally { checking = false }
        }
        recheck()
        globalThis.window?.addEventListener?.('focus', recheck)
        return () => {
          controller.abort()
          globalThis.window?.removeEventListener?.('focus', recheck)
        }
      }, [custom, revision, enabled, lang])
      const refresh = () => { setChecks(null); setRevision(v => v + 1) }
      return { checks: checks?.custom === custom ? checks : null, refresh }
    }

    function AssistantElapsed({ startedAt }) {
      const [now, setNow] = React.useState(Date.now())
      React.useEffect(() => {
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden') setNow(Date.now())
        }, 1000)
        return () => clearInterval(timer)
      }, [])
      return h('time', null, formatDuration(Math.max(0, now - startedAt)))
    }

    function setupRows(rows) {
      return h('dl', { className: 'dshc-setup-facts' },
        ...rows.filter(row => row && row[1]).map(([label, value]) =>
          h('div', { key: label }, h('dt', null, t(label)), h('dd', null, value))))
    }

    function assistantEntries({ cliAgents, connections, bots, checks, activity }) {
      const entries = []
      for (const agent of cliAgents) {
        const tool = checks?.agents.get(agent.id)
        const candidates = tool?.candidates || []
        const saved = connections.filter(c => c.agentId === agent.id)
        for (const connection of saved.length ? saved : [null]) {
          const linked = connection ? bots.filter(b => b.kind === 'cli' && b.connectionId === connection.id) : []
          const status = (connection?.executable ? checks?.connections.get(connection.id) : tool?.status) || 'unknown'
          for (const bot of linked.length ? linked : [null]) {
            const key = bot ? 'bot:' + bot.id : connection ? 'saved:' + connection.id : 'agent:' + agent.id
            const runs = bot ? activity.filter(a => a.connectionId === connection.id && a.botId === bot.id) : []
            const trial = bot && latestTrial(bot, connection)
            const name = bot ? botLabel(bot) : connection?.name || agent.name
            const action = Boolean(checks && status !== 'available' || trial && trial.status !== 'success')
            entries.push({ key, agent, name, connection, bot, runs, trial, action, status, candidates, plan: tool?.plan })
          }
        }
      }
      return entries
    }

    function AssistantPicker({ bots = [], connections = [], cliAgents = [], rooms = [], selectedIds, room, draftRoom, host,
      run, close, notice, onModel, focusAgent, trialBot, monitorBot, showMonitor = false }) {
      const [panel, setPanel] = React.useState(trialBot ? { kind: 'trial', bot: trialBot } : null)
      const [monitor, setMonitor] = React.useState(showMonitor)
      const [query, setQuery] = React.useState('')
      const [choice, setChoice] = React.useState(monitorBot ? { key: 'bot:' + monitorBot.id } : {})
      const { cliActivity = [], cliActivityStale } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const [added, setAdded] = React.useState(null)
      const [error, setError] = React.useState('')
      const [pending, setPending] = React.useState(false)
      const locked = React.useRef(false)
      const [manual, setManual] = React.useState(null)
      const addition = React.useRef(null)
      React.useEffect(() => () => addition.current?.abort(), [])
      const { checks, refresh } = useAssistantTools(connections, panel?.kind !== 'trial' && !added)
      const chosenRow = React.useRef(null)
      React.useEffect(() => {
        // A newly found tool may have moved from the last section into the first.
        chosenRow.current?.scrollIntoView({ block: 'nearest' })
      }, [checks, monitor, query, choice.key, panel, added])

      const all = assistantEntries({ cliAgents, connections, bots, checks, activity: cliActivity })
      // The row follows the Bot across edits. Its selected executable belongs
      // only to the exact connection and tool displayed when it was chosen.
      const relink = choice.relink
      const stale = Boolean(relink && !all.some(item => item.key === choice.key &&
        (item.bot?.id ?? null) === relink.botId && matchesProgram(relink, item.connection)))
      React.useEffect(() => {
        if (stale && !panel && !pending) {
          setChoice({ key: choice.key })
          setError(t('连接已变更，请重新选择'))
        }
      }, [stale, panel, pending, choice.key])
      const target = room || draftRoom
      const choosing = Boolean(target || selectedIds)
      const present = new Set((target?.members || []).map(m => m.id))
      const selected = new Set([...(selectedIds || []), ...present])
      const full = selected.size >= 8
      const change = next => { setError(''); setPanel(next) }
      const select = (key, stage, extra) => {
        setManual(null)
        setError('')
        setChoice({ key, stage, ...extra })
      }
      const switchMode = (enabled, key) => {
        setMonitor(enabled)
        setQuery('')
        select(key)
      }
      const cancel = done => {
        if (locked.current && !addition.current) return
        addition.current?.abort()
        done()
      }
      const back = () => cancel(() => change(null))
      const dismiss = () => cancel(() => close(added || undefined))
      const perform = async action => {
        if (locked.current) return
        locked.current = true
        setPending(true)
        setError('')
        try { await action() } catch (e) { setError(e.message) }
        finally { locked.current = false; setPending(false) }
      }
      const membership = target => ({ roomId: target.id, expectedEpoch: target.projectEpoch })
      const join = (bot, target) => perform(async () => {
        if (!target || await run('members', { ...membership(target), ids: [bot.id] })) close(bot)
      })
      const chat = bot => perform(async () => {
        if (await openBotChat(host, bot.id)) close(bot)
      })
      const add = (item, extra = {}) => perform(async () => {
        const controller = new AbortController()
        addition.current = controller
        try {
          const result = await run('assistant-add', { agentId: item.agent.id,
            ...(item.connection && { connectionId: item.connection.id }), ...(room && membership(room)), ...extra }, controller.signal)
          if (result?.bot && !controller.signal.aborted) {
            if (choosing) close(result.bot)
            else { change(null); setAdded(result.bot) }
          }
        } finally { addition.current = null }
      })
      const alert = (error || notice) && h('p', { className: 'dshc-group-error', role: 'alert' }, error || notice)
      const btn = (text, onClick, style = 'dshc-btn', disabled = false) =>
        h('button', { type: 'button', className: style, disabled: pending || disabled, onClick }, t(text))
      const primary = 'dshc-btn dshc-btn-primary'
      const addText = room ? '添加并加入' : choosing ? '添加并选入' : '添加'
      const current = added && (bots.find(b => b.id === added.id) || added)
      const success = current && h('div', { className: 'dshc-assistant' },
        h('div', { className: 'dshc-assistant-success', role: 'status' },
          h('span', null, h(BotAvatar, { bot: current, size: 68 }), h(DockIcon, { name: 'check', size: 18 })),
          h('strong', null, t('已添加 {name}', { name: botLabel(current) })),
          h('small', null, t('可以直接私聊，也可以邀请它加入群聊。'))),
        h('div', { className: 'dshc-assistant-choices' },
          btn('打开私聊', () => chat(current), primary),
          btn('加入群聊', () => change({ kind: 'rooms', bot: current }))),
        h('div', { className: 'dshc-assistant-choices' },
          btn('试聊一句', () => change({ kind: 'trial', bot: current }), 'dshc-text-btn'),
          btn('修改昵称和分工', () => change({ kind: 'edit', bot: current }), 'dshc-text-btn')),
        !panel && alert,
        h('footer', { className: 'dshc-dialog-actions' },
          btn('继续添加', () => { setAdded(null); refresh() }, 'dshc-text-btn'), btn('完成', dismiss)))
      const detail = () => {
        if (!panel) return
        const { kind, bot, item } = panel
        const sub = (title, ...content) => h(Dialog, { key: kind, title, close: back },
          h('div', { className: 'dshc-assistant' }, ...content, alert))
        if (kind === 'trial') return h(AssistantTrial, { bot, connection: connections.find(c => c.id === bot.connectionId),
          close: trialBot && !monitor ? () => close() : back,
          recover: () => {
            change(null)
            setAdded(null)
            switchMode(true, 'bot:' + bot.id)
            refresh()
          } })
        if (kind === 'actions') return sub(botLabel(bot),
          btn('检查连接', () => { change(null); select(item.key); refresh() }),
          !choosing && btn('加入群聊', () => change({ kind: 'rooms', bot })),
          btn('试聊一句', () => change({ kind: 'trial', bot })),
          btn('修改昵称和分工', () => change({ kind: 'edit', bot })),
          item.connection && btn('再建一位', () => change({ kind: 'another', item }), 'dshc-btn', full))
        if (kind === 'edit') return sub(t('编辑 Bot'), h(BotForm, { bot, bots, connections, cliAgents, run, close: back }))
        if (kind === 'create') return sub(t('创建群聊'),
          h(CreateRoom, { bots, connections, cliAgents, initialMemberId: bot.id, notice,
            spaces: projectSpaces(host, readNavigation().hiddenWorkspaceIds).filter(space => space.workspaceId),
            close: back, saveBot: run,
            run: async (action, payload) => {
              const result = await run(action, payload)
              if (result?.room) {
                try { await openNativeRoom(host, result.room.id); close(bot) }
                catch (e) { change(null); setError(e.message); return null }
              }
              return result
            } }))
        if (kind === 'rooms') return sub(t('加入群聊'),
          !rooms.length && h('small', null, t('还没有群聊。新建群聊时可以直接选它。')),
          host && btn('创建群聊', () => change({ kind: 'create', bot }), rooms.length ? 'dshc-text-btn' : primary),
          ...rooms.map(target => {
            const member = target.members.some(m => m.id === bot.id)
            const blocked = target.members.length >= 8
            return h('div', { key: target.id, className: 'dshc-assistant-row' },
              h('strong', { className: 'dshc-row-copy' }, target.title),
              btn(member ? '已加入本群' : blocked ? '群成员已满（8/8）' : '加入本群', () => join(bot, target), 'dshc-btn', member || blocked))
          }))
        if (kind === 'another') return sub(t('再建一位'),
          h('small', null, t('共用「{name}」的设置，聊天记录各自保留。', { name: item.connection.name })),
          h('form', { className: 'dshc-profile-form', onSubmit: e => {
            e.preventDefault()
            const nickname = e.currentTarget.elements.nickname.value.trim()
            if (!nickname) return setError(t('请填写昵称'))
            add(item, { nickname, another: true })
          } },
          h('label', null, t('昵称'), h('input', { name: 'nickname', maxLength: 40, required: true, placeholder: t('例如小审') })),
          h('footer', { className: 'dshc-dialog-actions' }, btn('取消', back),
            h('button', { type: 'submit', className: primary, disabled: pending }, t(addText)))))
      }
      if (panel) return detail()
      if (current) return h(Dialog, { key: 'success', title: t('添加完成'), close: dismiss }, success)

      const needle = query.trim().toLowerCase()
      const items = all.filter(({ agent, name, bot, connection }) => (!monitor || bot) &&
        [agent.name, agent.bin, name, bot?.nickname, connection?.name].some(v => v?.toLowerCase().includes(needle)))
      const groups = monitor ? [
        ['需要你处理', items.filter(i => i.action && !i.runs.length)],
        ['进行中', items.filter(i => i.runs.length)],
        ['其他助手', items.filter(i => !i.action && !i.runs.length)],
      ] : [
        ['已添加', items.filter(i => i.bot)],
        ['可以直接添加', items.filter(i => !i.bot && i.status === 'available')],
        ['需要接入', items.filter(i => !i.bot && i.status !== 'available')],
      ]
      // Keep the focused tool in view across a recheck, even when it moves
      // from a missing program to a usable one or vice versa.
      const active = items.find(i => i.key === choice.key)
        || items.find(i => i.agent.id === focusAgent)
        || (!monitor && !choosing && (groups[1][1][0] || groups[2][1][0]))
        || groups.find(([, rows]) => rows.length)?.[1][0]
      const stage = active?.key === choice.key && !stale ? choice.stage : null
      const statusText = status => t(!checks ? '正在查找…' : status === 'available' ? '已找到程序'
        : status === 'unsupported' ? '启动方式不受支持' : status === 'missing' ? '没有找到' : '暂时无法检查')
      const stateOf = item => {
        if (item.runs.length) return ['busy', t('正在处理 {count} 项任务', { count: item.runs.length })]
        if (monitor && cliActivityStale) return ['warn', t('上次未能刷新任务状态')]
        if (!checks || item.status !== 'available') return [item.connection && checks ? 'warn' : '', statusText(item.status)]
        if (item.trial && item.trial.status !== 'success') {
          return ['warn', t(item.trial.status === 'login' ? '需要登录' : '上次试聊未成功')]
        }
        if (monitor) return ['', t('暂无任务')]
        return ['ready', t(item.bot ? '已添加' : !item.connection && item.candidates.length > 1 ? '选择程序位置' : '已找到程序')]
      }
      const statusLine = item => {
        const [tone, label] = stateOf(item)
        return h('small', { className: 'dshc-setup-state', 'data-tone': tone }, label)
      }
      const botFace = (item, size) => h(BotAvatar, { bot: item.bot || { kind: 'cli', agentId: item.agent.id }, size })
      const groupAction = (bot, style) => {
        const used = selected.has(bot.id)
        return btn(used ? present.has(bot.id) ? '已加入本群' : '已选' : room ? '加入本群' : '选入',
          () => join(bot, room), style, used || full)
      }
      const availablePath = item => {
        if (item.connection || !item.candidates.length) return {}
        const first = item.candidates[0]
        return first.source === 'path' ? {} : { executable: first.executable }
      }
      const row = item => {
        const { bot, agent, connection, key, name, status, candidates } = item
        const label = [name, connection?.name, agent.name].filter((v, i, names) => v && names.indexOf(v) === i).join(' · ')
        const quick = !bot && status === 'available' && (connection || candidates.length <= 1)
        return h('div', { className: 'dshc-setup-row', key, role: 'group', 'aria-label': label,
          ref: key === active?.key ? chosenRow : undefined,
          'data-selected': key === active?.key || undefined },
          h('button', { type: 'button', disabled: pending, title: label, className: 'dshc-directory-row',
            'aria-pressed': key === active?.key, onClick: () => select(key) },
            botFace(item, 40),
            h('span', { className: 'dshc-row-copy' }, h('strong', null, name), statusLine(item)),
            !quick && !bot && h(DockIcon, { name: 'right', size: 15 })),
          quick && h('button', { type: 'button', className: 'dshc-text-btn', disabled: pending || full,
            title: t(addText), 'aria-label': t('添加 {name}', { name }), onClick: () => add(item, availablePath(item)) },
            h(DockIcon, { name: 'plus' })),
          bot && !monitor && choosing ? groupAction(bot, 'dshc-btn dshc-assistant-add')
            : bot && h('button', { type: 'button', className: 'dshc-text-btn', 'aria-label': t('{name} 的更多操作', { name }),
              disabled: pending, onClick: () => change({ kind: 'actions', bot, item }) }, h(DockIcon, { name: 'more' })))
      }
      const retry = h('button', { className: 'dshc-text-btn', type: 'button', disabled: pending || !checks, onClick: refresh },
        h(DockIcon, { name: 'refresh' }), t(checks ? '重新查找' : '正在查找…'))
      const note = text => h('small', { className: 'dshc-assistant-note' }, h(DockIcon, { name: 'shield', size: 15 }), t(text))
      const actions = (...children) => h('div', { className: 'dshc-setup-actions' }, ...children)
      const heading = target ? t('添加到「{name}」', { name: target.title }) : monitor ? t('本机助手') : t('添加本机助手')
      const sidebar = h('aside', { className: 'dshc-setup-sidebar' },
        h('label', { className: 'dshc-setup-search' }, h(DockIcon, { name: 'search' }),
          h('input', { type: 'search', value: query, disabled: pending, placeholder: t('搜索助手'), 'aria-label': t('搜索助手'),
            onChange: e => { setQuery(e.target.value); select() } })),
        h('div', { className: 'dshc-setup-list', key: monitor ? 'monitor' : 'add' },
          ...groups.map(([name, rows]) => !rows.length ? null : h('section', { key: name },
            h('h3', null, t(name), h('span', null, rows.length)), ...rows.map(row))),
          !active && h('p', { role: 'status' }, t(needle ? '没有匹配的助手' : '还没有添加本机助手'))),
        h('footer', null,
          monitor ? btn('添加助手', () => switchMode(false), 'dshc-text-btn')
            : onModel && btn('用 DSH 模型创建助手', onModel, 'dshc-text-btn'),
          btn('完成', dismiss)))
      const details = item => {
        const { agent, key, name, candidates, plan, status, connection, bot, trial, runs } = item
        const ready = status === 'available'
        const multiple = !connection && candidates.length > 1
        const crew = CREW.find(c => c.id === agent.id)
        const guide = crew && (plan?.url?.startsWith('https://') ? plan.url : assistantGuides[crew.id])
        const prompt = crew && (plan?.prompt || t('chat.connectPrompt', { name: crew.name }))
        const canDraft = typeof host?.uiWorkspace?.startSession === 'function'
        const openDraft = () => perform(async () => {
          try {
            await host.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' })
            close()
          } catch { setError(t('无法打开对话，请复制请求。')) }
        })
        const copyRequest = () => perform(async () => {
          try {
            await navigator.clipboard.writeText(prompt)
            setChoice({ ...choice, copied: true })
          } catch { setError(t('复制失败，请手动复制正文。')) }
        })
        const program = manual?.key === key && (!connection || matchesProgram(manual, connection)) ? manual.value : ''
        const setProgram = value => setManual({ key, value, ...(connection && programSelection(connection)) })
        const choosePath = executable => {
          if (!connection) return add(item, { executable })
          select(key, 'confirm', { relink: { ...programSelection(connection), botId: bot?.id ?? null, executable } })
        }
        const confirmPath = () => perform(async () => {
          const controller = new AbortController()
          addition.current = controller
          try {
            const result = await run('cli-relink', { ...relink, confirmed: true }, controller.signal)
            if (controller.signal.aborted || !result?.connection) return
            const repaired = { ...relink, expectedExecutable: relink.executable }
            if (!matchesProgram(repaired, result.connection)) throw Error(t('连接已变更，请重新选择'))
            if (relink.botId) trialHistory.delete(relink.botId)
            select(key, 'repaired', { repaired })
            refresh()
          } catch (error) {
            select(key)
            throw error
          } finally { addition.current = null }
        })
        const paths = candidates.filter(c => c.executable !== connection?.executable)
        const pathChoices = paths.length > 0 && h('section', { className: 'dshc-setup-paths' },
          h('h3', null, t(multiple ? '选择要添加的程序' : '找到了其他位置')),
          ...paths.map(candidate => h('button', { key: candidate.executable, type: 'button', className: 'dshc-directory-row',
            disabled: pending || (connection ? Boolean(runs.length) : full), onClick: () => choosePath(candidate.executable) },
            h(DockIcon, { name: 'terminal' }), h('span', { className: 'dshc-row-copy' },
              h('strong', null, candidate.label), h('small', null, candidate.executable)),
            h(DockIcon, { name: 'right', size: 15 }))))
        const trialButton = bot && ready && btn('试聊一句', () => change({ kind: 'trial', bot }), primary, Boolean(runs.length))
        const programInfo = connection?.executable || candidates[0]?.label
        const trialInfo = trial && [t(trialMessages[trial.status]),
          new Date(trial.time).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })].join(' · ')
        const monitorView = bot && h(React.Fragment, null,
          h('h3', null, runs.length ? t('正在处理 {count} 项任务', { count: runs.length })
            : t(cliActivityStale ? '上次未能刷新任务状态' : '当前没有进行中的任务')),
          setupRows([
            ['本机程序', statusText(status)], ['连接名称', connection.name],
            ['上次试聊', trialInfo || t('本次未试聊')],
            runs.length > 0 && [runs.length > 1 ? '最长用时' : '已用时间',
              h(AssistantElapsed, { startedAt: Math.min(...runs.map(run => run.startedAt)) })],
          ]),
          actions(trialButton, retry),
          note('仅统计指挥官群聊和私聊任务。不会在后台试聊。'))
        const choose = bot && !monitor && h(React.Fragment, null,
          h('h3', null, t('已添加 {name}', { name })),
          h('p', null, [agent.name, connection.name, bot.role].filter((s, i, a) => s && a.indexOf(s) === i).join(' · ')),
          actions(choosing ? groupAction(bot, primary) : btn('打开私聊', () => chat(bot), primary),
            !choosing && btn('加入群聊', () => change({ kind: 'rooms', bot })),
            btn('运行状态', () => switchMode(true, key), 'dshc-text-btn')))
        const setupRequest = h(React.Fragment, null,
          h('h3', null, t('预览接入请求')),
          h('blockquote', { className: 'dshc-setup-prompt' }, prompt),
          actions(canDraft && btn('在 DSH 中填写', openDraft, primary),
            btn(choice.copied ? '已复制' : '复制请求', copyRequest, canDraft ? 'dshc-btn' : primary),
            btn('返回', () => select(key), 'dshc-text-btn')),
          note(canDraft ? '只填写草稿，由你发送。完成后回来点「重新查找」。'
            : '复制后粘贴到 DSH 对话里。完成后回来点「重新查找」。'),
          plan && h('section', { className: 'dshc-setup-plan' },
            h('h3', null, t('安装前请核对')),
            setupRows([['程序来源', plan.source], ['安装位置', plan.location], ['所需权限', plan.permission],
              ['具体改动', plan.impact], ['安装步骤', plan.steps], ['安装后检查', plan.verify]]),
            plan.command && h('code', null, plan.command)))
        const help = h(React.Fragment, null,
          h('h3', null, t(status === 'unsupported' ? '启动方式不受支持' : status === 'unknown' ? '暂时无法检查' : '需要帮忙接入吗？')),
          h('p', null, t('让 DSH 先在电脑里找一遍。如果需要安装，它会列出来源和改动，等你确认。')),
          actions(prompt && btn('帮我接入', () => select(key, 'draft'), primary), !(monitor && bot) && retry),
          note('先预览消息，不会直接安装。'))
        const connect = ready && !bot && !multiple && h(React.Fragment, null,
          h('h3', null, t('已找到 {name}', { name: agent.name })),
          programInfo && h('p', null, programInfo),
          actions(btn(addText, () => add(item, availablePath(item)), primary, full), retry),
          note('添加时不会发送消息。首次使用可能需要登录。'))
        const body = stage === 'confirm' ? h(React.Fragment, null,
          h('h3', null, t('更换程序位置？')),
          setupRows([['连接名称', connection.name], ['原位置', relink.expectedExecutable || t('自动查找')], ['新位置', relink.executable]]),
          h('p', null, t('只更换这条连接的程序位置。共用它的助手会一起切换，模型、分工和聊天记录保持不变。')),
          actions(btn('确认更换', confirmPath, primary, Boolean(runs.length)), btn('取消', () => select(key))))
          : stage === 'draft' && !ready && !paths.length ? setupRequest
          : h(React.Fragment, null,
            stage === 'repaired' && matchesProgram(choice.repaired, connection) &&
              h('p', { role: 'status', 'data-ok': true }, t('已更新程序位置')),
            monitor ? monitorView : choose,
            !checks ? h('p', { role: 'status' }, t('正在查找…'))
              : multiple || (!ready && paths.length) ? h(React.Fragment, null, pathChoices, !(monitor && bot) && retry)
              : ready ? connect : help,
            connection && ready && paths.length > 0 && h('details', null,
              h('summary', null, t('更换程序位置')), pathChoices))
        return h('section', { key: key + '/' + (stage || 'home'), className: 'dshc-setup-detail', 'aria-label': name },
          h('button', { type: 'button', className: 'dshc-text-btn dshc-setup-back', disabled: pending, onClick: () => select() },
            h(DockIcon, { name: 'right' }), t('全部助手')),
          h('div', { className: 'dshc-setup-hero' }, botFace(item, 72),
            h('div', null, h('strong', null, name), statusLine(item))),
          checks?.agents.get(agent.id)?.incomplete && h('small', { role: 'status' }, t('部分位置未能检查，已找到的程序仍可使用。')),
          body, alert,
          runs.length > 0 && h('small', null, t('这条连接正在处理任务，请稍后再更换')),
          stage !== 'confirm' && h('div', { className: 'dshc-setup-links' },
            guide && h('a', { href: guide, target: '_blank', rel: 'noopener noreferrer' },
              h(DockIcon, { name: 'paper' }), t('查看官方指引'), h(DockIcon, { name: 'right' })),
            h('details', { onToggle: e => {
              if (e.currentTarget.open && choice.key !== key) setChoice({ key })
            } },
              h('summary', null, h(DockIcon, { name: 'folder' }), t('手动指定程序'), h(DockIcon, { name: 'right' })),
              h('form', { className: 'dshc-profile-form', onSubmit: e => {
                e.preventDefault()
                const executable = e.currentTarget.elements.executable.value.trim()
                if (executable) choosePath(executable)
              } },
                h(ProgramChooser, { select: setProgram }),
                h('label', null, t('程序的完整路径'), h('input', { name: 'executable', required: true,
                  value: program, onChange: e => setProgram(e.target.value),
                  maxLength: 4096, placeholder: '/usr/local/bin/' + (agent.bin || agent.id) })),
                h('button', { type: 'submit', className: primary,
                  disabled: pending || !program.trim() || (connection ? Boolean(runs.length) : full) },
                  t(connection ? '更换程序位置' : addText))))))
      }
      const empty = h('p', { className: 'dshc-setup-empty' }, t(needle ? '没有匹配的助手' : '还没有添加本机助手'))
      return h(Dialog, { key: 'picker', title: heading, close: dismiss },
        h('div', { className: 'dshc-assistant dshc-setup', 'data-detail': Boolean(active && choice.key === active.key) || undefined },
          h('div', { className: 'dshc-segmented', role: 'group', 'aria-label': t('本机助手') },
            ...[false, true].map(value => h('button', { type: 'button', key: String(value), disabled: pending,
              'aria-pressed': monitor === value, onClick: () => switchMode(value) }, t(value ? '运行状态' : '添加助手')))),
          sidebar, active ? details(active) : empty,
          (full || pending) && h('small', { className: 'dshc-setup-notice', role: 'status' },
            t(pending ? '处理中…' : '群成员已满（8/8）'))))
    }

    function CliConnections({ data, run, busy, notice, focusAgent, createBot, editBot, openChat, host, rooms, onModel }) {
      const { bots = [], connections = [], cliAgents = [] } = data
      const { cliActivity = [], cliActivityStale } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const activity = (connection, bot) => {
        const runs = cliActivity.filter(item => item.connectionId === connection.id && (!bot || item.botId === bot.id))
        if (!runs.length) return null
        const time = formatClock(Math.min(...runs.map(item => item.startedAt)))
        return h('small', { className: 'dshc-cli-activity', title: t('最早开始时间 {time}', { time }) },
          t('正在处理 {count} 项任务', { count: runs.length }))
      }
      const saved = focusAgent ? connections.filter(item => item.agentId === focusAgent) : connections
      const entries = saved.map(connection => ({ connection, linked: bots.filter(bot => bot.connectionId === connection.id) }))
      const assistants = entries.flatMap(({ connection, linked }) => linked.map(bot => ({ bot, connection })))
      const [picker, setPicker] = React.useState(null)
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
      // A repair in the picker can replace a path without opening this editor.
      React.useEffect(() => {
        setChecks(previous => {
          const entries = Object.entries(previous)
          const current = entries.filter(([, probe]) => connections.some(c => matchesProgram(probe, c)))
          return current.length === entries.length ? previous : Object.fromEntries(current)
        })
      }, [connections])
      const check = async connection => {
        const probe = programSelection(connection)
        const { id } = probe
        setChecks(previous => ({ ...previous, [id]: probe }))
        const result = await run('cli-check', probe)
        if (result) setChecks(previous => previous[id] === probe
          ? { ...previous, [id]: { ...probe, status: result.availability.status } } : previous)
      }
      const status = { available: t('可执行 · 登录待确认'), missing: t('未找到可执行文件'), unsupported: t('当前不支持此执行入口'), unknown: t('无法确认状态') }
      return h('section', { className: 'dshc-directory dshc-fleet' },
        h('div', { className: 'dshc-directory-head' },
          h('h2', null, cliAgents.find(item => item.id === focusAgent)?.name || t('本机助手')),
          assistants.length > 0 && h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
            onClick: () => setPicker({ showMonitor: true, monitorBot: focusAgent ? assistants[0].bot : undefined }) }, t('运行状态')),
          h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: () => setPicker({}), disabled: busy },
            h(DockIcon, { name: 'plus' }), t('添加本机助手'))),
        cliActivityStale && h('small', { role: 'status' }, t('上次未能刷新任务状态')),
        assistants.length ? h('ul', { className: 'dshc-directory-list', 'aria-label': t('本机助手') },
          ...assistants.map(({ bot, connection }) => h('li', { key: bot.id, className: 'dshc-fleet-assistant' },
            h(BotAvatar, { bot, size: 36 }),
            h('div', { className: 'dshc-row-copy' }, h('strong', { title: botLabel(bot) }, botLabel(bot)),
              activity(connection, bot),
              (connection.name !== botLabel(bot) || bot.role) && h('small', null, [connection.name !== botLabel(bot) && connection.name, bot.role].filter(Boolean).join(' · '))),
            h('div', { className: 'dshc-cli-linked', role: 'group', 'aria-label': botLabel(bot) },
              openChat && h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
                onClick: () => openChat(bot) }, t('打开私聊')),
              editBot && h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
                onClick: () => editBot(bot) }, t('编辑'))),
            h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
              onClick: () => setPicker({ trialBot: bot }) }, t('试聊一句')))))
          : h('p', { className: 'dshc-dialog-note' }, t('选择电脑里已有的工具，就能开始聊天。')),
        h('details', { className: 'dshc-fleet-advanced' },
          h('summary', null, t('高级设置'), h('small', null, t('程序路径、默认模型和任务时限'))),
          h('button', { type: 'button', className: 'dshc-btn', onClick: () => start(), disabled: busy || !cliAgents.length },
            focusAgent && !saved.length ? t('配置连接') : t('＋ 添加连接')),
          saved.length > 0 && h('ul', { className: 'dshc-directory-list', 'aria-label': t('已保存的 CLI 连接') },
          ...entries.map(({ connection, linked }) => {
            const type = cliAgents.find(cli => cli.id === connection.agentId)
            const probe = checks[connection.id]
            return h('li', { className: 'dshc-settings-block', key: connection.id },
              h('div', { className: 'dshc-profile-hero' },
                h(BotAvatar, { bot: { kind: 'cli', agentId: connection.agentId, modelName: type?.name }, size: 40 }),
                h('div', { className: 'dshc-row-copy' }, h('strong', null, connection.name),
                  activity(connection),
                  h('small', null, [type?.name, connection.timeoutMinutes + t(' 分钟'), connection.model].filter(Boolean).join(' · '))),
                h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => check(connection) }, t('检测')),
                h('button', { type: 'button', className: 'dshc-btn', 'aria-label': t('编辑 CLI 连接'), disabled: busy, onClick: () => start(connection) }, t('编辑'))),
              h('small', null, connection.executable || t('通过 PATH 查找 ') + (type?.bin || connection.agentId)),
              createBot && h('div', { className: 'dshc-cli-links' },
                h('small', null, t('已绑定 {count} 个 Bot', { count: linked.length })),
                h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy, onClick: () => createBot(connection) },
                  h(DockIcon, { name: 'plus' }), t('创建 CLI Bot'))),
              probe?.status && matchesProgram(probe, connection) ? h('p', { role: 'status', className: 'dshc-dialog-note' }, status[probe.status])
                : h('small', null, t('尚未手动检测程序位置')))
          }))),
        !editor && !picker && notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
        picker && h(AssistantPicker, { bots, connections, cliAgents, run, notice, host, focusAgent, rooms, onModel,
          trialBot: picker.trialBot, showMonitor: picker.showMonitor, monitorBot: picker.monitorBot, close: () => setPicker(null) }),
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
              h(ProgramChooser, { select: path => { setExecutable(path); setEffortNotice(false) } }),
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
      if (view === 'cli') return h(React.Fragment, null,
        h(CliConnections, { data, run, busy, notice: notice || actionError, host, rooms: data.rooms,
          onModel: showBot, editBot: bot => setDialog({ kind: 'bot', bot }),
          createBot: initialConnection => setDialog({ kind: 'bot', initialConnection }),
          openChat: bot => openBotChat(host, bot.id).catch(e => setActionError(e.message)) }),
        dialog && h(Dialog, { title: dialog.bot ? t('编辑 Bot') : t('创建 Bot'), close },
          h(BotForm, { ...dialog, bots: data.bots, connections: data.connections, cliAgents: data.cliAgents,
            host, rooms: data.rooms, run, close, notice }),
          notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice)))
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
                host, rooms: data.rooms, notice })
                : h(CreateRoom, { spaces, bots: data.bots, connections: data.connections, cliAgents: data.cliAgents,
                  legacy: dialog.legacy, run: open, saveBot: run, close, notice }),
            notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))))
    }

    function reviewText(paragraphs) {
      return paragraphs.map((item, index, all) =>
        item.text + (index === all.length - 1 ? '' : item.separator ?? '\n\n')).join('')
    }

    function reviewComparison(before, after, proposed) {
      // Highlight one changed span without splitting emoji or combining marks.
      const segmenter = Intl.Segmenter && new Intl.Segmenter()
      const split = text => segmenter ? Array.from(segmenter.segment(text), item => item.segment) : Array.from(text)
      const a = split(before), b = split(after)
      const limit = Math.min(a.length, b.length)
      let start = 0, tail = 0
      while (start < limit && a[start] === b[start]) start++
      while (tail < limit - start && a.at(-tail - 1) === b.at(-tail - 1)) tail++
      const row = (parts, tag, label) => h('div', null, h('small', null, label),
        h('span', { className: 'dshc-review-text' }, parts.slice(0, start).join(''),
          h(tag, null, parts.slice(start, parts.length - tail).join('')), parts.slice(parts.length - tail).join('')))
      return h('div', { className: 'dshc-review-v11-compare' }, row(a, 'del', t('原文')), row(b, 'ins', t(proposed ? '建议改文' : '修改后')))
    }

    function reviewComposer(host, roomId) {
      const scope = host.get?.('sessions')?.scope?.(roomId)
      const editor = scope && host.get?.('conversation')?.input?.for?.(scope)
      const state = editor?.state?.getSnapshot()
      const document = editor?.draftSnapshot
      // An empty plain-text draft may still route to a CLI or carry a file chip.
      const occupied = !state || state.draft?.trim() || state.occurrences?.length || state.attachmentIds?.length || state.command ||
        (state.phase && state.phase !== 'plain') || document?.text?.trim() || document?.command ||
        document?.references?.length || document?.quotes?.length || document?.attachmentIds?.length
      return { editor, revision: state?.draftRev, occupied }
    }

    function reviewQueue(paragraphs) {
      const queue = []
      let commentCount = 0
      for (const paragraph of paragraphs) {
        for (const note of paragraph.notes) {
          if (!note.replacement) commentCount++
          else if (!note.kept && !note.accepted && !note.undone && note.revision === paragraph.revision) {
            queue.push({ paragraph, note })
          }
        }
      }
      queue.sort((a, b) => Number(Boolean(a.note.deferred)) - Number(Boolean(b.note.deferred)))
      const pendingIds = new Set(queue.map(item => item.paragraph.id))
      return { queue, pendingIds, commentCount }
    }

    function reviewDirectory(paragraphs, { pendingIds, pendingCount, commentCount, changedIds }, select, selectedId) {
      const changed = paragraphs.filter(p => p.undo || changedIds?.includes(p.id))
      const link = (p, label) => h('button', { type: 'button', key: p.id, className: 'dshc-text-btn',
        'aria-current': p.id === selectedId || undefined, onClick: () => select(p.id) },
      t(label, { n: paragraphs.indexOf(p) + 1 }))
      if (!pendingCount && !commentCount && !changed.length) return null
      return h('div', { className: 'dshc-review-directory' },
        (pendingCount > 0 || commentCount > 0) && h('div', null,
          pendingCount > 0 && h('strong', null, t('{paragraphs} 段有 {count} 条建议', { paragraphs: pendingIds.size, count: pendingCount })),
          commentCount > 0 && h('small', null, t('{count} 条批注', { count: commentCount })),
          ...paragraphs.filter(p => pendingIds.has(p.id)).map(p => link(p, '第 {n} 段建议'))),
        changed.length > 0 && h('div', null, h('strong', null, t('本轮改动')), ...changed.map(p => link(p, '第 {n} 段改动'))))
    }

    function RoomReview({ room, host, draftSource, openReceipt, onLocation, active = true }) {
      const delivery = draftSource?.roundKey ? draftSource : null
      const [draftId, setDraftId] = React.useState(draftSource?.reviewId || '')
      const [paragraphId, setParagraphId] = React.useState(draftSource?.paragraphId || '')
      const [noteId, setNoteId] = React.useState(draftSource?.noteId || '')
      const [archivedId, setArchivedId] = React.useState('')
      const [resumeId, setResumeId] = React.useState('')
      const { data, busy, notice, run } = useNativeData(room.id, true, 'review-view',
        { scoped: true, reviewId: draftId, roundKey: delivery?.roundKey, expectedEpoch: room.projectEpoch })
      // Looking up an older draft must not remount the active editor or lose
      // an unsaved comment. Only the expanded archive needs a body.
      const archive = useNativeData(room.id, Boolean(archivedId), 'review-view',
        { scoped: true, archivedOnly: true, archivedId, expectedEpoch: room.projectEpoch })
      const [adding, setAdding] = React.useState(delivery || typeof draftSource === 'string' ? 'source' : '')
      const [noteRevision, setNoteRevision] = React.useState(null)
      const [replyTo, setReplyTo] = React.useState(null)
      const [editing, setEditing] = React.useState(null)
      const [routing, setRouting] = React.useState(null)
      const [copied, setCopied] = React.useState('')
      const [error, setError] = React.useState('')
      const reviews = data?.room.reviews || []
      const archived = data?.room.archivedReviews || []
      const linked = delivery && reviews.find(item => item.roundKey === delivery.roundKey)
      const addingDraft = adding === 'new' || (adding === 'source' && Boolean(data) && !linked)
      const draft = draftId ? reviews.find(item => item.id === draftId) : delivery ? linked : reviews.at(-1)
      const evidence = draft?.roundKey && (data?.room.evidence || room.recentDeliveries?.find(item =>
        item.key === draft.roundKey && item.deliveryId === draft.deliveryId))
      const version = draft?.version || 1
      const confirmed = draft?.confirmedVersion === version
      const { queue, pendingIds, commentCount } = reviewQueue(draft?.paragraphs || [])
      const pending = item => pendingIds.has(item.id)
      const readOnly = confirmed && !queue.length && draft?.roundKey && room.latestRound?.key &&
        draft.roundKey !== room.latestRound.key && draft.id !== resumeId
      const selected = draft?.paragraphs.find(item => item.id === paragraphId)
        || (!paragraphId && draft?.roundKey === delivery?.roundKey && draft?.paragraphs[draftSource?.paragraphIndex])
        || queue[0]?.paragraph
        || draft?.paragraphs.find(item => item.id === draft.changedId) || draft?.paragraphs[0]
      const index = draft?.paragraphs.indexOf(selected)
      const suggestions = queue.filter(item => item.paragraph === selected).map(item => item.note)
      const focused = suggestions.find(item => item.id === noteId) || suggestions[0]
      const location = selected && { reviewId: draft.id, roundKey: draft.roundKey, deliveryId: draft.deliveryId,
        paragraphId: selected.id, paragraphIndex: index, noteId: focused?.id }
      React.useEffect(() => {
        if (location && (data.room.projectEpoch == null || data.room.projectEpoch === room.projectEpoch)) onLocation?.(location)
      }, [draft?.id, selected?.id, focused?.id, index])
      const reviewers = room.members.filter(bot => bot.kind !== 'cli')
      const roster = JSON.stringify(room.members.map(bot => [bot.id, bot.kind, bot.mention]))
      const current = React.useRef(null)
      const proposal = React.useRef(null)
      const [moveToNext, setMoveToNext] = React.useState(false)
      React.useEffect(() => {
        if (!moveToNext) return
        setMoveToNext(false)
        const target = proposal.current || current.current
        target?.focus({ preventScroll: true })
        target?.scrollIntoView({ block: 'nearest' })
      }, [moveToNext])
      React.useEffect(() => {
        // Only preload the parser. Validation and insertion happen together on a
        // fresh click, never in an import callback after the dialog was closed.
        if (!editing?.botId || routing !== null) return
        let live = true
        recipientModule ??= import('/conductor/conductor-recipients.js')
        recipientModule.then(module => { if (live) setRouting(module) }, () => { if (live) setRouting(false) })
        return () => { live = false }
      }, [editing?.botId, routing])
      React.useEffect(() => {
        // Keep the same paragraph in focus while comments arrive or a suggestion is accepted.
        if (!selected) return
        setDraftId(draft.id)
        setParagraphId(selected.id)
        const button = current.current
        if (!button) return
        const list = button.parentNode
        const top = button.offsetTop - list.offsetTop
        if (top < list.scrollTop || top + button.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top
      }, [draft?.id, selected?.id])
      React.useEffect(() => {
        if (!copied) return
        const timer = setTimeout(() => setCopied(''), 1800)
        return () => clearTimeout(timer)
      }, [copied])
      const changeParagraph = (id, note = '') => {
        setParagraphId(id); setNoteId(note); setReplyTo(null); setNoteRevision(null); setError('')
      }
      const update = (action, fields) => {
        setError('')
        return run(action, { roomId: room.id, expectedEpoch: room.projectEpoch, ...fields })
      }
      const { confirm, invitation, dialog } = useDraftConfirmation(room, { reviewId: draft?.id, version }, confirmed, update,
        { active, busy, notice, pendingCount: queue.length, tasks: evidence?.tasks, unavailable: Boolean(draft?.deliveryId && !evidence) })
      if (data?.room.projectEpoch != null && data.room.projectEpoch !== room.projectEpoch) {
        return h('p', { role: 'alert', className: 'dshc-group-error' }, t('项目关联已变更，请刷新后重试'))
      }
      const submit = (event, action, fields, done) => {
        event.preventDefault()
        const values = Object.fromEntries(new FormData(event.currentTarget))
        if (values.replacement && /\n[\t \r]*\n/.test(values.replacement.trim())) {
          setError(t('请保留为一个段落，去掉段间空行。'))
          return
        }
        return update(action, { ...values, ...fields }).then(result => {
          if (result) done(result)
        })
      }
      const copy = async () => {
        setError('')
        try {
          await navigator.clipboard.writeText(reviewText(draft.paragraphs))
          setCopied(draft.id + '/' + version)
        } catch { setError(t('复制失败，请手动复制正文。')) }
      }
      const openEdit = bot => {
        changeParagraph(selected.id, focused?.id)
        setEditing({ id: selected.id, version, revision: selected.revision, text: selected.text, value: bot ? '' : selected.text,
          ...(bot && { botId: bot.id, roster, epoch: room.projectEpoch, composer: reviewComposer(host, room.id) }) })
      }
      const closeEdit = () => { setEditing(null); setError('') }
      const changed = editing && (editing.id !== selected?.id || editing.revision !== selected.revision || editing.version !== version)
      const invalid = editing && !editing.botId && /\n[\t \r]*\n/.test(editing.value.trim())
      const reviewer = reviewers.find(bot => bot.id === editing?.botId)
      const waiting = editing?.botId && editing.value.includes('@') && routing === null
      const saveEdit = async event => {
        event.preventDefault()
        if (changed || invalid || busy || waiting || event.currentTarget?.isConnected === false) return
        if (!editing.botId) {
          if (await update('review-edit', { paragraphId: editing.id, revision: editing.revision, replacement: editing.value.trim() })) closeEdit()
          return
        }
        if (!reviewer) return
        setError('')
        try {
          if (room.projectEpoch !== editing.epoch) throw Error(t('项目关联已变更，请刷新后重试'))
          if (roster !== editing.roster) throw Error(t('点名的 Bot 已变更，请重新选择。'))
          const request = editing.value.trim()
          // A short, visible reference is enough to bind this request to one
          // paragraph. The worker gets tool instructions in its private context.
          const shortId = draft.id.slice(0, 8)
          const ref = reviews.some(item => item.id !== draft.id && item.id.startsWith(shortId)) ? draft.id : shortId
          const prompt = '@' + reviewer.mention + ' ' + t('【稿件 #{id} · v{version} · 第 {n} 段】',
            { id: ref, version, n: index + 1 }) + ' ' + t(editing.comment
            ? '请只写批注，不附改文。'
            : '请只修改这一段，保留其他内容。') + (request ? '\n' + request : '')
          if (request.includes('@')) {
            if (!routing) throw Error(t('recipients.unavailable'))
            const ids = routing.draftRecipients(prompt, room.members, null)
            if (ids.length !== 1 || ids[0] !== reviewer.id) throw Error(t('修改要求中请勿点名其他成员。'))
          }
          const composer = reviewComposer(host, room.id)
          if (composer.occupied) throw Error(t('请先处理群聊发送栏里的内容。'))
          if (composer.editor !== editing.composer.editor || composer.revision !== editing.composer.revision) {
            throw Error(t('草稿已变化，请重新选择。'))
          }
          appendRoomDraft(host, room.id, prompt)
          await openNativeRoom(host, room.id)
          closeEdit()
        } catch (failure) { setError(failure.message) }
      }
      const source = adding === 'source' ? (delivery ? delivery.text : draftSource) : ''
      const undo = selected?.undo?.revision === selected?.revision ? selected?.undo : null
      const activeNote = note => note.id === undo?.noteId || (!note.kept && !note.accepted && !note.undone && note.revision === selected.revision)
      const earlier = selected?.notes.filter(note => !activeNote(note)) || []
      const author = selected?.notes.find(note => note.id === undo?.noteId)?.botId ||
        (selected?.revision === 0 && evidence?.coordinatorId)
      const decide = async (action, note) => {
        const accept = action === 'review-accept'
        const result = await update(action, { paragraphId: selected.id, noteId: note.id,
          ...(!accept && { revision: selected.revision }) })
        if (!result) return
        // Accepting supersedes every other proposal based on this paragraph.
        // Keeping and deferring affect only the chosen candidate.
        const next = queue.find(entry => accept ? entry.paragraph !== selected : entry.note.id !== note.id)
        if (next) {
          changeParagraph(next.paragraph.id, next.note.id)
          setMoveToNext(true)
        }
      }
      const renderNote = note => {
        const bot = room.members.find(item => item.id === note.botId)
        const latest = undo?.noteId === note.id
        const applicable = suggestions.includes(note)
        const status = note.undone ? t('已撤回') : note.accepted ? t('已改') : note.kept ? t('已保留原文')
          : !activeNote(note) ? t(note.replacement ? '原文已变，请重新核对' : '旧版本')
            : applicable ? t(note.deferred ? '稍后处理' : '待确认') : t('批注意见')
        return h('article', { key: note.id, className: 'dshc-review-note', 'data-accepted': note.accepted || undefined,
          'data-selected': note === focused || undefined, onFocus: applicable ? () => setNoteId(note.id) : undefined,
          ...(note === focused && { ref: proposal, tabIndex: -1 }) },
          h('header', null, bot && h(BotAvatar, { bot, size: 22 }),
            h('strong', null, bot ? botLabel(bot) : note.botId ? t('已离群的 Bot') : t('你')), h('small', { className: 'dshc-tag' }, status)),
          !note.manual && h('p', { className: 'dshc-review-text' }, note.text),
          latest ? reviewComparison(undo.text, selected.text, false) : applicable ? reviewComparison(selected.text, note.replacement, true)
            : note.replacement && h('blockquote', { className: 'dshc-review-text' }, note.replacement),
          ...note.replies.map(reply => h('p', { key: reply.id, className: 'dshc-review-text' }, h('strong', null, t('你 ')), reply.text)),
          !readOnly && h('div', { className: 'dshc-review-v11-actions' },
            applicable && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: busy,
              onClick: () => decide('review-accept', note) }, t('采纳')),
            applicable && h('button', { type: 'button', className: 'dshc-btn', disabled: busy,
              onClick: () => decide('review-keep', note) }, t('保留原文')),
            applicable && !note.deferred && h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
              onClick: () => decide('review-defer', note) }, t('稍后处理')),
            latest && h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
              onClick: () => update('review-undo', { paragraphId: selected.id, noteId: note.id, revision: undo.revision }) }, t('撤回这次修改')),
            h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => { setNoteRevision(null); setReplyTo(note.id) } }, t('回复'))),
          replyTo === note.id && h('form', { className: 'dshc-profile-form dshc-review-form',
            onSubmit: event => submit(event, 'review-reply', { paragraphId: selected.id, noteId: note.id }, () => setReplyTo(null)) },
            h('label', null, t('续批'), h('textarea', { name: 'text', maxLength: 2000, required: true, rows: 2, autoFocus: true })),
            h('button', { className: 'dshc-btn', disabled: busy }, t('保存回复'))))
      }
      return h('section', { className: 'dshc-review', 'aria-label': t('稿件批点') },
        h('header', { className: 'dshc-review-head dshc-review-v11-bar' },
          draft && h('label', null, t('审校稿'), h('select', { value: draft.id, onChange: event => { setDraftId(event.target.value); changeParagraph('') } },
            ...reviews.map(item => option(item.id, item.title)))),
          h('button', { type: 'button', className: 'dshc-btn', onClick: () => setAdding('new') }, t('＋ 添加审校稿'))),
        !data && h('p', { role: 'status' }, notice || t('正在读取稿件…')),
        archived.length > 0 && h('details', { className: 'dshc-review-notes', onToggle: event => {
          if (event.target === event.currentTarget && !event.currentTarget.open) setArchivedId('')
        } },
          h('summary', null, t('历史审校稿（只读）'), ' · ', archived.length),
          ...archived.map(item => h('details', { key: item.id, className: 'dshc-review-note',
            open: item.id === archivedId, onToggle: event => {
              if (event.currentTarget.open && item.id !== archivedId) setArchivedId(item.id)
              else if (!event.currentTarget.open && item.id === archivedId) setArchivedId('')
            } },
            h('summary', null, item.title),
            item.id === archivedId && !archive.data && h('p', { role: 'status' }, archive.notice || t('正在读取稿件…')),
            ...(item.paragraphs || archive.data?.room.archivedReviews?.find(row => row.id === item.id)?.paragraphs || [])
              .map(section => h('section', { key: section.id },
              h('p', { className: 'dshc-review-text' }, section.text),
              ...section.notes.map(note => h('blockquote', { key: note.id, className: 'dshc-review-text' },
                h('p', null, note.manual ? t('自己改') : note.text),
                note.replacement && h('p', null, note.undone ? t('已撤回') : note.accepted ? t('已改') : t('建议'), ' · ', note.replacement),
                ...note.replies.map(reply => h('p', { key: reply.id }, t('你 '), reply.text))))))))),
        data && !draft && h('p', null, t('粘贴一份稿件，或从 Bot 的长回复中选稿。按空行分段，批注会附在对应段落。')),
        addingDraft && h(Dialog, { title: t('添加审校稿'), close: () => setAdding('') },
          h('form', { className: 'dshc-profile-form', onSubmit: event => submit(event, 'review-create',
            adding === 'source' && delivery ? { roundKey: delivery.roundKey, deliveryId: delivery.deliveryId } : {}, result => {
              setDraftId(result.reviewId); changeParagraph(''); setAdding('')
            }) },
          h('label', null, t('稿件名称'), h('input', { name: 'title', maxLength: 80, defaultValue: adding === 'source' ? delivery?.title : '' })),
          h('label', null, t('稿件正文'), h('textarea', { name: 'text', maxLength: 24000, rows: 9, required: true, defaultValue: source,
            readOnly: adding === 'source' && Boolean(delivery),
            placeholder: t('粘贴正文，用空行分段') })),
          notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
          h('footer', { className: 'dshc-dialog-actions' }, h('button', { className: 'dshc-btn dshc-btn-primary', disabled: busy }, t('保存审校稿'))))),
        editing && draft && h(Dialog, { title: t(editing.comment ? '请 Bot 批注' : '只改这一段'), close: closeEdit },
          h('form', { className: 'dshc-profile-form dshc-review-v11-form', onSubmit: saveEdit },
            h('div', { className: 'dshc-review-v11-bar' }, h('strong', null, draft.title),
              h('small', null, 'v' + editing.version, ' · ', t('第 {n} 段', { n: index + 1 }))),
            h('div', { className: 'dshc-review-v11-source' }, editing.text),
            editing.botId && h('label', null, t(editing.comment ? '选择审校 Bot' : '交给谁修改'),
              h('select', { value: editing.botId, onChange: event => setEditing({ ...editing, botId: event.target.value }) },
                !reviewer && option(editing.botId, t('已离群的 Bot')),
                ...reviewers.map(bot => option(bot.id, botLabel(bot))))),
            editing.botId && h('label', { className: 'dshc-review-v11-comment' },
              h('input', { type: 'checkbox', checked: Boolean(editing.comment),
                onChange: event => setEditing({ ...editing, comment: event.target.checked }) }), t('只写批注，不提供改文')),
            h('label', null, t(editing.comment ? '批注意见' : editing.botId ? '修改要求' : '修改后'),
              h('textarea', { value: editing.value, maxLength: editing.botId ? 2000 : 24000, required: !editing.botId,
                rows: editing.botId ? 3 : 6, autoFocus: true, placeholder: editing.botId ? t('例如先给结论，再说明修改理由') : '',
                onChange: event => setEditing({ ...editing, value: event.target.value }) })),
            reviewer && h('small', null, t('草稿接收人'), ' · ', botLabel(reviewer), ' · ', t('第 {n} 段', { n: index + 1 }),
              ' · ', t('其他段落保持不变。'), ' ', t('这次仅请所选成员改段，不安排其他分工。'), ' ', t('仅更新草稿，确认发送后才会通知成员。')),
            (changed || invalid || notice || error) && h('p', { role: 'alert', className: 'dshc-group-error' },
              changed ? t('段落已修改，请先重新读取') : invalid ? t('请保留为一个段落，去掉段间空行。') : error || notice),
            h('footer', { className: 'dshc-dialog-actions' },
              h('button', { type: 'button', className: 'dshc-btn', onClick: closeEdit }, t('取消')),
              h('button', { className: 'dshc-btn dshc-btn-primary', disabled: busy || changed || invalid || waiting ||
                (editing.botId ? !reviewer : !editing.value.trim() || editing.value.trim() === editing.text) },
              t(waiting ? 'recipients.loading' : editing.botId ? '放入群聊草稿' : '保存修改'))))),
        dialog,
        selected && h('div', { className: 'dshc-review-grid' },
          h('section', { className: 'dshc-review-v11-paper', 'aria-label': t('稿件正文') },
            h('header', { className: 'dshc-review-v11-bar' }, h('strong', null, draft.title),
              h('small', { role: 'status', 'data-confirmed': confirmed || undefined }, 'v' + version, ' · ', t(confirmed ? '已确认' : '待确认'))),
            reviewDirectory(draft.paragraphs, { pendingIds, pendingCount: queue.length, commentCount,
              changedIds: draft.changedIds }, changeParagraph, selected.id),
            h('div', { className: 'dshc-review-v11-pages' }, ...draft.paragraphs.map((item, position) => h('button', {
              key: item.id, type: 'button', className: 'dshc-review-paragraph', 'aria-pressed': item.id === selected.id,
              ref: item.id === selected.id ? current : undefined, 'data-pending': pending(item) || undefined,
              'aria-label': t(item.undo ? '第 {n} 段（已改）' : '第 {n} 段', { n: position + 1 }) + (pending(item) ? ' · ' + t('有修改建议') : ''),
              'aria-describedby': 'dshc-review-p-' + item.id, onClick: () => changeParagraph(item.id) },
            h('span', { className: 'dshc-tag' }, position + 1), h('span', { id: 'dshc-review-p-' + item.id }, item.text))))),
          h('section', { className: 'dshc-review-v11-notes', 'aria-label': t('当前段落批注') },
            h('h3', null, t('第 {n} 段批注', { n: index + 1 })),
            h('div', { className: 'dshc-review-notes' },
              ...suggestions.map(renderNote),
              ...selected.notes.filter(note => activeNote(note) && !suggestions.includes(note)).reverse().map(renderNote),
              earlier.length > 0 && h('details', { key: selected.id },
                h('summary', null, t('先前批注'), ' · ', earlier.length,
                  earlier.some(note => note.replacement && !note.accepted && !note.undone && !note.kept)
                    && ' · ' + t('原文已变，请重新核对')),
                h('div', { className: 'dshc-review-notes' }, ...earlier.reverse().map(renderNote)))),
            readOnly ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => setResumeId(draft.id) }, t('继续审阅'))
              : h('div', { className: 'dshc-review-v11-actions' },
              reviewers.length > 0 && h('button', { type: 'button', className: 'dshc-btn',
                onClick: () => openEdit(reviewers.find(bot => bot.id === author) ||
                  reviewers.find(bot => bot.id === room.leadId) || reviewers[0]) }, t('请 Bot 修改')),
              h('button', { type: 'button', className: 'dshc-btn', onClick: () => openEdit() }, t('自己改')),
              h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => { setReplyTo(null); setNoteRevision(selected.revision) } }, t('新增批注'))),
            noteRevision !== null && h('form', { key: selected.id, className: 'dshc-profile-form dshc-review-form',
              onSubmit: event => submit(event, 'review-note', { paragraphId: selected.id, revision: noteRevision }, () => setNoteRevision(null)) },
              h('label', null, t('批注意见'), h('textarea', { name: 'text', maxLength: 2000, required: true, rows: 2, autoFocus: true })),
              h('label', null, t('建议改文（可选）'), h('textarea', { name: 'replacement', maxLength: 4000, rows: 2 })),
              h('footer', { className: 'dshc-dialog-actions' },
                h('button', { type: 'button', className: 'dshc-btn', onClick: () => setNoteRevision(null) }, t('取消')),
                h('button', { className: 'dshc-btn dshc-btn-primary', disabled: busy }, t('保存批注')))),
            !selected.notes.length && h('p', null, t('本段还没有批注。'))),
          h('div', { className: 'dshc-review-finish' },
            h('footer', { className: 'dshc-review-v11-bar' },
              !readOnly && h('small', null, t(!confirmed && queue.length ? '仅确认当前稿件，不会采纳待处理的建议。' : '选中段落后可修改或批注。')),
              confirmed ? h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: copy },
                t(copied === draft.id + '/' + version ? '已复制' : '复制文案'))
                : h('button', { type: 'button', className: 'dshc-btn' + (queue.length ? '' : ' dshc-btn-primary'), disabled: busy,
                  onClick: confirm }, t('确认此版'))),
            invitation,
            evidence && h('div', { className: 'dshc-review-reference' }, h('small', null, t('本轮参考')),
              deliveryEvidence(room, evidence.tasks, host, openReceipt && (task => openReceipt({ ...location, taskId: task.id })))),
            draft.deliveryId && !evidence && h('small', null, t('本轮回执已不可用')))),
        !addingDraft && !editing && (notice || error) && h('p', { role: 'alert', className: 'dshc-group-error' }, error || notice))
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

    // Only opaque locations survive drawer closes. Never cache draft bodies or
    // recover a selection from an old project or another group's conversation.
    const reviewLocations = new Map()
    function rememberReview(room, location) {
      reviewLocations.delete(room.id)
      reviewLocations.set(room.id, { epoch: room.projectEpoch, latest: room.latestRound?.key, location })
      if (reviewLocations.size > 32) reviewLocations.delete(reviewLocations.keys().next().value)
    }

    function resumeReview(room) {
      const saved = reviewLocations.get(room.id)
      if (!saved || saved.epoch !== room.projectEpoch || saved.latest !== room.latestRound?.key) return
      if (saved.location.roundKey && !room.linkedReviews?.some(item => item.id === saved.location.reviewId &&
          item.deliveryId === saved.location.deliveryId && item.roundKey === saved.location.roundKey)) return
      return saved.location
    }

    async function reviewForDelivery(room, source, update) {
      const linked = room.linkedReviews?.find(item => item.deliveryId === source.deliveryId && item.roundKey === source.roundKey)
      const result = linked || await update('review-create', { ...source, title: t('主管汇总') })
      if (result) return { ...source, reviewId: linked?.id || result.reviewId, paragraphId: linked?.pendingId, noteId: linked?.noteId }
    }

    // The native transcript and its composer stay mounted. Keep the selected
    // manuscript alive while reading a receipt, including unsent inline edits.
    function useRoundPages({ room, panel, setPanel, draftSource, update, close }) {
      const root = React.useRef(null)
      const scroll = React.useRef({})
      const origin = React.useRef(null)
      const [review, setReview] = React.useState(panel === 'review' ? { source: draftSource } : null)
      const [cursor, setCursor] = React.useState(draftSource || (panel === 'work' && room.latestRound?.deliveryId
        ? { roundKey: room.latestRound.key, deliveryId: room.latestRound.deliveryId } : undefined))
      const [picked, setPicked] = React.useState(draftSource?.taskId)
      const [history, setHistory] = React.useState(null)
      const [error, setError] = React.useState('')
      const [warning, setWarning] = React.useState('')
      const recent = room.recentDeliveries || []
      const latest = room.latestRound
      const current = cursor?.roundKey ? cursor : recent.find(item => item.tasks.some(task => task.id === picked))
      const key = current?.roundKey || current?.key
      const deliveryId = current?.deliveryId || recent.find(item => item.key === key)?.deliveryId
      const historical = Boolean(key && deliveryId && key !== latest?.key)
      const requested = panel === 'work' && historical && deliveryId
      React.useEffect(() => {
        if (!requested) return
        const abort = new AbortController()
        setError('')
        nativePost('round-detail', { roomId: room.id, expectedEpoch: room.projectEpoch, roundKey: key, deliveryId }, abort.signal)
          .then(result => { if (!abort.signal.aborted) setHistory(result) })
          .catch(failure => { if (!abort.signal.aborted) setError(failure.message) })
        return () => abort.abort()
      }, [room.id, room.projectEpoch, requested, key, deliveryId])
      const past = history?.round?.key === key && history?.round?.deliveryId === deliveryId ? history : null
      const round = historical ? past?.round : latest
      const box = () => root.current?.closest('.dshc-dialog-body') || root.current
      const move = id => {
        if (id === panel) return
        const element = box()
        if (element) scroll.current[panel] = element.scrollTop
        setPanel(id)
      }
      React.useEffect(() => {
        if (!box()) return
        const frame = requestAnimationFrame(() => {
          const element = box()
          if (!element) return
          if (panel !== 'work' || !picked) element.scrollTop = scroll.current[panel] || 0
          if (panel === 'review' && origin.current) {
            const anchor = origin.current.isConnected ? origin.current :
              element.querySelector('.dshc-review-paragraph[aria-pressed=true]')
            anchor?.focus({ preventScroll: true })
            origin.current = null
          }
        })
        return () => cancelAnimationFrame(frame)
      }, [panel])
      const openReceipt = source => {
        origin.current = document.activeElement
        setCursor(source)
        setPicked(source.taskId)
        move('work')
      }
      const onLocation = value => {
        // The hidden manuscript must never take focus away from a newer request.
        if (panel !== 'review') return
        setWarning('')
        rememberReview(room, value)
        setCursor(prev => {
          if (prev && Object.keys(value).every(field => prev[field] === value[field])) return prev
          return value
        })
      }
      const go = async id => {
        if (id === 'chat') return close?.()
        if (id === panel) return
        if (id === 'review' && !review) {
          // The historical fetch can still be pending. Keep its exact source even
          // if the user opens Review before those receipts have arrived.
          const source = historical ? { roundKey: key, deliveryId }
            : round?.deliveryId ? { roundKey: round.key, deliveryId: round.deliveryId } : null
          const resolved = source && await reviewForDelivery(room, source, update)
          if (source && !resolved) return
          setReview({ source: resolved })
        }
        if (id === 'work' && !cursor?.roundKey && latest?.deliveryId) {
          setCursor({ roundKey: latest.key, deliveryId: latest.deliveryId })
        }
        move(id)
      }
      const newer = historical && latest && ['work', 'review'].includes(panel)
      const jumpLatest = () => {
        // Don't discard a paragraph editor or an unsent comment in the hidden pane.
        if (root.current?.querySelector('.dshc-review form')) {
          move('review')
          setWarning(t('请先保存或取消正在编辑的内容。'))
          return
        }
        setError('')
        setWarning('')
        setReview(null)
        setHistory(null)
        setCursor({ roundKey: latest.key, deliveryId: latest.deliveryId })
        setPicked(undefined)
        origin.current = null
        scroll.current.work = 0
        move('work')
      }
      return { root, go, openReceipt, newer, jumpLatest, warning: panel === 'review' && newer && warning,
        message: requested && !past ? error || t('正在载入…') : '',
        review: review && { draftSource: review.source, openReceipt, onLocation, active: panel === 'review' },
        work: { round, historical, work: historical ? past?.work || [] : room.work,
          taskId: picked, onSelect: setPicked, reviewRound: () => go('review'),
          returnLabel: review && (cursor?.paragraphIndex != null ? t('返回第 {n} 段', { n: cursor.paragraphIndex + 1 }) : t('返回审阅')) } }
    }

    function RoundMap({ room, round, selected, select, review, historical }) {
      const lead = room.members.find(item => item.id === round.coordinatorId)
      const owner = round.targets?.find(item => item.id === round.coordinatorId)
      const summary = round.deliveryId
      const linked = room.linkedReviews?.find(item => item.deliveryId === summary && item.roundKey === round.key)
      const confirmed = (linked ? linked.confirmedVersion === linked.version :
        room.recentDeliveries?.some(item => item.deliveryId === summary && item.confirmed))
      const name = owner?.name || lead?.nickname || t('主管')
      const tasks = round.tasks
      const end = summary ? confirmed ? t('已确认') : linked?.pendingCount ? t('查看建议') : t('审阅稿件')
        : owner?.status === 'failed' ? t('投递失败') : t('等待汇总')
      const wires = side => h('svg', { 'aria-hidden': true, className: 'dshc-route-lines', viewBox: '0 0 100 100', preserveAspectRatio: 'none' },
        ...tasks.map((task, i) => {
          const y = 100 * (i + 0.5) / tasks.length
          return h('path', { key: task.id, vectorEffect: 'non-scaling-stroke',
            d: side === 'in' ? 'M0 50 C42 50 58 ' + y + ' 100 ' + y : 'M0 ' + y + ' C42 ' + y + ' 58 50 100 50' })
        }))
      return h('section', { className: 'dshc-round-map', 'aria-label': t('本轮分工') },
        h('header', null, h('strong', null, historical ? t('这份稿件的分工') : t('本轮分工')),
          h('small', { role: 'status' }, roundCaption(round))),
        h('div', { className: 'dshc-route', 'data-long': tasks.length > 4 || undefined },
          h('div', { className: 'dshc-route-node' },
            lead && h(BotAvatar, { bot: lead, size: 28 }), h('span', null, h('strong', null, name), h('small', null, t('主管派工')))),
          wires('in'),
          h('div', { className: 'dshc-route-tasks' }, ...tasks.map(task => {
            const member = room.members.find(item => item.id === task.memberId)
            return h('button', { key: task.id, type: 'button', className: 'dshc-route-node', title: task.goal,
              'aria-pressed': selected === task.id, onClick: () => select(task.id) },
              member && h(BotAvatar, { bot: member, size: 28 }),
              h('span', null, h('strong', null, task.name || member?.nickname), h('small', null, task.goal)),
              h('span', { className: 'dshc-duty-state', 'data-state': progressState(task) }, progressLabel(task)))
          })),
          wires('out'),
          h('button', { type: 'button', className: 'dshc-route-node', disabled: !summary, onClick: review },
            h(DockIcon, { name: 'paper', size: 20 }),
            h('span', null, h('strong', null, t('主管汇总')), h('small', null, end)))))
    }

    function InviteMembers({ room, data, run, busy, notice, close }) {
      const [invites, setInvites] = React.useState([])
      const [creating, setCreating] = React.useState(null)
      const existing = room.members.map(bot => bot.id)
      const choices = data.bots.filter(bot => !existing.includes(bot.id))
      const selected = invites.filter(id => choices.some(bot => bot.id === id))
      const free = Math.max(0, 8 - existing.length)
      const canAdd = selected.length > 0 && selected.length <= free && !busy
      const apply = async () => {
        if (!canAdd) return
        if (await run('members', { roomId: room.id, expectedEpoch: room.projectEpoch, ids: selected })) close()
      }
      // Stay in selection mode if a batch was already in progress. A lone
      // local assistant can join directly in the same operation that saves it.
      const direct = creating === 'assistant' && invites.length === 0
      return h(Dialog, { title: t('添加到「{name}」', { name: room.title }), close },
        h('div', { className: 'dshc-profile-form' },
          h('small', { role: 'status' }, free ? t('还能加入 {count} 位成员', { count: free }) : t('群成员已满（8/8）')),
          choices.length ? h(BotPicker, { bots: choices, selected, label: t('添加成员'), searchable: true, limit: free,
            onPick: id => setInvites(selected.includes(id) ? selected.filter(other => other !== id) : [...selected, id]) })
            : free > 0 && h('p', { className: 'dshc-dialog-note' }, t('还没有其他 Bot，可以在这里创建。')),
          memberActions(setCreating, busy || selected.length >= free),
          selected.length > 0 && h('small', null, t('创建后会预先选中，点「加入本群」再确认。')),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: !canAdd, onClick: apply },
              t('加入本群') + (selected.length ? '（' + selected.length + '）' : ''))),
          !creating && notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice)),
        memberDialog(creating, setCreating, {
          bots: data.bots, connections: data.connections, cliAgents: data.cliAgents, run, notice,
          room: direct ? room : undefined, draftRoom: direct ? undefined : room, selectedIds: [...existing, ...selected],
        }, bot => {
          if (direct) close()
          else if (!existing.includes(bot.id) && selected.length < free) setInvites([...new Set([...selected, bot.id])])
        }))
    }

    function RoomDetails({ room, run, busy, notice, host, initialPanel = 'members', draftSource, attentionId, close, stale, reload }) {
      const { data } = useNativeData()
      const [panel, setPanel] = React.useState(initialPanel)
      const [deliveryFocus, setDeliveryFocus] = React.useState(null)
      const [retryOne, setRetryOne] = React.useState(null)
      const [selected, setSelected] = React.useState(null)
      const [adding, setAdding] = React.useState(false)
      const [editingRules, setEditingRules] = React.useState(false)
      const [confirming, setConfirming] = React.useState(null)
      const [leadId, setLead] = React.useState(null)
      const plan = room.leadPlans?.[leadId]
      const update = (action, fields) => {
        const guarded = ['project-preview', 'project', 'retry', 'retry-assignment', 'skip-assignment', 'review-create', 'collaboration'].includes(action)
          || (room.projectEpoch != null && ['rules', 'max-attempts', 'accept-assignment', 'workspace-write'].includes(action))
        return run(action, { roomId: room.id, ...fields, ...(guarded ? { expectedEpoch: room.projectEpoch || '' } : {}) })
      }
      const reviewMode = reviewModeOf(room)
      const limit = room.maxAttempts ?? 3
      const member = room.members.find(m => m.id === selected)
      const suggestion = (room.suggestions || []).find(item => item.id === confirming)
      const suggestingBot = room.members.find(bot => bot.id === suggestion?.botId)
      const targetRef = React.useRef(null)
      const focusId = panel === 'deliveries' && deliveryFocus || attentionId
      const inView = focusId && (panel === 'settings' ? room.suggestions?.some(item => item.id === focusId)
        : panel === 'deliveries' && room.deliveries?.some(item => item.attentionId === focusId))
      React.useEffect(() => {
        if (!inView) return
        // Wait for the surrounding dialog to enter the top layer.
        const frame = requestAnimationFrame(() => focusAttentionCard(targetRef.current))
        return () => cancelAnimationFrame(frame)
      }, [focusId, inView])
      const highlight = id => id && id === focusId ? { ref: targetRef, tabIndex: -1, 'data-dshc-attention-target': true } : {}
      const editImageBot = item => {
        if (!imageErrorReason(item.error)) return null
        const bot = room.members.find(member => member.id === item.id && member.kind !== 'cli')
        return bot && h(BotProfileButton, { host, bot, className: 'dshc-text-btn' })
      }
      const { hiddenWorkspaceIds } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const spaces = projectSpaces(host, hiddenWorkspaceIds)
      const tabs = [...(close ? [['chat', t('对话')]] : []), ['monitor', t('状态')], ['review', t('审阅')], ['work', t('分工')], ['members', t('成员')], ['settings', t('设置')],
        ...(room.failed || panel === 'deliveries' ? [['deliveries', t('投递')]] : []), ...(room.archive ? [['archive', t('旧群记录')]] : [])]
      const pages = useRoundPages({ room, panel, setPanel, draftSource, update, close })
      const [draftMode, setDraftMode] = React.useState(null)
      const [savedMode, setSavedMode] = React.useState(false)
      const applied = collaborationDefaults(room.collaboration, room.members, room.leadId)
      const pending = draftMode ? collaborationDefaults(draftMode, room.members, room.leadId) : applied
      const modeChanged = JSON.stringify(pending) !== JSON.stringify(applied)
      const canSave = modeChanged && !stale && !busy && !collaborationError(pending, room.members, room.leadId)
      const assigned = id => applied.burger && [applied.executorId, applied.reviewerId].includes(id)
      const reassign = t('请先在群设置中调整汉堡分工或关闭汉堡模式。')
      const saveMode = async () => {
        if (canSave && await update('collaboration', { collaboration: pending })) {
          setDraftMode(null)
          setSavedMode(true)
        }
      }
      const failedIds = room.deliveries?.filter(item => item.error).map(item => item.attentionId) || []
      const retryDelivery = async selection => {
        if (stale) return
        const scope = selection || { expectedDeliveryIds: failedIds }
        if (!await update('retry', scope)) return
        setRetryOne(null)
        setDeliveryFocus(null)
        pages.go('monitor')
      }
      const jumpToActivity = async row => {
        if (stale || !room.monitor?.rows.some(entry => entry.roundKey === row.roundKey &&
          entry.memberId === row.memberId && entry.taskId === row.taskId && entry.attentionId === row.attentionId)) return
        if (row.waiting && row.attentionId) {
          await close?.()
          // Several members can be waiting. Focus this exact card, never the
          // first outstanding approval or another member's question.
          requestAnimationFrame(() => {
            if (!readNavigation().rooms.some(r => r.id === room.id && r.projectEpoch === room.projectEpoch)) return
            const card = Array.from(questionLists.get(room.id)?.children || [])
              .find(item => item.dataset.questionId === row.attentionId)
            if (card) focusAttentionCard(card)
          })
        } else if (row.roundKey === room.latestRound?.key) {
          if (row.receipt) pages.openReceipt({ roundKey: row.roundKey, deliveryId: room.latestRound.deliveryId, taskId: row.taskId })
          else if (room.deliveries?.some(item => item.attentionId === row.attentionId && item.error)) {
            setDeliveryFocus(row.attentionId)
            pages.go('deliveries')
          }
        }
      }
      const blocking = readNavigation().rooms.find(row => row.id === room.id && row.projectEpoch === room.projectEpoch &&
        (row.attention === 'question' || row.attention === 'approval'))
      const showBlocking = () => {
        close?.()
        requestAnimationFrame(() => focusRoomAttention(blocking))
      }
      return h('section', { ref: pages.root, className: 'dshc-room-details', 'data-panel': panel },
        h('header', { className: 'dshc-room-details-head' },
          h(CollaborationAvatar, { room, size: ['review', 'work', 'monitor'].includes(panel) ? 26 : 42,
            iconSize: ['review', 'work', 'monitor'].includes(panel) ? 30 : 64 }),
          h('h2', null, room.title), h('small', null, t('{count} 位成员', { count: room.members.length }))),
        h('div', { className: 'dshc-segmented', role: 'group', 'aria-label': t('群详情') },
          ...tabs.map(([id, label]) => h('button', { type: 'button', key: id, 'aria-pressed': panel === id, onClick: () => pages.go(id) }, label))),
        h('fieldset', { disabled: busy },
          projectBoundary(room, spaces),
          panel === 'monitor' && h(GroupMonitor, { room, stale, reload, jump: jumpToActivity }),
          panel === 'work' && blocking && close && h('div', { className: 'dshc-round-banner' },
            h('span', null, blocking.attentionName, ' · ', waitingLabel(blocking.attention)),
            h('button', { className: 'dshc-btn', type: 'button', onClick: showBlocking },
              t(blocking.attention === 'approval' ? '查看审批' : '查看提问'))),
          pages.newer && h('div', { className: 'dshc-round-banner' },
            h('span', { role: 'status' }, pages.warning || t('正在查看较早的一轮。')),
            h('button', { className: 'dshc-text-btn', type: 'button', onClick: pages.jumpLatest }, t('查看最新分工'))),
          adding && data && h(InviteMembers, { key: room.id + '/' + room.projectEpoch, room, data, run, busy, notice, close: () => setAdding(false) }),
          panel === 'members' && h(React.Fragment, null,
            h('ul', { className: 'dshc-directory-list', 'aria-label': t('群成员') },
              ...room.members.map(bot => h('li', { key: bot.id }, h('button', { type: 'button', className: 'dshc-directory-row', onClick: () => setSelected(bot.id) },
                h(BotAvatar, { bot }), h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)),
                  h('small', null, [bot.role, bot.working ? waitingLabel(bot.waiting) || t('正在回复') : ''].filter(Boolean).join(' · '))),
                h('span', { className: 'dshc-tag' }, bot.kind === 'cli' ? 'CLI Bot' : 'Bot'),
                room.leadId === bot.id && h('span', { className: 'dshc-lead-tag' }, t('主管')),
                h('span', { className: 'dshc-row-tail', 'aria-hidden': true }, '›'))))),
            room.members.length < 8
              ? h('button', { type: 'button', className: 'dshc-btn', disabled: !data || busy, onClick: () => setAdding(true) }, t('＋ 添加成员'))
              : h('small', { role: 'status' }, t('群成员已满（8/8）')),
            room.activity?.length > 0 && h('section', { className: 'dshc-archive-list', 'aria-label': t('群记录') },
              h('h3', null, t('群记录')), ...room.activity.slice().reverse().map(item => h('article', { key: item.id },
                h('span', null, item.text), h('small', null, formatClock(item.at)))))),
          panel === 'work' && (pages.message ? h('p', { role: 'status' }, pages.message) :
            h(RoomWork, { room, host, update, ...pages.work })),
          pages.review && h('div', { hidden: panel !== 'review', className: 'dshc-review-page' },
            h(RoomReview, { room, host, ...pages.review })),
          panel === 'settings' && h('div', { className: 'dshc-profile-form' },
            notice && !editingRules && !confirming && h('p', { role: 'alert', className: 'dshc-group-error' }, notice),
            h('section', { className: 'dshc-settings-block dshc-collaboration-settings', 'aria-label': t('群默认协作方式') },
              h('h3', null, t('群默认协作方式'), ' · ', collaborationLabel(pending),
                modeChanged && h('small', null, ' · ', t('尚未保存'))),
              h(CollaborationPicker, { value: pending, members: room.members, leadId: room.leadId,
                onChange: mode => { setDraftMode(mode); setSavedMode(false) },
                onInvite: room.members.length >= 8 ? () => pages.go('members') : data ? () => setAdding(true) : undefined }),
              h('small', null, t('中栏群头像跟随本次协作方式，任务结束后恢复群默认。')),
              savedMode && !modeChanged && h('small', { role: 'status' }, t('已保存群默认协作方式')),
              modeChanged && h('div', { className: 'dshc-dialog-actions' },
                h('button', { type: 'button', className: 'dshc-btn', onClick: () => setDraftMode(null) }, t('取消')),
                h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: !canSave, onClick: saveMode }, t('保存协作方式')))),
            h(ProjectLink, { room, spaces, update, notice }),
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => setEditingRules(true) },
              room.workspaceId ? t('打开工作区项目规则') : t('编辑群规则')),
            h('form', { className: 'dshc-profile-form', onSubmit: e => {
              e.preventDefault(); update('title', { title: new FormData(e.currentTarget).get('title') })
            } }, h('label', null, t('群名'), h('input', { name: 'title', key: room.title, defaultValue: room.title, maxLength: 60, required: true })),
              h('button', { className: 'dshc-btn' }, t('保存群名'))),
            h('section', { className: 'dshc-settings-block' }, h('h3', null, t('谁来回答')),
              h('small', null, t('没点名时由主管回答。')),
              h(BotPicker, { bots: room.members.filter(bot => bot.kind !== 'cli'), selected: [leadId || room.leadId], label: t('选择新主管'), onPick: setLead }),
              assigned(leadId) && h('small', { role: 'status' }, reassign),
              plan && !assigned(leadId) && h('section', { className: 'dshc-lead-preview', 'aria-label': t('更换后的本群分工') },
                h('strong', null, t('更换后的本群分工')),
                ...plan.map(change => {
                  const bot = room.members.find(bot => bot.id === change.id)
                  const source = change.source === 'template' ? t('模板分工') : change.source === 'custom' ? t('保留自填分工') : t('Bot 默认分工')
                  return h('div', { key: change.id },
                    h('strong', null, botLabel(bot)), ' · ', change.id === leadId ? t('主管') : t('成员'),
                    h('p', null, change.before !== change.after && h('span', null, change.before || t('未设置分工'), ' → '),
                      change.after || t('未设置分工')), h('small', null, source))
                }),
                h('small', null, t('只影响后续任务，已有任务和回执保持原样。')),
                h('div', { className: 'dshc-dialog-actions' },
                  h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => setLead(null) }, t('取消')),
                  h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: busy, onClick: async () => {
                    if (await update('lead', { id: leadId, expectedEpoch: room.projectEpoch, expectedPlan: plan })) setLead(null)
                  } }, t('更换主管'))))),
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
            h('section', { className: 'dshc-settings-block' },
              h('h3', null, t('CLI 工作区写入')),
              h('div', { className: 'dshc-review-permission' },
                h('button', { type: 'button', role: 'switch', name: 'cliWriteAccess', className: 'dshc-review-toggle',
                  disabled: busy || !room.workspaceId, 'aria-checked': Boolean(room.workspaceId) && room.cliWriteAccess === true,
                  onClick: () => update('workspace-write', { allow: room.cliWriteAccess !== true }) },
                  t('允许 CLI 成员写入工作区'), h('span', { 'aria-hidden': true })),
                h('small', null, !room.workspaceId ? t('请先关联工作区，再放行写入。')
                  : room.cliWriteAccess === true
                    ? t('已放行：Codex 在 workspace-write 沙箱内运行，Claude Code 自动接受工作区内的文件编辑。关闭后下一条消息起恢复只读。')
                    : t('默认只读。放行后，本群的 Codex 与 Claude Code 可在关联工作区内创建和修改文件。')),
                h('small', null, t('Antigravity CLI 的打印模式本就可写，不受此开关影响。')))),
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
                item.partial && h('details', null, h('summary', null, t('查看已有输出')), h(MarkdownResult, { text: item.partial })),
                ...(item.partialHistory || []).map(previous => h('details', { key: previous.attempt },
                  h('summary', null, t('第 {attempt} 次尝试的部分输出', { attempt: previous.attempt })),
                  previous.error && h('p', null, translateDeliveryMessage(previous.error)),
                  h(MarkdownResult, { text: previous.partial }))),
                item.error && item.attentionId && failedIds.length > 1 &&
                  (retryOne?.onlyDeliveryId === item.attentionId ? h('div', { className: 'dshc-recovery' },
                    h('p', null, t('只重新发送给这位成员，其他人的结果会保留。请先确认上次操作已结束，避免重复写入。')),
                    h('div', { className: 'dshc-duty-actions' },
                      h('button', { type: 'button', className: 'dshc-btn', onClick: () => setRetryOne(null) }, t('取消')),
                      h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: stale,
                        onClick: () => retryDelivery(retryOne) }, t('确认重试'))))
                  : h('button', { type: 'button', className: 'dshc-btn', disabled: stale,
                    onClick: () => setRetryOne({ onlyDeliveryId: item.attentionId, expectedDeliveryIds: failedIds }) },
                    t('只重试 {name}', { name: item.name }))))),
              h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary',
                disabled: stale || (failedIds.length > 1 && Boolean(retryOne && failedIds.includes(retryOne.onlyDeliveryId))),
                onClick: () => retryDelivery() }, t('重试失败投递')))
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
                h(MemberProgress, { room, bot: member }),
                h('label', null, t('本群分工'), h('input', { name: 'role', maxLength: 200, defaultValue: member.role })),
                assigned(member.id) && h('small', null, reassign),
                h('footer', { className: 'dshc-dialog-actions' },
                  member.id !== room.leadId && h('button', { type: 'button', className: 'dshc-btn', disabled: assigned(member.id), onClick: async () => {
                    if (await update('remove', { id: member.id })) setSelected(null)
                  } }, t('移出群聊')), h('button', { className: 'dshc-btn dshc-btn-primary' }, t('保存分工')))),
              data && h('details', { className: 'dshc-settings-block' }, h('summary', null, t('编辑 Bot 资料')),
                h(BotForm, { bot: data?.bots.find(b => b.id === member.id) || member, bots: data?.bots,
                  connections: data?.connections, cliAgents: data?.cliAgents, run, close: () => setSelected(null) })),
              notice && h('p', { role: 'alert', className: 'dshc-group-error' }, notice))),
          notice && panel !== 'settings' && !(stale && panel === 'monitor') && !member && !adding && h('p', { role: 'alert', className: 'dshc-group-error' }, notice)))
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
      return takeStarInvitation()
    }

    function takeStarInvitation() {
      try {
        if (window.localStorage.getItem(starPromptKey)) return false
        window.localStorage.setItem(starPromptKey, 'seen')
        return true
      } catch { return false }
    }

    function starLink(close) {
      const title = t('在 GitHub 上给指挥官点星')
      return h('a', { href: 'https://github.com/MJorgin/dsh-agent-conductor', target: '_blank',
        rel: 'noopener noreferrer', title, 'aria-label': close ? undefined : title, className: 'dshc-star-link', onClick: close },
        h(DockIcon, { name: 'star', size: close ? 15 : 17 }), close && t('去 GitHub 点星'))
    }

    function starInvitation(close) {
      return h('aside', { className: 'dshc-star-note' },
        h('span', { role: 'status' }, t('如果指挥官帮到了你，欢迎给项目点个星。')),
        starLink(close),
        h('button', { type: 'button', className: 'dshc-text-btn', onClick: close }, t('不再提示')))
    }

    // A saved version can be open in several views. Only the view that just
    // confirmed it can use the shared invitation, once the matching copy loads.
    function useDraftConfirmation(room, source, confirmed, update, { active = true, busy, notice, pendingCount, tasks, unavailable } = {}) {
      const [receipt, setReceipt] = React.useState(null)
      const [decision, setDecision] = React.useState(null)
      const matches = receipt && receipt.roomId === room.id && receipt.projectEpoch === room.projectEpoch &&
        receipt.version === source.version && (source.reviewId ? receipt.reviewId === source.reviewId :
          source.deliveryId && receipt.deliveryId === source.deliveryId && receipt.roundKey === source.roundKey)
      React.useEffect(() => {
        if (!receipt) return
        if (!matches) setReceipt(null)
        else if (confirmed && !receipt.shown) setReceipt(takeStarInvitation() ? { ...receipt, shown: true } : null)
      }, [receipt, matches, confirmed])
      const identity = JSON.stringify([room.id, room.projectEpoch, source.reviewId, source.roundKey, source.deliveryId])
      const previewToken = React.useRef(0)
      React.useEffect(() => {
        if (!active) setDecision(null)
        return () => { previewToken.current++ }
      }, [active, identity])
      React.useEffect(() => {
        if (decision && decision.identity !== identity) setDecision(null)
      }, [decision, identity])
      const missing = (tasks || []).filter(task => task.status !== 'done' || task.skipped)
      const scope = JSON.stringify([source.version, pendingCount, unavailable, missing.map(task => [task.id, task.status, task.skipped])])
      const stale = decision && (decision.scope !== scope || decision.refresh)
      const preview = async () => {
        const token = ++previewToken.current
        const result = await update('review-preview', source)
        if (token === previewToken.current && result?.snapshot) setDecision({ ...result, identity, scope })
      }
      const close = () => setDecision(null)
      const finish = async () => {
        if (busy || (decision && (decision.identity !== identity || stale))) return
        const result = await update('review-confirm', decision ? { ...source, snapshot: decision.snapshot } : source)
        if (!result && decision) setDecision({ ...decision, refresh: true })
        else close()
        if (result?.roomId) setReceipt(result)
      }
      const dialog = active && decision?.identity === identity && h(Dialog, { title: t('确认当前正文') + ' · v' + decision.version, close },
        h('div', { className: 'dshc-review-decision' },
          stale ? h('p', { role: 'alert' }, notice || t('稿件或待办已变化，请重新查看。')) : h(React.Fragment, null,
            decision.pending.length > 0 && h('strong', null, t('以下建议不会写入定稿')),
            ...decision.pending.map(note => h('details', { key: note.noteId },
              h('summary', null, t('第 {n} 段', { n: note.paragraphIndex + 1 }), ' · ', note.text),
              h('p', { className: 'dshc-review-text' }, note.replacement))),
            decision.unverified.length > 0 && h('strong', null, t('未核验的分工')),
            ...decision.unverified.map(task => h('p', { key: task.taskId || 'missing' }, task.unavailable
              ? t('本轮回执已不可用') : [task.name, task.goal, task.skipped ? t('已按现有结果继续，此项未核验。')
                : task.status === 'running' ? t('重试中') : t('未完成')].filter(Boolean).join(' · '))),
            decision.unverified.length > 0 && h('small', null, t('仅确认稿件，未核验项仍会保留。'))),
          h('footer', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: close }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: busy,
              onClick: stale ? preview : finish }, t(stale ? '重新核对' : '按当前正文定稿')))))
      return { confirm: pendingCount || missing.length || unavailable ? preview : finish, dialog,
        invitation: matches && confirmed && receipt.shown && starInvitation(() => setReceipt(null)) }
    }

    function RoomWork({ room, host, update, taskId, round = room.latestRound, work = room.work, historical, reviewRound, returnLabel, onSelect }) {
      const receipt = React.useRef(null)
      const hasReceipt = Boolean(taskId && work?.some(item => item.id === taskId))
      React.useEffect(() => {
        if (!hasReceipt || !receipt.current) return
        const frame = requestAnimationFrame(() => {
          const item = receipt.current
          if (!item) return
          item.focus({ preventScroll: true })
          const scroll = item.closest('.dshc-dialog-body') || item.closest('.dshc-room-details')
          if (scroll && item.offsetHeight + item.offsetTop <= scroll.clientHeight + 80) scroll.scrollTop = 0
          else item.scrollIntoView({ block: 'nearest' })
        })
        return () => cancelAnimationFrame(frame)
      }, [taskId, hasReceipt])
      const [error, setError] = React.useState('')
      const [now, setNow] = React.useState(Date.now)
      const [invitation, setInvitation] = React.useState(null)
      const [retry, setRetry] = React.useState(null)
      const recover = (task, action) => update(action, {
        roundKey: room.latestRound.key, taskId: task.id, recoveryId: task.recoveryId,
      })
      const actions = task => {
        if (!task.recoveryId || !room.latestRound?.tasks.some(item => item.id === task.id)) return null
        return h('div', { className: 'dshc-recovery' },
          h('strong', null, task.needsCheck ? t('请先核对上次执行结果') : task.timedOut ? t('这项分工超时了') : t('这项分工未完成')),
          h('p', null, task.retryBlocked ? translateDeliveryMessage(task.retryBlocked)
            : t('其他成员的结果会保留。重试将重新执行这一整项。')),
          h('div', { className: 'dshc-duty-actions' },
            !task.retryBlocked && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary',
              onClick: () => setRetry(task.recoveryId) }, t('只重试这一项')),
            !task.skipped && h('button', { type: 'button', className: 'dshc-btn',
              onClick: () => recover(task, 'skip-assignment') }, t('按已有结果继续'))),
          !task.skipped && h('small', null, t('继续后会标注这项未核验。已有汇总和稿件不变。')),
          retry === task.recoveryId && !task.retryBlocked && h(Dialog, { title: t('只重试这一项？'), close: () => setRetry(null) },
            h('div', { className: 'dshc-retry-scope' },
              h('strong', null, task.name), h('p', null, task.goal),
              task.acceptanceCriteria && h('p', null, t('验收标准'), ' · ', task.acceptanceCriteria),
              h('small', null, t('工作目录'), ' · ', room.resolvedCwd || room.workerCwd || t('群工作目录')),
              h('p', null, t('将重新执行整项任务。已保存的部分输出不是续跑点，请先确认上次进程已结束，避免重复写入。')),
              h('p', null, t('只执行一次，不开启自动返工。工具权限仍需单独审批。'))),
            h('footer', { className: 'dshc-dialog-actions' },
              h('button', { type: 'button', className: 'dshc-btn', onClick: () => setRetry(null) }, t('取消')),
              h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: () => {
                setRetry(null)
                return recover(task, 'retry-assignment')
              } }, t('重试一次')))))
      }
      const accept = async taskId => {
        const result = await update('accept-assignment', { taskId })
        if (claimStarPrompt(result, room, taskId)) setInvitation(taskId)
      }
      const threads = workThreads(work)
      const mapped = Boolean(round?.coordinatorId && round.tasks?.length)
      const ids = new Set(round?.tasks?.map(task => task.id))
      const belongs = thread => ids.has(thread.at(-1).id)
      const shown = round ? threads.filter(belongs) : threads
      const older = round ? threads.filter(thread => !belongs(thread)) : []
      const tasks = shown.map(thread => thread.at(-1))
      const selected = tasks.find(task => task.id === taskId)
        || shown.find(thread => thread.some(item => item.id === taskId))?.at(-1)
        || tasks.find(task => task.recoveryId && !task.skipped) || tasks.find(activeWork) || tasks[0]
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
          // A pre-existing mention could route this quote to the wrong worker.
          if (host.get?.('sessions')?.scope && reviewComposer(host, room.id).occupied) {
            throw Error(t('请先处理群聊发送栏里的内容。'))
          }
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
      const status = (task, bot) => {
        const state = task?.status || (bot?.working ? 'running' : 'idle')
        const waiting = state === 'running' && (task ? task.waiting : bot?.waiting)
        const review = state === 'done' && reviewModeOf(task) !== 'summary' ? task.reviewStatus || 'pending' : null
        const caption = review === 'approved' && task.acceptedByUser ? t('你已接受')
          : task ? task.memberId ? progressLabel(task) : t(review ? reviewLabels[review] || '待审查' : workLabels[state] || '未完成')
          : bot?.working ? t('正在回复') : t('待分工')
        const end = task && (state === 'running' ? Math.max(now, task.startedAt) : task.endedAt)
        const elapsed = end - task?.startedAt
        return h('span', { className: 'dshc-duty-status' },
          h('small', { className: 'dshc-duty-state', 'data-state': waiting || review || state }, waitingLabel(waiting) || caption),
          Number.isFinite(elapsed) && h('small', null, formatDuration(elapsed)))
      }
      const submission = (task, current, previous, archived = false) => h(React.Fragment, null,
        h('header', null, h('strong', null, task.name), status(task)),
        task.manualRetry && h('small', null, t('手动重试第 {n} 次', { n: task.retryIndex || 1 })),
        reviewModeOf(task) === 'auto' && !task.manualRetry && h('small', null, t('第 {n}/{max} 次提交', { n: task.attempt || 1, max: task.maxAttempts || 3 })),
        current && h('p', null, task.goal),
        task.reviewNote && h('p', { className: 'dshc-duty-note' }, h('strong', null, t('审查意见')), ' · ', task.reviewNote),
        task.fixInstructions && h('p', { className: 'dshc-duty-note' }, h('strong', null, t('修改要求')), ' · ', task.fixInstructions),
        !task.reviewNote && previous?.reviewNote && h('p', { className: 'dshc-duty-note' },
          h('strong', null, t('上次退回原因')), ' · ', previous.reviewNote),
        task.error && h('p', { className: 'dshc-group-error' }, translateDeliveryMessage(task.error)),
        task.reply && h('details', { open: current && (taskId === task.id || Boolean(task.recoveryId) || (mapped && selected === task)) || undefined },
          h('summary', null, t(task.hasPartial ? '查看部分输出' : '查看结果')),
          task.originalReplyChars > task.reply.length && h('small', null, t('仅显示已保存的部分内容')),
          h(MarkdownResult, { text: task.reply }),
          !archived && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => followUp(task) }, t('带回群里追问'))),
        current && task.skipped && h('small', null, t('已按现有结果继续，此项未核验。')),
        current && task.supplemented && h('small', null, t('已补回回执，原汇总和确认稿未改动。')),
        current && !archived && actions(task),
        !archived && current && task.status === 'done' && reviewModeOf(task) !== 'summary' && needsDecision.has(task.reviewStatus) &&
          h('div', { className: 'dshc-duty-actions' },
            h('button', { type: 'button', className: 'dshc-btn',
              onClick: () => accept(task.id) }, t('接受当前稿')),
            h('button', { type: 'button', className: 'dshc-btn', onClick: () => revise(task) }, t('继续修改')),
            h('small', null, t('继续修改会将要求填入群聊草稿，由你确认发送。'))),
        !archived && current && invitation === task.id && task.acceptedByUser &&
          starInvitation(() => setInvitation(null)))
      const renderThread = (thread, readOnly) => {
        const current = thread.at(-1)
        const focused = taskId && thread.some(task => task.id === taskId)
        return h('article', { className: 'dshc-duty-receipt', key: thread[0].id,
          ...(focused ? { ref: receipt, tabIndex: -1 } : {}), 'data-picked': mapped && selected === current || undefined },
          submission(current, true, thread.at(-2), readOnly),
          thread.length > 1 && h('details', { className: 'dshc-duty-history' },
            h('summary', null, t('之前的提交（{count}）', { count: thread.length - 1 })),
            ...thread.slice(0, -1).reverse().map(task => h('section', { key: task.id }, submission(task, false, null, true)))))
      }
      return h('div', { className: 'dshc-duty' },
        returnLabel && h('button', { type: 'button', className: 'dshc-return dshc-text-btn', onClick: reviewRound }, '‹ ', returnLabel),
        error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
        mapped && h(RoundMap, { round, room, selected: selected?.id, select: onSelect, review: reviewRound, historical }),
        !historical && h(mapped ? 'details' : 'section', { className: 'dshc-duty-board', 'aria-label': t('值班板') },
          mapped && h('summary', null, t('值班板'), ' · ', t('群成员'), ' / ', t('准备群聊指令')),
          h('header', { className: 'dshc-duty-title' }, h('h3', null, t('值班板')),
            h('small', null, active.length ? active.length + t(' 项进行中') : t('暂无进行中的分工'))),
          h('ul', null, ...room.members.map(bot => {
            const current = memberResults(room.latestRound, bot.id)
            const task = waitingWork(current) || current.find(activeWork) || current[0]
            return h('li', { key: bot.id },
              h('div', { className: 'dshc-duty-person' }, h(BotAvatar, { bot, size: 26 }),
                h('span', { className: 'dshc-row-copy' }, h('strong', null, bot.nickname || botLabel(bot)),
                  h('small', null, [bot.id === room.leadId && t('主管'), bot.role].filter(Boolean).join(' · ') || bot.modelName))),
              task && h('small', { className: 'dshc-duty-goal', title: task.goal }, task.goal),
              task && !task.memberId
                ? h('small', { className: 'dshc-duty-state', 'data-state': progressState(task) }, progressLabel(task))
                : status(task, bot))
          })),
          h('div', { className: 'dshc-fleet-filters', 'aria-label': t('准备群聊指令') }, ...shortcuts.map(([label, prompt]) =>
            h('button', { key: label, type: 'button', className: 'dshc-btn', onClick: () => draftPrompt(prompt) }, label)))),
        h('section', { className: 'dshc-duty-receipts', 'aria-label': t('分工回执') },
          h('h3', null, t('分工回执')),
          !tasks.length && h('p', null, t('主管派工后，可以在这里查看每位成员的任务和结果。')),
          ...shown.slice().sort((a, b) => Number(b.at(-1) === selected) - Number(a.at(-1) === selected))
            .map(thread => renderThread(thread, historical)),
          older.length > 0 && h('details', { className: 'dshc-duty-history' },
            h('summary', null, t('此前分工（{count}）', { count: older.length })),
            ...older.map(thread => renderThread(thread, true))),
          !historical && room.archivedWork?.length > 0 && h('details', { className: 'dshc-duty-history' },
            h('summary', null, t('历史分工（{count}）· 只读', { count: room.archivedWork.length })),
            ...room.archivedWork.slice().reverse().map(task => h('article', { key: task.id }, submission(task, true, null, true))))))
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
      if (jump.kind === 'question' || jump.kind === 'approval') {
        const card = Array.from(questionLists.get(sessionId)?.children || []).find(item => item.dataset.questionId === jump.attentionId)
        if (!card) return
        focusAttentionCard(card)
      } else {
        const show = roomDrawers.get(sessionId)
        if (!show) return
        const panel = { delivery: 'deliveries', assignment: 'work', review: 'review' }[jump.kind] || 'settings'
        const draftSource = panel === 'work' ? { taskId: jump.attentionId }
          : panel === 'review' ? { reviewId: room.reviewId || jump.attentionId, paragraphId: room.paragraphId,
            noteId: room.noteId, roundKey: room.roundKey, deliveryId: room.deliveryId } : undefined
        show({ panel, ...(draftSource && { draftSource }), sourceEpoch: jump.sourceEpoch, attentionId: jump.attentionId })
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
      const { data, busy, notice, run, stale, reload } = useNativeData(sessionId, Boolean(request))
      if (!request) return null
      const close = () => show(null)
      return h(Dialog, { side: true, title: t('群详情'), close },
        data?.room?.id === sessionId
          ? h(RoomDetails, { key: sessionId + '/' + data.room.projectEpoch + '/' + (request.attentionId || ''), room: data.room, busy, notice, run, host,
            attentionId: request.sourceEpoch === data.room.projectEpoch ? request.attentionId : undefined,
            close, stale, reload, initialPanel: request.panel, draftSource: request.sourceEpoch === data.room.projectEpoch ? request.draftSource : undefined })
          : stale ? reconnectStatus(reload) : h('p', { role: 'status' }, notice || t('正在载入…')))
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
      const { data, busy, notice, run, stale, reload } = useNativeData(sessionId, Boolean(sessionId))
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
            close, stale, reload, initialPanel: panel, draftSource: sourceEpoch === data.room.projectEpoch ? draftSource : undefined })
          : stale ? reconnectStatus(reload) : h('p', { role: 'status' }, notice || t('正在加载群详情…')))
    }

    function EditBotProfile({ host, bot, close }) {
      const { data, busy, notice, run } = useNativeData()
      return h(Dialog, { title: t('direct.edit'), close },
        data
          ? h('fieldset', { disabled: busy },
            h(BotForm, { bot: data.bots.find(item => item.id === bot.id) || bot, bots: data.bots,
              connections: data.connections, cliAgents: data.cliAgents, run, close,
              host, rooms: data.rooms, notice }))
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

    // The session header already polls this group. Share just its round snapshots
    // with the message cells instead of starting a timer per reply.
    const roundFeeds = new Map()
    const roundListeners = new Set()
    function subscribeRounds(listener) {
      roundListeners.add(listener)
      return () => roundListeners.delete(listener)
    }
    const noRoundSubscription = () => () => {}
    const noRoundFeed = () => undefined
    function useRoundFeed(room) {
      return React.useSyncExternalStore(room ? subscribeRounds : noRoundSubscription, room ? () => {
        const feed = roundFeeds.get(room.id)
        return feed?.epoch === room.projectEpoch ? feed : undefined
      } : noRoundFeed)
    }

    function memberResults(round, botId) {
      const tasks = round?.tasks?.filter(task => task.memberId === botId) || []
      const target = round?.targets.find(item => item.id === botId)
      return target ? [target, ...tasks] : tasks
    }

    function waitingWork(entries) {
      return entries.find(item => item.status === 'running' && item.waiting === 'approval')
        || entries.find(item => item.status === 'running' && item.waiting === 'question')
    }

    function waitingLabel(reason) {
      return reason === 'approval' ? t('待审批') : reason === 'question' ? t('待回答') : ''
    }

    function progressState(entry) {
      if (entry?.status === 'running' && entry.waiting) return entry.waiting
      if (entry?.status === 'done' && entry.memberId && reviewModeOf(entry) !== 'summary') return entry.reviewStatus || 'pending'
      return entry?.status
    }

    function progressLabel(entry) {
      const waiting = waitingLabel(progressState(entry))
      if (waiting) return waiting
      if (entry.memberId) {
        if (entry.skipped) return t('未核验')
        if (entry.needsCheck) return t('待核对')
        if (entry.status === 'failed' && entry.timedOut) return t('已超时')
        if (entry.manualRetry && activeWork(entry)) return t('重试中')
        if (entry.supplemented && progressState(entry) === 'done') return t('已补回')
        return t(reviewLabels[progressState(entry)] || workLabels[entry.status] || '未完成')
      }
      return t(({ done: '已回复', running: '正在回复', failed: '回复失败', interrupted: '上次中断' })[entry.status] || '等待回复')
    }

    function roundCaption(round) {
      if (!round) return ''
      const work = round.tasks?.length > 0
      const entries = work ? round.tasks : round.targets
      const waiting = waitingLabel(waitingWork(work ? [...round.targets, ...round.tasks] : entries)?.waiting)
      if (!work && entries.length < 2) return waiting
      const progress = t(work ? '本轮交回 {count}/{total}' : '本轮已回 {count}/{total}', {
        count: entries.filter(item => item.status === 'done').length, total: entries.length,
      })
      if (waiting) return waiting + ' · ' + progress
      if (!work) return progress
      const count = predicate => entries.filter(predicate).length
      // A gap is not a running task. Count only the latest attempt of each assignment.
      const gaps = entries.filter(item => !item.skipped && ['failed', 'interrupted'].includes(item.status))
      const checks = count(item => !item.skipped && item.needsCheck)
      const blocked = count(item => needsDecision.has(progressState(item)))
      const skipped = count(item => item.skipped)
      const recovered = count(item => item.supplemented)
      const detail = checks ? t('{n} 项待核对', { n: checks })
        : gaps.length ? t(gaps.every(item => item.timedOut) ? '{n} 项超时' : '{n} 项未完成', { n: gaps.length })
        : blocked ? t(entries.some(item => progressState(item) === 'escalated') ? '返工到限' : '待验收')
        : entries.some(item => item.manualRetry && activeWork(item)) ? t('重试中')
        : skipped ? t('{n} 项未核验', { n: skipped })
        : recovered ? t('已补回 {n} 项', { n: recovered })
        : entries.some(activeWork) ? t('执行中') : ''
      return detail ? progress + ' · ' + detail : progress
    }

    function MemberProgress({ room, bot, round = room.latestRound }) {
      if (!round) return null
      const entries = memberResults(round, bot.id)
      return h('section', { className: 'dshc-progress-info', 'aria-label': t('个人进度') },
        !entries.length && h('small', null, t('本轮未参与')),
        ...entries.map(item => h('div', { key: item.id },
          h('div', null, h('strong', null, item.memberId ? t('本轮分工') :
            round.coordinatorId === item.id ? t(round.tasks.length ? '主管汇总' : '主管回复') : t('本次点名')),
          h('span', { className: 'dshc-duty-state', 'data-state': progressState(item) }, progressLabel(item))),
          item.goal && h('small', null, item.goal),
          item.summary && h('p', null, item.summary))))
    }

    // One row per mention or latest assignment attempt. In-flight older
    // rounds may share a member with the current round, but never its receipt.
    function roomMonitorRows(room) {
      const active = new Set()
      const rows = (room.monitor?.rows || []).map(entry => {
        const { memberId, taskId, roundKey } = entry
        active.add(memberId)
        const member = room.members.find(bot => bot.id === memberId)
        const current = room.latestRound?.key === roundKey
        const source = !current ? null : taskId
          ? room.latestRound.tasks?.find(task => task.id === taskId && task.memberId === memberId)
          : room.latestRound.targets?.find(target => target.id === memberId)
        const task = taskId && source && room.work?.find(item => item.id === taskId && item.memberId === memberId)
        const review = entry.reviewStatus || source?.reviewStatus
        const state = entry.skipped || entry.historical ? 'done' : entry.waiting ? 'wait'
          : entry.needsCheck || ['failed', 'interrupted'].includes(entry.status) ? 'error'
          : !entry.acceptedByUser && needsDecision.has(review) ? 'review'
          : activeWork(entry) ? 'busy' : 'done'
        const label = entry.skipped ? t('未核验') : entry.needsCheck ? t('待核对')
          : entry.approvalTimedOut ? t('审批超时') : entry.timedOut ? t('已超时')
          : waitingLabel(entry.waiting) || (entry.status === 'running' && t({
            starting: '正在启动', working: '正在执行', tool: '正在使用工具',
            delegating: '正在协调分工', summarizing: '正在汇总',
          }[entry.phase] || '执行中')) || (entry.status === 'queued' ? t('待开始')
            : taskId ? progressLabel({ ...source, ...entry }) : progressLabel({ status: entry.status }))
        return { ...entry, key: JSON.stringify([roundKey, memberId, taskId]), member, state, label, current,
          name: member ? botLabel(member) : source?.name || t('群成员'),
          goal: task?.goal || source?.goal, summary: source?.summary,
          receipt: Boolean(task), role: !current ? t('较早一轮') : taskId ? t('本轮分工')
            : room.latestRound?.coordinatorId === memberId ? t('主管') : t('本次点名') }
      })
      for (const member of room.members) {
        if (!active.has(member.id)) rows.push({ key: 'idle/' + member.id, memberId: member.id, member,
          state: 'idle', label: t('本轮未参与'), name: botLabel(member), role: member.role })
      }
      return rows
    }

    function monitorCaption(info) {
      if (!info?.total) return ''
      const pending = (info.waiting || 0) + (info.failed || 0)
      if (pending) return t('{n} 项待处理', { n: pending })
      if (info.running) return t('{n} 项进行中', { n: info.running })
      return t('已完成 {n}/{total}', { n: info.done, total: info.total })
    }

    function monitorSize(bytes) {
      if (bytes < 1024) return bytes + ' B'
      return bytes < 1024 * 1024 ? (Math.round(bytes / 102.4) / 10) + ' KB'
        : (Math.round(bytes / 104857.6) / 10) + ' MB'
    }

    function reconnectStatus(reload) {
      return h('section', { className: 'dshc-monitor-empty', role: 'status' },
        h('strong', null, t('任务状态暂时无法更新')),
        h('p', null, t('正在自动重连。连接恢复前，请勿重复派工。')),
        h('button', { type: 'button', className: 'dshc-btn', onClick: reload }, t('重新连接')))
    }

    function GroupMonitor({ room, jump, stale, reload }) {
      const info = room.monitor
      const [selected, pick] = React.useState(null)
      const [now, setNow] = React.useState(Date.now)
      const ticking = Boolean(!stale && (info?.running || info?.waiting))
      React.useEffect(() => {
        if (!ticking) return
        const tick = () => { if (document.visibilityState !== 'hidden') setNow(Date.now()) }
        tick()
        const timer = setInterval(tick, 1000)
        return () => clearInterval(timer)
      }, [ticking])
      if (stale) return reconnectStatus(reload)
      if (!info?.rows?.length) return h('section', { className: 'dshc-monitor-empty' },
        h(DockIcon, { name: 'monitor', size: 26 }), h('strong', null, t('本群暂无任务')),
        h('p', null, t('在群里 @ 成员或请主管派工后，这里会显示每个人的进度。')))
      const rows = roomMonitorRows(room)
      const groups = [
        ['需要你处理', rows.filter(row => ['wait', 'error', 'review'].includes(row.state))],
        ['进行中', rows.filter(row => row.state === 'busy')],
        ['已结束', rows.filter(row => row.state === 'done')],
        ['本轮未参与', rows.filter(row => row.state === 'idle')],
      ].filter(([, items]) => items.length)
      const chosen = rows.find(row => row.key === selected)
      const focus = chosen || rows.find(row => row.state === 'wait' && row.attentionId) || groups[0][1][0]
      const duration = row => {
        const end = activeWork(row) ? now : row.endedAt
        if (Number.isFinite(row.startedAt) && Number.isFinite(end)) return formatDuration(Math.max(0, end - row.startedAt))
      }
      const face = (row, size) => row.member
        ? h(BotAvatar, { bot: row.member, size })
        : h('span', { className: 'dshc-avatar', style: { width: size, height: size } }, row.name[0])
      const flag = row => h('small', { 'data-tone': row.state }, row.label)
      const stat = (label, value) => value && h('div', null, h('dt', null, t(label)), h('dd', null, value))
      const act = focus.waiting && focus.attentionId ? (focus.waiting === 'approval' ? '查看审批' : '查看提问')
        : focus.receipt ? (focus.state === 'error' || focus.state === 'review' ? '查看并处理' : '查看分工')
        : focus.current && focus.attentionId && focus.state === 'error' ? '查看失败投递' : ''
      const output = focus.lastOutputAt && focus.outputBytes > 0
        ? (activeWork(focus) ? formatAgo(focus.lastOutputAt, now) : formatClock(focus.lastOutputAt)) + ' · ' + monitorSize(focus.outputBytes)
        : activeWork(focus) && !focus.waiting && !['delegating', 'summarizing'].includes(focus.phase) ? t('暂未收到输出') : ''
      const quiet = focus.state === 'busy' && focus.status === 'running' && !['delegating', 'summarizing'].includes(focus.phase)
        && now - (focus.lastOutputAt || focus.startedAt) >= 60000
      return h('section', { className: 'dshc-monitor', 'aria-label': t('群任务状态'), 'data-selected': Boolean(chosen) },
        h('header', null, h('strong', null, t('群任务状态')),
          h('span', { role: 'status' }, [
            groups[0][0] === '需要你处理' && t('{n} 项待处理', { n: groups[0][1].length }),
            info.running > 0 && t('{n} 项进行中', { n: info.running }),
            info.total > 0 && t('已完成 {n}/{total}', { n: info.done, total: info.total }),
          ].filter(Boolean).join(' · '))),
        h('div', { className: 'dshc-monitor-body' },
          h('div', { className: 'dshc-monitor-list' }, ...groups.map(([title, items]) =>
            h('section', { key: title }, h('h3', null, t(title), h('span', null, items.length)),
              ...items.map(row => h('button', { key: row.key, type: 'button', 'aria-pressed': focus === row,
                'data-monitor-task': row.taskId, onClick: () => pick(row.key) },
                face(row, 34), h('span', null, h('strong', { title: row.name }, row.name), flag(row)),
                h('time', null, duration(row)), h(DockIcon, { name: 'right', size: 13 })))))),
          h('article', { key: focus.key, className: 'dshc-monitor-person' },
            h('button', { type: 'button', className: 'dshc-text-btn dshc-monitor-back', onClick: () => pick(null) },
              h(DockIcon, { name: 'right', size: 14 }), t('全部成员')),
            h('header', null, face(focus, 50), h('div', null, h('strong', null, focus.name), flag(focus))),
            focus.goal && h('p', { className: 'dshc-monitor-goal' }, focus.goal),
            h('dl', null,
              stat('本群角色', [focus.member?.kind === 'cli' ? 'CLI Bot' : t('模型 Bot'), focus.role].filter(Boolean).join(' · ')),
              stat('开始时间', Number.isFinite(focus.startedAt) && formatClock(focus.startedAt)),
              stat('已用时间', duration(focus)),
              stat('最近输出', output),
              stat('提交次数', focus.attempt > 1 && String(focus.attempt))),
            focus.summary && h('p', { className: 'dshc-monitor-summary' }, focus.summary),
            quiet && h('p', null, t('已有一段时间没有新输出。部分工具只在结束时回复。')),
            focus.status === 'interrupted' && !act &&
              h('p', null, t('没有收到执行回执。请先核对工作区和外部任务，确认未执行后再重新发送。')),
            focus.hasPartial && h('p', null, t('已保留部分输出。重试前请核对上次结果。')),
            act && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: () => jump(focus) }, t(act)))))
    }

    function RoomHeader({ host, sessionId, showTitle }) {
      const { rooms, directs, hiddenWorkspaceIds } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const { data, busy, notice, run, stale } = useNativeData(sessionId, rooms.some(item => item.id === sessionId), 'header')
      const room = data?.room
      const selection = React.useRef(null)
      React.useEffect(() => () => { selection.current = null }, [sessionId, room?.projectEpoch, room?.latestRound?.key])
      const epoch = rooms.find(item => item.id === sessionId)?.projectEpoch
      React.useEffect(() => {
        if (!room || room.id !== sessionId || room.projectEpoch !== epoch) return
        const visible = new Set(room.visibleTaskIds ?? room.work?.map(item => item.id))
        const deliveries = room.recentDeliveries?.map(item => ({ ...item,
          tasks: item.tasks.map(task => ({ ...task, visible: visible.has(task.id) })) }))
        const feed = { epoch, round: room.latestRound, deliveries, reviews: room.linkedReviews }
        const previous = roundFeeds.get(sessionId)
        if (previous && JSON.stringify(previous) === JSON.stringify(feed)) return
        roundFeeds.set(sessionId, feed)
        roundListeners.forEach(notify => notify())
      }, [room, sessionId, epoch])
      React.useEffect(() => () => { roundFeeds.delete(sessionId) }, [sessionId, epoch])
      const direct = directs.find(item => item.id === sessionId)
      if (direct) return h(BotProfileButton, { host, bot: direct.bot, className: 'dshc-room-header-button' },
        h(BotAvatar, { bot: direct.bot, size: 22 }), h('span', { className: 'dshc-room-short-title' }, botLabel(direct.bot)),
        h('span', { className: 'dshc-tag' }, direct.bot.kind === 'cli' ? 'CLI Bot' : 'Bot'))
      if (!room || room.id !== sessionId || room.projectEpoch !== epoch) return null
      const project = projectName(projectSpaces(host, hiddenWorkspaceIds), room.workspaceId, room.workerCwd)
      const projectInfo = [t('当前项目') + ' · ' + project, room.workerCwd,
        room.projectChangedAt && t('Bot 不再自动引用旧对话。旧记录可回看，旧任务无法重试。')].filter(Boolean).join('\n')
      const running = room.members.filter(bot => bot.working).length
      const openReview = async () => {
        const saved = resumeReview(room)
        const round = room.latestRound
        if (saved || !round?.deliveryId) return openRoomDetails(host, sessionId, 'review', saved, epoch)
        const token = selection.current = {}
        const source = await reviewForDelivery(room, { roundKey: round.key, deliveryId: round.deliveryId },
          (action, fields) => run(action, { ...fields, roomId: sessionId, expectedEpoch: epoch }))
        if (source && selection.current === token) openRoomDetails(host, sessionId, 'review', source, epoch)
      }
      const progress = roundCaption(room.latestRound)
      const monitor = room.monitor
      const monitoring = Boolean(monitor?.total)
      const tone = stale ? 'offline' : monitor?.waiting || monitor?.failed ? 'wait' : monitor?.running ? 'busy' : 'done'
      const label = stale ? t('状态待刷新') : (monitoring && tone !== 'done' && monitorCaption(monitor)) || progress ||
        monitorCaption(monitor) || (running ? running + t(' 位 Bot 正在回复') : t('{count} 位成员', { count: room.members.length }))
      const tasks = room.latestRound?.tasks ?? workThreads(room.work).map(thread => thread.at(-1))
      const completed = tasks.filter(task => task.status === 'done' && (reviewModeOf(task) === 'summary' || task.reviewStatus === 'approved')).length
      const members = [...room.members].sort((a, b) => Number(b.id === room.leadId) - Number(a.id === room.leadId))
      const activeCount = tasks.filter(activeWork).length
      return h('div', { className: 'dshc-room-header-actions' },
        h('div', { className: 'dshc-round-faces', 'aria-label': t('本轮进度') },
          ...members.slice(0, 3).map(bot => h(ReplyAvatar, { key: bot.id, compact: true,
            host, bot, room, lead: bot.id === room.leadId }))),
        h('button', { type: 'button', className: 'dshc-room-header-button', 'data-monitor': monitoring ? tone : undefined,
          title: [room.title, monitoring && t('群任务状态'), label, !stale && progress !== label && progress].filter(Boolean).join(' · '),
          'aria-label': t('群详情') + ' · ' + (monitoring ? t('群任务状态') + ' · ' : '') + label, 'aria-haspopup': 'dialog',
          onClick: () => openRoomDetails(host, sessionId, monitoring ? 'monitor' : 'members', undefined, epoch) },
          monitoring && h(DockIcon, { name: 'monitor', size: 15 }),
          showTitle && h('span', { className: 'dshc-room-short-title' }, room.title),
          members.length > 3 && h('span', { className: 'dshc-more-count', 'data-visible': 3 }, '+' + (members.length - 3)),
          members.length > 2 && h('span', { className: 'dshc-more-count', 'data-visible': 2 }, '+' + (members.length - 2)),
          h('span', { className: progress || monitoring ? 'dshc-round-label' : 'dshc-member-count', role: 'status' }, label),
          h(DockIcon, { name: 'down', size: 13 })),
        h('button', { type: 'button', className: 'dshc-room-header-button dshc-project-trigger',
          title: projectInfo, 'aria-label': projectInfo, onClick: () => openRoomDetails(host, sessionId, 'settings') },
          h(DockIcon, { name: 'folder', size: 15 }), h('span', { className: 'dshc-room-short-title' }, project)),
        h('button', { type: 'button', className: 'dshc-room-header-button dshc-duty-trigger', 'aria-label': t('分工'), 'data-active': activeCount > 0,
          title: activeCount ? t('值班板，') + activeCount + t(' 项分工进行中') : t('展开分工'),
          onClick: () => openRoomDetails(host, sessionId, 'work') },
          h(DockIcon, { name: 'tasks', size: 16 }), h('span', null, t('分工')),
          tasks.length > 0 && (!room.latestRound || completed !== tasks.filter(task => task.status === 'done').length) &&
            h('b', { title: t('已通过') }, completed + '/' + tasks.length)),
        room.failed && h('button', { type: 'button', className: 'dshc-room-header-button dshc-attention',
          'data-reason': 'delivery', onClick: () => openRoomDetails(host, sessionId, 'deliveries') }, t('待重试')),
        h('button', { type: 'button', className: 'dshc-room-header-button dshc-room-extra',
          disabled: busy, onClick: openReview }, h(DockIcon, { name: 'paper', size: 15 }), t('审阅')),
        notice && !stale && h('small', { className: 'dshc-group-error', role: 'alert' }, notice),
        (room.hasSuggestions ?? room.suggestions?.length > 0) && h('button', { type: 'button', className: 'dshc-room-header-button dshc-room-extra',
          onClick: () => openRoomDetails(host, sessionId, 'settings') }, t('待确认偏好')))
    }

    function exampleContext(text, snapshot, span) {
      // Preview visible labels, never a serialized session identifier or the
      // expanded body of an inline quote. Each chip occupies one editor unit.
      const atoms = [...(snapshot?.references || []), ...(snapshot?.quotes || [])].sort((a, b) => a.offset - b.offset)
      const at = span ? Math.max(span.start, span.end) : Infinity
      let previous = 0, projected = 0, before = '', after = ''
      for (const atom of [...atoms, { offset: text.length, length: 0 }]) {
        const plain = text.slice(previous, atom.offset)
        const split = Math.max(0, at - projected)
        before += plain.slice(0, split)
        after += plain.slice(split)
        projected += plain.length
        if (atom.length) {
          const label = atom.source && atom.label ? '@' + atom.label : '«…»'
          if (projected < at) before += label
          else after += label
          previous = atom.offset + atom.length
          projected++
        }
      }
      return { before: before.length > 56 ? '…' + before.slice(-55) : before, after: after.length > 56 ? after.slice(0, 55) + '…' : after }
    }

    function useGuideExample(host, sessionId, epoch) {
      const [draft, setDraft] = React.useState(null)
      const [error, setError] = React.useState('')
      const getEditor = () => {
        const scope = host.get?.('sessions')?.scope?.(sessionId)
        return scope && host.get?.('conversation')?.input?.for?.(scope)
      }
      const close = () => {
        setDraft(null)
        if (draft?.editor) requestAnimationFrame(() => {
          if (getEditor() === draft.editor) draft.editor.focus?.()
        })
      }
      const start = prompt => {
        setError('')
        try {
          const editor = getEditor()
          const state = editor?.state?.getSnapshot?.()
          if (state?.phase && state.phase !== 'plain') throw Error()
          if (!state?.draft && !state?.attachmentIds?.length && !state?.occurrences?.length && !editor?.draftSnapshot?.quotes?.length) {
            appendRoomDraft(host, sessionId, prompt)
            return
          }
          // DSH counts a reference or quote as one character. Its retained
          // selection lets us insert after a selection without deleting it.
          const span = editor.actions?.insertText && editor.actions.captureInsertion?.()
          setDraft({ editor, sessionId, epoch, prompt, span, rev: state.draftRev, text: state.draft,
            ...exampleContext(state.draft || '', editor.draftSnapshot, span) })
        } catch { setError(t('guide.draftError')) }
      }
      const insert = () => {
        const editor = getEditor()
        const state = editor?.state?.getSnapshot?.()
        try {
          if (editor !== draft.editor || state?.draftRev !== draft.rev || state?.draft !== draft.text ||
              (state.phase && state.phase !== 'plain') || draft.sessionId !== sessionId || draft.epoch !== epoch) {
            throw Error(t('草稿已变化，请重新选择。'))
          }
          if (draft.span) {
            const at = Math.max(draft.span.start, draft.span.end)
            const text = (draft.before && !draft.before.endsWith('\n') ? '\n' : '') + draft.prompt
              + (draft.after && !draft.after.startsWith('\n') ? '\n' : '')
            if (!editor.actions.insertText(text, { ...draft.span, start: at, end: at })) throw Error(t('guide.draftError'))
          } else appendRoomDraft(host, sessionId, draft.prompt)
        } catch (failure) { setError(failure.message) }
        close()
      }
      return {
        button: prompt => h('button', { type: 'button', className: 'dshc-guide-action',
          onMouseDown: event => event.preventDefault(), onClick: () => start(prompt) }, t('guide.try')),
        preview: draft?.sessionId === sessionId && draft?.epoch === epoch && h(Dialog, { title: t('插入示例'), close },
          h('p', { className: 'dshc-dialog-note' }, draft.span
            ? t('将在光标后插入，保留原文、附件和引用。') : t('将在草稿末尾追加，保留原文、附件和引用。')),
          h('div', { className: 'dshc-guide-example' },
            draft.before && h('small', null, draft.before),
            h('p', null, draft.prompt),
            draft.after && h('small', null, draft.after)),
          h('div', { className: 'dshc-dialog-actions' },
            h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: insert }, t('插入示例')))),
        error: error && h('p', { className: 'dshc-guide-error', role: 'status' }, error),
      }
    }

    function DirectGuide({ host, sessionId, bot }) {
      const example = useGuideExample(host, sessionId)
      const cli = bot.kind === 'cli'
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
          example.button(t(cli ? 'direct.cliExample' : 'direct.example'))),
        example.preview, example.error)
    }

    function GroupHero({ host, sessionId }) {
      const { rooms, directs } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const room = rooms.find(item => item.id === sessionId)
      const example = useGuideExample(host, sessionId, room?.projectEpoch)
      const direct = directs.find(item => item.id === sessionId)
      if (direct) return h(DirectGuide, { key: sessionId, host, sessionId, bot: direct.bot })
      if (!room) return h(RoomHeader, { host, sessionId, showTitle: true })
      const lead = room.members.find(bot => bot.id === room.leadId)
      const hasTeam = room.members.length > 1
      const rules = [
        ['↳', 'guide.ask', 'guide.askHelp'],
        ['@', 'guide.mention', 'guide.mentionHelp'],
        ['⇄', 'guide.delegate', hasTeam ? 'guide.delegateHelp' : 'guide.delegateSingle'],
      ]
      const prompt = ({
        '文稿审校': t('请核对这份文稿的数据和出处，再检查措辞与结构，汇总修改建议。'),
        '代码评审': t('请检查这次改动的兼容性和测试覆盖，按风险排序并给出验证步骤。'),
        '资料研究': t('请整理这个主题的主要观点和来源，核对证据与反例后汇总结论。'),
        '发布检查': t('请核对发布说明与回归测试记录，列出发布前仍需确认的事项。'),
      })[room.template] || t(hasTeam ? 'guide.draft' : 'guide.singleDraft')
      return h('section', { className: 'dshc-group-guide', 'data-dshc-group-guide': true, 'data-dshc-conversation-guide': true, 'aria-label': t('guide.title') },
        h('div', { className: 'dshc-guide-cover' },
          h('div', null, h('p', { className: 'dshc-guide-eyebrow' }, t('guide.title')),
            h('h2', null, room.title),
            h('button', { type: 'button', className: 'dshc-guide-roster', 'aria-label': t('guide.details'),
              onClick: () => openRoomDetails(host, sessionId) },
              h(CollaborationAvatar, { room, size: 18, iconSize: 24 }),
              lead && h('strong', null, t('guide.lead', { name: lead.nickname || botLabel(lead) })),
              h('small', null, t('guide.members', { n: room.members.length })),
              h('span', { 'aria-hidden': 'true' }, '›'))),
          h('div', { className: 'dshc-guide-figure', 'aria-hidden': 'true' }, h(CommanderMascot, { size: 104 }))),
        h('ul', { className: 'dshc-guide-routes' }, ...rules.map(([icon, title, help]) =>
          h('li', { key: title },
            h('div', { className: 'dshc-guide-route-head' }, h('span', { className: 'dshc-guide-icon', 'aria-hidden': 'true' }, icon), t(title)),
            h('p', null, t(help))))),
        h('div', { className: 'dshc-guide-footer' }, h('small', null, t('guide.privacy')),
          example.button(prompt)),
        example.preview, example.error)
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
    const notifyDirectory = () => {
      for (const notify of directoryListeners) notify()
    }
    const setDirectoryView = view => {
      directoryView = view
      notifyDirectory()
    }

    // The dock and the composer live in different host slots. Share only the
    // applied marker's visual flags, never draft text, role IDs or dialog edits.
    let draftAvatars = new Map()
    const readDraftAvatars = () => draftAvatars
    function showDraftAvatar(host, id, epoch, marker, burger, potato) {
      if (!marker) return
      const entry = { epoch, mode: { burger, potato } }
      draftAvatars = new Map(draftAvatars).set(id, entry)
      notifyDirectory()
      const clear = () => {
        if (draftAvatars.get(id) !== entry) return
        draftAvatars = new Map(draftAvatars)
        draftAvatars.delete(id)
        notifyDirectory()
      }
      return () => {
        // Send clears the editor before navigation reports a workflow. Bridge
        // only a matching local submission, never a deleted or cancelled marker.
        const session = host.get?.('sessions')?.binding?.(id)?.session
        const pending = session?.getSnapshot?.()?.pendingSubmissions
        if (!pending?.some(item => item.text?.startsWith(marker))) return clear()
        const current = () => readNavigation().rooms.find(room => room.id === id)
        const { workflow, standardOverride, updatedAt } = current() || {}
        if (workflow?.state === 'running' || standardOverride) return clear()
        const finish = () => { unsubscribe(); clearTimeout(timer); clear() }
        const unsubscribe = subscribeNavigation(() => {
          const room = current()
          if (!room || room.projectEpoch !== epoch || navigation.cliActivityStale || room.standardOverride ||
              room.workflow?.id !== workflow?.id || (!burger && !potato && room.updatedAt !== updatedAt)) finish()
        })
        // A failed send may never produce a workflow.
        const timer = setTimeout(finish, 2 * POLL_MS)
      }
    }

    function dockRoom(room, preview, stale) {
      if (!stale && room.workflow?.state === 'running') return { ...room, collaboration: room.workflow.mode }
      if (!stale && room.standardOverride) return { ...room, collaboration: null }
      if (preview && preview.epoch === room.projectEpoch) return { ...room, collaboration: preview.mode }
      return room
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
    // The sample only holds facts and switches. A real room form can receive
    // the two booleans after an explicit click, never the sample or its roster.
    function modeGuide({ guide, setGuide, saved, setSaved, quiet, setQuiet, start, leave, teach, sample, root, inline }) {
      const { page, full, burger, potato, review } = guide
      const zh = t('快速上手') === '快速上手'
      const say = (cn, en) => zh ? cn : en
      const choose = changes => setGuide(previous => ({ ...previous, ...changes }))
      const jump = page => choose({ page })
      const button = (label, onClick, className = '', props = {}) =>
        h('button', { type: 'button', className, onClick, ...props }, label)
      const back = () => button(t('上一步'), () => jump(page - 1))
      const next = (label, onClick) => button(label, onClick, 'dshc-tour-primary')
      const preview = page === 4
      const returned = review === 'returned'
      const complete = review === 'fixed' || review === 'passed'
      const modes = page < 3 ? { burger: page === 1, potato: page === 2 } : { burger, potato }
      const kind = collaborationIcon(modes) || 'plain'
      const team = {
        title: say('活动策划群 · 示例', 'Event team · Example'), collaboration: modes,
        members: [{ id: 'planner', portrait: 'deepseek' }, { id: 'editor', portrait: 'claude' }], leadId: 'planner',
      }
      const modeTip = {
        both: say('三位助手先比方案，交稿前由验收助手复核。', 'Three assistants compare options and one independently reviews the draft.'),
        burger: say('三位助手分头策划、写稿和复核。', 'Three assistants plan, write and review separately.'),
        potato: say('一位助手比较两种方案，再自己核对。', 'One assistant compares two options and checks the result.'),
        plain: say('按普通方式，由一位助手直接完成。', 'One assistant handles the task directly.'),
      }[kind]
      const scene = !modes.burger ? 'plain' : !preview ? page === 1 ? 'idle' : 'plan'
        : complete ? 'done' : returned ? 'returned' : 'draft'
      const motion = quiet ? 'still' : 'move'
      const picture = (name, state) => h('img', { className: 'dshc-tour-' + name, alt: '',
        src: '/conductor/assets/guide/' + name + '.svg#' + state })
      const clue = page === 1 ? say('120 人报名，90 人到场。', '120 signed up. 90 attended.')
        : full ? say('90 个座位坐满了，另有 30 人候补。', 'All 90 seats were taken. 30 people were on the waitlist.')
          : say('120 人都有名额。180 个座位，坐了 90 人。', 'All 120 got places. Only 90 of 180 seats were filled.')
      const art = h('div', { className: 'dshc-tour-scene' },
        h('div', { className: 'dshc-tour-sky' },
          picture('coast', kind === 'potato' ? 'gold' : 'blue'),
          kind !== 'potato' && picture('captain', motion + '-' + scene),
          modes.potato && picture('potato', motion)),
        h('div', { className: 'dshc-tour-problem' },
          h('details', { key: kind, className: 'dshc-tour-avatar' },
            h('summary', null, h(CollaborationAvatar, { room: team, size: 22, iconSize: 28 }), team.title, h(DockIcon, { name: 'right', size: 14 })),
            h('div', null, h(CollaborationAvatar, { room: team, size: 28, iconSize: 42 }),
              h('strong', null, collaborationLabel(modes)), h('p', null, modeTip),
              h('small', null, say('这里只预览群头像，不会建群。', 'Avatar preview only. No group is created.')))),
          h('h3', null, say('下次活动要换大场地吗？', 'Do we need a bigger venue?')), h('p', null, clue)))
      const clues = () => h('div', { className: 'dshc-tour-clues', role: 'group', 'aria-label': say('选择一份名额表', 'Pick a seating list') },
        ...[false, true].map(filled => button(filled ? say('90 席，有候补', '90 seats, waitlist') : say('180 席，有空位', '180 seats, spare'),
          () => choose({ page: 2, full: filled }), '', { key: String(filled), 'aria-pressed': page === 2 ? full === filled : undefined })))
      const planA = say('先查缺席原因，暂不换场。', 'Ask why people stayed away. Keep the venue for now.')
      const planB = say('先问候补者，再考虑扩场。', 'Check waitlist interest before expanding.')
      const heading = (title, note) => h('header', null, h('h3', { tabIndex: -1 }, title), h('p', null, note))
      const actions = (...children) => h('div', { className: 'dshc-tour-actions' }, ...children)
      function lesson() {
        if (page === 1) {
          const job = (icon, role, task) => h('div', null, h(DockIcon, { name: icon, size: 21 }),
            h('div', null, h('strong', null, role), h('p', null, task)))
          return h(React.Fragment, null,
            heading(say('让三位助手分工', 'Share work across three assistants'),
              say('写报告、做计划时，三位助手可以用同一个模型。', 'Plan or write with three distinct assistants. All three can use the same model.')),
            h('div', { className: 'dshc-tour-roles' },
              job('tasks', say('策划', 'Plan'), say('先弄清楚，场地到底够不够用。', 'Find out whether capacity was the limit.')),
              job('edit', say('执行', 'Write'), say('核对名单，发现有 30 人没到场。', 'Check the list. 30 people did not attend.')),
              job('shield', say('验收', 'Review'), say('这 30 人都拿到名额了吗？', 'Were all 30 offered a seat?'))),
            h('div', { className: 'dshc-tour-choose' },
              h('strong', null, say('选一条线索，试试土豆姐模式', 'Pick a clue to try Potato mode')), clues()))
        }
        if (page === 2) {
          const plan = (letter, text, best) => h('div', { 'data-best': best || undefined },
            h('b', null, letter), h('p', null, text), best && h('strong', null, say('推荐', 'Best fit')))
          return h(React.Fragment, null,
            heading(say('先比一比，再选方案', 'Compare before you decide'),
              say('一个助手也能比较方案。切换座位数，看看推荐怎么变。', 'Even one assistant can compare options. Change the seat count to see why the recommendation changes.')),
            clues(),
            h('div', { className: 'dshc-tour-plans', role: 'status', 'aria-atomic': true },
              plan('A', planA, !full), plan('B', planB, full),
              h('p', null, full
                ? say('满座说明场地可能不够用，但候补的 30 人未必都会来。先问意向，才能估算需要多少座位。', 'A full room suggests demand, but not everyone on the waitlist will come. Ask before booking more seats.')
                : say('拿到名额的人里，四分之一没来。还有 90 个空位，换大场地解决不了缺席问题。', 'One in four people with a seat stayed away. With 90 seats free, a bigger venue would not fix attendance.'))),
            actions(back(), next(say('试试搭配', 'Try a combination'), () => jump(3))))
        }
        if (page === 3) {
          const toggle = (key, hint) => collaborationSwitch(key, modes[key], hint, () => choose({ [key]: !modes[key] }), 38)
          return h(React.Fragment, null,
            heading(say('这次想怎么做？', 'How would you like to work?'),
              say('两个模式可以一起用。动动开关，看看分工怎么变。', 'Use either mode, both or neither. Try the switches to see who does what.')),
            h('div', { className: 'dshc-tour-mix' },
              toggle('burger', say('三位助手分工，独立复核', 'Three assistants with independent review')),
              toggle('potato', say('比较两种做法，说明推荐理由', 'Compare two options and explain the choice'))),
            h('p', { role: 'status' }, modeTip, ' ', say('只用于本次练习。', 'For this example only.')),
            actions(back(), next(say('查看示例初稿', 'See the sample draft'), () => {
              rememberGuide()
              choose({ page: 4, review: 'draft' })
            })))
        }
        const status = complete ? say('复核完成！', 'Review complete') : returned
          ? say('补一个数据来源', 'Add a missing source') : say('有初稿了，等复核', 'Draft ready for review')
        const check = complete ? say('模拟复核通过。一页 Word，签到表和名额表出处已列明。', 'Review passed. The one-page Word report cites the check-in and seating lists.')
          : returned ? say('页脚漏了签到表出处。保留核对过的数字，只补来源。', 'The check-in list citation is missing. Keep the verified figures and add the source.')
            : say('请核对人数和出处，Word 限一页。', 'Check the figures, citations and one-page Word requirement.')
        return h(React.Fragment, null,
          heading(status, modeTip),
          h('div', { className: 'dshc-tour-review', role: 'status', 'data-returned': returned || undefined },
            h('strong', null, potato ? full ? 'B' : 'A' : say('建议', 'Proposal'), ' · ', full ? planB : planA),
            h('p', null, review === 'fixed' ? say('第二稿', 'Revised draft') : say('第一稿', 'First draft'), ' · ', full
              ? say('90 席已满，还有 30 人候补。建议先确认候补意向，再比较加场和换场的成本。', 'All 90 seats were taken. Ask the 30 people on the waitlist, then compare an extra session with moving venues.')
              : say('180 个座位只坐了 90 人。建议先联系拿到名额却没来的 30 人，了解原因。', 'Only 90 of 180 seats were filled. Ask the 30 ticket holders who missed the event why they stayed away.')),
            h('p', null, h('strong', null, burger ? say('独立验收', 'Independent review') : say('自检', 'Self-check')), ' · ', check)),
          h('small', null, say('模拟结果，不生成文件。', 'Simulated only. No file is created.')),
          complete ? actions(button(say('再演一次', 'Try again'), () => navigate(1)),
            next(say('用这套搭配建群', 'Set up a group with these modes'), () => start(modes)))
            : actions(!returned && button(say('试试退回', 'Try returning it'), () => choose({ review: 'returned' })),
              next(returned ? say('模拟补齐并复核', 'Add source and review') : say('模拟复核通过', 'Simulate approval'),
                () => choose({ review: returned ? 'fixed' : 'passed' }))))
      }
      const navigate = n => {
        if (preview && !saved) setSaved(guide)
        jump(n)
      }
      return h('section', { className: 'dshc-mode-guide', 'aria-label': t('快速上手'), ref: root,
        'data-kind': kind, 'data-quiet': quiet || undefined, onKeyDown: event => {
          if (event.key !== 'Escape' || event.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          leave()
        } },
        h('div', { className: 'dshc-tour-top' },
          inline && h('strong', null, t('快速上手')),
          saved && button(say('回到原练习', 'Resume previous example'), () => { setGuide(saved); setSaved(null) }),
          button(t('直接建群'), () => start()), button(t(preview ? '退出练习' : '跳过引导'), leave)),
        h('div', { className: 'dshc-tour-book' }, art,
          h('div', { className: 'dshc-tour-lesson' },
            h('nav', { 'aria-label': say('引导步骤', 'Guide steps') },
              ...[say('汉堡模式', 'Burger'), say('土豆姐模式', 'Potato'), say('自由搭配', 'Combine')].map((label, i) =>
                h('button', { type: 'button', key: i, 'aria-label': (i + 1) + ' · ' + label,
                  'aria-current': Math.min(page, 3) === i + 1 ? 'step' : undefined, onClick: () => navigate(i + 1) },
                  h('span', { 'aria-hidden': true }, i + 1), label))),
            lesson())),
        h('div', { className: 'dshc-tour-guard' },
          h('span', null, h(DockIcon, { name: 'shield', size: 16 }), say('本地练习，不发消息，不消耗模型额度。', 'Local practice. No messages or model usage.')),
          button(quiet ? say('开启动效', 'Enable motion') : say('关闭动效', 'Reduce motion'), () => setQuiet(!quiet))),
        h('details', { className: 'dshc-tour-about' },
          h('summary', null, say('群里怎么派工', 'How do I assign tasks in a group?')),
          h('p', null, t('说出目标，主管可以分派任务。只想问某位成员时，输入 @ 点名。')),
          h('p', null, h('strong', null, t('发布练习群')), ' · ', sample), next(t('试试示例任务'), teach)),
        h('details', { className: 'dshc-tour-about' },
          h('summary', null, say('方法来源与署名', 'Sources and credits')),
          h('p', null, say('汉堡模式由 MJ 构想。小鲸每完成一个阶段就吃一口，退回时保留进度。', 'Burger mode was conceived by MJ. The whale takes a bite after each stage and keeps its progress during revisions.')),
          h('p', null, say('土豆姐模式参考 Lauren Tan（@poteto）的 Pstack / poteto-mode，由指挥官独立适配。无需安装 Skill，也不会调用本机 MJ-Pstack。',
            'Potato mode is an independent Commander adaptation of Pstack / poteto-mode by Lauren Tan (@poteto). It requires no Skill and does not invoke local MJ-Pstack.'))))
    }

    function CommanderGuide({ close, create, inline = false }) {
      const [step, setStep] = React.useState(0)
      const [guide, setGuide] = React.useState({ page: 1, full: true, burger: true, potato: true })
      const [saved, setSaved] = React.useState(null)
      const [quiet, setQuiet] = React.useState(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
      const root = React.useRef?.(null)
      React.useEffect?.(() => {
        const node = root?.current
        if (!node) return
        node.querySelector('header h3, h3[tabindex]')?.focus({ preventScroll: true })
        node.closest('dialog, .dshc-first-use')?.scrollTo(0, 0)
      }, [step, guide.page, guide.review])
      const labels = ['预览任务', '成员回复', '主管汇总']
      const reply = (name, badge, bot, body) => h('article', null,
        h(BotAvatar, { bot, size: 32 }),
        h('div', null, h('strong', null, t(name)), h('span', { className: 'dshc-tag' }, t(badge)), h('p', null, t(body))))
      const task = t('检查发布说明里的平台支持情况，给我一句能直接用的文案。')
      const start = modes => { rememberGuide(); create(modes) }
      const leave = () => { rememberGuide(); close() }
      const next = () => {
        if (step === 2) rememberGuide()
        setStep(step + 1)
      }
      if (!step) return modeGuide({ guide, setGuide, saved, setSaved, quiet, setQuiet, start, leave, teach: next, sample: task, root, inline })
      return h('section', { className: 'dshc-walkthrough', 'aria-label': t('快速上手'), ref: root,
        onKeyDown: event => { if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); leave() } } },
        h('ol', null, ...labels.map((label, index) => h('li', { key: label, 'data-reached': index <= step || undefined,
          'aria-current': index === step ? 'step' : undefined }, (index < step ? '✓' : index + 1) + ' ' + t(label)))),
        h('div', { 'aria-live': 'polite', 'aria-atomic': true },
          step === 3
            ? h('header', null, h(CommanderMascot, { size: 68 }), h('div', null,
              h('h3', { tabIndex: -1 }, t('练习完成')),
              h('p', null, t('下次在中栏打开「快速上手」，就能再试一次。'))))
            : h('h3', { tabIndex: -1 }, t(labels[step]))),
        step === 1 && h('div', { className: 'dshc-example' }, h('strong', null, t('发布练习群')), h('p', null, task)),
        step === 1 && h(React.Fragment, null,
          reply('小 A', '主管', { portrait: 'deepseek' }, '@Pro 鱼 核对发布说明，@验收鱼 查看测试报告。我来汇总。'),
          reply('Pro 鱼', '模型 Bot', { portrait: 'claude' }, '原稿写了「全平台支持」，没有列出具体平台。'),
          reply('验收鱼', 'CLI Bot', { kind: 'cli', agentId: 'opencode' }, '报告里只有 macOS 和 Windows 的通过记录。')),
        step === 2 && reply('小 A', '主管', { portrait: 'deepseek' }, '建议改为「本次更新已在 macOS 和 Windows 上通过测试」。'),
        step < 3 && h('small', null, t('本地示例，不调用模型或 CLI，不读取项目文件。')),
        h('footer', null,
          h('button', { type: 'button', className: 'dshc-text-btn', onClick: leave }, t(['跳过引导', '退出练习', '退出练习', '关闭'][step])),
          h('button', { type: 'button', className: 'dshc-btn', onClick: () => setStep(0) }, t('快速上手')),
          h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: step === 3 ? () => start() : next },
            t(['试试示例任务', '查看主管汇总', '确认示例结果', '创建群聊'][step]))))
    }

    function EmptyGroups() {
      const [showGuide, setShowGuide] = React.useState(() => {
        const current = readNavigation()
        if (current.rooms?.length || current.directs?.length) return false
        try { return window.localStorage.getItem(guideKey) !== 'seen' } catch { return true }
      })
      const create = modes => {
        setShowGuide(false)
        for (const open of createRoomListeners) open(modes)
      }
      return h('div', { className: 'dshc-first-use' },
        showGuide ? h(CommanderGuide, { close: () => setShowGuide(false), create, inline: true })
          : h('section', { className: 'dshc-directory-empty' },
            h('strong', null, t('还没有群聊')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: () => create() }, t('创建群聊')),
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
      right: 'M9 5l7 7-7 7',
      monitor: 'M2 12h5l3-8 4 16 3-8h5',
      more: 'M5 12h.1M12 12h.1M19 12h.1',
      refresh: 'M3 4v6h6M3.5 10a9 9 0 1 1 2.1 8',
      shield: 'M12 2L3 6v5c.5 5 4 9 9 11 5-2 8.5-6 9-11V6z M8 12l3 3 5-6',
      paper: 'M14 3H5v18h14V8l-5-5v5h5M8 12h8M8 16h6',
      check: 'M4 12l5 5L20 6',
      folder: 'M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
      plus: 'M5 12h14M12 5v14',
      fold: 'M3 4h18v16H3zM9 4v16',
      help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.83c-1 .5-1 1-1 2M12 17h.01',
      star: 'M12 2.5l2.96 6 6.62.96-4.79 4.67 1.13 6.59L12 17.6l-5.92 3.12 1.13-6.59-4.79-4.67 6.62-.96Z',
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

    const attentionLabels = { approval: '待审批', question: '待回答', delivery: '待重试', assignment: '查看分工',
      review: '查看建议', preference: '待确认偏好建议' }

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
      const { hiddenWorkspaceIds, rooms: savedRooms, directs, cliActivity = [], cliActivityStale } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const view = React.useSyncExternalStore(subscribeDirectory, () => directoryView)
      const directBot = directs.find(item => item.id === sessionId)?.bot.id
      const roomId = activePanel === DETAILS_PANEL_ID ? roomDetailRequest?.sessionId : sessionId
      const previews = React.useSyncExternalStore(subscribeDirectory, readDraftAvatars)
      const rooms = savedRooms.map(room => dockRoom(room, previews.get(room.id), cliActivityStale))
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
        const open = initialCollaboration => setDialog({ kind: 'room', initialCollaboration })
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
      // During a targeted retry other failures still need attention, even
      // while the retry action itself is locked until dispatch settles.
      const monitorPending = room => !cliActivityStale && (room.monitor?.waiting || room.monitor?.failed)
      const pending = rooms.filter(room => room.attention || monitorPending(room))
      const pendingBots = new Set(directs.filter(room => room.hasApproval).map(room => room.bot.id))
      const roomRows = (pendingOnly ? pending : rooms)
        .filter(room => matches(room.title, ...room.members.map(botLabel)))
        .map(value => ({ type: 'room', value }))
      const botRows = bots
        .filter(bot => tab !== 'rooms' || !pendingOnly || pendingBots.has(bot.id))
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
            if (dialog?.kind === 'cli') dismiss()
            setCursor(-1)
            onNavigate()
            if (jump && row.type === 'room') {
              if (row.value.attentionId) focusRoomAttention(row.value)
              else if (monitorPending(row.value)) openRoomDetails(host, row.value.id, 'monitor', undefined, row.value.projectEpoch)
            }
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
        const reason = isRoom ? value.attention : isBot && pendingBots.has(value.id) && 'approval'
        const actionLabel = reason && t({ approval: '查看审批', question: '查看提问', delivery: '查看投递', assignment: '查看分工', review: '查看建议', preference: '查看偏好' }[reason])
        const delivery = value.approvalTimedOut ? '{name} 等待审批超时' : value.timedOut
          ? value.hasPartial ? '{name} 回复超时，已保留部分输出' : '{name} 回复超时'
          : '发给{name}的消息投递失败'
        const assignment = value.needsCheck ? '{name} 的执行结果待核对' : value.timedOut ? '{name} 的分工超时'
          : needsDecision.has(value.reviewStatus) ? '{name} 的分工待验收' : '{name} 的分工未完成'
        const hint = reason && t({ assignment, review: '稿件有修改建议待处理', approval: '{name} 正等你审批', question: '{name} 正等你回答', delivery,
          preference: '{name} 提出了偏好建议' }[reason], { name: isBot ? label : value.attentionName || t('群成员') })
        const running = links && cliActivity.filter(item => links.some(link => link.id === item.connectionId)).length
        const groupStatus = isRoom && !reason && !cliActivityStale &&
          (value.monitor?.running || monitorPending(value)) && monitorCaption(value.monitor)
        const detail = isRoom ? ((pendingOnly || ['approval', 'question', 'assignment', 'review'].includes(reason)) && hint) || groupStatus || value.preview || hint || t('{count} 位成员', { count: value.members.length })
          : isBot ? [linked?.name || value.modelName || value.model, value.role].filter(Boolean).join(' · ')
            : !links.length ? t('未配置') : cliActivityStale ? t('上次未能刷新任务状态')
              : running ? t('正在处理 {count} 项任务', { count: running })
              : links.length > 1 ? t('共 {count} 个连接', { count: links.length })
              : links[0].timeoutMinutes + t(' 分钟') + ' · ' + t('已绑定 {count} 个 Bot', {
                count: bots.filter(bot => bot.connectionId === links[0].id).length })
        const title = isBot ? t('私聊 ') + botLabel(value) : isRoom ? collaborationTitle(value) : label
        const button = h('button', { 'data-dshc-result': index, type: 'button', className: 'dshc-directory-row',
          'aria-current': selected ? 'page' : undefined, 'data-highlight': cursor === index || undefined,
          title, disabled: opening, onClick: () => activate(row, pendingOnly && isRoom) },
          isRoom ? h(CollaborationAvatar, { room: value, size: 24, iconSize: 38 })
            : h(BotAvatar, { bot: isBot ? value : { kind: 'cli', agentId: value.id, modelName: label }, size: 34 }),
          h('span', { className: 'dshc-row-copy' },
            h('span', { className: 'dshc-row-title' }, h('strong', null, label),
              time && !reason && h('time', { dateTime: new Date(value.updatedAt).toISOString() }, time)),
            h('small', { title: detail, className: groupStatus ? 'dshc-cli-activity' : undefined }, detail)),
          isBot && value.kind === 'cli' && h('span', { className: 'dshc-tag' }, 'CLI'),
          links && (links.length ? h('span', { className: 'dshc-linked', 'data-running': running > 0 || undefined }) : h(DockIcon, { name: 'plus' })))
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
      const shared = { bots, connections, cliAgents: agents, run, close: dismiss, host, rooms: data?.rooms, notice }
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
      const title = dialog && t({ assistant: '添加本机助手', new: '新建', workspace: '新建普通会话', guide: '快速上手', room: '创建群聊', cli: 'CLI 连接', bot: dialog.bot ? '编辑 Bot' : '创建 Bot' }[dialog.kind])
      return h(React.Fragment, null,
        folded && h('aside', { className: 'dshc-conductor-dock dshc-folded', 'aria-label': t('指挥官列') },
          h('button', { type: 'button', className: 'dshc-text-btn', title: t('展开指挥官'),
            'aria-label': t('展开指挥官'), onClick: toggle }, h(DockIcon, { name: 'fold' })),
          h('div', { className: 'dshc-rail-items' },
            ...rooms.map(value => h('button', { key: value.id, type: 'button', className: 'dshc-text-btn',
              'aria-label': collaborationTitle(value), title: collaborationTitle(value), 'aria-current': value.id === roomId ? 'page' : undefined,
              'data-pending': value.attention || undefined, disabled: opening, onClick: () => activate({ type: 'room', value }) },
              h(CollaborationAvatar, { room: value, size: 18, iconSize: 29 }))),
            ...bots.map(value => h('button', { key: 'dm-' + value.id, type: 'button', className: 'dshc-text-btn',
              'aria-label': t('私聊 ') + botLabel(value), title: t('私聊 ') + botLabel(value),
              'aria-current': value.id === directBot ? 'page' : undefined, disabled: opening,
              'data-pending': pendingBots.has(value.id) ? 'approval' : undefined,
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
              onClick: () => { setPendingOnly(!pendingOnly); setCursor(-1) } }, t('待处理 {count}', { count: pending.length + pendingBots.size })),
            tab === 'bots' && h('button', { type: 'button', className: 'dshc-text-btn', disabled: !data,
              onClick: () => editBot() }, t('创建 Bot')),
            tab === 'fleet' && h('button', { type: 'button', className: 'dshc-text-btn',
              onClick: () => host.get('layout').selectPanel(FLEET_PANEL_ID) }, t('派工记录'))),
          h('div', { key: tab, className: 'dshc-dock-results', ref: list, onScroll: event => {
            if (!folded) scroll.current[scrollKey] = event.currentTarget.scrollTop
          } },
            !data && h('p', { role: 'status' }, notice || t('正在载入…')),
            data && !rows.length && h('p', { role: 'status' }, t(tab === 'fleet' ? '没有匹配的 CLI'
              : tab === 'bots' ? '没有匹配的 Bot' : pendingOnly ? '没有待处理的会话'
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
          starLink(),
          h('button', { type: 'button', className: 'dshc-text-btn', disabled: !data, title: t('快速上手'), 'aria-label': t('快速上手'),
            onClick: () => setDialog({ kind: 'guide' }) }, h(DockIcon, { name: 'help' })))),
        dialog?.kind === 'assistant' && data && h(AssistantPicker, { ...shared, onModel: () => editBot() }),
        dialog && data && dialog.kind !== 'assistant' && h(Dialog, { key: dialog.kind, title, side: dialog.kind === 'cli',
          close: dialog.kind === 'guide' ? () => { rememberGuide(); dismiss() } : dismiss },
          dialog.kind === 'guide' && h(CommanderGuide, { close: dismiss, create: initialCollaboration => setDialog({ kind: 'room', initialCollaboration }) }),
          dialog.kind === 'new' && h('div', { className: 'dshc-new-actions' },
            action('创建群聊', 'chat', () => setDialog({ kind: 'room' })),
            action('创建 Bot', 'plus', () => editBot()),
            h('button', { type: 'button', className: 'dshc-directory-row', 'aria-label': t('添加本机助手'), onClick: () => setDialog({ kind: 'assistant' }) },
              h(DockIcon, { name: 'terminal' }), t('添加本机助手'), h('small', null, t('Codex、Claude Code、OpenCode'))),
            action('CLI 连接', 'terminal', () => showCli()),
            spaces.length > 0 && host.uiWorkspace?.startSession &&
              action('新建普通会话', 'folder', () => setDialog({ kind: 'workspace' }))),
          dialog.kind === 'workspace' && h('div', { className: 'dshc-new-actions' },
            h('small', null, t('选择会话所在的工作区')),
            ...spaces.map(space => h('button', { type: 'button', key: space.workspaceId, className: 'dshc-directory-row',
              disabled: opening, onClick: () => openWorkspace(space.workspaceId) }, h(DockIcon, { name: 'folder' }),
              workspaceLabel(space) || space.workspaceId)),
            error && h('p', { role: 'alert', className: 'dshc-group-error' }, error)),
          dialog.kind === 'cli' ? h(CliConnections, { data, busy: busy || opening, run, notice: notice || error, focusAgent: dialog.agentId, editBot, host, rooms: data.rooms, onModel: () => editBot(),
            openChat: bot => activate({ type: 'bot', value: bot }),
            createBot: initialConnection => setDialog({ kind: 'bot', initialConnection }) })
            : h('fieldset', { disabled: busy },
              dialog.kind === 'room' && h(CreateRoom, { ...shared, spaces,
                initialTitle: dialog.initialTitle, initialCollaboration: dialog.initialCollaboration, saveBot: run, notice,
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
              dialog.kind === 'bot' && h(BotForm, { ...shared, bot: dialog.bot, initialConnection: dialog.initialConnection }),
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
    let navigationRevision = ''

    async function refreshNavigation(signal) {
      const revision = ++latestNavigationRequest
      let response
      try {
        response = await readStatus(request => nativePost('navigation', { ifRevision: navigationRevision }, request), signal)
      } catch (error) {
        // Keep the conversation list, but don't keep showing a run after losing contact.
        if (!signal?.aborted && revision > appliedNavigationRequest && !navigation.cliActivityStale &&
            (navigation.cliActivity?.length || navigation.rooms.some(room => room.monitor?.running || room.monitor?.waiting))) {
          appliedNavigationRequest = revision
          navigationRevision = ''
          navigation = { ...navigation, cliActivity: [], cliActivityStale: true }
          for (const listener of navigationListeners) listener()
        }
        throw error
      }
      const { revision: stamp, unchanged, ...next } = response
      if (!signal?.aborted && revision > appliedNavigationRequest) {
        appliedNavigationRequest = revision
        ensureStyles() // Retry if the initial stylesheet request failed before login.
        if (unchanged) return navigation
        navigationRevision = stamp || ''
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

    // A live request belongs to DSH. The server supplies attribution, never
    // a permission token. Only the window holding this exact call can answer.
    function nativeApproval(source, entry) {
      const item = source?.getSnapshot?.()?.get?.(entry.sessionId)
      if (entry.callId && item?.kind === 'approval' && item.answerable === true &&
          item.sessionId === entry.sessionId && item.callId === entry.callId &&
          item.toolName === entry.toolName && typeof item.answer === 'function') return item
    }

    function ApprovalCard({ host, entry }) {
      const source = host.get?.('uiSession')?.pendingInteractions
      const pending = React.useSyncExternalStore(source?.subscribe ?? noRoundSubscription, () => nativeApproval(source, entry))
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const active = React.useRef(null)
      React.useEffect(() => () => active.current?.abort(), [])
      const reason = pending?.displayReason && host.locale?.resolveText?.(pending.displayReason) || pending?.reason
      const inline = pending && entry.args
      const act = async outcome => {
        if (active.current) return
        const controller = active.current = new AbortController()
        const { signal } = controller
        setBusy(true)
        setError('')
        try {
          const result = await nativePost('questions', { roomId: entry.roomId, expectedEpoch: entry.projectEpoch }, signal)
          if (signal.aborted) return
          if (!result.approvals?.some(item => item.id === entry.id && item.sessionId === entry.sessionId &&
              item.callId === entry.callId && item.toolName === entry.toolName && item.args === entry.args))
            throw Error(t('这条审批已失效，请查看最新请求。'))
          if (!outcome) return await openNativeRoom(host, entry.sessionId, signal)
          if (!inline || nativeApproval(source, entry) !== pending)
            throw Error(t('这条审批已失效，请查看最新请求。'))
          await pending.answer(outcome)
        } catch (failure) {
          if (!signal.aborted) setError(failure.message)
        } finally {
          if (!signal.aborted) {
            active.current = null
            setBusy(false)
            for (const refresh of roomChanges) refresh()
          }
        }
      }
      return h('article', { className: 'dshc-group-question dshc-approval', tabIndex: -1, 'data-question-id': entry.id },
        h('header', null, h('strong', null, t('{name} 正等你审批', { name: entry.botName })),
          entry.askedAt && h('small', null, t('发起于 {time}', { time: formatClock(entry.askedAt) }))),
        h('div', null, h('code', null, entry.toolName)),
        reason && h('p', { dir: 'auto' }, reason),
        entry.args && h('pre', null, entry.args),
        !inline && h('p', null, t('请在收到请求的 DSH 窗口核对详情并审批。')),
        h('footer', null,
          h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => act() }, t('在 DSH 中查看')),
          inline && h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => act('rejected') }, t('拒绝')),
          inline && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: busy,
            onClick: () => act('allowed-once') }, t('允许一次'))),
        error && h('p', { role: 'alert', className: 'dshc-group-error' }, error))
    }

    function CodexFolderCard({ host, entry, busy, run }) {
      const decide = async (decision, changeProject = false) => {
        const ok = await run('codex-folder-decision', {
          roomId: entry.roomId, expectedEpoch: entry.projectEpoch, requestId: entry.id, cwd: entry.cwd, decision,
        })
        if (ok && changeProject) openRoomDetails(host, entry.roomId, 'settings', undefined, entry.projectEpoch)
      }
      return h('article', { className: 'dshc-group-question dshc-approval', tabIndex: -1, 'data-question-id': entry.id },
        h('header', null, h('strong', null, t('{name} 需要确认工作文件夹', { name: entry.botName })),
          h('small', null, t('发起于 {time}', { time: formatClock(entry.askedAt) }))),
        h('p', null, t('Codex 未通过 Git 目录检查。请确认你信任这个文件夹。')),
        h('pre', { dir: 'ltr' }, entry.cwd),
        h('div', { className: 'dshc-folder-task', dir: 'auto' }, entry.task),
        h('p', null, t('只为这项任务跳过一次目录检查，文件和工具权限不变。')),
        h('footer', null,
          !entry.direct && h('button', { type: 'button', className: 'dshc-btn', disabled: busy,
            onClick: () => decide('cancel', true) }, t('取消并更换项目')),
          h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => decide('cancel') }, t('取消')),
          h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: busy,
            onClick: () => decide('allow-once') }, t('仅允许本次重试'))))
    }

    function workflowText(flow, stage) {
      const zh = t('快速上手') === '快速上手'
      const labels = {
        plan: stage ? ['策划任务卡', 'Plan'] : ['策划与验收人核对目标', 'Checking goals and constraints'], criteria: ['独立验收标准', 'Independent criteria'],
        sample: ['执行者准备小样', 'Preparing a sample'], feedback: ['验收人试读小样', 'Checking the sample'],
        draft: ['执行者交稿', 'Preparing the draft'], review: ['验收人核对成品', 'Reviewing the draft'],
        potato: ['比较方案并验证', 'Comparing and verifying'], input: ['等你补充', 'Needs input'],
        passed: ['验收通过', 'Review passed'], done: ['已交付', 'Delivered'], verify: ['待核实', 'Needs verification'],
        revise: ['需修改', 'Changes requested'], interrupted: ['已中断', 'Interrupted']
      }
      const key = stage || (flow.state === 'running' ? flow.phase : flow.state)
      const version = flow.attempt && (stage ? ['draft', 'review'].includes(stage) : flow.bites >= 2 || flow.phase === 'draft')
      return (version ? (zh ? '第 ' + flow.attempt + ' 稿' : 'Draft ' + flow.attempt) + ' · ' : '') +
        (labels[key]?.[zh ? 0 : 1] || '')
    }

    function WorkflowProgress({ room, host, editor }) {
      const flow = room.workflow
      const zh = t('快速上手') === '快速上手'
      const say = (cn, en) => zh ? cn : en
      const [open, setOpen] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState('')
      const [detail, setDetail] = React.useState(null)
      const [note, setNote] = React.useState('')
      const live = flow.state === 'running'
      const label = collaborationLabel(flow.mode)
      const title = workflowText(flow)
      const burger = flow.mode.burger
      const request = { roomId: room.id, expectedEpoch: room.projectEpoch, workflowId: flow.id }
      React.useEffect(() => {
        if (!open) return
        const controller = new AbortController()
        nativePost('collaboration-view', request, controller.signal).then(result => {
          if (!controller.signal.aborted) setDetail(result)
        }).catch(error => { if (!controller.signal.aborted) setNotice(error.message) })
        return () => controller.abort()
      }, [open, flow.id, flow.state, flow.phase, flow.attempt, flow.revision, flow.bites, room.projectEpoch])
      const full = detail?.workflow?.id === flow.id ? detail.workflow : null
      const update = async resume => {
        setBusy(true)
        setNotice('')
        try {
          if (resume) {
            const saved = captureCollaborationDraft(host, room, editor)
            const result = await nativePost('collaboration-prepare', { ...request, continueId: flow.id, revision: flow.revision })
            setCollaborationPrefix(editor, result.prefix, saved)
            setOpen(false)
          } else {
            const result = await nativePost('collaboration-note', { ...request, note, revision: flow.revision })
            setDetail(prev => ({ ...prev, workflow: result.workflow }))
            setNote('')
            setNotice(say('已记下，从下一步开始采用。', 'Saved for the next step.'))
            refreshNavigation().catch(() => {})
          }
        } catch (error) { setNotice(error.message) }
        finally { setBusy(false) }
      }
      const art = size => h('img', { src: '/conductor/assets/modes/' + (burger ? 'bite-' + flow.bites : 'potato') + '.svg',
        alt: '', width: size, height: Math.round(size * .8) })
      const meter = burger && h('span', { className: 'dshc-bites', 'aria-label': say('已完成 ' + flow.bites + ' 步，共 3 步', flow.bites + ' of 3 stages complete') },
        ...[1, 2, 3].map(n => h('i', { key: n, 'data-eaten': n <= flow.bites })))
      return h('div', { className: 'dshc-workflow dshc-directory', 'data-state': flow.state },
        h('button', { className: 'dshc-workflow-pill', type: 'button', onClick: () => { setNotice(''); setOpen(true) },
          'aria-haspopup': 'dialog', title: say('查看协作过程', 'View collaboration') },
          art(40), h('strong', null, label), meter, h('span', { role: 'status' }, title),
          h('span', { 'aria-hidden': true }, '›')),
        open && h(Dialog, { title: say('协作过程', 'Collaboration'), close: () => setOpen(false) },
          h('div', { className: 'dshc-workflow-body' },
            h('div', { className: 'dshc-workflow-top' }, art(88),
              h('div', null, h('small', null, label, ' ', meter), h('strong', null, title),
                burger && h('small', null, say('核对目标　交稿　验收通过', 'Goal · Draft · Verified')))),
            flow.mode.timing === 'auto' && full?.route && h('small', null, say('自动选择 · ', 'Automatic · ') +
              t(full.route === 'live' ? '边做边审' : '交稿后审')),
            full?.reason && h('div', { className: 'dshc-workflow-reason' }, translateDeliveryMessage(full.reason)),
            full && h('details', null, h('summary', null, say('原始要求', 'Original request')), h('p', null, detail.goal)),
            ...(full?.notes || []).map((text, key) => h('p', { key }, say('你的补充 · ', 'Your update · ') + text)),
            full?.entries.map((entry, key) =>
              h('details', { key: flow.id + '/' + key, className: 'dshc-workflow-entry' },
                h('summary', null, h('b', null, workflowText(entry, entry.stage)), ' · ', entry.name,
                  entry.stale && say(' · 已有新要求', ' · Superseded'),
                  entry.error && say(' · 中断', ' · Interrupted'),
                  !entry.reply && !entry.error && say(' · 进行中', ' · In progress')),
                entry.check && h('small', null, entry.check),
                h('p', null, (entry.error && translateDeliveryMessage(entry.error)) || entry.reply || say('等待回复…', 'Waiting for a response…')))),
            full?.receipt && h('small', null, say('验收记录 · 第 ', 'Review · Draft ') + full.receipt.attempt +
              say(' 稿 · 内容指纹 ', ' · SHA-256 ') + full.receipt.digest.slice(0, 12)),
            live && full && h('form', { onSubmit: event => { event.preventDefault(); event.stopPropagation(); update(false) } },
              h('label', null, say('补充要求', 'Add a requirement'),
                h('textarea', { value: note, maxLength: 2000, rows: 2, disabled: busy, onChange: event => setNote(event.target.value),
                  placeholder: say('例如，读者没参加讨论，请写清下一步。', 'For example, make the next step explicit.') })),
              h('small', null, say('下一步生效。已交的稿件需重新核对。', 'Applies to the next step. Existing drafts need a new review.')),
              h('button', { type: 'submit', className: 'dshc-btn dshc-btn-primary', disabled: busy || !note.trim() }, say('补充', 'Add'))),
            !live && full && detail.canContinue && h(React.Fragment, null,
              h('small', null, say('带上原要求和已有补充，发送后重新协作。', 'Restarts with the original request and your updates when you send.')),
              h('button', { type: 'button', disabled: busy, className: 'dshc-btn dshc-btn-primary', onClick: () => update(true) },
                say('补充后继续', 'Continue with an update'))),
            !live && full && !detail.canContinue && !['passed', 'done'].includes(flow.state) &&
              h('small', null, say('请核对附件或本机执行结果，再发送完整要求。', 'Check attachments or local results before resending the full request.')),
            notice && h('p', { role: 'status' }, notice))))
    }

    function GroupQuestions({ host, sessionId }) {
      const { data, busy, stale, notice, run } = useNativeData(sessionId, true, 'questions')
      const list = React.useRef(null)
      React.useEffect(() => {
        if (!list.current) return
        questionLists.set(sessionId, list.current)
        revealAttention(sessionId)
        return () => { questionLists.delete(sessionId) }
      }, [sessionId, data])
      const folders = data?.codexFolders || []
      if (!data?.questions.length && !data?.approvals?.length && !folders.length) return null
      return h('section', { ref: list, className: 'dshc-group-questions dshc-directory',
        'aria-label': t(data.approvals?.length || folders.length ? '待审批和待回答的请求' : '群内待回答的问题') },
        ...(data.approvals || []).map(entry => h(ApprovalCard, { key: entry.id, host, entry })),
        ...folders.map(entry => h(CodexFolderCard, { key: entry.id, host, entry, busy: busy || stale, run })),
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

    function GroupQuestionDock({ host, sessionId }) {
      const { rooms, directs } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const room = rooms.find(item => item.id === sessionId)
      if (!room && !directs.some(item => item.id === sessionId && item.hasApproval)) return null
      return h(React.Fragment, null,
        h(GroupQuestions, { key: sessionId, host, sessionId }),
        room?.workflow && !['passed', 'done'].includes(room.workflow.state) &&
          h(WorkflowProgress, { key: room.id + '/' + room.workflow.id, room, host, editor: groupEditor(host, room.id) }))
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

    function ReplyAvatar({ bot, room, host, direct, lead, compact = false }) {
      // The header already has live progress. Only an open transcript
      // popover needs to follow it, even in a chat with hundreds of replies.
      const [expanded, setExpanded] = React.useState(false)
      const live = useRoundFeed(expanded && !compact ? room : null)
      const entries = memberResults(room?.latestRound || live?.round, bot.id)
      const entry = waitingWork(entries) || entries.find(item => !item.skipped && ['failed', 'interrupted'].includes(item.status))
        || entries.find(activeWork) || entries.find(item => needsDecision.has(progressState(item))) || entries[0]
      const label = t(compact ? '查看 {name} 的进度' : '查看 {name} 的名片', { name: botLabel(bot) })
        + (entry ? ' · ' + progressLabel(entry) : '')
      const anchor = React.useRef(null)
      const card = React.useRef(null)
      const [error, setError] = React.useState('')
      const [opening, setOpening] = React.useState(false)
      React.useEffect(() => {
        const panel = card.current
        if (!expanded || !panel || !anchor.current) return
        const onToggle = event => { if (event.newState === 'closed') setExpanded(false) }
        panel.addEventListener('toggle', onToggle)
        panel.showPopover({ source: anchor.current })
        const box = anchor.current.getBoundingClientRect()
        panel.style.left = Math.max(8, Math.min(compact ? box.left : box.right + 8, window.innerWidth - panel.offsetWidth - 8)) + 'px'
        panel.style.top = Math.max(8, Math.min(compact ? box.bottom + 8 : box.top, window.innerHeight - panel.offsetHeight - 8)) + 'px'
        return () => panel.removeEventListener('toggle', onToggle)
      }, [expanded, compact])
      if (direct || !bot.id) return h(BotAvatar, { bot, size: 32 })
      return h(React.Fragment, null,
        h('button', { ref: anchor, type: 'button', className: 'dshc-reply-avatar',
          'data-progress': compact ? progressState(entry) : undefined, title: label,
          'aria-label': label, 'aria-haspopup': 'dialog', 'aria-expanded': expanded,
          onClick: () => { setError(''); setExpanded(true) } },
          h(BotAvatar, { bot, size: compact ? 24 : 32 })),
        (compact || expanded) && h('section', { ref: card, className: 'dshc-bot-card', popover: 'auto', role: 'dialog', 'aria-label': botLabel(bot) + t(' 名片') },
          h('header', { className: 'dshc-profile-hero' },
            h(BotAvatar, { bot, size: 40 }),
            h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)), h('small', null, [lead && t('主管'), bot.role].filter(Boolean).join(' · ') || 'Bot'))),
          h('dl', null, h('dt', null, t('模型')), h('dd', null, bot.modelName), h('dt', null, t('会话')), h('dd', null, room.title)),
          h(MemberProgress, { room, bot, round: room.latestRound || live?.round }),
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
              const failed = !entry?.memberId && entry?.status === 'failed'
              openRoomDetails(host, room.id, failed ? 'deliveries' : 'work',
                entry?.memberId ? { taskId: entry.id } : undefined, room.projectEpoch)
            } }, t(!entry?.memberId && entry?.status === 'failed' ? '查看本轮投递' : '查看分工')))))
    }

    function deliveryEvidence(room, tasks, host, openReceipt) {
      const complete = tasks.filter(item => item.status === 'done').length
      const { id: roomId, projectEpoch: expectedEpoch } = room
      return h('details', { className: 'dshc-delivery-evidence', open: !host },
          h('summary', null, h(DockIcon, { name: 'tasks', size: 15 }),
            t(complete < tasks.length ? '本轮回执 {count}/{total}' : '本轮已收齐 {count} 项回执', { count: complete, total: tasks.length }),
            h(DockIcon, { name: 'down', size: 15 })),
          ...tasks.map(task => {
            const member = room.members.find(bot => bot.id === task.memberId)
            const interactive = task.visible || openReceipt
            return h(interactive ? 'button' : 'div', { key: task.id, className: 'dshc-delivery-row',
              ...(interactive && { type: 'button', title: t('查看分工回执'),
                onClick: () => openReceipt ? openReceipt(task) : openRoomDetails(host, roomId, 'work', { taskId: task.id }, expectedEpoch) }) },
            member && h(BotAvatar, { bot: member, size: 23 }),
            h('span', null, h('strong', null, member?.nickname || task.name), ' · ', task.goal,
              task.summary && h('small', null, task.summary)),
            h('span', { className: 'dshc-duty-state', 'data-state': progressState(task) }, progressLabel(task)))
          }))
    }

    function DeliveryCard({ host, room, delivery, review, body }) {
      const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives')
      const { run, busy, notice } = useNativeCommand()
      const [content, setContent] = React.useState(null)
      const [loadAttempt, reload] = React.useState(0)
      const [feedback, notify] = React.useState('')
      const [compare, setCompare] = React.useState(true)
      const { id: roomId, projectEpoch: expectedEpoch } = room
      const { id: reviewId, version = 1 } = review || {}
      const confirmed = review ? review.confirmedVersion === version : delivery.confirmed
      const tasks = delivery.tasks
      const complete = tasks.filter(item => item.status === 'done').length
      const heading = body.match(/^#{1,3}[ \t]+(.{1,72})$/m)?.[1]
      const title = heading || (delivery.workflow ? collaborationLabel(delivery.workflow.mode) + (t('快速上手') === '快速上手' ? '交付稿' : ' delivery') : t('主管汇总'))
      const source = { roundKey: delivery.key, deliveryId: delivery.deliveryId,
        title: review?.title || heading || title + ' · ' + Array.from(body.trim().split('\n')[0]).slice(0, 16).join(''), text: body }
      const update = (action, data) => run(action, { roomId, expectedEpoch, ...data })

      // Draft content can be long. Read it once on version change, not on every
      // navigation refresh. Never confirm the previous version while loading.
      React.useEffect(() => {
        if (!reviewId) return
        const controller = new AbortController()
        const { signal } = controller
        setContent(null)
        setCompare(true)
        nativePost('review-content', { roomId, expectedEpoch, reviewId, version }, signal)
          .then(result => { if (!signal.aborted) setContent(result) })
          .catch(error => { if (!signal.aborted) setContent({ error: error.message }) })
        return () => controller.abort()
      }, [roomId, expectedEpoch, reviewId, version, loadAttempt])
      React.useEffect(() => {
        if (!feedback) return
        const timer = setTimeout(() => notify(''), 2000)
        return () => clearTimeout(timer)
      }, [feedback])
      const ready = !reviewId || (content?.reviewId === reviewId && content.version === version)
      const paragraphs = ready && reviewId ? content.paragraphs : []
      const text = reviewId ? reviewText(paragraphs) : body
      const changed = paragraphs.find(p => p.id === review?.changedId && p.undo) || paragraphs.find(p => p.undo)
      const pendingIds = new Set(review?.pendingIds || (review?.pendingId ? [review.pendingId] : []))
      const pendingCount = review?.pendingCount ?? pendingIds.size
      const sections = reviewId ? paragraphs : body.split(/\r?\n(?:[\t ]*\r?\n)+/).map(text => ({ text }))
      const open = async (paragraphId, paragraphIndex) => {
        const result = reviewId ? { reviewId } : await update('review-create', {
          roundKey: source.roundKey, deliveryId: source.deliveryId, title: source.title,
        })
        if (!result) return
        openRoomDetails(host, roomId, 'review', { ...source, reviewId: result.reviewId, paragraphId, paragraphIndex,
          noteId: paragraphId === review?.pendingId ? review?.noteId : undefined }, expectedEpoch)
      }
      const receipt = task => openRoomDetails(host, roomId, 'work',
        { roundKey: delivery.key, deliveryId: delivery.deliveryId, taskId: task.id }, expectedEpoch)
      const { confirm, invitation, dialog } = useDraftConfirmation(room, reviewId ? { reviewId, version }
        : { roundKey: delivery.key, deliveryId: delivery.deliveryId, version }, ready && confirmed, update,
      { busy, notice, pendingCount, tasks })
      const copy = async () => {
        try { await navigator.clipboard.writeText(text); notify(t('已复制')) }
        catch { notify(t('复制失败，请手动复制正文。')) }
      }
      const render = value => h(MarkdownText, { text: value, labels: groupMarkdownLabels() })
      const incomplete = complete < tasks.length
      const missing = tasks.find(task => !task.skipped && (task.status === 'failed' || task.status === 'interrupted'))
      const requiresReview = tasks.some(task => reviewModeOf(task) !== 'summary' && task.reviewStatus !== 'approved')
      return h('section', { className: 'dshc-group-bubble dshc-delivery', 'aria-label': t('主管汇总') },
        h('header', null, h(DockIcon, { name: 'paper' }), h('strong', null, title),
          (!delivery.workflow || version > 1) && h('small', null, 'v' + version), h('span', { 'data-confirmed': !!confirmed }, t(confirmed ? '已确认' : '等你确认'))),
        !ready ? h('p', { role: 'status' }, content?.error
          ? h(React.Fragment, null, content.error, ' ', h('button', { type: 'button', className: 'dshc-text-btn',
            onClick: () => reload(n => n + 1) }, t('重新加载稿件')))
          : t('正在读取稿件…'))
          : h('div', { className: 'dshc-delivery-body' }, render(text)),
        ready && reviewDirectory(paragraphs, { pendingIds, pendingCount, commentCount: review?.commentCount,
          changedIds: review?.changedIds }, open),
        ready && sections.length > 1 && sections.length <= 60 && h('details', { className: 'dshc-review-sections' },
          h('summary', null, t('按段审阅')),
          ...sections.map((section, index) => h('button', { type: 'button', className: 'dshc-text-btn',
            key: section.id || index, disabled: busy, onClick: () => open(section.id, index) },
          h('strong', null, t('第 {n} 段', { n: index + 1 })), h('span', null, section.text.slice(0, 100))))),
        changed && h('div', { className: 'dshc-delivery-diff' },
          h('button', { type: 'button', 'aria-expanded': compare, onClick: () => setCompare(!compare) },
            t('第 {n} 段有改动', { n: paragraphs.indexOf(changed) + 1 }),
            h('span', null, t(compare ? '收起原文' : '查看改动'))),
          compare && reviewComparison(changed.undo.text, changed.text, false)),
        version > 1 && h('details', { className: 'dshc-delivery-origin' },
          h('summary', null, t('查看原始汇总')), render(body)),
        delivery.workflow && version === 1 && h(WorkflowProgress, { room: { ...room, workflow: delivery.workflow }, host }),
        !!tasks.length && deliveryEvidence(room, tasks, host, receipt),
        (incomplete || requiresReview || pendingCount > 0) && h('small', { className: 'dshc-delivery-note' },
          incomplete && t('本轮有 {count} 项未核验', { count: tasks.length - complete }) + ' · ',
          t(pendingCount ? '仅确认当前稿件，不会采纳待处理的建议。' : '仅确认稿件，分工仍需单独验收。')),
        h('footer', null,
          missing && h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: () => receipt(missing) }, t('查看缺项')),
          pendingCount > 0 && h('button', { type: 'button', className: 'dshc-btn' + (missing ? '' : ' dshc-btn-primary'),
            disabled: busy || !ready, onClick: () => open(review.pendingId) }, t('查看 {count} 条建议', { count: pendingCount })),
          h('button', { type: 'button', className: 'dshc-btn' + (missing || pendingCount ? '' : ' dshc-btn-primary'), disabled: busy || !ready,
            onClick: confirmed ? copy : confirm }, !confirmed && h(DockIcon, { name: 'check', size: 16 }), t(confirmed ? '复制文案' : '确认此版')),
          !pendingCount && h('button', { type: 'button', className: 'dshc-btn', disabled: busy,
            onClick: () => open(changed?.id) }, t(reviewId ? '继续调整' : '审阅稿件')),
          changed && !confirmed && h('button', { type: 'button', className: 'dshc-text-btn', disabled: busy,
            onClick: () => update('review-undo', { paragraphId: changed.id, noteId: changed.undo.noteId, revision: changed.undo.revision }) },
          t('撤回这次修改'))),
        dialog, invitation,
        notice && h('div', { role: 'alert', className: 'dshc-group-error' }, notice),
        feedback && h('div', { role: 'status' }, feedback))
    }

    // A new preview, timestamp or another room's activity should not rebuild
    // the Markdown for every message. Compare once per session and snapshot,
    // retaining only the current and previous generation of visible sessions.
    let replySource, previousReplies, currentReplies = new Map()
    function readReplyNavigation(sessionId) {
      const source = readNavigation()
      if (source !== replySource) {
        replySource = source
        previousReplies = currentReplies
        currentReplies = new Map()
      }
      if (!currentReplies.has(sessionId)) {
        const room = source.rooms.find(item => item.id === sessionId)
        const direct = source.directs.find(item => item.id === sessionId)
        const { preview, updatedAt, ...identity } = room || {}
        const key = JSON.stringify([identity, direct])
        const prior = previousReplies.get(sessionId)
        currentReplies.set(sessionId, prior?.key === key ? prior : { key, room, direct })
      }
      return currentReplies.get(sessionId)
    }

    function RoomReplyCell({ original, host, sessionId, ...props }) {
      const { room, direct } = React.useSyncExternalStore(subscribeNavigation, () => readReplyNavigation(sessionId))
      const blocks = props.node?.data?.blocks
      const supported = (room || direct) && props.groupPart !== 'reasoning' && Array.isArray(blocks) &&
        blocks.every(block => ['text', 'reasoning'].includes(block.kind))
      const parts = supported && blocks.filter(block => block.kind === 'text' && block.text?.trim()).map(block => ({
        block, marker: /^(?:\[conductor-bot:([a-z0-9_-]+)(?::([a-z0-9_-]+)(?::([a-z0-9_-]+))?)?\]: #|<!--conductor-bot:([a-z0-9_-]+)-->)\n+/i.exec(block.text),
      }))
      const watchesDelivery = room && parts && props.node.data.status !== 'running' &&
        parts.some(({ marker }) => marker?.[3] && marker[2] === room.projectEpoch)
      const feed = useRoundFeed(watchesDelivery ? room : null)
      if (!parts) return h(original, props)
      const members = room?.members || [direct.bot]
      const lines = parts.map(({ block, marker }) => {
        // Older replies have no epoch. After a project boundary only replies
        // explicitly marked for the current project may offer actions.
        const archived = Boolean(room && (marker?.[2] ? marker[2] !== room.projectEpoch : room.projectChangedAt))
        const text = marker ? block.text.slice(marker[0].length) : block.text
        const heading = /^\*\*([^\n]+?)\*\*(?:\n\n|$)/.exec(text)
        const label = heading?.[1].replace(/\\([\\*`_<>{}\[\]])/g, '$1')
        const identity = label?.replace(/^分工 · /, '').replace(/ · (?:已交回结果|未完成)$/, '')
        const bot = marker ? members.find(item => item.id === (marker[1] || marker[4]))
          : members.find(item => botLabel(item) === identity)
        const delivery = room && !archived && marker?.[3] && props.node.data.status !== 'running'
          ? feed?.deliveries?.find(item => item.deliveryId === marker[3] && item.coordinatorId === marker[1]) : null
        const linked = !archived && marker?.[3] && feed?.reviews?.find(draft => draft.deliveryId === marker[3]
          && (!delivery || draft.roundKey === delivery.key))
        return { bot, label, identity, archived, delivery, linked, marked: Boolean(marker?.[3]), progress: label?.startsWith('分工 · '), text: heading ? text.slice(heading[0].length) : text }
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
        const isLead = Boolean(line.delivery || (room && !line.archived && line.bot?.id === room.leadId))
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
            body && line.delivery ? h(DeliveryCard, { key: line.delivery.deliveryId, host, room, delivery: line.delivery,
              review: line.linked, body })
              : body && h('div', { className: 'dshc-group-bubble' }, failure
              ? h('div', { className: 'dshc-delivery-failure' }, h('strong', null, t(kind)), h('p', null, translateDeliveryMessage(reason)),
                showDeliveries && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => openRoomDetails(host, sessionId, 'deliveries') }, t('查看最新一轮投递')))
              : h(React.Fragment, null,
                h(MarkdownText, { text: body, labels: groupMarkdownLabels(), streaming: props.node.data.status === 'running' }),
                room && !line.archived && line.linked && props.node.data.status !== 'running' &&
                  h('button', { type: 'button', className: 'dshc-text-btn',
                    onClick: () => openRoomDetails(host, sessionId, 'review', { ...line.linked, text: body }, room.projectEpoch) },
                  t('查看审校稿') + ' · v' + line.linked.version),
                room && !line.marked && !line.archived && line.bot && props.node.data.status !== 'running' && body.length <= 24000 && /\n[\t \r]*\n/.test(body)
                  && h('button', { type: 'button', className: 'dshc-text-btn', onClick: () => openRoomDetails(host, sessionId, 'review', body, room.projectEpoch) },
                    t('审校此稿'))))))
      }))
    }

    const MENTION_TABS = [['members', '成员'], ['files', '文件'], ['sessions', '对话']]
    const NO_MEMBER_MATCH = 'conductor:no-member-match'
    const BROADCAST_MENTIONS = new Set(['所有人', 'everyone'])

    const matchesMember = (bot, query) => [bot.name, bot.nickname, bot.role, bot.modelName]
      .some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))

    function MentionPopover({ room, state, headers, onPick, onCrumb, onHover, onDismiss }) {
      const [tab, setTab] = React.useState(state.hit?.quoted ? 'files' : 'members')
      const [choice, setChoice] = React.useState(null)
      const [filter, setFilter] = React.useState('')
      const [cursor, setCursor] = React.useState(0)
      const [error, setError] = React.useState('')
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
        const picker = recipientPickers.get(room.id)
        if (!picker) return
        try { setChoice(picker.capture(state.hit)) }
        catch (failure) { setError(translateDeliveryMessage(failure.message)); return }
        setFilter(state.hit.query || '')
        setCursor(0)
        setError('')
      }
      const candidates = choice ? room.members.filter(bot => matchesMember(bot, filter)) : []
      const choose = ids => {
        setChoice({ ...choice, ids })
        setError('')
      }
      const toggle = bot => {
        if (!bot) return
        choose(choice.ids.includes(bot.id) ? choice.ids.filter(id => id !== bot.id) : [...choice.ids, bot.id])
        if (filter) {
          setFilter('')
          setCursor(room.members.indexOf(bot))
        }
      }
      const dismiss = () => {
        onDismiss()
        if (choice) recipientPickers.get(room.id)?.focus()
      }
      const commit = () => {
        try {
          const picker = recipientPickers.get(room.id)
          if (!picker) throw Error(t('草稿已变化，请重新选择。'))
          picker.apply(choice)
          dismiss()
        } catch (failure) { setError(translateDeliveryMessage(failure.message)) }
      }
      React.useLayoutEffect(() => {
        const element = root.current
        const card = element?.closest('[data-composer-card]')
        if (!card) return
        const scroll = card.closest('[data-conversation-scroll]')
        const guide = scroll?.querySelector('[data-dshc-conversation-guide]')
        const reserve = () => {
          // At small heights the hero and editor share one scroll area. Let
          // the menu overlay the guide before pushing the editor off-screen.
          const height = element.offsetHeight + 8
          const fits = !guide || height + guide.offsetHeight + card.offsetHeight + 96 <= scroll.clientHeight
          card.style.setProperty('--dshc-mention-space', (fits ? height : 0) + 'px')
        }
        const observer = new ResizeObserver(reserve)
        reserve()
        observer.observe(element)
        observer.observe(card)
        if (guide) { observer.observe(guide); observer.observe(scroll) }
        return () => { observer.disconnect(); card.style.removeProperty('--dshc-mention-space') }
      }, [])
      React.useEffect(() => {
        if (!choice && highlight < 0 && first) onHover?.(first.source, first.index)
        root.current?.querySelector(choice ? '[data-cursor="true"]' : '[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
      }, [highlight, tab, first?.source, first?.index, onHover, choice, cursor, filter])
      React.useEffect(() => {
        if (state.hit?.quoted) setTab('files')
      }, [state.hit?.quoted])
      React.useEffect(() => {
        const card = root.current?.closest('[data-composer-card]')
        if (!card) return
        const press = event => {
          if (!(event.target instanceof Element) || !card.contains(event.target)) return
          const { key } = event
          if (event.isComposing || event.keyCode === 229) {
            // Let the IME finalize its candidate without invoking the host's submit key.
            if (key === 'Enter') event.stopPropagation()
            return
          }
          if (key === 'Escape') dismiss()
          else if (!event.target.closest('[contenteditable=true],textarea,.dshc-mention-search')) return
          else if (choice) {
            if (key === 'ArrowDown' || key === 'ArrowUp') {
              if (candidates.length) setCursor((cursor + (key === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length)
            } else if (key === 'Enter') {
              if (event.altKey) commit()
              else toggle(candidates[cursor])
            } else return
          } else if ((key === 'ArrowLeft' || key === 'ArrowRight') && event.altKey) {
            const current = MENTION_TABS.findIndex(([id]) => id === tab)
            const next = (current + (key === 'ArrowLeft' ? 2 : 1)) % MENTION_TABS.length
            setTab(MENTION_TABS[next][0])
          } else if (key === 'ArrowDown' || key === 'ArrowUp') {
            if (rows.length) focus((selected + (key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
          } else if (key === 'Enter' && event.altKey && multi) openMulti()
          else if (key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) pick(rows[selected])
          else if (key === 'Tab' && !event.shiftKey && rows[selected]?.item.drill) pick(rows[selected], 'drill')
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
        choice ? h(React.Fragment, null,
          h('div', { className: 'dshc-mention-tabs dshc-mention-checks' },
            h('input', { type: 'text', className: 'dshc-mention-search', autoFocus: true, value: filter,
              role: 'combobox', 'aria-expanded': true, 'aria-controls': 'dshc-options-' + room.id,
              'aria-activedescendant': candidates[cursor] && 'dshc-option-' + room.id + '-' + candidates[cursor].id,
              placeholder: t('搜索昵称或本群分工'), 'aria-label': t('搜索昵称或本群分工'),
              onChange: event => { setFilter(event.target.value); setCursor(0) } }),
            h('button', { type: 'button', onMouseDown: event => event.preventDefault(),
              onClick: () => choose(room.members.map(bot => bot.id)) }, t('全选成员')),
            h('button', { type: 'button', onMouseDown: event => event.preventDefault(),
              onClick: () => choose([]) }, t('清空选择'))),
          h('div', { className: 'dshc-mention-viewport', role: 'listbox', id: 'dshc-options-' + room.id,
            'aria-multiselectable': true, 'aria-label': t('提及候选') },
            !candidates.length && h('p', { role: 'status' }, t('没有匹配的群成员')),
            ...candidates.map((bot, index) => {
              const checked = choice.ids.includes(bot.id)
              return h('div', { key: bot.id, className: 'dshc-mention-option', role: 'option',
                id: 'dshc-option-' + room.id + '-' + bot.id, 'aria-selected': checked,
                'data-cursor': cursor === index, onMouseMove: () => setCursor(index) },
                h('button', { type: 'button', tabIndex: -1, onMouseDown: event => event.preventDefault(), onClick: () => toggle(bot) },
                  h(BotAvatar, { bot, size: 30 }),
                  h('span', { className: 'dshc-row-copy' }, h('strong', null, botLabel(bot)), h('small', null, bot.role || bot.modelName)),
                  h('span', { className: 'dshc-tag' }, badge(bot.mention)),
                  h('span', { className: 'dshc-recipient-tick', 'aria-hidden': true }, checked && '✓')))
            })),
          h('footer', { className: 'dshc-mention-commit' },
            h('div', { role: 'status' }, error || (choice.ids.length ? t('已选 {count} 位成员', { count: choice.ids.length }) : t('未点名，由主管回复')),
              h('small', null, t('↑↓ 选择 · Enter 勾选 · Esc 取消'))),
            h('button', { type: 'button', className: 'dshc-text-btn', onClick: dismiss }, t('取消')),
            h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', onClick: commit }, t('更新草稿'))))
        : h(React.Fragment, null,
        h('div', { className: 'dshc-mention-tabs', role: 'group', 'aria-label': t('提及类型') },
          ...MENTION_TABS.map(([id, label]) => h('button', { key: id, type: 'button', 'aria-pressed': tab === id,
            onMouseDown: event => event.preventDefault(), onClick: () => setTab(id) }, t(label))),
          multi && h('button', { type: 'button', className: 'dshc-recipient-multi',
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
        h('footer', { role: 'status' }, error || t('↑↓ 选择 · Enter 插入 · Esc 收起'))))
    }

    function GroupInputMenu({ sessionId, original, ...props }) {
      const { rooms } = React.useSyncExternalStore(subscribeNavigation, readNavigation)
      const state = React.useSyncExternalStore(fn => props.menu.subscribe(fn), () => props.menu.getSnapshot())
      const room = rooms.find(item => item.id === sessionId)
      if (!state.open || state.hit?.trigger !== '@' || !room) return h(original, props)
      return h(MentionPopover, { ...props, state, room, key: room.id + '/' + room.projectEpoch })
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

    function groupEditor(host, id) {
      const scope = host.get?.('sessions')?.scope?.(id)
      return scope && host.get?.('conversation')?.input?.for?.(scope)
    }

    function activeGroupEditor(host, id, editor) {
      const session = host.get?.('sessions')?.list?.getSnapshot?.()
      const active = Object.values(session?.byId || {}).find(item => item?.retainedBy?.mainView > 0)?.id ?? session?.current
      return (!active || active === id) && editor && groupEditor(host, id) === editor
    }

    const collaborationPrefix = /^【本次·(汉堡\+土豆姐|汉堡|土豆姐|普通|继续)#[a-f0-9]{8}】[ \t]?/u

    // Take this snapshot before awaiting a ticket. A retained editor can outlive
    // the visible conversation, and attachment-only edits need not bump draftRev.
    function captureCollaborationDraft(host, room, editor) {
      const { draft, draftRev, attachmentIds } = editor?.state?.getSnapshot() || {}
      const files = JSON.stringify(attachmentIds)
      const { id, projectEpoch } = room
      const verify = () => {
        const current = editor?.state?.getSnapshot()
        if (!readNavigation().rooms.some(item => item.id === id && item.projectEpoch === projectEpoch)) {
          throw Error(t('项目关联已变更，请刷新后重试'))
        }
        if (!current || !activeGroupEditor(host, id, editor) || current.draft !== draft || current.draftRev !== draftRev ||
            JSON.stringify(current.attachmentIds) !== files) throw Error(t('草稿已变化，请重新选择。'))
        if ((current.phase && current.phase !== 'plain') || current.command || editor.draftSnapshot?.command) {
          throw Error(t('请先完成当前指令。'))
        }
        return current
      }
      verify()
      return { editor, verify, caret: editor.actions?.captureInsertion?.() }
    }

    function shiftedDraft(snapshot, removed, prefix) {
      const remap = atoms => atoms.map(atom => {
        if (atom.offset < removed) throw Error(t('请先在发送栏调整引用。'))
        return { ...atom, offset: atom.offset + prefix.length - removed }
      })
      return { ...snapshot, text: prefix + snapshot.text.slice(removed), references: remap(snapshot.references || []),
        ...(snapshot.quotes && { quotes: remap(snapshot.quotes) }) }
    }

    function setCollaborationPrefix(editor, prefix, saved) {
      if (saved.editor !== editor) throw Error(t('草稿已变化，请重新选择。'))
      const { draft, draftRev } = saved.verify()
      if (prefix !== '' && (typeof prefix !== 'string' || collaborationPrefix.exec(prefix)?.[0] !== prefix)) {
        throw Error(t('未能更新协作方式，请重试。'))
      }
      const old = collaborationPrefix.exec(draft)?.[0] || ''
      if (prefix === old) return
      const doc = editor.draftSnapshot
      if (doc && doc.text !== draft) throw Error(t('草稿已变化，请重新选择。'))
      // A marker is always plain text before the first inline atom. A quoted
      // example that happens to begin with the same characters is not a ticket.
      if (old && [...(doc?.references || []), ...(doc?.quotes || [])].some(atom => atom.offset < old.length)) {
        throw Error(t('请先在发送栏调整引用。'))
      }
      const actions = editor.actions
      if (actions?.insertText) {
        if (!actions.insertText(prefix, { start: 0, end: old.length, draftRev })) throw Error(t('草稿已变化，请重新选择。'))
        // DSH counts each chip as one position. Move the caret with a zero-width
        // edit, never replacing a selected fragment or an opaque chip.
        const end = saved.caret?.end
        const next = editor.state.getSnapshot()
        if (end > old.length && next.draft === prefix + draft.slice(old.length)) {
          const at = end + prefix.length - old.length
          actions.insertText('', { start: at, end: at, draftRev: next.draftRev })
        }
      } else if (doc && Array.isArray(doc.references) && editor.setDraft) {
        editor.setDraft(shiftedDraft(doc, old.length, prefix))
      } else throw Error(t('当前 DSH 版本不能安全更新这份草稿。'))
    }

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
      // Keep a one-task marker at the start even when a later @ selection
      // prepends a chip. Mentions still decide who receives the message.
      const prefix = collaborationPrefix.exec(original.text)?.[0] || ''
      const body = prefix ? shiftedDraft(original, prefix.length, '') : original
      const hit = prefix && choice.hit ? { ...choice.hit, span: { ...choice.hit.span,
        start: choice.hit.span.start - prefix.length, end: choice.hit.span.end - prefix.length } } : choice.hit
      const edited = routing.editDraftRecipients(body, room.members, choice.ids, hit)
      if (edited === body) return
      const next = prefix ? shiftedDraft(edited, 0, prefix) : edited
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

    function TaskCollaboration({ host, room, editor, draft, mentioned }) {
      const [dialog, show] = React.useState(null)
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const active = React.useRef(null)
      const prepared = React.useRef(null)
      React.useLayoutEffect(() => () => active.current?.abort(), [editor, room.id, room.projectEpoch])
      const token = collaborationPrefix.exec(draft)
      const name = token?.[1]
      const current = !token ? room.collaboration : name === '继续' ? room.workflow?.mode
        : prepared.current?.prefix === token[0] ? prepared.current.mode
          : { ...room.collaboration, burger: name.includes('汉堡'), potato: name.includes('土豆姐') }
      const marker = !mentioned && current && token?.[0].trimEnd()
      React.useLayoutEffect(() => showDraftAvatar(host, room.id, room.projectEpoch, marker, current?.burger, current?.potato),
        [host, room.id, room.projectEpoch, marker, current?.burger, current?.potato])
      const title = t('本次协作方式')
      const label = mentioned ? t('点名优先') : name === '继续' ? t('仅本次继续原任务') : collaborationLabel(current)
      const open = () => {
        let saved
        try {
          saved = captureCollaborationDraft(host, room, editor)
          setError('')
        } catch (failure) { setError(failure.message) }
        show({ saved, mode: current })
      }
      const close = () => {
        active.current?.abort()
        active.current = null
        setBusy(false)
        show(null)
        requestAnimationFrame(() => {
          if (activeGroupEditor(host, room.id, editor)) editor.focus?.()
        })
      }
      const mode = collaborationDefaults(dialog?.mode, room.members, room.leadId)
      const blocked = !dialog?.saved || mentioned || !!collaborationError(mode, room.members, room.leadId)
      const apply = async clear => {
        if (active.current || !dialog?.saved || (!clear && blocked)) return
        const request = active.current = new AbortController()
        setBusy(true)
        setError('')
        try {
          dialog.saved.verify()
          const result = clear ? { prefix: '' } : await nativePost('collaboration-prepare',
            { roomId: room.id, collaboration: mode, expectedEpoch: room.projectEpoch }, request.signal)
          if (request.signal.aborted) return
          if (!clear && !result.prefix) throw Error(t('未能更新协作方式，请重试。'))
          setCollaborationPrefix(editor, result.prefix, dialog.saved)
          prepared.current = clear ? null : { prefix: result.prefix, mode }
          close()
        } catch (failure) {
          if (!request.signal.aborted) setError(failure.message)
        } finally {
          if (active.current === request) {
            active.current = null
            setBusy(false)
          }
        }
      }
      const icon = !mentioned && collaborationIcon(current)
      return h(React.Fragment, null,
        h('button', { type: 'button', className: 'dshc-task-mode', 'data-override': Boolean(token) || undefined,
          'aria-label': title + ' · ' + label, title: title + ' · ' + label, 'aria-haspopup': 'dialog',
          onMouseDown: event => event.preventDefault(), onClick: open },
          icon ? h('img', { src: '/conductor/assets/modes/' + icon + '.svg', width: 20, height: 20, alt: '' })
            : h(DockIcon, { name: 'tasks', size: 15 }),
          h('span', null, t(token ? '本次' : '本次协作')), h('strong', null, label), h(DockIcon, { name: 'down', size: 14 })),
        dialog && h(Dialog, { title, close },
          h('div', { className: 'dshc-task-mode-sheet' },
            h('small', { 'aria-live': 'polite' }, t('群默认协作方式'), ' · ', collaborationLabel(room.collaboration),
              '　', t('本次'), ' · ', collaborationLabel(mode)),
            h('fieldset', { disabled: busy },
              h(CollaborationPicker, { value: mode, compact: true, members: room.members, leadId: room.leadId,
                onInvite: () => { close(); openRoomDetails(host, room.id, 'members', undefined, room.projectEpoch) },
                onChange: value => show({ ...dialog, mode: value }) })),
            h('p', { className: 'dshc-dialog-note', role: 'status' }, mentioned
              ? t('已点名成员，优先按点名发送。清除点名后才能应用协作方式。') : t('等你发送后才开始。删除草稿开头的标记即可恢复群默认。')),
            error && h('p', { role: 'alert', className: 'dshc-group-error' }, error),
            h('footer', { className: 'dshc-dialog-actions' },
              token && h('button', { type: 'button', className: 'dshc-text-btn dshc-recipient-clear',
                disabled: busy || !dialog.saved, onClick: () => apply(true) }, t('沿用群默认')),
              h('button', { type: 'button', className: 'dshc-btn', onClick: close }, t('取消')),
              h('button', { type: 'button', className: 'dshc-btn dshc-btn-primary', disabled: busy || blocked,
                onClick: () => apply(false) }, busy ? t('正在准备…') : t('仅本次使用'))))))
    }

    function GroupRecipientSeat({ host, room }) {
      const editor = groupEditor(host, room.id)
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
      const capture = hit => ({ text: draft, rev: hit?.span.draftRev ?? state.getSnapshot().draftRev, hit,
        ids: hit ? routing.draftRecipients(draft, room.members, null, hit, editor.draftSnapshot).filter(Boolean) : explicit,
        epoch: room.projectEpoch })
      const open = () => {
        setChooser(capture())
        setError('')
      }
      React.useLayoutEffect(() => {
        if (!routing || draft === null) return
        const picker = { capture, apply: choice => updateRecipientDraft(host, room, editor, routing, choice),
          focus: () => editor.focus?.() }
        recipientPickers.set(room.id, picker)
        return () => { if (recipientPickers.get(room.id) === picker) recipientPickers.delete(room.id) }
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
        h(TaskCollaboration, { key: room.id + '/' + room.projectEpoch, host, room, editor, draft, mentioned: explicit.length > 0 }),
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
        t('独立私聊'), ' · ', t(bot.kind === 'cli' ? 'direct.cli' : 'direct.model'), h('strong', null, binding))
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
        navigationRevision = ''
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
          const matches = rows.filter((row, index) => matchesMember(members[index] || row, needle))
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
          inject: sessionId => ({ host: ctx, sessionId }),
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
