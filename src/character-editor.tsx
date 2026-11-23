import { useMemo, useState } from 'react'
import { Check, Code2, MessageSquare, Palette, UserRound, X } from 'lucide-react'
import type { Character, ChatMessage, Conversation, MemoryEntry } from './types'
import { CharacterAvatar } from './character-avatar'

type Tab = 'profile' | 'prompts' | 'appearance' | 'history' | 'raw'

interface Props {
  character: Character
  conversations: Conversation[]
  messages: ChatMessage[]
  memories: MemoryEntry[]
  onClose: () => void
  onSave: (character: Character, conversations: Conversation[], messages: ChatMessage[], memories: MemoryEntry[]) => Promise<void>
}

type RecordValue = Record<string, unknown>
const isRecord = (value: unknown): value is RecordValue => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const pretty = (value: unknown) => JSON.stringify(value ?? {}, null, 2)
const emptyVisualProfile = {
  summary: '', age: '', gender: '', species: '', bodyType: '', hair: '', eyes: '',
  outfit: '', accessories: '', distinguishingFeatures: '', pose: '', expression: '', style: '',
  positiveTags: [] as string[], negativeTags: [] as string[],
}
const asString = (value: unknown) => typeof value === 'string' ? value : ''

function readCardData(character: Character): RecordValue {
  const imported = character.extensions?.importedCard
  if (!isRecord(imported) || !isRecord(imported.raw)) return {}
  const raw = imported.raw
  return isRecord(raw.data) ? raw.data : raw
}

function readRawCard(character: Character): RecordValue {
  const imported = character.extensions?.importedCard
  if (!isRecord(imported) || !isRecord(imported.raw)) {
    return {
      spec: 'chara_card_v2',
      spec_version: '2.0',
      data: {
        name: character.name, description: character.description, personality: character.personality,
        scenario: character.scenario, first_mes: character.greeting, extensions: character.extensions ?? {},
      },
    }
  }
  return imported.raw
}

