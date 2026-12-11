import { randomUUID } from 'node:crypto'
import { matchProviderId } from './vendor/ds-bot/provider-logo-data.js'
import { modelPortrait } from './conductor-portraits.js'

/** Read the same catalog that the DSH composer uses, including provider failures. */
export async function getBotCatalog(controller) {
  if (!controller?.modelCatalog) throw new Error('宿主没有模型目录服务。')
  const { groups, default: current, failures } = await controller.modelCatalog()
  return {
    current,
    models: groups.flatMap(group => group.models.map(model => ({
      provider: group.id, providerName: group.name || group.id, id: model.id, name: model.name || model.id,
      logo: matchProviderId({ provider: group.id, providerName: group.name, model: model.id, name: model.name, prefer: 'model' }),
      portrait: modelPortrait(model.id, model.name),
      reasoning: model.reasoning || null,
    }))),
    failures,
  }
}

/** A normal desktop session mounts the default DSH Agent and its model-selection hooks. */
export function createBotFactory({ getController, getAgents }) {
  async function createBot(input = {}) {
    try {
      const controller = getController()
      const agents = getAgents()
      if (!controller?.create || !agents?.get) {
        return { ok: false, code: 'NO_AGENTS', message: '宿主会话服务不可用。' }
      }
      const { current, models } = await getBotCatalog(controller)
      const explicit = input.provider !== undefined || input.model !== undefined
      const selection = explicit ? { provider: input.provider, model: input.model } : current
      if (!selection || !models.some(m => m.provider === selection.provider && m.id === selection.model)) {
        return { ok: false, code: 'MODEL_UNAVAILABLE', message: '所选模型当前不可用，请刷新模型列表。' }
      }

      const { sessionId } = await controller.create({
        sessionId: `session-${randomUUID()}`,
        ...(input.cwd ? { cwd: input.cwd } : {}),
      })
      // SessionController.selectModel also changes the desktop default. Scope this choice to the Bot.
      agents.get(sessionId).model.select(selection)
      return { ok: true, code: 'CREATED', sessionId, provider: selection.provider, model: selection.model, message: 'Bot 已创建。' }
    } catch (error) {
      return { ok: false, code: 'CREATE_FAILED', message: `创建 Bot 失败：${error.message ?? error}` }
    }
  }
  return { createBot }
}
