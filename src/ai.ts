import { z } from 'zod'
import type { ChatMessage, Character, MemoryEntry, ProviderSettings } from './types'
import { rankMemories } from './memory-search'

const KEY_STORAGE = 'aigpt.session.apiKey'
const memorySchema = z.object({
  content: z.string().trim().min(1).max(1200),
  kind: z.enum(['event', 'fact']),
}).strict()
export const turnSchema = z.object({
  reply: z.string().trim().min(1).max(12000),
  memories: z.array(memorySchema).max(5),
}).strict()
export type StructuredTurn = z.infer<typeof turnSchema>

export const TURN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    reply: { type: 'string' },
    memories: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          content: { type: 'string' },
          kind: { type: 'string', enum: ['event', 'fact'] },
        },
        required: ['content', 'kind'],
      },
    },
  },
  required: ['reply', 'memories'],
} as const

export function getSessionApiKey() {
  return sessionStorage.getItem(KEY_STORAGE) ?? ''
}

export function setSessionApiKey(value: string) {
  if (value) sessionStorage.setItem(KEY_STORAGE, value)
  else sessionStorage.removeItem(KEY_STORAGE)
}

function isSchemaUnsupported(status: number, detail: string) {
  return [400, 404, 422].includes(status) &&
    /(response_format|json_schema|json_object|structured output|unsupported.*format|unknown.*format)/i.test(detail)
}

function extractContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') throw new Error('Ответ API не является JSON-объектом.')
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || !choices.length) throw new Error('В ответе API отсутствует choices.')
  const first = choices[0] as { finish_reason?: unknown; message?: { content?: unknown } }
  if (first.finish_reason === 'length') throw new Error('Модель оборвала JSON из-за ограничения длины ответа. Увеличьте лимит токенов.')
  if (typeof first.message?.content !== 'string') throw new Error('Ожидался текстовый JSON в choices[0].message.content.')
  return first.message.content
}

async function postCompletion(
  url: string,
  apiKey: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(90000)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const response = await fetch(url, {
    method: 'POST',
    signal: combined,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  })
  const raw = await response.text()
  if (!response.ok) {
    const detail = raw.slice(0, 1200) || response.statusText
    const error = new Error(`API вернул HTTP ${response.status}: ${detail}`)
    Object.assign(error, { status: response.status, detail })
    throw error
  }
  try { return JSON.parse(raw) as unknown }
  catch { throw new Error('API вернул некорректный JSON вместо объекта Chat Completions.') }
}

function parseTurn(raw: string): StructuredTurn {
  let parsed: unknown
  try { parsed = JSON.parse(raw) }
  catch { throw new Error('Ответ модели не является корректным JSON.') }
  const result = turnSchema.safeParse(parsed)
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    throw new Error(`Ответ модели не соответствует контракту: ${issues}`)
  }
  return result.data
}

export async function generateReply(
  settings: ProviderSettings,
  character: Character,
  history: ChatMessage[],
  memories: MemoryEntry[],
  signal?: AbortSignal,
): Promise<StructuredTurn> {
  const apiKey = getSessionApiKey()
  if (!settings.baseUrl.trim() || !settings.model.trim()) throw new Error('Укажите Base URL и название модели в настройках API.')
  if (!apiKey) throw new Error('Введите API-ключ в настройках. Он хранится только в текущей сессии браузера.')

  const baseUrl = settings.baseUrl.trim().replace(/\/+$/, '')
  const latestUserMessage = history.filter((item) => item.role === 'user').slice(-1)[0]?.content ?? ''
  const memoryContext = rankMemories(latestUserMessage, memories, 12).map((item) => `- [${item.kind}] ${item.content}`).join('\n')
  const systemPrompt = [
    'Ты — персонаж интерактивной ролевой игры. Оставайся в роли, сохраняй последовательность характера и событий.',
    'Не описывай действия, мысли или реплики игрока вместо него. Не решай за игрока.',
    'Верни только один JSON-объект, строго соответствующий переданной схеме. Никакого Markdown и текста вне JSON.',
    'Поле reply содержит естественную реплику персонажа. Поле memories содержит только новые, устойчивые и полезные факты или события из текущего обмена. Не выдумывай факты. Если нечего запоминать, верни пустой массив.',
    `Имя: ${character.name}`, `Роль: ${character.role}`, `Описание: ${character.description}`,
    `Личность: ${character.personality}`, `Сцена: ${character.scenario}`,
    memoryContext ? `Известные воспоминания (не повторяй их):\n${memoryContext}` : '',
  ].filter(Boolean).join('\n\n')
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-40).map(({ role, content }) => ({ role, content })),
  ]
  const url = `${baseUrl}/chat/completions`
  const common = { model: settings.model.trim(), messages, temperature: 0.85, stream: false }
  let payload: unknown
  try {
    payload = await postCompletion(url, apiKey, {
      ...common,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'roleplay_turn', strict: true, schema: TURN_JSON_SCHEMA },
      },
    }, signal)
  } catch (error) {
    const e = error as Error & { status?: number; detail?: string }
    if (!e.status || !isSchemaUnsupported(e.status, e.detail ?? e.message)) throw error
    payload = await postCompletion(url, apiKey, {
      ...common,
      response_format: { type: 'json_object' },
    }, signal)
  }

  try { return parseTurn(extractContent(payload)) }
  catch (firstError) {
    // One constrained repair attempt for local models that emit malformed JSON.
    const malformed = extractContent(payload).slice(0, 10000)
    const repaired = await postCompletion(url, apiKey, {
      ...common,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        ...messages,
        { role: 'assistant', content: malformed },
        { role: 'user', content: `Исправь предыдущий ответ. Верни только валидный JSON с обязательными полями reply (строка) и memories (массив объектов content/kind, kind только event или fact). Ошибка: ${(firstError as Error).message}` },
      ],
    }, signal)
    return parseTurn(extractContent(repaired))
  }
}
