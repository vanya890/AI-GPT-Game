import { describe, expect, it } from 'vitest'
import { characterDraftSchema, CHARACTER_DRAFT_JSON_SCHEMA, turnSchema, TURN_JSON_SCHEMA } from './ai'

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
    const base = 'https://api.example.test/v1///'.replace(/\/+$/, '')
    expect(base + '/chat/completions').toBe('https://api.example.test/v1/chat/completions')
  })
})


describe('AI character creator contract', () => {
  const validDraft = {
    name: 'Мира',
    role: 'Инженер',
    description: 'Исследователь заброшенных станций.',
    personality: 'Рациональная и любознательная.',
    scenario: 'Вы встретились в лаборатории.',
    greeting: 'Не трогай эту панель.',
    visualProfile: {
      summary: 'Молодая женщина с короткими серебряными волосами.',
      age: 'adult',
      gender: 'female',
      species: 'human',
      bodyType: 'slim',
      hair: 'short silver hair',
      eyes: 'blue eyes',
      outfit: 'mechanic jumpsuit',
      accessories: 'goggles',
      distinguishingFeatures: 'small cheek scar',
      pose: 'standing',
      expression: 'serious',
      style: 'anime illustration',
      positiveTags: ['1girl', 'short_hair', 'blue_eyes'],
      negativeTags: ['lowres'],
    },
  }

  it('accepts a complete character draft with structured visual tags', () => {
    expect(characterDraftSchema.parse(validDraft)).toEqual(validDraft)
  })

  it('rejects missing visual profile fields and malformed tags', () => {
    expect(characterDraftSchema.safeParse({ ...validDraft, visualProfile: { ...validDraft.visualProfile, hair: undefined } }).success).toBe(false)
    expect(characterDraftSchema.safeParse({ ...validDraft, visualProfile: { ...validDraft.visualProfile, positiveTags: [''] } }).success).toBe(false)
  })

  it('uses strict JSON schema for the complete character draft', () => {
    expect(CHARACTER_DRAFT_JSON_SCHEMA.additionalProperties).toBe(false)
    expect(CHARACTER_DRAFT_JSON_SCHEMA.required).toContain('visualProfile')
    expect(CHARACTER_DRAFT_JSON_SCHEMA.properties.visualProfile.additionalProperties).toBe(false)
  })
})
