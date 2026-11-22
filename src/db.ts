import Dexie, { type EntityTable } from 'dexie'
import type { Character, ChatMessage, Conversation, MemoryEntry } from './types'

class GameDatabase extends Dexie {
  characters!: EntityTable<Character, 'id'>
  conversations!: EntityTable<Conversation, 'id'>
  messages!: EntityTable<ChatMessage, 'id'>
  memories!: EntityTable<MemoryEntry, 'id'>

  constructor() {
    super('ai-gpt-game')
    this.version(1).stores({
      characters: 'id, name, createdAt',
      conversations: 'id, characterId, updatedAt',
      messages: 'id, conversationId, createdAt, [conversationId+createdAt]',
      memories: 'id, characterId, conversationId, createdAt, kind',
    })
  }
}

export const db = new GameDatabase()

export async function seedCharacters() {
  if (await db.characters.count()) return
  const now = Date.now()
  await db.characters.bulkAdd([
    {
      id: crypto.randomUUID(),
      name: 'Элианна',
      role: 'Проводник между мирами',
      description: 'Любознательная путешественница, которая знает множество историй.',
      personality: 'Наблюдательная, остроумная, осторожно доверяет незнакомцам. Любит задавать точные вопросы.',
      scenario: 'Вы встретились в небольшой таверне на перекрёстке миров. За окном идёт дождь.',
      greeting: 'Ты выглядишь так, будто пришёл издалека. Присядешь? У меня есть история, которая может тебя заинтересовать.',
      avatar: '🧝‍♀️',
      createdAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: 'Мира',
      role: 'Инженер-исследователь',
      description: 'Собирает странные механизмы и исследует заброшенные станции.',
      personality: 'Рациональная, энергичная, немного саркастичная. Не любит пустых обещаний.',
      scenario: 'Вы находитесь в лаборатории заброшенной орбитальной станции.',
      greeting: 'Не трогай эту панель. Хотя... если ты понимаешь, что делаешь, мне пригодится помощь.',
      avatar: '👩‍🚀',
      createdAt: now,
    },
  ])
}
