import type { ChatMessage, Character, MemoryEntry, ProviderSettings } from './types'

const KEY_STORAGE = 'aigpt.session.apiKey'

export function getSessionApiKey() {
  return sessionStorage.getItem(KEY_STORAGE) ?? ''
}

export function setSessionApiKey(value: string) {
  if (value) sessionStorage.setItem(KEY_STORAGE, value)
  else sessionStorage.removeItem(KEY_STORAGE)
}

export async function generateReply(
  settings: ProviderSettings,
  character: Character,
  history: ChatMessage[],
  memories: MemoryEntry[],
  signal?: AbortSignal,
): Promise<string> {
  const apiKey = getSessionApiKey()
  if (!settings.baseUrl.trim() || !settings.model.trim()) {
    throw new Error('Укажите Base URL и название модели в настройках API.')
  }
  if (!apiKey) throw new Error('Введите API-ключ в настройках. Он хранится только в текущей сессии браузера.')

  const baseUrl = settings.baseUrl.trim().replace(/\/+$/, '')
  const memoryContext = memories.slice(-8).map((item) => `- ${item.content}`).join('\n')
  const systemPrompt = [
    'Ты — персонаж интерактивной ролевой игры. Оставайся в роли, сохраняй последовательность характера и событий.',
    'Не описывай действия, мысли или реплики игрока вместо него. Не решай за игрока.',
    'Реагируй на контекст сцены, проявляй инициативу и естественные эмоции. Не превращай ответ в анкету.',
    `Имя: ${character.name}`,
    `Роль: ${character.role}`,
    `Описание: ${character.description}`,
    `Личность: ${character.personality}`,
    `Сцена: ${character.scenario}`,
    memoryContext ? `Важные воспоминания:\n${memoryContext}` : '',
  ].filter(Boolean).join('\n\n')

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model.trim(),
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.map(({ role, content }) => ({ role, content })),
      ],
      temperature: 0.85,
      stream: false,
    }),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`API вернул HTTP ${response.status}: ${detail.slice(0, 300) || response.statusText}`)
  }

  const data: unknown = await response.json()
  const content = (data as { choices?: { message?: { content?: unknown } }[] })
    .choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('API вернул пустой или несовместимый ответ. Ожидалось choices[0].message.content.')
  }
  return content.trim()
}
