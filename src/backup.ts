import { z } from 'zod'
import { db } from './db'
import type { Character, ChatMessage, Conversation, MemoryEntry } from './types'

const backupSchema = z.object({
  format: z.literal('ai-gpt-game-backup'),
  version: z.literal(1),
  exportedAt: z.number(),
  characters: z.array(z.record(z.string(), z.unknown())),
  conversations: z.array(z.record(z.string(), z.unknown())),
  messages: z.array(z.record(z.string(), z.unknown())),
  memories: z.array(z.record(z.string(), z.unknown())),
}).strict()

export async function exportBackup(): Promise<Blob> {
  const payload = {
    format: 'ai-gpt-game-backup' as const,
    version: 1 as const,
    exportedAt: Date.now(),
    characters: await db.characters.toArray(),
    conversations: await db.conversations.toArray(),
    messages: await db.messages.toArray(),
    memories: await db.memories.toArray(),
  }
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
}

export async function importBackup(file: File): Promise<void> {
  if (file.size > 250 * 1024 * 1024) throw new Error('Архив превышает допустимый размер 250 МБ.')
  let raw: unknown
  try { raw = JSON.parse(await file.text()) }
  catch { throw new Error('Резервная копия содержит некорректный JSON.') }
  const parsed = backupSchema.safeParse(raw)
  if (!parsed.success) throw new Error('Неподдерживаемая или повреждённая резервная копия.')
  const data = parsed.data
  const characters = z.array(z.object({
    id: z.string().min(1), name: z.string().min(1), role: z.string(), description: z.string(),
    personality: z.string(), scenario: z.string(), greeting: z.string(), avatar: z.string(),
    createdAt: z.number(), extensions: z.record(z.string(), z.unknown()).optional(),
  }).passthrough()).parse(data.characters) as Character[]
  const conversations = z.array(z.object({
    id: z.string().min(1), characterId: z.string().min(1), title: z.string(), updatedAt: z.number(),
  }).passthrough()).parse(data.conversations) as Conversation[]
  const messages = z.array(z.object({
    id: z.string().min(1), conversationId: z.string().min(1),
    role: z.enum(['system', 'user', 'assistant']), content: z.string(), createdAt: z.number(),
  }).passthrough()).parse(data.messages) as ChatMessage[]
  const memories = z.array(z.object({
    id: z.string().min(1), characterId: z.string().min(1), conversationId: z.string().min(1),
    content: z.string(), kind: z.enum(['event', 'fact']), createdAt: z.number(),
  }).passthrough()).parse(data.memories) as MemoryEntry[]
  const characterIds = new Set(characters.map((item) => item.id))
  const conversationIds = new Set(conversations.map((item) => item.id))
  const conversationsById = new Map(conversations.map((item) => [item.id, item]))
  if (conversations.some((item) => !characterIds.has(item.characterId))) throw new Error('Резервная копия содержит диалог без персонажа.')
  if (messages.some((item) => !conversationIds.has(item.conversationId))) throw new Error('Резервная копия содержит сообщение без диалога.')
  if (memories.some((item) => !conversationIds.has(item.conversationId) || !characterIds.has(item.characterId) || conversationsById.get(item.conversationId)?.characterId !== item.characterId)) throw new Error('Резервная копия содержит воспоминание с отсутствующей или противоречивой связью.')
  // Validate everything before touching the existing database, then replace atomically.
  await db.transaction('rw', db.characters, db.conversations, db.messages, db.memories, async () => {
    await db.characters.clear()
    await db.conversations.clear()
    await db.messages.clear()
    await db.memories.clear()
    await db.characters.bulkAdd(characters)
    if (conversations.length) await db.conversations.bulkAdd(conversations)
    if (messages.length) await db.messages.bulkAdd(messages)
    if (memories.length) await db.memories.bulkAdd(memories)
  })
}
