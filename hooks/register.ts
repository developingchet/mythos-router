import { atom, read, update } from 'claude-code'
import type { AgentSpawnInput, EngineInterface, Register } from 'claude-code'

import type { EffortLevel, RoutingMode } from '../types'
import { configuredEffort, registerWithEffort } from './agent-effort'
import { configuredModel, isSameMythos, newerOf, parseMythos } from './model-id'
import { checkForNewer, effectiveModel, storedNewest, clearDiscovery, verifyModel, verification } from './upgrade'
import type { CheckResult } from './upgrade'

const COMMAND = 'mythos-subagents'
const AGENT_TYPES = ['general', 'analyst'] as const

// The Agent tool's `model` parameter only takes aliases, so a parent on
// another model cannot ask for Mythos by ID. agents/*.md are Mythos agent
// types that work without this module; the module keeps them on the newest
// Mythos it knows of and, when routing is on, sets other subagents' models.
//
// The atom's plugin name must match plugin.json: only its owner may write it.
const sessionRouting = atom({ plugin: 'mythos-router', key: 'routing' } as const, null as RoutingMode | null)

const MODES: Readonly<Record<string, RoutingMode>> = { on: 'on', all: 'all', off: 'off' }

// Mythos costs twice what Opus does per token, so only the session's owner
// may turn routing on or start a release check: at the prompt, through the
// Remote Control bridge or from an SDK host. Peers, channels, schedules and
// plugins may only turn it off.
const OWNER_ORIGINS: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])

const describeMode = (mode: RoutingMode, model: string): string => {
  if (mode === 'all') return `every new subagent, teammate and workflow agent runs on ${model}`
  if (mode === 'on') return `general-purpose agents run on ${model} unless the caller names a model`

  return 'other subagents keep their own model'
}

const isMythosType = (subagentType: string, plugin: string): boolean =>
  AGENT_TYPES.some(name => subagentType === `${plugin}:${name}`)

// A spawn does not say which model its agent type defines, so `on` routes
// only the agent type known to inherit the parent's model, general-purpose,
// when the caller names no model. Other types, which may define a model of
// their own (Explore, say), keep it.
const inheritsModel = (e: AgentSpawnInput): boolean =>
  e.model === undefined && e.subagentType === 'general-purpose'

const wantsRoute = (e: AgentSpawnInput, mode: RoutingMode): boolean =>
  mode === 'all' || (mode === 'on' && inheritsModel(e))

// `newest` is the newest model known to answer, from this check or an earlier
// one; `model` is the one subagents run on now.
const checkReply = (newest: string, configured: string, model: string, autoUpgrade: boolean): string => {
  if (newest === model) return `No Mythos release newer than ${model} answered.`
  if (autoUpgrade) return `Mythos subagents now run on ${newest}.`

  return `${newest} answers. Set the model option to it, or turn on autoUpgrade, to use it.`
}

const statusText = (mode: RoutingMode): string | undefined =>
  mode === 'off' ? undefined : `subagents: Mythos (${mode})`

const effortText = (effort: EffortLevel | undefined): string =>
  effort === undefined ? "the model's default effort" : `${effort} effort`

// The session's effort does not reach a subagent on another model, and an
// agent.spawn hook cannot set one, so the configured level goes on the agent
// types themselves: each is registered again from its file with `effort`.
// Resolves the names of the types that took the level.
async function applyEffort($: EngineInterface, effort: EffortLevel): Promise<string[]> {
  const applied = await Promise.all(AGENT_TYPES.map(name => registerWithEffort($, name, effort)))
  const kept = AGENT_TYPES.filter((_, i) => !applied[i]).map(name => `${$.plugin.name}:${name}`)
  if (kept.length > 0) $.ui.toast(`${$.plugin.name}: ${kept.join(', ')} run at the model's default effort, not ${effort}`)
  return AGENT_TYPES.filter((_, i) => applied[i])
}

async function currentMode($: EngineInterface, startMode: RoutingMode): Promise<RoutingMode> {
  return (await read($, sessionRouting)) ?? startMode
}

