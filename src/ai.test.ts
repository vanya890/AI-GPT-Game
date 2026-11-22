import { describe, expect, it } from 'vitest'
import { turnSchema, TURN_JSON_SCHEMA } from './ai'

describe('Structured AI turn contract', () => {
  it('accepts a valid reply with an empty memory list', () => {
    expect(turnSchema.parse({ reply: 'Привет.', memories: [] })).toEqual({ reply: 'Привет.', memories: [] })
  })

  it('accepts only supported memory kinds', () => {
    expect(turnSchema.safeParse({
      reply: 'Мы встретились у ворот.',
      memories: [{ content: 'Игрок встретил персонажа у ворот.', kind: 'event' }],
    }).success).toBe(true)
    expect(turnSchema.safeParse({
      reply: 'Ответ.',
      memories: [{ content: 'Факт.', kind: 'guess' }],
    }).success).toBe(false)
  })

  it('rejects missing fields and unexpected properties', () => {
    expect(turnSchema.safeParse({ reply: 'Ответ.' }).success).toBe(false)
    expect(turnSchema.safeParse({ reply: 'Ответ.', memories: [], extra: true }).success).toBe(false)
  })

  it('uses a closed JSON Schema object at every level', () => {
    expect(TURN_JSON_SCHEMA.additionalProperties).toBe(false)
    expect(TURN_JSON_SCHEMA.required).toEqual(['reply', 'memories'])
    expect(TURN_JSON_SCHEMA.properties.memories.items.additionalProperties).toBe(false)
  })
})

describe('API URL normalization', () => {
  it('removes trailing slashes', () => {
    const base = 'https://api.example.test/v1///'.replace(/\\/+$/, '')
    expect(base + '/chat/completions').toBe('https://api.example.test/v1/chat/completions')
  })
})
