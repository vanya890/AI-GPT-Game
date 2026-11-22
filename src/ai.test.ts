import { describe, expect, it } from 'vitest'

describe('API URL normalization', () => {
  it('removes trailing slashes', () => {
    const base = 'https://api.example.test/v1///'.replace(/\/+$/, '')
    expect(base + '/chat/completions').toBe('https://api.example.test/v1/chat/completions')
  })
})
