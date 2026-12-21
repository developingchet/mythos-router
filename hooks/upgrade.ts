import type { EngineInterface } from 'claude-code'

import { newerOf, parseMythos, successors } from './model-id'

const NEWEST_KEY = 'newestModel'
const CHECKED_AT_KEY = 'newestCheckedAt'
const ATTEMPTED_AT_KEY = 'newestAttemptedAt'
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000
// How long an automatic check that did not finish waits before the next one.
const RETRY_INTERVAL_MS = 60 * 60 * 1000
const MAX_STEPS = 4
const PROBE_MAX_TOKENS = 16
const PROBE_TIMEOUT_MS = 30_000
// An API error with one of these statuses says the account cannot use the ID:
// it does not exist, or access is refused. Any other failure, such as no
// response, a rate limit or a server error, says nothing about the model.
const REFUSAL_STATUSES: ReadonlySet<number> = new Set([400, 403, 404])

type Probe = 'answered' | 'refused' | 'inconclusive'

/** What a release check ended with. */
export type CheckResult = {
  /** A newer ID that answered, now stored. */
  readonly found: string | undefined
  /** False when a probe that could have found a release got no verdict. */
  readonly isComplete: boolean
}

/** The newest Mythos ID an earlier check found, kept across sessions. */
export async function storedNewest($: EngineInterface): Promise<string | undefined> {
  const value = await $.store.get(NEWEST_KEY)

  return typeof value === 'string' && parseMythos(value) !== undefined ? value : undefined
}

/**
 * The model Mythos subagents run on: the configured ID, or a newer one a
 * release check found, while `autoUpgrade` is on.
 */
export async function effectiveModel($: EngineInterface, configured: string, autoUpgrade: boolean): Promise<string> {
  return autoUpgrade ? newerOf(configured, await storedNewest($)) : configured
}

// A reply proves the account can use a model, and so does a reply with no
// text: a model that thinks first can spend a small cap before it writes. A
// missing model, refused access, a rate limit and a timeout all leave the
// current choice alone. The call itself rejects only for a request Claude Code
// will not send, such as a model the organization blocks.
async function probe($: EngineInterface, model: string): Promise<Probe> {
  try {
    const reply = await $.model.complete({
      model,
      prompt: 'Reply with OK.',
      maxTokens: PROBE_MAX_TOKENS,
      effort: 'low',
      timeoutMs: PROBE_TIMEOUT_MS,
    })

    if (reply.isAnswered || reply.reason === 'empty-reply') return 'answered'
    const isRefused = reply.reason === 'api-error' && reply.status !== null && REFUSAL_STATUSES.has(reply.status)

    return isRefused ? 'refused' : 'inconclusive'
  } catch {
    return 'refused'
  }
}

async function probeFrom($: EngineInterface, start: string): Promise<{ newest: string; isComplete: boolean }> {
  let current = start
  for (let step = 0; step < MAX_STEPS; step += 1) {
    let found: string | undefined
    let isComplete = true
    for (const candidate of successors(current)) {
      const result = await probe($, candidate)
      if (result === 'answered') {
        found = candidate
        break
      }
      if (result === 'inconclusive') isComplete = false
    }
    if (found === undefined) return { newest: current, isComplete }
    current = found
  }

  return { newest: current, isComplete: true }
}

const isWithin = (at: unknown, now: number, interval: number): boolean =>
  typeof at === 'number' && at <= now && now - at < interval

/**
 * Looks for a Mythos release newer than the configured ID and any earlier
 * find. Unless `isForced`, it does nothing for a day after a check that
 * finished, or for an hour after one that did not. A newer ID that answered is
 * stored and returned.
 */
export async function checkForNewer(
  $: EngineInterface,
  configured: string,
  isForced: boolean,
  isCurrent: () => boolean,
): Promise<CheckResult> {
  const generation = await $.store.get('discoveryGeneration')
  const now = await $.clock.now()
  const isRecent = isWithin(await $.store.get(CHECKED_AT_KEY), now, CHECK_INTERVAL_MS) ||
    isWithin(await $.store.get(ATTEMPTED_AT_KEY), now, RETRY_INTERVAL_MS)
  if (isRecent && !isForced) return { found: undefined, isComplete: true }

  // Stored before the first probe, so a check cut short by the end of the
  // process also waits before the next one.
  await $.store.set(ATTEMPTED_AT_KEY, now)
  const before = newerOf(configured, await storedNewest($))
  const { newest: after, isComplete } = await probeFrom($, before)
  const latest = await storedNewest($)
  if (await $.store.get('discoveryGeneration') !== generation || !isCurrent()) return { found: undefined, isComplete }

  if (isComplete) await $.store.set(CHECKED_AT_KEY, now)
  if (after === before || newerOf(after, latest) !== after) return { found: undefined, isComplete }

  await $.store.set(NEWEST_KEY, after)
  const at = await $.clock.now()
  if (isCurrent()) await $.store.set('verifiedModel', { model: after, at })

  return { found: after, isComplete }
}

export async function clearDiscovery($: EngineInterface): Promise<void> {
  const generation = await $.store.get('discoveryGeneration')
  await $.store.set('discoveryGeneration', typeof generation === 'number' ? generation + 1 : 1)
  await $.store.set(NEWEST_KEY, null)
  await $.store.set('verifiedModel', null)
  await $.store.set(CHECKED_AT_KEY, await $.clock.now())
}

export async function verifyModel($: EngineInterface, model: string, isCurrent: () => boolean): Promise<boolean> {
  const generation = await $.store.get('discoveryGeneration')
  const ok = await probe($, model) === 'answered'
  const at = await $.clock.now()
  if (await $.store.get('discoveryGeneration') === generation && isCurrent()) {
    await $.store.set('verifiedModel', { model, at, failed: !ok })
  }
  return ok
}

export async function verification($: EngineInterface, model: string): Promise<string> {
  const value = await $.store.get('verifiedModel')
  if (!value || typeof value !== 'object' || !('model' in value) || value.model !== model ||
      !('at' in value) || typeof value.at !== 'number' || !Number.isFinite(value.at)) return 'unverified'
  const now = await $.clock.now()
  if (value.at < 0 || value.at > now) return 'unverified'
  const minutes = Math.floor((now - value.at) / 60_000)
  return `${'failed' in value && value.failed ? 'last probe inconclusive' : 'last answered'} ${minutes} min ago`
}
