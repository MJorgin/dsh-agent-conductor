import { randomUUID } from 'node:crypto'

/** Use the desktop composer's prompt admission, including on-demand session resume. */
export function createLeadDelivery({ getController }) {
  async function deliver(sessionId, text) {
    if (!sessionId) return { ok: false, code: 'NO_SESSION', message: '尚未绑定会话。' }
    if (typeof text !== 'string' || !text.trim()) return { ok: false, code: 'EMPTY', message: '消息不能为空。' }
    if (text.length > 20_000) return { ok: false, code: 'TOO_LONG', message: '一条消息最多 20000 字。' }
    try {
      const controller = getController()
      if (!controller?.prompt) return { ok: false, code: 'NO_CONTROLLER', message: '宿主会话服务不可用。' }
      const requestId = randomUUID()
      const result = await controller.prompt({
        sessionId, requestId, mode: 'queue', content: [{ type: 'text', text }],
      }, new AbortController().signal)
      if (!result?.accepted) throw new Error('宿主未确认接收。')
      return { ok: true, code: 'DELIVERED', requestId, message: '会话已接收。' }
    } catch (error) {
      return { ok: false, code: 'DELIVERY_FAILED', message: `投递失败：${error.message ?? error}` }
    }
  }
  return { deliver }
}
