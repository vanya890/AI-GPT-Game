import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowLeft, BookOpen, Bot, Check, ChevronDown, CircleHelp, Code2, Compass, Copy, Edit3, Eye, Home, Library, MessageCircle, Plus, Send, Settings2, Shield, Sparkles, Trash2, UserRound, X } from 'lucide-react'
import { db, seedCharacters } from './db'
import { exportBackup, importBackup } from './backup'
import { attachLorebook, exportCharacterCard, exportCharacterCharx, exportCharacterLorebook, exportCharacterPng, exportCharacterText, importCharacterFile, importLorebookFile } from './character-cards'
import { CharacterInspector } from './character-inspector'
import { CharacterEditor } from './character-editor'
import { CharacterAvatar } from './character-avatar'
import { generateCharacterDraft, generateReply, getSessionApiKey, setSessionApiKey } from './ai'
import type { Character, CharacterVisualProfile, ChatMessage, Conversation, MemoryEntry, ProviderSettings } from './types'

const defaultSettings: ProviderSettings = { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }
const makeId = () => crypto.randomUUID()
const emptyVisualDraft = {
  summary: '', age: '', gender: '', species: '', bodyType: '', hair: '', eyes: '',
  outfit: '', accessories: '', distinguishingFeatures: '', pose: '', expression: '', style: '',
  positiveTags: '', negativeTags: '',
}
const parseTags = (value: string) => [...new Set(value.split(/[\n,]+/).map((tag) => tag.trim().replace(/^#/, '')).filter(Boolean))]


export default function App() {
  const [characters, setCharacters] = useState<Character[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [view, setView] = useState<'home' | 'characters' | 'worlds' | 'chat'>('home')
  const [chatReturnView, setChatReturnView] = useState<'home' | 'characters' | 'worlds'>('characters')
  const [activeCharacter, setActiveCharacter] = useState<Character | null>(null)
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [memories, setMemories] = useState<MemoryEntry[]>([])
  const [settings, setSettings] = useState<ProviderSettings>(() => {
    try { return { ...defaultSettings, ...JSON.parse(localStorage.getItem('aigpt.provider') ?? '{}') } }
    catch { return defaultSettings }
  })
  const [apiKey, setApiKey] = useState(getSessionApiKey)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [mobileChat, setMobileChat] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null)
  const [editorConversations, setEditorConversations] = useState<Conversation[]>([])
  const [editorMessages, setEditorMessages] = useState<ChatMessage[]>([])
  const [editorMemories, setEditorMemories] = useState<MemoryEntry[]>([])
  const [libraryToolsOpen, setLibraryToolsOpen] = useState(false)
  const [newCharacter, setNewCharacter] = useState({ name: '', role: '', description: '', personality: '', scenario: '', greeting: '' })
  const [creatorMode, setCreatorMode] = useState<'manual' | 'ai'>('manual')
  const [characterIdea, setCharacterIdea] = useState('')
  const [generatingCharacter, setGeneratingCharacter] = useState(false)
  const [creatorError, setCreatorError] = useState('')
  const [visualDraft, setVisualDraft] = useState(emptyVisualDraft)
  const bottomRef = useRef<HTMLDivElement>(null)
  const characterFileRef = useRef<HTMLInputElement>(null)
  const backupFileRef = useRef<HTMLInputElement>(null)
  const lorebookFileRef = useRef<HTMLInputElement>(null)
  const avatarFileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void seedCharacters().then(async () => { setCharacters(await db.characters.orderBy('createdAt').toArray()); setConversations(await db.conversations.orderBy('updatedAt').reverse().toArray()) })
  }, [])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, busy])
  useEffect(() => { localStorage.setItem('aigpt.provider', JSON.stringify(settings)) }, [settings])

  useEffect(() => {
    if (!settingsOpen && !createOpen && !libraryToolsOpen && !inspectorOpen) return
    function handleModalKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (libraryToolsOpen) setLibraryToolsOpen(false)
      else if (settingsOpen) setSettingsOpen(false)
      else if (createOpen) setCreateOpen(false)
      else if (inspectorOpen) setInspectorOpen(false)
    }
    window.addEventListener('keydown', handleModalKeyDown)
    return () => window.removeEventListener('keydown', handleModalKeyDown)
  }, [settingsOpen, createOpen, libraryToolsOpen, inspectorOpen])

  const activeConversation = useMemo(() => conversation, [conversation])

  async function openConversation(current: Conversation) {
    const character = await db.characters.get(current.characterId)
    if (!character) { setError('Персонаж этого диалога не найден.'); return }
    setActiveCharacter(character)
    setConversation(current)
    setChatReturnView(view === 'chat' ? 'characters' : view)
    setView('chat')
    setMobileChat(true)
    setError('')
    const history = await db.messages.where('conversationId').equals(current.id).sortBy('createdAt')
    setMessages(history)
    const memory = await db.memories.where('characterId').equals(character.id).sortBy('createdAt')
    setMemories(memory)
  }

  async function openCharacter(character: Character) {
    const existing = await db.conversations.where('characterId').equals(character.id).sortBy('updatedAt')
    const current = existing[existing.length - 1] ?? { id: makeId(), characterId: character.id, title: 'Новая история', updatedAt: Date.now() }
    if (!existing.length) await db.conversations.add(current)
    setConversations(await db.conversations.orderBy('updatedAt').reverse().toArray())
    await openConversation(current)
  }

  async function sendMessage() {
    if (!draft.trim() || !activeCharacter || !activeConversation || busy) return
    const text = draft.trim()
    setDraft('')
    setError('')
    const userMessage: ChatMessage = { id: makeId(), conversationId: activeConversation.id, role: 'user', content: text, createdAt: Date.now() }
    const nextHistory = [...messages, userMessage]
    setMessages(nextHistory)
    await db.messages.add(userMessage)
    await db.conversations.update(activeConversation.id, { updatedAt: Date.now() })
    setConversations(await db.conversations.orderBy('updatedAt').reverse().toArray())
    setBusy(true)
    try {
      const turn = await generateReply(settings, activeCharacter, nextHistory.slice(-40), memories)
      const assistantMessage: ChatMessage = { id: makeId(), conversationId: activeConversation.id, role: 'assistant', content: turn.reply, createdAt: Date.now() }
      setMessages((current) => [...current, assistantMessage])
      await db.messages.add(assistantMessage)
      const known = new Set(memories.map((item) => item.content.trim().toLocaleLowerCase()))
      const newMemories: MemoryEntry[] = turn.memories
        .filter((item) => !known.has(item.content.trim().toLocaleLowerCase()))
        .map((item) => ({
          id: makeId(), conversationId: activeConversation.id, characterId: activeCharacter.id,
          content: item.content, kind: item.kind, createdAt: Date.now(),
        }))
      if (newMemories.length) {
        await db.memories.bulkAdd(newMemories)
        setMemories((current) => [...current, ...newMemories])
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось получить ответ от API.')
    } finally { setBusy(false) }
  }

  async function generateCharacterWithAi() {
    if (!characterIdea.trim() || generatingCharacter) return
    setGeneratingCharacter(true)
    setCreatorError('')
    try {
      const draft = await generateCharacterDraft(settings, characterIdea)
      setNewCharacter({
        name: draft.name, role: draft.role, description: draft.description,
        personality: draft.personality, scenario: draft.scenario, greeting: draft.greeting,
      })
      setVisualDraft({
        ...draft.visualProfile,
        positiveTags: draft.visualProfile.positiveTags.join(', '),
        negativeTags: draft.visualProfile.negativeTags.join(', '),
      })
      setCreatorError('')
    } catch (cause) {
      setCreatorError(cause instanceof Error ? cause.message : 'Не удалось сгенерировать персонажа.')
    } finally { setGeneratingCharacter(false) }
  }

  async function createCharacter() {
    if (!newCharacter.name.trim()) return
    const visualProfile: CharacterVisualProfile = {
      ...visualDraft,
      positiveTags: parseTags(visualDraft.positiveTags),
      negativeTags: parseTags(visualDraft.negativeTags),
    }
    const character: Character = {
      ...newCharacter, id: makeId(), avatar: '✨', createdAt: Date.now(), visualProfile,
      role: newCharacter.role || 'Персонаж', description: newCharacter.description || 'Новый персонаж.',
      personality: newCharacter.personality || 'Самостоятельная личность, реагирующая на происходящее.',
      scenario: newCharacter.scenario || 'Первая встреча с игроком.', greeting: newCharacter.greeting || 'Привет. Кто ты?',
    }
    await db.characters.add(character)
    setCharacters((current) => [...current, character])
    setView('characters')
    setCreateOpen(false)
    setNewCharacter({ name: '', role: '', description: '', personality: '', scenario: '', greeting: '' })
    setVisualDraft(emptyVisualDraft)
    setCharacterIdea('')
    setCreatorMode('manual')
  }

  async function openCharacterEditor(character: Character) {
    const chats = await db.conversations.where('characterId').equals(character.id).sortBy('updatedAt')
    const chatIds = chats.map((chat) => chat.id)
    const [history, memory] = await Promise.all([
      chatIds.length ? db.messages.where('conversationId').anyOf(chatIds).sortBy('createdAt') : Promise.resolve([] as ChatMessage[]),
      db.memories.where('characterId').equals(character.id).sortBy('createdAt'),
    ])
    setEditorConversations(chats)
    setEditorMessages(history)
    setEditorMemories(memory)
    setEditingCharacter(character)
  }

  async function saveCharacterEditor(updated: Character, chats: Conversation[], history: ChatMessage[], memory: MemoryEntry[]) {
    const chatIds = new Set(chats.map((chat) => chat.id))
    if (chats.some((chat) => chat.characterId !== updated.id)) throw new Error('Нельзя привязать к персонажу чужую историю.')
    if (new Set(chats.map((chat) => chat.id)).size !== chats.length || new Set(history.map((item) => item.id)).size !== history.length || new Set(memory.map((item) => item.id)).size !== memory.length) throw new Error('В редакторе обнаружены повторяющиеся ID.')
    if (history.some((message) => !chatIds.has(message.conversationId))) throw new Error('Каждое сообщение должно ссылаться на историю этого персонажа.')
    if (memory.some((entry) => entry.characterId !== updated.id || !chatIds.has(entry.conversationId))) throw new Error('Каждое воспоминание должно ссылаться на персонажа и его историю.')
    const oldChats = await db.conversations.where('characterId').equals(updated.id).toArray()
    const oldChatIds = new Set(oldChats.map((chat) => chat.id))
    const [conflictingChats, conflictingMessages, conflictingMemories] = await Promise.all([
      db.conversations.bulkGet(chats.map((item) => item.id)),
      db.messages.bulkGet(history.map((item) => item.id)),
      db.memories.bulkGet(memory.map((item) => item.id)),
    ])
    if (conflictingChats.some((item) => item && !oldChatIds.has(item.id))) throw new Error('ID истории уже используется другим персонажем.')
    if (conflictingMessages.some((item) => item && !oldChatIds.has(item.conversationId))) throw new Error('ID сообщения уже используется в другой истории.')
    if (conflictingMemories.some((item) => item && item.characterId !== updated.id)) throw new Error('ID воспоминания уже используется другим персонажем.')
    await db.transaction('rw', db.characters, db.conversations, db.messages, db.memories, async () => {
      await db.characters.put(updated)
      const oldChats = await db.conversations.where('characterId').equals(updated.id).toArray()
      const oldIds = oldChats.map((chat) => chat.id)
      if (oldIds.length) await db.messages.where('conversationId').anyOf(oldIds).delete()
      await db.conversations.where('characterId').equals(updated.id).delete()
      await db.memories.where('characterId').equals(updated.id).delete()
      if (chats.length) await db.conversations.bulkPut(chats)
      if (history.length) await db.messages.bulkPut(history)
      if (memory.length) await db.memories.bulkPut(memory)
    })
    setCharacters((items) => items.map((item) => item.id === updated.id ? updated : item))
    setConversations(await db.conversations.orderBy('updatedAt').reverse().toArray())
    if (activeCharacter?.id === updated.id) setActiveCharacter(updated)
    if (conversation?.characterId === updated.id) {
      const retained = chats.find((chat) => chat.id === conversation.id) ?? null
      setConversation(retained)
      setMessages(retained ? history.filter((message) => message.conversationId === retained.id) : [])
      setMemories(memory)
    }
    setEditingCharacter(null)
  }

  async function cloneCharacter(character: Character) {
    const clone: Character = {
      ...character, id: makeId(), name: `${character.name} (копия)`, createdAt: Date.now(),
      extensions: character.extensions ? structuredClone(character.extensions) : undefined,
      visualProfile: character.visualProfile ? structuredClone(character.visualProfile) : undefined,
    }
    await db.characters.add(clone)
    setCharacters((items) => [...items, clone])
  }

  async function copyCharacter(character: Character) {
    try {
      const card = await exportCharacterCard(character, 'v3').text()
      await navigator.clipboard.writeText(card)
      setError(`Карточка «${character.name}» скопирована в буфер обмена.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось скопировать карточку. Проверьте разрешение браузера на буфер обмена.')
    }
  }

  async function removeCharacter(character: Character) {
    if (!confirm(`Удалить персонажа «${character.name}» и его локальные диалоги?`)) return
    const chats = await db.conversations.where('characterId').equals(character.id).toArray()
    await db.transaction('rw', db.characters, db.conversations, db.messages, db.memories, async () => {
      await db.characters.delete(character.id)
      for (const chat of chats) {
        await db.messages.where('conversationId').equals(chat.id).delete()
        await db.memories.where('conversationId').equals(chat.id).delete()
        await db.conversations.delete(chat.id)
      }
    })
    setCharacters((current) => current.filter((item) => item.id !== character.id))
    setConversations(await db.conversations.orderBy('updatedAt').reverse().toArray())
    if (activeCharacter?.id === character.id) {
      setActiveCharacter(null); setConversation(null); setMessages([]); setMobileChat(false)
    }
  }

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function handleCharacterImport(file?: File) {
    if (!file) return
    try {
      const character = await importCharacterFile(file)
      await db.characters.add(character)
      setCharacters((current) => [...current, character])
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось импортировать карточку.')
    } finally {
      if (characterFileRef.current) characterFileRef.current.value = ''
    }
  }

  async function handleAvatarImport(file?: File) {
    if (!file || !activeCharacter) return
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('PNG-аватар не должен превышать 15 МБ.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const signature = [137, 80, 78, 71, 13, 10, 26, 10]
      if (signature.some((value, index) => bytes[index] !== value)) throw new Error('Для PNG-карточки требуется настоящий PNG-файл.')
      const avatarImage = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Не удалось прочитать изображение.'))
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Не удалось прочитать изображение.'))
        reader.readAsDataURL(file)
      })
      const current = activeCharacter.extensions?.importedCard
      const importedCard = current && typeof current === 'object' ? current as Record<string, unknown> : { raw: {} }
      const updated = { ...activeCharacter, extensions: { ...(activeCharacter.extensions ?? {}), importedCard: { ...importedCard, avatarImage } } }
      await db.characters.put(updated)
      setActiveCharacter(updated)
      setCharacters((items) => items.map((item) => item.id === updated.id ? updated : item))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось загрузить PNG-аватар.')
    } finally {
      if (avatarFileRef.current) avatarFileRef.current.value = ''
    }
  }

  async function handleLorebookImport(file?: File) {
    if (!file || !activeCharacter) return
    try {
      const lorebook = await importLorebookFile(file)
      const updated = attachLorebook(activeCharacter, lorebook)
      await db.characters.put(updated)
      setActiveCharacter(updated)
      setCharacters((current) => current.map((item) => item.id === updated.id ? updated : item))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось импортировать лорбук.')
    } finally {
      if (lorebookFileRef.current) lorebookFileRef.current.value = ''
    }
  }

  async function handleBackupImport(file?: File) {
    if (!file) return
    try {
      if (!confirm('Восстановление заменит все текущие локальные данные. Продолжить?')) return
      await importBackup(file)
      setActiveCharacter(null)
      setConversation(null)
      setMessages([])
      setMemories([])
      setMobileChat(false)
      setCharacters(await db.characters.orderBy('createdAt').toArray())
      setConversations(await db.conversations.orderBy('updatedAt').reverse().toArray())
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось восстановить резервную копию.')
    } finally {
      if (backupFileRef.current) backupFileRef.current.value = ''
    }
  }

  async function handleBackupExport() {
    try { downloadBlob(await exportBackup(), `ai-gpt-game-backup-${new Date().toISOString().slice(0, 10)}.json`) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось создать резервную копию.') }
  }

  function saveApiSettings() {
    localStorage.setItem('aigpt.provider', JSON.stringify(settings))
    setSessionApiKey(apiKey)
    setSettingsOpen(false)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Sparkles size={19} /></div><div><strong>MYTHOS</strong><span>AI ROLEPLAY ENGINE</span></div></div>
        <div className="topbar-right"><span className="local-badge"><span /> LOCAL SAVE</span><button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Настройки API"><Settings2 size={19} /></button><div className="profile-dot">U</div></div>
      </header>
      <main className={`workspace ${mobileChat ? 'chat-open' : ''}`}>
        <aside className="sidebar">
          <div className="section-heading"><div><span className="eyebrow">YOUR UNIVERSE</span><h2>Персонажи</h2></div><button className="add-button" onClick={() => setCreateOpen(true)} aria-label="Создать персонажа"><Plus size={18} /></button></div>
          <nav className="main-navigation">
            <button className={`nav-item ${view === 'home' ? 'selected' : ''}`} onClick={() => { setView('home'); setMobileChat(false) }}><Home size={17} /> Главная</button>
            <button className={`nav-item ${view === 'characters' ? 'selected' : ''}`} onClick={() => { setView('characters'); setMobileChat(false) }}><Compass size={17} /> Каталог персонажей <span>{characters.length}</span></button>
            <button className={`nav-item ${view === 'worlds' ? 'selected' : ''}`} onClick={() => { setView('worlds'); setMobileChat(false) }}><Library size={17} /> Каталог миров / чатов <span>{conversations.length}</span></button>
          </nav>
          <div className="character-list">
            {characters.map((character) => <div className={`character-card ${activeCharacter?.id === character.id ? 'active' : ''}`} key={character.id}>
              <button className="character-select" onClick={() => void openCharacter(character)}><CharacterAvatar character={character} className="avatar"/><div className="character-info"><strong>{character.name}</strong><span>{character.role}</span><small>{character.description}</small></div></button>
              <button className="delete-character" onClick={() => void removeCharacter(character)} aria-label={`Удалить ${character.name}`}><Trash2 size={14} /></button>
            </div>)}
            {!characters.length && <p className="muted">Пока нет персонажей.</p>}
          </div>
          <div className="sidebar-bottom">
            <input ref={characterFileRef} type="file" accept=".json,.png,.charx,.txt,application/json,image/png,text/plain" hidden onChange={(event) => void handleCharacterImport(event.target.files?.[0])} />
            <input ref={lorebookFileRef} type="file" accept=".json,application/json" hidden onChange={(event) => void handleLorebookImport(event.target.files?.[0])} />
            <input ref={avatarFileRef} type="file" accept=".png,image/png" hidden onChange={(event) => void handleAvatarImport(event.target.files?.[0])} />
            <input ref={backupFileRef} type="file" accept=".json,application/json" hidden onChange={(event) => void handleBackupImport(event.target.files?.[0])} />
            <div className="storage-card">
              <div className="storage-icon"><Shield size={17} /></div>
              <div><strong>Локальное хранилище</strong><span>Данные остаются в браузере</span></div>
              <Check size={16} className="green" />
            </div>
            <button className="nav-item library-tools-trigger" onClick={() => setLibraryToolsOpen(true)}>
              <Library size={17} /> Инструменты библиотеки <span><ChevronDown size={14}/></span>
            </button>
          </div>
        </aside>

        <section className="chat-panel">
          {view === 'home' ? <div className="home-dashboard">
            <div className="home-hero"><span className="eyebrow">MYTHOS / YOUR UNIVERSE</span><h1>Твоя история.<br/><em>Твои миры.</em></h1><p>Единое пространство для персонажей, диалогов и интерактивных историй.</p></div>
            <div className="home-shortcuts">
              <button className="home-shortcut" onClick={() => setView('characters')}><div className="shortcut-icon"><Compass size={22}/></div><strong>Персонажи</strong><span>{characters.length} сохранено</span><small>Открыть каталог персонажей</small></button>
              <button className="home-shortcut" onClick={() => setView('worlds')}><div className="shortcut-icon"><Library size={22}/></div><strong>Миры и чаты</strong><span>{conversations.length} историй</span><small>Продолжить существующий диалог</small></button>
              <button className="home-shortcut" onClick={() => setCreateOpen(true)}><div className="shortcut-icon"><Plus size={22}/></div><strong>Новый персонаж</strong><span>Создать карточку</span><small>Начать новую историю</small></button>
            </div>
            <div className="home-recent"><div className="home-section-title"><div><span className="eyebrow">CONTINUE YOUR STORY</span><h2>Недавние диалоги</h2></div><button onClick={() => setView('worlds')}>Все диалоги <ArrowLeft size={14}/></button></div>
              {conversations.slice(0,4).map((chat) => { const character = characters.find((item) => item.id === chat.characterId); return <button className="recent-chat" key={chat.id} onClick={() => void openConversation(chat)}><CharacterAvatar character={character ?? ({name:'?',avatar:'?',extensions:{}} as Character)} className="avatar"/><span><strong>{chat.title || 'Без названия'}</strong><small>{character?.name ?? 'Персонаж удалён'} · {new Date(chat.updatedAt).toLocaleString()}</small></span><ArrowLeft size={15}/></button> })}
              {!conversations.length && <p className="muted">Пока нет диалогов. Выберите персонажа, чтобы начать первую историю.</p>}
            </div>
          </div> : view === 'worlds' ? <div className="catalog-page">
            <div className="catalog-heading"><span className="eyebrow">YOUR STORIES</span><h1>Миры и чаты</h1><p>Все сохранённые диалоги. Каждая запись открывает конкретную историю с её собственной перепиской.</p></div>
            <div className="world-catalog">{conversations.map((chat) => { const character = characters.find((item) => item.id === chat.characterId); return <button className="world-card" key={chat.id} onClick={() => void openConversation(chat)}><CharacterAvatar character={character ?? ({name:'?',avatar:'?',extensions:{}} as Character)} className="avatar world-avatar"/><span className="world-card-main"><strong>{chat.title || 'Без названия'}</strong><small>{character?.name ?? 'Персонаж не найден'}</small><small>Обновлено: {new Date(chat.updatedAt).toLocaleString()}</small></span><span className="world-card-open">Открыть <ArrowLeft size={14}/></span></button> })}
              {!conversations.length && <div className="catalog-empty"><Library size={28}/><strong>Пока нет сохранённых миров</strong><span>Начни диалог с персонажем, и он появится здесь.</span><button className="primary-button" onClick={() => setView('characters')}>Перейти к персонажам</button></div>}
            </div>
          </div> : view === 'characters' ? <div className="catalog-page"><div className="catalog-heading"><span className="eyebrow">CHARACTER LIBRARY</span><h1>Каталог персонажей</h1><p>Выбери персонажа в боковой панели или создай нового. Сохранённые карточки доступны локально.</p></div><div className="character-library-toolbar"><div><strong>{characters.length} персонажей</strong><span>Карточки, профили, истории и параметры</span></div><button className="primary-button" onClick={() => setCreateOpen(true)}><Plus size={16}/> Создать персонажа</button></div>
            <div className="character-library-grid">{characters.map((character) => <article className="library-character-card" key={character.id}>
              <button className="library-character-main" onClick={() => void openCharacter(character)}><CharacterAvatar character={character} className="library-character-avatar"/><span><strong>{character.name}</strong><small>{character.role}</small><small>{character.description || 'Описание пока не заполнено.'}</small></span></button>
              <div className="library-character-meta"><span>{character.visualProfile?.positiveTags?.length ?? 0} визуальных тегов</span><span>{conversations.filter((chat) => chat.characterId === character.id).length} историй</span></div>
              <div className="library-character-actions">
                <button onClick={() => void openCharacterEditor(character)}><Edit3 size={14}/> Редактировать</button>
                <button onClick={() => void cloneCharacter(character)}><Copy size={14}/> Клонировать</button>
                <button onClick={() => void copyCharacter(character)}><Code2 size={14}/> Копировать</button>
                <button className="danger" onClick={() => void removeCharacter(character)}><Trash2 size={14}/> Удалить</button>
              </div>
            </article>)}
            {!characters.length && <div className="catalog-empty"><Compass size={28}/><strong>Библиотека пока пуста</strong><span>Создай персонажа или импортируй готовую Character Card.</span><button className="primary-button" onClick={() => setCreateOpen(true)}><Plus size={16}/> Создать персонажа</button></div>}</div></div> : !activeCharacter ? <div className="welcome-screen"><div className="welcome-orb"><Sparkles size={30} /></div><span className="eyebrow">A WORLD THAT REMEMBERS</span><h1>Твоя история.<br /><em>Твои правила.</em></h1><p>Выбери персонажа, чтобы начать диалог. Его характер и воспоминания будут формировать вашу общую историю.</p><button className="primary-button" onClick={() => setCreateOpen(true)}><Plus size={17} /> Создать персонажа</button><div className="feature-row"><span><MessageCircle size={15} /> Живые диалоги</span><span><Activity size={15} /> Память событий</span><span><Shield size={15} /> Локальные данные</span></div></div> :
          <>
            <div className="chat-header"><button className="back-button" onClick={() => { setView(chatReturnView); setMobileChat(false) }} aria-label="Вернуться к библиотеке"><ArrowLeft size={18} /></button><CharacterAvatar character={activeCharacter} className="avatar large"/><div className="chat-person"><strong>{activeCharacter.name}</strong><span><i /> {activeCharacter.role}</span></div><div className="chat-header-actions"><span className="memory-indicator"><Activity size={14} /> {memories.length} воспоминаний</span><button className="icon-button" onClick={() => void openCharacterEditor(activeCharacter)} aria-label="Редактировать персонажа"><Edit3 size={17}/></button><button className="icon-button" onClick={() => setInspectorOpen(true)} aria-label="Исследовать персонажа"><Eye size={18}/></button></div></div>
            <div className="scene-banner"><span>ТЕКУЩАЯ СЦЕНА</span><p>{activeCharacter.scenario}</p></div>
            <div className="messages">
              {messages.length === 0 && <div className="first-message"><CharacterAvatar character={activeCharacter} className="avatar"/><strong>{activeCharacter.name}</strong><p>{activeCharacter.greeting}</p></div>}
              {messages.map((message) => <div className={`message-row ${message.role === 'user' ? 'mine' : ''}`} key={message.id}>{message.role === 'assistant' && <CharacterAvatar character={activeCharacter} className="message-avatar"/>}<div className="message-bubble"><span>{message.role === 'user' ? 'ТЫ' : activeCharacter.name.toUpperCase()}</span><p>{message.content}</p></div>{message.role === 'user' && <div className="message-avatar user-avatar"><UserRound size={16} /></div>}</div>)}
              {busy && <div className="message-row"><CharacterAvatar character={activeCharacter} className="message-avatar"/><div className="typing"><i /><i /><i /></div></div>}
              <div ref={bottomRef} />
            </div>
            {error && <div className="error-banner"><CircleHelp size={16} /><span>{error}</span><button onClick={() => setError('')}><X size={15} /></button></div>}
            <div className="composer-wrap"><div className="composer"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }} placeholder="Напиши сообщение... (Enter — отправить, Shift + Enter — новая строка)" rows={2} /><button className="send-button" onClick={() => void sendMessage()} disabled={!draft.trim() || busy}><Send size={18} /></button></div><div className="composer-hint"><span>AI может ошибаться. История сохраняется локально.</span><span>OPENAI-COMPATIBLE API <ChevronDown size={12} /></span></div></div>
          </>}
        </section>

      </main>

      {libraryToolsOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setLibraryToolsOpen(false) }}>
        <section className="modal library-tools-modal" role="dialog" aria-modal="true" aria-labelledby="library-tools-title">
          <div className="modal-heading"><div><span className="eyebrow">LIBRARY TOOLS</span><h2 id="library-tools-title">Импорт и экспорт</h2></div><button className="icon-button" onClick={() => setLibraryToolsOpen(false)} aria-label="Закрыть"><X size={19}/></button></div>
          <p className="tools-intro">Дополнительные операции находятся здесь и не занимают место в рабочей панели.</p>
          <div className="tool-group"><span className="eyebrow">БИБЛИОТЕКА И РЕЗЕРВНЫЕ КОПИИ</span>
            <button className="tool-action" onClick={() => characterFileRef.current?.click()}><Plus size={16}/> Импорт персонажа <small>JSON · PNG · CHARX · TXT</small></button>
            <button className="tool-action" onClick={() => void handleBackupExport()}><Shield size={16}/> Экспорт резервной копии</button>
            <button className="tool-action" onClick={() => backupFileRef.current?.click()}><Activity size={16}/> Восстановить резервную копию</button>
          </div>
          {activeCharacter && <div className="tool-group"><span className="eyebrow">ТЕКУЩИЙ ПЕРСОНАЖ · {activeCharacter.name}</span>
            <button className="tool-action" onClick={() => downloadBlob(exportCharacterCard(activeCharacter, "v2"), activeCharacter.name + ".v2.json")}><Bot size={16}/> Экспорт карточки JSON V2</button>
            <button className="tool-action" onClick={() => downloadBlob(exportCharacterCard(activeCharacter, "v3"), activeCharacter.name + ".v3.json")}><Bot size={16}/> Экспорт карточки JSON V3</button>
            <button className="tool-action" onClick={() => downloadBlob(exportCharacterCharx(activeCharacter), activeCharacter.name + ".charx")}><Bot size={16}/> Экспорт CHARX</button>
            <button className="tool-action" onClick={() => downloadBlob(exportCharacterText(activeCharacter), activeCharacter.name + ".txt")}><Bot size={16}/> Экспорт TXT</button>
            <button className="tool-action" onClick={() => avatarFileRef.current?.click()}><UserRound size={16}/> Загрузить PNG-аватар</button>
            <button className="tool-action" onClick={() => void exportCharacterPng(activeCharacter).then((blob) => downloadBlob(blob, activeCharacter.name + ".png")).catch((cause) => setError(cause instanceof Error ? cause.message : "Не удалось экспортировать PNG."))}><Bot size={16}/> Экспорт PNG-карточки</button>
            <button className="tool-action" onClick={() => downloadBlob(exportCharacterLorebook(activeCharacter), activeCharacter.name + ".lorebook.json")}><BookOpen size={16}/> Экспорт лорбука</button>
            <button className="tool-action" onClick={() => lorebookFileRef.current?.click()}><BookOpen size={16}/> Импорт лорбука</button>
            <button className="tool-action" onClick={() => { setLibraryToolsOpen(false); setInspectorOpen(true) }}><Eye size={16}/> Исследовать персонажа и память</button>
          </div>}
        </section>
      </div>}

      {editingCharacter && <CharacterEditor character={editingCharacter} conversations={editorConversations} messages={editorMessages} memories={editorMemories} onClose={() => setEditingCharacter(null)} onSave={saveCharacterEditor} />}

      {inspectorOpen && activeCharacter && <CharacterInspector character={activeCharacter} memories={memories} messages={messages} model={settings.model} baseUrl={settings.baseUrl} onClose={() => setInspectorOpen(false)} />}

      {settingsOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="api-settings-title"><div className="modal-heading"><div><span className="eyebrow">MODEL CONNECTION</span><h2 id="api-settings-title">Настройки API</h2></div><button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Закрыть"><X size={19} /></button></div><label>Base URL<input value={settings.baseUrl} onChange={(event) => setSettings({ ...settings, baseUrl: event.target.value })} placeholder="https://api.example.com/v1" /></label><label>Модель<input value={settings.model} onChange={(event) => setSettings({ ...settings, model: event.target.value })} placeholder="model-name" /></label><label>API Key<input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-..." autoComplete="off" /></label><div className="security-note"><Shield size={16} /><p>Ключ хранится в sessionStorage только до закрытия вкладки. Запросы отправляются напрямую из браузера к вашему endpoint. Используйте только доверенный API и учитывайте CORS.</p></div><div className="modal-actions"><button className="secondary-button" onClick={() => { setApiKey(''); setSessionApiKey('') }}>Очистить ключ</button><button className="primary-button" onClick={saveApiSettings}><Check size={16} /> Сохранить</button></div></section></div>}

      {createOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false) }}>
        <section className="modal create-modal character-creator-modal" role="dialog" aria-modal="true" aria-labelledby="character-creator-title">
          <div className="modal-heading"><div><span className="eyebrow">CHARACTER CREATOR</span><h2 id="character-creator-title">Новый персонаж</h2></div><button className="icon-button" onClick={() => setCreateOpen(false)} aria-label="Закрыть"><X size={19} /></button></div>
          <div className="creator-mode-switch" role="group" aria-label="Режим создания персонажа">
            <button type="button" className={creatorMode === 'manual' ? 'active' : ''} onClick={() => setCreatorMode('manual')}><UserRound size={15}/> Вручную</button>
            <button type="button" className={creatorMode === 'ai' ? 'active' : ''} onClick={() => setCreatorMode('ai')}><Sparkles size={15}/> С помощью ИИ</button>
          </div>
          {creatorMode === 'ai' && <section className="creator-ai-panel">
            <label>Опиши идею персонажа<textarea value={characterIdea} onChange={(event) => setCharacterIdea(event.target.value)} rows={4} placeholder="Например: молодая механик с заброшенной космической станции, циничная с незнакомцами, но преданная друзьям. Скрывает, что умеет управлять древними технологиями..." /></label>
            <button className="primary-button" disabled={!characterIdea.trim() || generatingCharacter} onClick={() => void generateCharacterWithAi()}>{generatingCharacter ? <><Activity size={16}/> Генерирую карточку...</> : <><Sparkles size={16}/> Сгенерировать персонажа</>}</button>
            <p>Используется модель и API из настроек MYTHOS. Результат можно полностью отредактировать перед сохранением.</p>
            {creatorError && <p className="creator-error" role="alert">{creatorError}</p>}
          </section>}
          <div className="creator-section-heading"><span className="eyebrow">CHARACTER PROFILE</span><strong>Основные сведения</strong></div>
          <div className="form-grid">
            <label>Имя *<input value={newCharacter.name} onChange={(event) => setNewCharacter({ ...newCharacter, name: event.target.value })} placeholder="Например, Элианна" /></label>
            <label>Роль<input value={newCharacter.role} onChange={(event) => setNewCharacter({ ...newCharacter, role: event.target.value })} placeholder="Путешественница" /></label>
          </div>
          <label>Краткое описание<textarea value={newCharacter.description} onChange={(event) => setNewCharacter({ ...newCharacter, description: event.target.value })} rows={3} placeholder="Внешность в общих чертах, происхождение, занятие и особенности..." /></label>
          <label>Личность и характер<textarea value={newCharacter.personality} onChange={(event) => setNewCharacter({ ...newCharacter, personality: event.target.value })} rows={4} placeholder="Черты характера, мотивация, цели, страхи, привычки, манера речи..." /></label>
          <label>Сценарий встречи<textarea value={newCharacter.scenario} onChange={(event) => setNewCharacter({ ...newCharacter, scenario: event.target.value })} rows={3} placeholder="Место, время, обстоятельства встречи и отправная точка истории..." /></label>
          <label>Приветствие<textarea value={newCharacter.greeting} onChange={(event) => setNewCharacter({ ...newCharacter, greeting: event.target.value })} rows={3} placeholder="Первая реплика персонажа..." /></label>
          <div className="creator-section-heading"><span className="eyebrow">APPEARANCE & GENERATION TAGS</span><strong>Визуальный образ</strong><small>Теги хранятся отдельно и пригодятся для генерации через Stable Diffusion, ComfyUI и совместимые API.</small></div>
          <label>Общее описание внешности<textarea value={visualDraft.summary} onChange={(event) => setVisualDraft({ ...visualDraft, summary: event.target.value })} rows={2} placeholder="Общий силуэт, визуальная идентичность и заметные особенности..." /></label>
          <div className="form-grid">
            <label>Возраст<input value={visualDraft.age} onChange={(event) => setVisualDraft({ ...visualDraft, age: event.target.value })} placeholder="adult, 24 years old" /></label>
            <label>Пол / гендер<input value={visualDraft.gender} onChange={(event) => setVisualDraft({ ...visualDraft, gender: event.target.value })} placeholder="female" /></label>
            <label>Вид / раса<input value={visualDraft.species} onChange={(event) => setVisualDraft({ ...visualDraft, species: event.target.value })} placeholder="human, elf, android..." /></label>
            <label>Телосложение<input value={visualDraft.bodyType} onChange={(event) => setVisualDraft({ ...visualDraft, bodyType: event.target.value })} placeholder="slim, athletic..." /></label>
            <label>Волосы<input value={visualDraft.hair} onChange={(event) => setVisualDraft({ ...visualDraft, hair: event.target.value })} placeholder="long silver hair, side ponytail" /></label>
            <label>Глаза<input value={visualDraft.eyes} onChange={(event) => setVisualDraft({ ...visualDraft, eyes: event.target.value })} placeholder="blue eyes, heterochromia" /></label>
          </div>
          <label>Одежда<textarea value={visualDraft.outfit} onChange={(event) => setVisualDraft({ ...visualDraft, outfit: event.target.value })} rows={2} placeholder="Одежда, материалы, цвета и детали костюма..." /></label>
          <div className="form-grid">
            <label>Аксессуары<input value={visualDraft.accessories} onChange={(event) => setVisualDraft({ ...visualDraft, accessories: event.target.value })} placeholder="earrings, hair ribbon..." /></label>
            <label>Художественный стиль<input value={visualDraft.style} onChange={(event) => setVisualDraft({ ...visualDraft, style: event.target.value })} placeholder="anime coloring, digital painting..." /></label>
            <label>Поза<input value={visualDraft.pose} onChange={(event) => setVisualDraft({ ...visualDraft, pose: event.target.value })} placeholder="standing, looking at viewer..." /></label>
            <label>Выражение лица<input value={visualDraft.expression} onChange={(event) => setVisualDraft({ ...visualDraft, expression: event.target.value })} placeholder="soft smile, serious..." /></label>
          </div>
          <label>Отличительные особенности<textarea value={visualDraft.distinguishingFeatures} onChange={(event) => setVisualDraft({ ...visualDraft, distinguishingFeatures: event.target.value })} rows={2} placeholder="Шрамы, родинки, необычные детали, приметы..." /></label>
          <label>Positive tags · Danbooru style<textarea className="tag-input" value={visualDraft.positiveTags} onChange={(event) => setVisualDraft({ ...visualDraft, positiveTags: event.target.value })} rows={3} placeholder="1girl, solo, long_hair, blue_eyes, ... (через запятую или с новой строки)" /></label>
          <label>Negative tags<textarea className="tag-input" value={visualDraft.negativeTags} onChange={(event) => setVisualDraft({ ...visualDraft, negativeTags: event.target.value })} rows={2} placeholder="lowres, bad_anatomy, extra_digits, ... (через запятую или с новой строки)" /></label>
          {(parseTags(visualDraft.positiveTags).length > 0 || parseTags(visualDraft.negativeTags).length > 0) && <div className="tag-preview">
            <span>Positive</span>{parseTags(visualDraft.positiveTags).map((tag) => <code key={tag}>{tag}</code>)}
            <span>Negative</span>{parseTags(visualDraft.negativeTags).map((tag) => <code className="negative" key={tag}>{tag}</code>)}
          </div>}
          <div className="modal-actions"><button className="secondary-button" onClick={() => setCreateOpen(false)}>Отмена</button><button className="primary-button" disabled={!newCharacter.name.trim() || generatingCharacter} onClick={() => void createCharacter()}><Plus size={16} /> Создать персонажа</button></div>
        </section>
      </div>}
    </div>
  )
}
