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
  visualProfile?: CharacterVisualProfile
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


export interface CharacterVisualProfile {
  summary: string
  age: string
  gender: string
  species: string
  bodyType: string
  hair: string
  eyes: string
  outfit: string
  accessories: string
  distinguishingFeatures: string
  pose: string
  expression: string
  style: string
  positiveTags: string[]
  negativeTags: string[]
}