export const register: Register = (on, options) => {
  const { model: configured, isValid } = configuredModel(options.model)
  const startMode = typeof options.routing === 'string' && Object.hasOwn(MODES, options.routing)
    ? MODES[options.routing] ?? 'off' : 'off'
  const autoUpgrade = options.autoUpgrade === true
  const effort = configuredEffort(options.effort)
  // The agent types this load of the module has registered with `effort`.
  let raised: readonly string[] = []
  let pin: string | undefined
  let revision = 0
  let checking = false
  let history: string[] | undefined
  const record = (decision: string) => {
    if (history) {
      if (history.length >= 20) history.shift()
      history.push(decision)
    }
  }

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Run subagents on Claude Mythos: on, all, off, status, or check for a newer release',
      argumentHint: 'on|all|off|status|check|verify|reset|pin|unpin|history',
    }).catch((error: unknown) => {
      // The name can be taken. Routing, effort and the release check do not need it.
      $.ui.toast(`${$.plugin.name}: /${COMMAND} is unavailable: ${error instanceof Error ? error.message : String(error)}`)
    })
    if (!isValid) $.ui.toast(`${$.plugin.name}: the model setting is not a numbered claude-mythos ID; using ${configured}`)
    $.ui.status(statusText(await currentMode($, startMode)))
    if (effort !== undefined) raised = await applyEffort($, effort)

    if (autoUpgrade && !pin && !checking) {
      checking = true
      const startedAt = revision
      void checkForNewer($, configured, false, () => revision === startedAt)
        .then(({ found }) => revision !== startedAt || pin !== undefined || found === undefined || $.ui.toast(`Mythos subagents now run on ${found}`))
        .catch(() => undefined)
        .finally(() => { checking = false })
    }

    return next(e)
  })

  on('session.end', async (_, e, next) => {
    revision++
    history = undefined
    pin = undefined
    return next(e)
  })

  // Forks always inherit the parent's model and a resumed run keeps its own,
  // so neither takes a model rewrite.
  on('agent.spawn', async ($, e, next) => {
    const dedicated = isMythosType(e.subagentType, $.plugin.name)
    const preserved = e.fork ? 'fork inherits parent' : e.resume !== undefined ? 'resume keeps model' : undefined
    const log = history
    const mode = preserved || dedicated ? 'off' : await currentMode($, startMode)
    const route = !preserved && (dedicated || wantsRoute(e, mode))
    const model = route ? pin ?? await effectiveModel($, configured, autoUpgrade) : e.model
    const reason = route ? (dedicated ? 'dedicated agent' : 'routing ' + mode)
      : preserved ?? (mode === 'off' ? 'routing off' : e.model ? 'explicit model kept' : 'agent default kept')
    const started = await next(route ? { ...e, model } : e)
    if (log && log === history) {
      const actual = started.deny === undefined ? 'started ' + started.model : 'start denied'
      record(reason + ' requested ' + (model ?? 'inherited/default') + ' · ' + actual)
    }
    if (route && model && started.deny === undefined && !isSameMythos(model, started.model)) {
      $.ui.toast(e.subagentType + ' requested ' + model + ', started on ' + started.model)
    }
    return started
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    const requestedAt = revision
    const isOwner = OWNER_ORIGINS.has(e.origin.kind)
    const model = pin ?? await effectiveModel($, configured, autoUpgrade)
    const wanted = Object.hasOwn(MODES, arg) ? MODES[arg] : undefined
    if (['verify', 'verify fallback', 'reset', 'pin', 'unpin', 'history', 'history on', 'history off'].includes(arg) || arg.startsWith('pin ')) {
      if (!isOwner) return { text: `/${COMMAND} ${arg} requires the session owner.` }
      if (arg === 'history on' || arg === 'history off') {
        history = arg === 'history on' ? [] : undefined
        return { text: `Routing ${arg}. Earlier decisions cleared.` }
      }
      if (arg === 'history') return { text: history?.join('\n') || (history ? 'No decisions recorded.' : 'Routing history is off.') }
      if (requestedAt !== revision) return { text: 'Settings changed. Check status and retry.' }
      const request = ++revision
      if (arg === 'reset') {
        pin = undefined
        await clearDiscovery($)
        if (revision !== request) return { text: 'Discovery cleared. Check status for current settings.' }
        return { text: `Discovery cleared. Using ${configured}.` }
      }
      if (arg === 'unpin') {
        pin = undefined
        return { text: `Session pin cleared. Using ${await effectiveModel($, configured, autoUpgrade)}.` }
      }
      if (arg === 'pin' || arg.startsWith('pin ')) {
        const id = arg === 'pin' ? model : arg.slice(4).trim()
        if (!parseMythos(id)) return { text: 'Expected a numeric Claude Mythos model ID.' }
        pin = id
        return { text: `Pinned ${id} for this session. Use verify to test access.` }
      }
      const answered = await verifyModel($, model, () => revision === request)
      const stale = { text: 'Settings changed during verification. Check status and retry.' }
      if (revision !== request) return stale
      if (answered) return { text: `${model} answered.` }
      const fallback = arg === 'verify fallback' && model !== configured &&
        await verifyModel($, configured, () => revision === request)
      if (revision !== request) return stale
      if (fallback) {
        pin = configured
        return { text: `${model} did not answer. Verified and pinned ${configured} for this session.` }
      }
      return { text: `${model} could not be verified. Routing unchanged.` }
    }

    if (wanted !== undefined) {
      if (wanted !== 'off' && !isOwner) return { text: `/${COMMAND} ${arg} can only be turned on by the session's owner.` }
      await update($, sessionRouting, () => wanted)
      $.ui.status(statusText(wanted))

      return {
        text: `Routing ${wanted} for this session: ${describeMode(wanted, model)}. Forks still inherit this session's model.`,
      }
    }

    if (arg === 'check') {
      if (!isOwner) return { text: `/${COMMAND} check can only be run by the session's owner.` }
      if (checking) return { text: 'A release check is already in progress.' }
      checking = true
      let result: CheckResult
      try {
        result = await checkForNewer($, configured, true, () => revision === requestedAt)
      } finally {
        checking = false
      }
      if (requestedAt !== revision) return { text: 'Settings changed during discovery. Check status.' }
      const { found, isComplete } = result
      const newest = found ?? newerOf(configured, await storedNewest($))

      if (!found && !isComplete) {
        return { text: `The check for a release newer than ${newest} did not finish: a probe got no verdict. Run it again later.` }
      }
      if (!found && newest !== configured) {
        return { text: `No Mythos release newer than ${newest} answered. ${newest} is cached and was not rechecked.` }
      }
      if (pin) return { text: `Session pinned to ${pin}. ${found ? found + ' answered.' : 'No newer model answered.'}` }
      return { text: checkReply(newest, configured, model, autoUpgrade) }
    }

    if (arg !== '' && arg !== 'status') return { text: `Usage: /${COMMAND} on|all|off|status|check|verify [fallback]|reset|pin [id]|unpin|history [on|off]` }

    const mode = await currentMode($, startMode)
    const types = AGENT_TYPES.map(name => `${$.plugin.name}:${name}`)
    const defaults = effort === undefined
      ? []
      : AGENT_TYPES.filter(name => !raised.includes(name)).map(name => `${$.plugin.name}:${name}`)
    const levels = defaults.length ? types.map(type => `${type} — ${effortText(defaults.includes(type) ? undefined : effort)}`).join('\n')
      : `${types.join(', ')} run on ${model} at ${effortText(effort)}.`
    const availability = await verification($, model).catch(() => 'unverified')
    return { text: [levels, `Configured ${configured} · effective ${model}${pin ? ' (pinned)' : ''} · ${availability}`,
      `Auto-upgrade ${autoUpgrade ? 'on' : 'off'} · routing history ${history ? 'on' : 'off'}`,
      `Routing ${mode}: ${describeMode(mode, model)}. Forks and resumes keep their models.`].join('\n') }
  }).catch(() => ({ text: `/${COMMAND} failed; the debug log (claude --debug) has the error.` }))
}
