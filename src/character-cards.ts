import { unzipSync, zipSync } from 'fflate'
import type { Character } from './types'

const MAX_CARD_SIZE = 25 * 1024 * 1024
const MAX_ASSET_SIZE = 15 * 1024 * 1024
const encoder = new TextEncoder()
const decoder = new TextDecoder()

type AnyRecord = Record<string, unknown>
type CardVersion = 'v2' | 'v3'

function isRecord(value: unknown): value is AnyRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value.replace(/\s/g, ''))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function dataUrl(bytes: Uint8Array, mime = 'image/png'): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`
}

function parseDataUrl(value: string): Uint8Array | null {
  const match = value.match(/^data:[^;,]+;base64,(.+)$/s)
  return match ? base64ToBytes(match[1]) : null
}

function importedMetadata(character: Character): AnyRecord {
  const metadata = character.extensions?.importedCard
  return isRecord(metadata) ? metadata : {}
}

function originalRoot(character: Character): AnyRecord {
  const raw = importedMetadata(character).raw
  return isRecord(raw) ? raw : {}
}

function originalData(character: Character): AnyRecord {
  const root = originalRoot(character)
  return isRecord(root.data) ? root.data : root
}

function normalizeCharacter(raw: unknown, avatarImage?: string): Character {
  if (!isRecord(raw)) throw new Error('Файл персонажа должен содержать JSON-объект.')
  const data = isRecord(raw.data) ? raw.data : raw
  if (typeof data.name !== 'string' || !data.name.trim()) {
    throw new Error('В карточке отсутствует обязательное имя персонажа.')
  }
  const tags = Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string') : []
  const extensions = isRecord(data.extensions) ? data.extensions : {}
  const importedCard = {
    raw,
    spec: typeof raw.spec === 'string' ? raw.spec : 'legacy',
    specVersion: typeof raw.spec_version === 'string' ? raw.spec_version : '1.0',
    creatorNotes: typeof data.creator_notes === 'string' ? data.creator_notes : '',
    avatarImage: avatarImage ?? '',
    assets: {},
  }
  const characterExtensions = { ...extensions, importedCard }
  return {
    id: crypto.randomUUID(),
    name: data.name.trim(),
    role: typeof data.role === 'string' ? data.role : tags.slice(0, 3).join(', ') || 'Персонаж',
    description: typeof data.description === 'string' ? data.description : '',
    personality: typeof data.personality === 'string' ? data.personality : '',
    scenario: typeof data.scenario === 'string' ? data.scenario : '',
    greeting: typeof data.first_mes === 'string' ? data.first_mes : '',
    avatar: '✨',
    createdAt: Date.now(),
    extensions: characterExtensions,
    visualProfile: isRecord(extensions.mythos) && isRecord(extensions.mythos.visualProfile)
      ? extensions.mythos.visualProfile as unknown as Character['visualProfile']
      : undefined,
  }
}

function buildCard(character: Character, version: CardVersion): AnyRecord {
  const root = originalRoot(character)
  const data = originalData(character)
  const cardData: AnyRecord = {
    ...data,
    name: character.name,
    role: character.role,
    description: character.description,
    personality: character.personality,
    scenario: character.scenario,
    first_mes: character.greeting,
    extensions: {
      ...(isRecord(data.extensions) ? data.extensions : {}),
      ...(character.visualProfile ? {
        mythos: {
          ...(isRecord(data.extensions) && isRecord(data.extensions.mythos) ? data.extensions.mythos : {}),
          visualProfile: character.visualProfile,
        },
      } : {}),
    },
    ...(character.visualProfile ? { tags: [...new Set([
      ...(Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string') : []),
      ...character.visualProfile.positiveTags,
    ])] } : {}),
  }
  const lorebook = character.extensions?.lorebook
  if (lorebook) cardData.character_book = normalizeLorebookForCard(lorebook)
  const nextRoot: AnyRecord = {
    ...root,
    spec: version === 'v3' ? 'chara_card_v3' : 'chara_card_v2',
    spec_version: version === 'v3' ? '3.0' : '2.0',
    data: cardData,
  }
  if (version === 'v2') {
    delete cardData.nickname
    delete cardData.group_only_greetings
    delete cardData.assets
    delete cardData.creator_notes_multilingual
    delete cardData.source
    delete cardData.creation_date
    delete cardData.modification_date
  }
  return nextRoot
}

function normalizeLorebookForCard(raw: unknown): AnyRecord {
  if (!isRecord(raw)) return { entries: [] }
  const sourceEntries = Array.isArray(raw.entries)
    ? raw.entries
    : isRecord(raw.entries)
      ? Object.entries(raw.entries).map(([key, value], index) => ({ uid: Number.isFinite(Number(key)) ? Number(key) : index, ...(isRecord(value) ? value : {}) }))
      : []
  return {
    ...raw,
    entries: sourceEntries.filter(isRecord).map((entry) => ({
      ...entry,
      keys: Array.isArray(entry.keys) ? entry.keys : Array.isArray(entry.key) ? entry.key : [],
      secondary_keys: Array.isArray(entry.secondary_keys) ? entry.secondary_keys : Array.isArray(entry.keysecondary) ? entry.keysecondary : [],
      enabled: typeof entry.enabled === 'boolean' ? entry.enabled : entry.disable !== true,
    })),
  }
}

export interface LorebookEntryView {
  uid: number
  keys: string[]
  secondaryKeys: string[]
  comment: string
  content: string
  enabled: boolean
  constant: boolean
}

export function getLorebookEntries(character: Character): LorebookEntryView[] {
  const imported = originalData(character).character_book
  const raw = character.extensions?.lorebook ?? imported
  if (!isRecord(raw)) return []
  const entries = normalizeLorebookForCard(raw).entries as unknown[]
  return entries.filter(isRecord).map((entry, index) => ({
    uid: typeof entry.uid === 'number' ? entry.uid : index,
    keys: Array.isArray(entry.keys) ? entry.keys.filter((key): key is string => typeof key === 'string') : [],
    secondaryKeys: Array.isArray(entry.secondary_keys) ? entry.secondary_keys.filter((key): key is string => typeof key === 'string') : [],
    comment: typeof entry.comment === 'string' ? entry.comment : '',
    content: typeof entry.content === 'string' ? entry.content : '',
    enabled: entry.enabled !== false,
    constant: entry.constant === true,
  }))
}

export async function importCharacterFile(file: File): Promise<Character> {
  if (file.size > MAX_CARD_SIZE) throw new Error('Файл слишком большой. Максимальный размер карточки — 25 МБ.')
  const name = file.name.toLowerCase()
  if (name.endsWith('.png')) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const raw = await decodePngCard(bytes)
    return normalizeCharacter(raw, dataUrl(bytes))
  }
  if (name.endsWith('.charx')) {
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()))
    const cardBytes = archive['card.json']
    if (!cardBytes) throw new Error('CHARX-архив не содержит card.json в корне.')
    const raw = parseJson(decoder.decode(cardBytes))
    const character = normalizeCharacter(raw)
    const assets: Record<string, string> = {}
    for (const [path, bytes] of Object.entries(archive)) {
      if (path.startsWith('assets/') && bytes.length <= MAX_ASSET_SIZE) assets[path] = bytesToBase64(bytes)
    }
    const imported = importedMetadata(character)
    const avatarAsset = findAvatarAsset(raw, assets)
    character.extensions = {
      ...(character.extensions ?? {}),
      importedCard: { ...imported, assets, avatarImage: avatarAsset ? dataUrl(base64ToBytes(avatarAsset)) : '' },
    }
    return character
  }
  if (name.endsWith('.txt')) {
    const text = (await file.text()).replace(/^\uFEFF/, '').trim()
    if (!text) throw new Error('Текстовый файл пуст.')
    const sections: Record<string, string[]> = {}
    let current = ''
    for (const line of text.split(/\r?\n/)) {
      const heading = line.match(/^\s*(name|role|description|personality|scenario|first message)\s*:\s*$/i)
      const inline = line.match(/^\s*(name|role)\s*:\s*(.+)$/i)
      if (inline) { sections[inline[1].toLowerCase()] = [inline[2]]; current = ''; continue }
      if (heading) { current = heading[1].toLowerCase(); sections[current] = []; continue }
      if (current) sections[current].push(line)
    }
    const firstLine = text.split(/\r?\n/)[0].replace(/^#+\s*/, '').trim()
    const nameMatch = firstLine.match(/^name\s*:\s*(.+)$/i)
    const value = (key: string) => (sections[key] ?? []).join('\n').trim()
    return normalizeCharacter({
      name: value('name') || nameMatch?.[1] || firstLine,
      role: value('role') || 'Персонаж',
      description: value('description'),
      personality: value('personality'),
      scenario: value('scenario'),
      first_mes: value('first message'),
    })
  }
  if (name.endsWith('.json') || file.type === 'application/json' || file.type === 'text/json') {
    return normalizeCharacter(parseJson(await file.text()))
  }
  throw new Error('Поддерживаются Character Card JSON, PNG, CHARX и текстовый TXT.')
}

function parseJson(text: string): unknown {
  try { return JSON.parse(text) }
  catch { throw new Error('Файл содержит некорректный JSON.') }
}

function findAvatarAsset(raw: unknown, assets: Record<string, string>): string | null {
  if (!isRecord(raw) || !isRecord(raw.data) || !Array.isArray(raw.data.assets)) return null
  const avatar = raw.data.assets.find((asset) => isRecord(asset) && asset.type === 'icon' && (asset.name === 'main' || !asset.name))
  if (!isRecord(avatar) || typeof avatar.uri !== 'string') return null
  const path = avatar.uri.replace(/^embeded:\/\//, '')
  return assets[path] ?? null
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Браузер не поддерживает чтение сжатых PNG-метаданных.')
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function decodePngText(type: string, chunk: Uint8Array): Promise<{ key: string; value: string } | null> {
  const zero = chunk.indexOf(0)
  if (zero < 1) return null
  const key = decoder.decode(chunk.subarray(0, zero))
  if (type === 'tEXt') return { key, value: decoder.decode(chunk.subarray(zero + 1)) }
  if (type === 'zTXt') {
    if (chunk[zero + 1] !== 0) return null
    return { key, value: decoder.decode(await inflate(chunk.subarray(zero + 2))) }
  }
  if (type === 'iTXt') {
    const flag = chunk[zero + 1]
    let cursor = zero + 3
    const languageEnd = chunk.indexOf(0, cursor)
    if (languageEnd < 0) return null
    cursor = chunk.indexOf(0, languageEnd + 1) + 1
    if (cursor <= 0) return null
    const text = chunk.subarray(cursor)
    return { key, value: decoder.decode(flag === 1 ? await inflate(text) : text) }
  }
  return null
}

async function decodePngCard(bytes: Uint8Array): Promise<unknown> {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 20 || signature.some((value, index) => bytes[index] !== value)) {
    throw new Error('Файл не является корректным PNG.')
  }
  const found: Record<string, string> = {}
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 4)
    const length = view.getUint32(0)
    if (length > MAX_CARD_SIZE || offset + 12 + length > bytes.length) throw new Error('Повреждённый PNG: некорректная длина блока.')
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8))
    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const text = await decodePngText(type, bytes.subarray(offset + 8, offset + 8 + length))
      if (text && (text.key === 'chara' || text.key === 'ccv3')) found[text.key] = text.value
    }
    offset += 12 + length
    if (type === 'IEND') break
  }
  const payload = found.ccv3 ?? found.chara
  if (!payload) throw new Error('В PNG не найдена карточка Tavern (chara/ccv3).')
  try {
    const decoded = decoder.decode(base64ToBytes(payload))
    return JSON.parse(decoded)
  } catch {
    throw new Error('PNG содержит повреждённые метаданные карточки персонажа.')
  }
}

function crc32(bytes: Uint8Array): number {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320)
  }
  return (crc ^ -1) >>> 0
}

function pngChunk(type: string, payload: Uint8Array): Uint8Array {
  const typeBytes = encoder.encode(type)
  const body = new Uint8Array(typeBytes.length + payload.length)
  body.set(typeBytes)
  body.set(payload, 4)
  const output = new Uint8Array(payload.length + 12)
  const view = new DataView(output.buffer)
  view.setUint32(0, payload.length)
  output.set(body, 4)
  view.setUint32(output.length - 4, crc32(body))
  return output
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) { output.set(part, offset); offset += part.length }
  return output
}

export async function exportCharacterPng(character: Character): Promise<Blob> {
  const avatar = importedMetadata(character).avatarImage
  const source = typeof avatar === 'string' ? parseDataUrl(avatar) : null
  if (!source) throw new Error('Для экспорта PNG-карточки сначала импортируйте PNG-аватар вместе с карточкой.')
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (signature.some((value, index) => source[index] !== value)) throw new Error('Исходный аватар больше не является PNG.')
  const parts: Uint8Array[] = [source.subarray(0, 8)]
  const metadataV2 = encoder.encode('chara\0' + bytesToBase64(encoder.encode(JSON.stringify(buildCard(character, 'v2')))))
  const metadataV3 = encoder.encode('ccv3\0' + bytesToBase64(encoder.encode(JSON.stringify(buildCard(character, 'v3')))))
  let offset = 8
  let inserted = false
  while (offset + 12 <= source.length) {
    const length = new DataView(source.buffer, source.byteOffset + offset, 4).getUint32(0)
    const type = decoder.decode(source.subarray(offset + 4, offset + 8))
    if (offset + 12 + length > source.length) throw new Error('Исходный PNG повреждён.')
    const chunk = source.subarray(offset, offset + 12 + length)
    if (type === 'IEND') {
      parts.push(pngChunk('tEXt', metadataV2), pngChunk('tEXt', metadataV3), chunk)
      inserted = true
    } else {
      const metadataChunk = ['tEXt', 'zTXt', 'iTXt'].includes(type)
      const payload = source.subarray(offset + 8, offset + 8 + length)
      const separator = payload.indexOf(0)
      const keyword = separator >= 0 ? decoder.decode(payload.subarray(0, separator)) : ''
      if (!metadataChunk || !['chara', 'ccv3'].includes(keyword)) parts.push(chunk)
    }
    offset += 12 + length
  }
  if (!inserted) throw new Error('Исходный PNG не содержит завершающий блок IEND.')
  return new Blob([joinBytes(parts)], { type: 'image/png' })
}

export function exportCharacterCard(character: Character, version: CardVersion = 'v2'): Blob {
  return new Blob([JSON.stringify(buildCard(character, version), null, 2)], { type: 'application/json' })
}

export function exportCharacterText(character: Character): Blob {
  const text = [
    `Name: ${character.name}`,
    `Role: ${character.role}`,
    '',
    'Description:',
    character.description,
    '',
    'Personality:',
    character.personality,
    '',
    'Scenario:',
    character.scenario,
    '',
    'First message:',
    character.greeting,
  ].join('\n')
  return new Blob([text], { type: 'text/plain;charset=utf-8' })
}

export function exportCharacterCharx(character: Character): Blob {
  const card = buildCard(character, 'v3')
  const importedAssets = importedMetadata(character).assets
  const files: Record<string, Uint8Array> = { 'card.json': encoder.encode(JSON.stringify(card, null, 2)) }
  if (isRecord(importedAssets)) {
    for (const [path, encoded] of Object.entries(importedAssets)) {
      if (typeof encoded === 'string' && path.startsWith('assets/')) {
        const bytes = base64ToBytes(encoded)
        if (bytes.length <= MAX_ASSET_SIZE) files[path] = bytes
      }
    }
  }
  return new Blob([zipSync(files)], { type: 'application/zip' })
}

export function importLorebookFile(file: File): Promise<unknown> {
  return file.text().then((text) => {
    const raw = parseJson(text)
    if (!isRecord(raw) || (!Array.isArray(raw.entries) && !isRecord(raw.entries))) {
      throw new Error('Не распознан формат Lorebook / SillyTavern World Info.')
    }
    return raw
  })
}

export function exportCharacterLorebook(character: Character): Blob {
  const raw = character.extensions?.lorebook ?? originalData(character).character_book
  const book = normalizeLorebookForCard(raw)
  const entries: Record<string, unknown> = {}
  for (const [index, entry] of (book.entries as unknown[]).entries()) {
    if (!isRecord(entry)) continue
    const keys = Array.isArray(entry.keys) ? entry.keys : []
    entries[String(index)] = {
      ...entry,
      uid: typeof entry.uid === 'number' ? entry.uid : index,
      key: keys,
      keysecondary: Array.isArray(entry.secondary_keys) ? entry.secondary_keys : [],
      content: typeof entry.content === 'string' ? entry.content : '',
      comment: typeof entry.comment === 'string' ? entry.comment : '',
      constant: entry.constant === true,
      selective: entry.selective === true,
      selectiveLogic: typeof entry.selectiveLogic === 'number' ? entry.selectiveLogic : 0,
      order: typeof entry.order === 'number' ? entry.order : 100,
      disable: entry.enabled === false,
      position: typeof entry.position === 'number' ? entry.position : 0,
      extensions: isRecord(entry.extensions) ? entry.extensions : {},
    }
  }
  return new Blob([JSON.stringify({ ...book, entries }, null, 2)], { type: 'application/json' })
}

export function attachLorebook(character: Character, lorebook: unknown): Character {
  return { ...character, extensions: { ...(character.extensions ?? {}), lorebook } }
}
