import { describe, expect, test } from 'claude-code/testing'

import { configuredModel, isSameMythos, newerOf, successors } from '../hooks/model-id'

describe('Mythos model IDs', () => {
  test('successors are a few minors ahead, then the start of the next major', () => {
    expect(successors('claude-mythos-5-2')).toEqual(
      ['claude-mythos-5-3', 'claude-mythos-5-4', 'claude-mythos-5-5', 'claude-mythos-5-6', 'claude-mythos-6', 'claude-mythos-6-1'])
    expect(successors('claude-mythos-5-5')).toEqual(
      ['claude-mythos-5-6', 'claude-mythos-5-7', 'claude-mythos-5-8', 'claude-mythos-5-9', 'claude-mythos-6', 'claude-mythos-6-1'])
    expect(successors('claude-fable-5-2')).toEqual([])
  })

  test('successors reach a .5 release from the start of a major', () => {
    expect(successors('claude-mythos-6')).toEqual([
      'claude-mythos-6-1',
      'claude-mythos-6-2',
      'claude-mythos-6-3',
      'claude-mythos-6-4',
      'claude-mythos-6-5',
      'claude-mythos-7',
      'claude-mythos-7-1',
    ])
  })

  test("a provider's spelling names the same version", () => {
    const wanted = 'claude-mythos-5-2'
    expect(isSameMythos(wanted, wanted)).toBe(true)
    expect(isSameMythos(wanted, 'anthropic.claude-mythos-5-2')).toBe(true)
    expect(isSameMythos(wanted, 'global.anthropic.claude-mythos-5-2')).toBe(true)
    expect(isSameMythos(wanted, 'us.anthropic.claude-mythos-5-20')).toBe(false)
    expect(isSameMythos(wanted, 'global.anthropic.claude-opus-5-5')).toBe(false)
    expect(isSameMythos(wanted, 'claude-mythos-5-2-preview')).toBe(false)
  })

  test('newerOf compares versions, not strings', () => {
    expect(newerOf('claude-mythos-5-9', 'claude-mythos-5-10')).toBe('claude-mythos-5-10')
    expect(newerOf('claude-mythos-6', 'claude-mythos-5-9')).toBe('claude-mythos-6')
    expect(newerOf('claude-mythos-5-2', undefined)).toBe('claude-mythos-5-2')
    expect(newerOf('claude-mythos-5-2', 'claude-opus-9')).toBe('claude-mythos-5-2')
  })

  test('configuredModel accepts only Mythos IDs', () => {
    expect(configuredModel('  claude-mythos-5-3 ')).toEqual({ model: 'claude-mythos-5-3', isValid: true })
    expect(configuredModel('')).toEqual({ model: 'claude-mythos-5-2', isValid: true })
    expect(configuredModel('claude-opus-5-5')).toEqual({ model: 'claude-mythos-5-2', isValid: false })
    expect(configuredModel('claude-mythos-5-2; rm')).toEqual({ model: 'claude-mythos-5-2', isValid: false })
  })
})
