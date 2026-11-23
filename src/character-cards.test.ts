import { describe, expect, it } from 'vitest'
import {
  attachLorebook,
  exportCharacterCard,
  exportCharacterCharx,
  exportCharacterLorebook,
  exportCharacterPng,
  exportCharacterText,
  getLorebookEntries,
  importCharacterFile,
  importLorebookFile,
} from './character-cards'
import type { Character } from './types'

const cardV2 = {
  spec: 'chara_card_v2',
  spec_version: '2.0',
  data: {
    name: 'Мира',
    description: 'Инженер.',
    personality: 'Рациональная.',
    scenario: 'Станция.',
    first_mes: 'Привет.',
    mes_example: '<START>Пример диалога',
    system_prompt: 'Сохраняй характер.',
    post_history_instructions: 'Не управляй игроком.',
    alternate_greetings: ['Здравствуй.'],
    tags: ['sci-fi', 'engineer'],
    creator_notes: 'Заметки автора.',
    character_book: { name: 'Станция', entries: [{ uid: 1, keys: ['станция'], content: 'Орбитальная станция.' }] },
    extensions: { custom_field: { preserved: true } },
  },
}

const tinyPng = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTioAAAAASUVORK5CYII='), (c) => c.charCodeAt(0))

async function importCard(raw: unknown): Promise<Character> {
  return importCharacterFile(new File([JSON.stringify(raw)], 'character.json', { type: 'application/json' }))
}

describe('Character card interchange', () => {
  it('imports V2 data and preserves unknown fields on V3 export', async () => {
    const character = await importCard(cardV2)
    expect(character.name).toBe('Мира')
    expect(character.greeting).toBe('Привет.')
    const exported = JSON.parse(await exportCharacterCard(character, 'v3').text())
    expect(exported.spec).toBe('chara_card_v3')
    expect(exported.data.mes_example).toBe('<START>Пример диалога')
    expect(exported.data.extensions.custom_field.preserved).toBe(true)
    expect(exported.data.character_book.entries[0].keys).toEqual(['станция'])
  })

  it('round-trips MYTHOS visual profile and positive generation tags', async () => {
    const character = await importCard(cardV2)
    character.visualProfile = {
      summary: 'Молодая инженер с серебряными волосами.',
      age: 'adult',
      gender: 'female',
      species: 'human',
      bodyType: 'slim',
      hair: 'long silver hair',
      eyes: 'blue eyes',
      outfit: 'dark mechanic jacket',
      accessories: 'goggles',
      distinguishingFeatures: 'small scar on cheek',
      pose: 'standing',
      expression: 'confident smile',
      style: 'anime illustration',
      positiveTags: ['1girl', 'silver_hair', 'blue_eyes'],
      negativeTags: ['lowres'],
    }
    const exported = JSON.parse(await exportCharacterCard(character, 'v3').text())
    expect(exported.data.extensions.mythos.visualProfile.hair).toBe('long silver hair')
    expect(exported.data.tags).toContain('silver_hair')
    const restored = await importCard(exported)
    expect(restored.visualProfile?.positiveTags).toContain('blue_eyes')
    expect(restored.visualProfile?.negativeTags).toContain('lowres')
  })

  it('imports legacy flat V1 JSON', async () => {
    const character = await importCard({ name: 'Элианна', description: 'Путешественница', first_mes: 'Здравствуй.' })
    expect(character.name).toBe('Элианна')
    expect(character.description).toBe('Путешественница')
    expect(character.greeting).toBe('Здравствуй.')
  })

  it('round-trips a PNG card with both V2 and V3 metadata chunks', async () => {
    const character = await importCard(cardV2)
    character.extensions = {
      ...(character.extensions ?? {}),
      importedCard: {
        ...((character.extensions?.importedCard ?? {}) as Record<string, unknown>),
        avatarImage: 'data:image/png;base64,' + btoa(String.fromCharCode(...tinyPng)),
      },
    }
    const png = await exportCharacterPng(character)
    const pngBytes = new Uint8Array(await png.arrayBuffer())
    expect(new TextDecoder().decode(pngBytes.subarray(pngBytes.length - 8, pngBytes.length - 4))).toBe('IEND')
    const imported = await importCharacterFile(new File([png], 'roundtrip.png', { type: 'image/png' }))
    expect(imported.name).toBe('Мира')
    expect(imported.description).toBe('Инженер.')
    expect((imported.extensions?.importedCard as Record<string, unknown>).avatarImage).toContain('data:image/png;base64,')
  })

  it('exports and imports CHARX archives with a root card.json', async () => {
    const character = await importCard(cardV2)
    const archive = exportCharacterCharx(character)
    const imported = await importCharacterFile(new File([archive], 'character.charx', { type: 'application/zip' }))
    expect(imported.name).toBe('Мира')
    expect(imported.personality).toBe('Рациональная.')
  })

  it('exports and re-imports the readable TXT representation', async () => {
    const character = await importCard(cardV2)
    const text = await exportCharacterText(character)
    const serialized = await text.text()
    expect(serialized).toContain('Name: Мира')
    expect(serialized).toContain('Personality:')
    expect(serialized).toContain('Рациональная.')
    const restored = await importCharacterFile(new File([text], 'character.txt', { type: 'text/plain' }))
    expect(restored.name).toBe('Мира')
    expect(restored.personality).toBe('Рациональная.')
    expect(restored.greeting).toBe('Привет.')
  })
})

describe('Lorebook / World Info interchange', () => {
  it('imports SillyTavern World Info JSON and displays its entries', async () => {
    const file = new File([JSON.stringify({
      entries: {
        '0': { uid: 0, key: ['станция', 'орбита'], keysecondary: ['авария'], content: 'Станция находится на орбите.', comment: 'Орбитальная станция', disable: false, constant: false },
      },
    })], 'world-info.json', { type: 'application/json' })
    const raw = await importLorebookFile(file)
    const character = attachLorebook(await importCard(cardV2), raw)
    const entries = getLorebookEntries(character)
    expect(entries).toHaveLength(1)
    expect(entries[0].keys).toContain('станция')
    expect(entries[0].content).toContain('орбите')
    const exported = JSON.parse(await exportCharacterLorebook(character).text())
    expect(exported.entries['0'].key).toContain('станция')
  })

  it('rejects non-lorebook JSON', async () => {
    const file = new File(['{"name":"not a lorebook"}'], 'bad.json', { type: 'application/json' })
    await expect(importLorebookFile(file)).rejects.toThrow('Не распознан формат Lorebook')
  })
})
