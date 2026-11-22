import type { MemoryEntry } from './types'

const TOKEN_PATTERN = /[\p{L}\p{N}]{2,}/gu

function tokenize(value: string): string[] {
  return (value.toLocaleLowerCase().match(TOKEN_PATTERN) ?? []).filter((token) => token.length > 1)
}

/** Deterministic local BM25 retrieval. No embedding model or network request is required. */
export function rankMemories(query: string, memories: MemoryEntry[], limit = 12): MemoryEntry[] {
  if (!memories.length || limit <= 0) return []
  const terms = [...new Set(tokenize(query))]
  if (!terms.length) return memories.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)

  const documents = memories.map((memory) => tokenize(memory.content))
  const averageLength = documents.reduce((sum, tokens) => sum + tokens.length, 0) / Math.max(documents.length, 1)
  const documentFrequency = new Map<string, number>()
  for (const term of terms) {
    documentFrequency.set(term, documents.reduce((count, tokens) => count + (tokens.includes(term) ? 1 : 0), 0))
  }

  const now = Date.now()
  const scored = memories.map((memory, index) => {
    const tokens = documents[index]
    const frequencies = new Map<string, number>()
    for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1)
    let score = 0
    for (const term of terms) {
      const frequency = frequencies.get(term) ?? 0
      if (!frequency) continue
      const df = documentFrequency.get(term) ?? 0
      const idf = Math.log(1 + (memories.length - df + 0.5) / (df + 0.5))
      const k1 = 1.2
      const b = 0.75
      const denominator = frequency + k1 * (1 - b + b * tokens.length / Math.max(averageLength, 1))
      score += idf * (frequency * (k1 + 1)) / denominator
    }
    const ageDays = Math.max(0, (now - memory.createdAt) / 86_400_000)
    const recency = 0.08 / (1 + ageDays / 14)
    const importance = memory.kind === 'fact' ? 0.08 : 0
    return { memory, score: score + recency + importance, lexicalScore: score }
  })

  const matches = scored.filter((item) => item.lexicalScore > 0)
  if (!matches.length) return memories.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
  return matches.sort((a, b) => b.score - a.score).slice(0, limit).map((item) => item.memory)
}
