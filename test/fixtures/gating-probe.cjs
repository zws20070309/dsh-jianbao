// 门控真机探针 —— 由 test/gating-live.test.mjs 用 ELECTRON_RUN_AS_NODE 拉起。
// 在 asar 平面起一个真 cordis Context，按 0.3.0-rc.2 的真实依赖链取提示词与工具面：
//   sessionPrompt.assemble({agent,scope}) + tools.getAll(agent)
// 0.3.0-rc.2 起 systemPrompt 依赖 sessionProjections，tools 依赖 systemPrompt，
// 原生工具面由 dsh-tool-registry-native 作 root；旧包的 toolbox.resolve()/schemas() 已移除。
const nm = process.env.ASAR_NM
const pkgRoot = process.env.JIANBAO_PATH

const { Context } = require(nm + '/@deepseek-ai/cordis/lib/index.js')
const spMod = require(nm + '/@deepseek-ai/dsh-system-prompt/lib/index.js')
const toolsMod = require(nm + '/@deepseek-ai/dsh-tools/lib/index.js')
const nativeReg = require(nm + '/@deepseek-ai/dsh-tool-registry-native/lib/index.js')

const pick = (m) => m.default ?? m
const out = {}
;(async () => {
  try {
    const app = new Context({})
    // 仅用于让 systemPrompt 完成激活的最小投影注册表；本探针不读投影值。
    app.provide('sessionProjections', {
      register: () => ({ update() {}, dispose() {} }),
      get: () => undefined,
      subscribe: () => () => {},
      snapshot: () => undefined,
    })
    await app.plugin(pick(spMod), {})
    await app.plugin(pick(toolsMod), {})
    await app.plugin(pick(nativeReg), {})

    const jianbao = await import('file:///' + pkgRoot.replace(/\\/g, '/') + '/lib/index.js')
    jianbao.apply(app)

    // 假 agent：只有 ctx 与 session.header.agentPreset。
    // 解析链第一环 agentPresets 故意缺席 —— 走的是 header 兜底，与冷启动同形。
    const makeAgent = (preset) => ({ ctx: app, session: { header: { id: 's-' + preset, agentPreset: preset } } })
    const signal = { aborted: false, throwIfAborted() {}, addEventListener() {}, removeEventListener() {} }

    const probe = async (preset) => {
      const agent = makeAgent(preset)
      const assembly = await app.systemPrompt.assemble({ agent, scope: agent, signal })
      const text = spMod.renderPrompt(assembly)
      const visible = app.tools.getAll(agent)
      return {
        hasSection: text.includes('## 简报写作（DSH 简报工作台）'),
        textLen: text.length,
        jianbaoTools: visible.filter((s) => s.name.startsWith('jianbao_')).map((s) => s.name),
      }
    }

    // 0.3.0-rc.2 起工具面不再走 register(tool,{when})，改为 agent/created 时按预设 restrict。
    // 在真 cordis 事件总线上发一个最小 agent，捕获插件监听器实际下的限制。
    const fireAgent = (preset) => {
      const captured = []
      app.emit('agent/created', {
        ctx: { tools: { restrict: (filter) => captured.push(filter) } },
        session: { header: { id: 's-' + preset, agentPreset: preset } },
      })
      return captured
    }
    out.ptcRestriction = fireAgent('ptc')
    out.jianbaoRestriction = fireAgent('jianbao')

    out.ptc = await probe('ptc')
    out.jianbao = await probe('jianbao')
    console.log('GATING_PROBE ' + JSON.stringify(out))
  } catch (error) {
    console.log('GATING_ERR ' + JSON.stringify({ message: String(error && error.message), stack: String(error && error.stack).split('\n').slice(0, 8) }))
  }
})()