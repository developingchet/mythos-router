import { describe, expect, mock, test } from 'claude-code/testing'

import { commandInput, fakeModels, quiet, recordSpawns, spawnInput } from './fixtures'

const DAY_MS = 24 * 60 * 60 * 1000
const upgrading = { autoUpgrade: true }

describe('check for a newer Mythos', () => {
  test('climbs to the newest release that answers and runs agents on it', { options: upgrading }, async ($, on) => {
    mock.store(on, { newestCheckedAt: DAY_MS * 10 })
    mock.clock(on, { now: DAY_MS * 10 })
    const asked: string[] = []
    const seen: (string | undefined)[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'answer', 'claude-mythos-5-4': 'answer' }, asked))
    on('agent.spawn', recordSpawns(seen))

    const reply = await $.command.run(commandInput('check'))
    await $.agent.spawn(spawnInput({ subagentType: 'mythos-router:general' }))

    expect(JSON.stringify(reply)).toContain('now run on claude-mythos-5-4')
    expect(asked).toEqual(['claude-mythos-5-3', 'claude-mythos-5-4', 'claude-mythos-5-5', 'claude-mythos-6'])
    expect(seen).toEqual(['claude-mythos-5-4'])
  })

  test('counts a reply with no text as a model that exists', { options: upgrading }, async ($, on) => {
    mock.store(on, { newestCheckedAt: DAY_MS * 10 })
    mock.clock(on, { now: DAY_MS * 10 })
    const asked: string[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'empty' }, asked))

    const reply = await $.command.run(commandInput('check'))

    expect(JSON.stringify(reply)).toContain('now run on claude-mythos-5-3')
  })

  test('treats a refused request as no release', { options: upgrading }, async ($, on) => {
    mock.store(on, { newestCheckedAt: DAY_MS * 10 })
    mock.clock(on, { now: DAY_MS * 10 })
    const asked: string[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'throw' }, asked))

    const reply = await $.command.run(commandInput('check'))

    expect(JSON.stringify(reply)).toContain('No Mythos release newer than claude-mythos-5-2')
    expect(asked).toEqual(['claude-mythos-5-3', 'claude-mythos-6'])
  })

  test('with autoUpgrade off, reports a newer release without using it', { options: quiet }, async ($, on) => {
    mock.store(on)
    mock.clock(on, { now: DAY_MS * 10 })
    const asked: string[] = []
    const seen: (string | undefined)[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'answer' }, asked))
    on('agent.spawn', recordSpawns(seen))

    const reply = await $.command.run(commandInput('check'))
    await $.agent.spawn(spawnInput({ subagentType: 'mythos-router:general' }))

    expect(JSON.stringify(reply)).toContain('claude-mythos-5-3 answers')
    expect(seen).toEqual(['claude-mythos-5-2'])
  })

  test('a second check with autoUpgrade off still reports the earlier find', { options: quiet }, async ($, on) => {
    mock.store(on)
    mock.clock(on, { now: DAY_MS * 10 })
    const asked: string[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'answer' }, asked))

    await $.command.run(commandInput('check'))
    const second = await $.command.run(commandInput('check'))

    expect(JSON.stringify(second)).toContain('claude-mythos-5-3 is cached and was not rechecked')
  })

  test('a second check with autoUpgrade on says nothing newer than the model in use', { options: upgrading }, async ($, on) => {
    mock.store(on, { newestCheckedAt: DAY_MS * 10 })
    mock.clock(on, { now: DAY_MS * 10 })
    const asked: string[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'answer' }, asked))

    await $.command.run(commandInput('check'))
    const second = await $.command.run(commandInput('check'))

    expect(JSON.stringify(second)).toContain('No Mythos release newer than claude-mythos-5-3')
  })

  test('a stored find applies only while autoUpgrade is on', { options: quiet }, async ($, on) => {
    mock.store(on, { newestModel: 'claude-mythos-5-3' })
    const seen: (string | undefined)[] = []
    on('agent.spawn', recordSpawns(seen))

    await $.agent.spawn(spawnInput({ subagentType: 'mythos-router:general' }))

    expect(seen).toEqual(['claude-mythos-5-2'])
  })

  test('a stored find is used while autoUpgrade is on', { options: upgrading }, async ($, on) => {
    mock.store(on, { newestModel: 'claude-mythos-5-3', newestCheckedAt: DAY_MS * 10 })
    mock.clock(on, { now: DAY_MS * 10 })
    const seen: (string | undefined)[] = []
    on('model.complete', fakeModels({}, []))
    on('agent.spawn', recordSpawns(seen))

    await $.agent.spawn(spawnInput({ subagentType: 'mythos-router:general' }))

    expect(seen).toEqual(['claude-mythos-5-3'])
  })

  test('refuses a check that the session owner did not ask for', { options: quiet }, async ($, on) => {
    mock.store(on)
    const asked: string[] = []
    on('model.complete', fakeModels({ 'claude-mythos-5-3': 'answer' }, asked))

    const reply = await $.command.run(commandInput('check', 'channel'))

    expect(JSON.stringify(reply)).toContain("can only be run by the session's owner")
    expect(asked).toEqual([])
  })
})

