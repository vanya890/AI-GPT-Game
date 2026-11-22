import { describe, expect, it } from 'vitest'
import { rankMemories } from './memory-search'
import type { MemoryEntry } from './types'

const makeMemory = (id: string, content: string, kind: 'event' | 'fact' = 'event'): MemoryEntry => ({
  id, content, kind, characterId: 'character', conversationId: 'conversation', createdAt: Date.now(),
})

describe('Local memory retrieval', () => {
  it('ranks lexical matches above unrelated recent memories', () => {
    const relevant = makeMemory('relevant', 'Игрок подарил Элианне серебряное кольцо.')
    const unrelated = makeMemory('unrelated', 'Сегодня на площади начался дождь.')
    expect(rankMemories('Что Элианна получила в подарок?', [unrelated, relevant])[0].id).toBe('relevant')
  })

  it('returns recent memories when query has no lexical match', () => {
    const older = { ...makeMemory('older', 'Старое событие'), createdAt: 1 }
    const newer = makeMemory('newer', 'Совершенно другое событие')
    expect(rankMemories('несуществующий запрос', [older, newer])[0].id).toBe('newer')
  })

  it('returns an empty list for an empty collection or zero limit', () => {
    expect(rankMemories('тест', [])).toEqual([])
    expect(rankMemories('тест', [makeMemory('one', 'тест')], 0)).toEqual([])
  })
})
