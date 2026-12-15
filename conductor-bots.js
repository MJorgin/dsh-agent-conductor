import { randomUUID } from 'node:crypto'
import { matchProviderId } from './vendor/ds-bot/provider-logo-data.js'
import { modelPortrait } from './conductor-portraits.js'

// Resolve the model before its gateway. A model like openai/claude-* can
// otherwise inherit the gateway mark, as can an alias like "Step 5".
function catalogModel(group, model) {
  const portrait = modelPortrait(model.id, model.name)
  const logo = matchProviderId({ model: model.id.split('/').at(-1) })
    ?? matchProviderId({ model: portrait })
    ?? matchProviderId({ provider: group.id, providerName: group.name, model: model.id, name: model.name, prefer: 'model' })
  return {
    provider: group.id, providerName: group.name || group.id, id: model.id, name: model.name || model.id,
    logo, portrait, reasoning: model.reasoning || null,
  }
}

/** Read the same catalog that the DSH composer uses, including provider failures. */
export async function getBotCatalog(controller, modelController) {
  // DSH 0.3 moved catalog reads out of the session controller. Resolve the
  // service at request time and only use the legacy API when the new one is absent.
  const read = typeof modelController?.catalog === 'function'
    ? () => modelController.catalog()
    : typeof controller?.modelCatalog === 'function' ? () => controller.modelCatalog() : null
  if (!read) throw new Error('DSH 模型目录服务尚未就绪，请稍后重试。')
  const { groups, default: current, failures } = await read()
  return {
    current,
    models: groups.flatMap(group => group.models.map(model => catalogModel(group, model))),
    failures,
  }
}

/** A normal desktop session mounts the default DSH Agent and its model-selection hooks. */
export function createBotFactory({ getController, getAgents, getCatalog = () => getBotCatalog(getController()) }) {
  async function createBot(input = {}) {
    try {
      const controller = getController()
      const agents = getAgents()
      if (!controller?.create || !agents?.get) {
        return { ok: false, code: 'NO_AGENTS', message: '宿主会话服务不可用。' }
      }
      const { current, models } = await getCatalog()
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