test('verification, opt-in fallback, history and reset respect ownership', { options: quiet }, async ($, on) => {
  mock.store(on, { newestModel: 'claude-mythos-5-3' })
  mock.clock(on, { now: DAY_MS * 10 })
  const asked: string[] = []
  on('model.complete', fakeModels({ 'claude-mythos-5-2': 'answer' }, asked))
  const seen: (string | undefined)[] = []
  on('agent.spawn', recordSpawns(seen))
  await $.command.run(commandInput('verify', 'channel'))
  expect(asked).toEqual([])
  await $.command.run(commandInput('history on'))
  await $.command.run(commandInput('pin claude-mythos-5-3'))
  await $.agent.spawn(spawnInput({ subagentType: 'mythos-router:general' }))
  expect(seen).toEqual(['claude-mythos-5-3'])
  expect((await $.command.run(commandInput('history'))).text).toContain('dedicated agent requested')
  expect((await $.command.run(commandInput('verify fallback'))).text).toContain('pinned claude-mythos-5-2')
  expect((await $.command.run(commandInput('status'))).text).toContain('last answered')
  expect(asked).toEqual(['claude-mythos-5-3', 'claude-mythos-5-2'])
  await $.command.run(commandInput('reset'))
  expect((await $.command.run(commandInput('status'))).text).toContain('unverified')
})

test('a conversation change clears both pin and decision history', { options: quiet }, async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: DAY_MS })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await $.command.run(commandInput('history on'))
  await $.command.run(commandInput('pin claude-mythos-5-3'))
  await $.session.end({ reason: 'clear', sessionId: 'old', resume: { id: 'old' } })
  expect((await $.command.run(commandInput('history'))).text).toContain('history is off')
  expect((await $.command.run(commandInput('status'))).text).toContain('effective claude-mythos-5-2')
})

test('a refused verification preserves the pin and does not try a fallback', { options: quiet }, async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: DAY_MS })
  const asked: string[] = []
  on('model.complete', fakeModels({ 'claude-mythos-5-3': 'throw' }, asked))
  await $.command.run(commandInput('pin claude-mythos-5-3'))
  await $.command.run(commandInput('verify'))
  const reply = await $.command.run(commandInput('status'))
  expect(reply.text).toContain('effective claude-mythos-5-3 (pinned)')
  expect(reply.text).toContain('last probe inconclusive')
  expect(asked).toEqual(['claude-mythos-5-3'])
})

test('owner repinning while fallback is in flight takes precedence', { options: quiet }, async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: DAY_MS })
  const respond = fakeModels({ 'claude-mythos-5-2': 'answer' }, [])
  on('model.complete', async (_, event) => {
    if (event.model === 'claude-mythos-5-2') await $.command.run(commandInput('pin claude-mythos-5-4'))
    return respond(_, event)
  })
  await $.command.run(commandInput('pin claude-mythos-5-3'))
  await $.command.run(commandInput('verify fallback'))
  expect((await $.command.run(commandInput('status'))).text).toContain('effective claude-mythos-5-4 (pinned)')
})

test('overlapping checks do not duplicate probes or restore reset discoveries', { options: quiet }, async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: DAY_MS })
  let other = ''
  const respond = fakeModels({ 'claude-mythos-5-3': 'answer' }, [])
  on('model.complete', async (_, event) => {
    if (!other) {
      other = 'started'
      other = (await $.command.run(commandInput('check'))).text ?? ''
      await $.command.run(commandInput('reset'))
    }
    return respond(_, event)
  })
  await $.command.run(commandInput('check'))
  expect(other).toContain('already in progress')
  expect((await $.command.run(commandInput('status'))).text).toContain('unverified')
  expect((await $.command.run(commandInput('pin'))).text).toContain('claude-mythos-5-2')
})

for (const olderSucceeds of [false, true]) {
  test('latest probe owns verification status when older success is ' + olderSucceeds, { options: quiet }, async ($, on) => {
    mock.store(on)
    mock.clock(on, { now: DAY_MS })
    let nested = false
    on('model.complete', async (_, event) => {
      const older = !nested
      if (older) {
        nested = true
        await $.command.run(commandInput('verify'))
      }
      return fakeModels(older === olderSucceeds ? { 'claude-mythos-5-2': 'answer' } : {}, [])(_, event)
    })
    expect((await $.command.run(commandInput('verify'))).text).toContain('Settings changed')
    expect((await $.command.run(commandInput('status'))).text).toContain(olderSucceeds ? 'last probe inconclusive' : 'last answered')
  })
}

test('a numeric prefix collision warns and records both models', { options: quiet }, async ($, on) => {
  mock.store(on)
  const messages: string[] = []
  on('ui.toast', (_, e) => {
    messages.push(e.text)
    return { value: undefined }
  })
  on('agent.spawn', () => ({ model: 'claude-mythos-5-20', agentId: 'one' }))
  await $.command.run(commandInput('history on'))
  await $.agent.spawn(spawnInput({ subagentType: 'mythos-router:general' }))
  expect(messages.length).toBe(1)
  expect((await $.command.run(commandInput('history'))).text).toContain('requested claude-mythos-5-2 · started claude-mythos-5-20')
})
