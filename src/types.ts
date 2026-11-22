export interface Character {
  id: string
  name: string
  role: string
  description: string
  personality: string
  scenario: string
  greeting: string
  avatar: string
  createdAt: number
  extensions?: Record<string, unknown>
}

export interface ChatMessage {
  id: string
  conversationId: string
  role: 'system' | 'user' | 'assistant'
  content: string
  createdAt: number
}

export interface Conversation {
  id: string
  characterId: string
  title: string
  updatedAt: number
}

export interface MemoryEntry {
  id: string
  conversationId: string
  characterId: string
  content: string
  kind: 'event' | 'fact'
  createdAt: number
}

export interface ProviderSettings {
  baseUrl: string
  model: string
}
