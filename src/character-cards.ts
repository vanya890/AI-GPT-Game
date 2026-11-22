import { z } from 'zod'
import type { Character } from './types'

const cardDataSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  personality: z.string().optional(),
  scenario: z.string().optional(),
  first_mes: z.string().optional(),
  avatar: z.string().optional(),
  creator_notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  extensions: z.record(z.unknown()).optional(),
}).passthrough()

function toCharacter(raw: unknown): Character {
  if (!raw || typeof raw !== 'object') throw new Error('Файл персонажа должен содержать JSON-объект.')
  const root = raw as Record<string, unknown>
  const data = (root.data && typeof root.data === 'object' ? root.data : root) as Record<string, unknown>
  const parsed = cardDataSchema.safeParse(data)
  if (!parsed.success) throw new Error('Карточка персонажа имеет неподдерживаемую структуру.')
  const card = parsed.data
  if (!card.name?.trim()) throw new Error('В карточке отсутствует обязательное имя персонажа.')
  return {
    id: crypto.randomUUID(),
    name: card.name.trim(),
    role: typeof data.role === 'string' ? data.role : (Array.isArray(card.tags) ? card.tags.slice(0, 3).join(', ') : 'Персонаж'),
    description: card.description ?? '',
    personality: card.personality ?? '',
    scenario: card.scenario ?? '',
    greeting: card.first_mes ?? '',
    avatar: typeof card.avatar === 'string' ? card.avatar : '✨',
    createdAt: Date.now(),
    extensions: {
      ...(card.extensions ?? {}),
      importedCard: {
        spec: typeof root.spec === 'string' ? root.spec : 'legacy',
        creatorNotes: card.creator_notes ?? '',
        originalFields: Object.fromEntries(Object.entries(data).filter(([key]) =>
          !['name', 'description', 'personality', 'scenario', 'first_mes', 'avatar', 'creator_notes', 'tags', 'extensions'].includes(key))),
      },
    },
  }
}

function decodePngCard(buffer: ArrayBuffer): unknown {
  const bytes = new Uint8Array(buffer)
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (signature.some((value, index) => bytes[index] !== value)) throw new Error('Файл не является корректным PNG.')
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const view = new DataView(buffer)
    const length = view.getUint32(offset)
    const type = new TextDecoder().decode(bytes.slice(offset + 4, offset + 8))
    if (length > bytes.length || offset + 12 + length > bytes.length) throw new Error('Повреждённый PNG: некорректная длина блока.')
    if (type === 'tEXt') {
      const chunk = bytes.slice(offset + 8, offset + 8 + length)
      const separator = chunk.indexOf(0)
      if (separator >= 0) {
        const key = new TextDecoder().decode(chunk.slice(0, separator))
        if (key === 'chara' || key === 'ccv3') {
          const encoded = new TextDecoder().decode(chunk.slice(separator + 1))
          try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)))) }
          catch { throw new Error('PNG содержит повреждённые метаданные карточки персонажа.') }
        }
      }
    }
    offset += 12 + length
    if (type === 'IEND') break
  }
  throw new Error('В PNG не найдена карточка персонажа Tavern (chara/ccv3).')
}

export async function importCharacterFile(file: File): Promise<Character> {
  if (file.size > 25 * 1024 * 1024) throw new Error('Файл слишком большой. Максимальный размер — 25 МБ.')
  const lower = file.name.toLowerCase()
  let raw: unknown
  if (lower.endsWith('.png')) raw = decodePngCard(await file.arrayBuffer())
  else if (lower.endsWith('.json') || file.type === 'application/json') {
    try { raw = JSON.parse(await file.text()) }
    catch { throw new Error('Файл содержит некорректный JSON.') }
  } else throw new Error('Поддерживаются карточки персонажей JSON и PNG.')
  return toCharacter(raw)
}

export function exportCharacterCard(character: Character): Blob {
  const imported = character.extensions?.importedCard as { creatorNotes?: string } | undefined
  const card = {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: character.name,
      description: character.description,
      personality: character.personality,
      scenario: character.scenario,
      first_mes: character.greeting,
      mes_example: '',
      creator_notes: imported?.creatorNotes ?? '',
      system_prompt: '',
      post_history_instructions: '',
      alternate_greetings: [],
      character_book: null,
      tags: [],
      creator: '',
      character_version: '1.0',
      extensions: character.extensions ?? {},
    },
  }
  return new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' })
}