export function CharacterEditor({ character, conversations, messages, memories, onClose, onSave }: Props) {
  const [tab, setTab] = useState<Tab>('profile')
  const initialData = useMemo(() => readCardData(character), [character])
  const [name, setName] = useState(character.name)
  const [role, setRole] = useState(character.role)
  const [description, setDescription] = useState(character.description)
  const [personality, setPersonality] = useState(character.personality)
  const [scenario, setScenario] = useState(character.scenario)
  const [greeting, setGreeting] = useState(character.greeting)
  const [avatar, setAvatar] = useState(character.avatar)
  const [creatorNotes, setCreatorNotes] = useState(asString(initialData.creator_notes))
  const [exampleDialogue, setExampleDialogue] = useState(asString(initialData.mes_example))
  const [systemPrompt, setSystemPrompt] = useState(asString(initialData.system_prompt))
  const [postHistory, setPostHistory] = useState(asString(initialData.post_history_instructions))
  const [alternateGreetings, setAlternateGreetings] = useState(pretty(initialData.alternate_greetings ?? []))
  const [tags, setTags] = useState(pretty(initialData.tags ?? []))
  const [visual, setVisual] = useState(pretty(character.visualProfile ?? emptyVisualProfile))
  const [extensions, setExtensions] = useState(pretty(initialData.extensions ?? {}))
  const [lorebook, setLorebook] = useState(pretty(character.extensions?.lorebook ?? initialData.character_book ?? { entries: [] }))
  const [rawCard, setRawCard] = useState(pretty(readRawCard(character)))
  const [conversationJson, setConversationJson] = useState(pretty(conversations))
  const [messageJson, setMessageJson] = useState(pretty(messages))
  const [memoryJson, setMemoryJson] = useState(pretty(memories))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    if (!name.trim()) { setError('Имя персонажа обязательно.'); setTab('profile'); return }
    setSaving(true)
    setError('')
    try {
      const parsedRaw: unknown = JSON.parse(rawCard)
      if (!isRecord(parsedRaw)) throw new Error('Исходная карточка должна быть JSON-объектом.')
      const rawData = isRecord(parsedRaw.data) ? parsedRaw.data : parsedRaw
      const parsedVisual: unknown = JSON.parse(visual)
      if (!isRecord(parsedVisual)) throw new Error('Визуальный профиль должен быть JSON-объектом.')
      for (const key of ['summary','age','gender','species','bodyType','hair','eyes','outfit','accessories','distinguishingFeatures','pose','expression','style']) {
        if (typeof parsedVisual[key] !== 'string') throw new Error(`Поле visualProfile.${key} должно быть строкой.`)
      }
      for (const key of ['positiveTags','negativeTags']) {
        if (!Array.isArray(parsedVisual[key]) || !(parsedVisual[key] as unknown[]).every((tag) => typeof tag === 'string')) throw new Error(`Поле visualProfile.${key} должно быть массивом строк.`)
      }
      const parsedExtensions: unknown = JSON.parse(extensions)
      if (!isRecord(parsedExtensions)) throw new Error('Extensions должны быть JSON-объектом.')
      const parsedLorebook: unknown = JSON.parse(lorebook)
      if (!isRecord(parsedLorebook) || (!Array.isArray(parsedLorebook.entries) && !isRecord(parsedLorebook.entries))) throw new Error('Лорбук должен содержать объект или массив entries.')
      const parsedTags: unknown = JSON.parse(tags)
      const parsedGreetings: unknown = JSON.parse(alternateGreetings)
      if (!Array.isArray(parsedTags) || !parsedTags.every((item) => typeof item === 'string')) throw new Error('Tags должны быть JSON-массивом строк.')
      if (!Array.isArray(parsedGreetings) || !parsedGreetings.every((item) => typeof item === 'string')) throw new Error('Alternate greetings должны быть JSON-массивом строк.')
      const parsedConversations: unknown = JSON.parse(conversationJson)
      const parsedMessages: unknown = JSON.parse(messageJson)
      const parsedMemories: unknown = JSON.parse(memoryJson)
      if (!Array.isArray(parsedConversations) || !parsedConversations.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.characterId === 'string' && typeof item.title === 'string' && typeof item.updatedAt === 'number')) throw new Error('Истории должны быть массивом корректных объектов Conversation.')
      if (!Array.isArray(parsedMessages) || !parsedMessages.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.conversationId === 'string' && ['system','user','assistant'].includes(String(item.role)) && typeof item.content === 'string' && typeof item.createdAt === 'number')) throw new Error('Сообщения должны содержать id, conversationId, role, content и createdAt.')
      if (!Array.isArray(parsedMemories) || !parsedMemories.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.conversationId === 'string' && typeof item.characterId === 'string' && typeof item.content === 'string' && ['event','fact'].includes(String(item.kind)) && typeof item.createdAt === 'number')) throw new Error('Память должна содержать корректные записи fact/event.')
      const nextRawData = {
        ...rawData,
        name: name.trim(), role, description, personality, scenario, first_mes: greeting,
        creator_notes: creatorNotes, mes_example: exampleDialogue, system_prompt: systemPrompt,
        post_history_instructions: postHistory, alternate_greetings: parsedGreetings, tags: parsedTags,
        extensions: parsedExtensions,
        character_book: parsedLorebook,
      }
      const nextRaw = isRecord(parsedRaw.data) ? { ...parsedRaw, data: nextRawData } : nextRawData
      const imported = isRecord(character.extensions?.importedCard) ? character.extensions.importedCard : {}
      const nextCharacter: Character = {
        ...character, name: name.trim(), role, description, personality, scenario, greeting, avatar,
        visualProfile: parsedVisual as unknown as Character['visualProfile'],
        extensions: {
          ...parsedExtensions,
          lorebook: parsedLorebook,
          importedCard: { ...imported, raw: nextRaw },
        },
      }
      await onSave(
        nextCharacter,
        parsedConversations as Conversation[],
        parsedMessages as ChatMessage[],
        parsedMemories as MemoryEntry[],
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить изменения.')
    } finally { setSaving(false) }
  }

  const tabs: { id: Tab; label: string; icon: typeof UserRound }[] = [
    { id: 'profile', label: 'Профиль', icon: UserRound },
    { id: 'prompts', label: 'Промпты и сюжет', icon: MessageSquare },
    { id: 'appearance', label: 'Внешность', icon: Palette },
    { id: 'history', label: 'Истории и память', icon: MessageSquare },
    { id: 'raw', label: 'Все данные JSON', icon: Code2 },
  ]

  return <div className="modal-backdrop character-editor-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="modal character-editor-modal" role="dialog" aria-modal="true" aria-labelledby="character-editor-title">
      <header className="modal-heading"><div className="editor-title-wrap"><CharacterAvatar character={{ ...character, name, avatar }} className="avatar"/><div><span className="eyebrow">CHARACTER WORKSHOP</span><h2 id="character-editor-title">Редактор персонажа</h2><p>{character.name} · все изменения сохраняются локально</p></div></div><button className="icon-button" onClick={onClose} aria-label="Закрыть редактор"><X size={19}/></button></header>
      <nav className="character-editor-tabs">{tabs.map(({id,label,icon:Icon})=><button type="button" key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}><Icon size={15}/>{label}</button>)}</nav>
      <div className="character-editor-content">
        {tab === 'profile' && <>
          <div className="creator-section-heading"><span className="eyebrow">IDENTITY</span><strong>Основные сведения</strong></div>
          <div className="form-grid"><label>Имя *<input value={name} onChange={(e)=>setName(e.target.value)}/></label><label>Роль / должность<input value={role} onChange={(e)=>setRole(e.target.value)}/></label><label>Аватар / emoji<input value={avatar} onChange={(e)=>setAvatar(e.target.value)}/></label></div>
          <label>Описание<textarea rows={4} value={description} onChange={(e)=>setDescription(e.target.value)}/></label>
          <label>Личность и характер<textarea rows={6} value={personality} onChange={(e)=>setPersonality(e.target.value)}/></label>
          <label>Сценарий и сюжетная отправная точка<textarea rows={6} value={scenario} onChange={(e)=>setScenario(e.target.value)}/></label>
          <label>Первое сообщение<textarea rows={5} value={greeting} onChange={(e)=>setGreeting(e.target.value)}/></label>
        </>}
        {tab === 'prompts' && <>
          <div className="creator-section-heading"><span className="eyebrow">CHARACTER CARD V2 / V3</span><strong>Скрытые инструкции и примеры</strong><small>Эти поля входят в контекст модели в совместимых приложениях.</small></div>
          <label>Creator notes<textarea rows={4} value={creatorNotes} onChange={(e)=>setCreatorNotes(e.target.value)}/></label>
          <label>Пример диалога · mes_example<textarea rows={8} value={exampleDialogue} onChange={(e)=>setExampleDialogue(e.target.value)}/></label>
          <label>System prompt<textarea rows={8} value={systemPrompt} onChange={(e)=>setSystemPrompt(e.target.value)}/></label>
          <label>Post-history instructions<textarea rows={7} value={postHistory} onChange={(e)=>setPostHistory(e.target.value)}/></label>
          <label>Alternate greetings · JSON<textarea className="tag-input" rows={5} value={alternateGreetings} onChange={(e)=>setAlternateGreetings(e.target.value)}/></label>
          <label>Tags · JSON-массив<textarea className="tag-input" rows={4} value={tags} onChange={(e)=>setTags(e.target.value)}/></label>
          <label>Character Book / Lorebook · JSON<textarea className="tag-input editor-code-area" rows={14} value={lorebook} onChange={(e)=>setLorebook(e.target.value)}/></label>
        </>}
        {tab === 'appearance' && <>
          <div className="creator-section-heading"><span className="eyebrow">VISUAL IDENTITY</span><strong>Полный визуальный профиль</strong><small>Редактируется JSON-объектом, включая новые поля, которых ещё нет в стандартной форме.</small></div>
          <label>Visual profile · JSON<textarea className="tag-input editor-code-area" rows={24} value={visual} onChange={(e)=>setVisual(e.target.value)}/></label>
          <label>Extensions · JSON<textarea className="tag-input editor-code-area" rows={18} value={extensions} onChange={(e)=>setExtensions(e.target.value)}/></label>
        </>}
        {tab === 'history' && <>
          <div className="creator-section-heading"><span className="eyebrow">CONVERSATION DATA</span><strong>Истории, переписки и память</strong><small>Здесь доступны все диалоги персонажа, сообщения и сохранённые воспоминания. Можно изменять, удалять и добавлять записи с сохранением связей по ID.</small></div>
          <label>Истории / Conversation objects · JSON<textarea className="tag-input editor-code-area" rows={12} value={conversationJson} onChange={(e)=>setConversationJson(e.target.value)}/></label>
          <label>Сообщения и история переписки · JSON<textarea className="tag-input editor-code-area" rows={22} value={messageJson} onChange={(e)=>setMessageJson(e.target.value)}/></label>
          <label>Память персонажа · JSON<textarea className="tag-input editor-code-area" rows={16} value={memoryJson} onChange={(e)=>setMemoryJson(e.target.value)}/></label>
        </>}
        {tab === 'raw' && <>
          <div className="creator-section-heading"><span className="eyebrow">POWER USER MODE</span><strong>Полная исходная карточка</strong><small>Редактирование всего JSON целиком. Неизвестные и специфичные поля V2/V3 сохраняются. Невалидный JSON не будет записан.</small></div>
          <label>Character Card JSON<textarea className="tag-input editor-code-area" rows={30} spellCheck={false} value={rawCard} onChange={(e)=>setRawCard(e.target.value)}/></label>
        </>}
        {error && <div className="error-banner editor-error" role="alert">{error}</div>}
      </div>
      <footer className="character-editor-footer"><span>{conversations.length} историй · {messages.length} сообщений · {memories.length} воспоминаний</span><div><button className="secondary-button" onClick={onClose}>Отмена</button><button className="primary-button" disabled={saving} onClick={()=>void save()}><Check size={16}/>{saving?'Сохраняю...':'Сохранить изменения'}</button></div></footer>
    </section>
  </div>
}
