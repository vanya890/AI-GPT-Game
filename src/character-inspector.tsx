import { useMemo, useState } from 'react'
import { Activity, BookOpen, Brain, Bot, Network, UserRound, X } from 'lucide-react'
import { rankMemories } from './memory-search'
import { getLorebookEntries } from './character-cards'
import type { Character, ChatMessage, MemoryEntry } from './types'

type Tab = 'character' | 'memory' | 'lorebook' | 'ai' | 'world'

interface Props {
  character: Character
  memories: MemoryEntry[]
  messages: ChatMessage[]
  model: string
  baseUrl: string
  onClose: () => void
}

function Field({ label, value }: { label: string; value: string }) {
  return <section className="inspector-field"><span>{label}</span><p>{value.trim() || 'Не заполнено'}</p></section>
}

export function CharacterInspector({ character, memories, messages, model, baseUrl, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('character')
  const lorebook = getLorebookEntries(character)
  const data = useMemo(() => {
    const imported = character.extensions?.importedCard
    if (!imported || typeof imported !== 'object') return {}
    const raw = (imported as Record<string, unknown>).raw
    if (!raw || typeof raw !== 'object') return {}
    const root = raw as Record<string, unknown>
    return (root.data && typeof root.data === 'object' ? root.data : root) as Record<string, unknown>
  }, [character])
  const latestPrompt = [...messages].reverse().find((message) => message.role === 'user')?.content ?? ''
  const relevant = rankMemories(latestPrompt, memories, 12)
  const factCount = memories.filter((memory) => memory.kind === 'fact').length
  const eventCount = memories.length - factCount
  const tabs: { id: Tab; label: string; icon: typeof UserRound }[] = [
    { id: 'character', label: 'Персонаж', icon: UserRound },
    { id: 'memory', label: 'Память', icon: Brain },
    { id: 'lorebook', label: 'Лорбук', icon: BookOpen },
    { id: 'ai', label: 'Контекст AI', icon: Bot },
    { id: 'world', label: 'Мир', icon: Network },
  ]

  return <div className="inspector-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="inspector" role="dialog" aria-modal="true" aria-labelledby="inspector-title">
      <header className="inspector-header">
        <div><span className="eyebrow">MYTHOS / LIVE INSPECTOR</span><h2 id="inspector-title">Исследование истории</h2><p>Наглядное состояние персонажа и доступных игровых данных</p></div>
        <button className="icon-button" onClick={onClose} aria-label="Закрыть"><X size={19}/></button>
      </header>
      <nav className="inspector-tabs">{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={15}/>{label}</button>)}</nav>
      <div className="inspector-content">
        {tab === 'character' && <>
          <div className="inspector-hero"><div className="inspector-avatar">{character.avatar}</div><div><span className="eyebrow">CHARACTER PROFILE</span><h3>{character.name}</h3><p>{character.role}</p></div><div className="inspector-stat"><strong>{lorebook.length}</strong><span>записей лорбука</span></div></div>
          <div className="inspector-grid"><Field label="Описание" value={character.description}/><Field label="Личность и характер" value={character.personality}/><Field label="Текущий сценарий" value={character.scenario}/><Field label="Первое сообщение" value={character.greeting}/></div>
          <div className="inspector-section-title">Исходные данные карточки</div>
          <div className="inspector-grid"><Field label="Пример диалога" value={typeof data.mes_example === 'string' ? data.mes_example : ''}/><Field label="Системная инструкция" value={typeof data.system_prompt === 'string' ? data.system_prompt : ''}/><Field label="Инструкции после истории" value={typeof data.post_history_instructions === 'string' ? data.post_history_instructions : ''}/><Field label="Заметки автора" value={typeof data.creator_notes === 'string' ? data.creator_notes : ''}/></div>
          <div className="inspector-tags">{(Array.isArray(data.tags) ? data.tags : []).filter((tag): tag is string => typeof tag === 'string').map((tag) => <span key={tag}>{tag}</span>)}</div>
          <details className="inspector-raw"><summary>Показать полный исходный JSON карточки</summary><pre>{JSON.stringify(data, null, 2)}</pre></details>
        </>}
        {tab === 'memory' && <>
          <div className="inspector-metrics"><div><strong>{memories.length}</strong><span>Всего воспоминаний</span></div><div><strong>{eventCount}</strong><span>События</span></div><div><strong>{factCount}</strong><span>Факты</span></div></div>
          <div className="inspector-section-title">Хронология памяти</div>
          {!memories.length ? <p className="inspector-empty">Пока нет сохранённых воспоминаний. Новые устойчивые факты и события будут появляться здесь после диалогов.</p> :
            <div className="memory-timeline">{[...memories].sort((a,b)=>b.createdAt-a.createdAt).map((memory) => <article className="memory-record" key={memory.id}><div className={`memory-marker ${memory.kind}`}/><div className="memory-record-body"><div className="memory-record-meta"><span className={`memory-kind ${memory.kind}`}>{memory.kind === 'fact' ? 'Факт' : 'Событие'}</span><time>{new Date(memory.createdAt).toLocaleString()}</time></div><p>{memory.content}</p><small>Диалог: {memory.conversationId.slice(0, 8)}</small></div></article>)}</div>}
        </>}
        {tab === 'lorebook' && <>
          <div className="inspector-metrics"><div><strong>{lorebook.length}</strong><span>Записей</span></div><div><strong>{lorebook.filter((entry)=>entry.enabled).length}</strong><span>Активны</span></div><div><strong>{lorebook.filter((entry)=>entry.constant).length}</strong><span>Постоянные</span></div></div>
          {!lorebook.length ? <p className="inspector-empty">У этой карточки нет встроенного лорбука. Можно импортировать отдельный SillyTavern World Info JSON.</p> :
            <div className="lorebook-list">{lorebook.map((entry)=> <article className="lorebook-entry" key={entry.uid}><div className="lorebook-entry-head"><strong>{entry.comment || `Запись #${entry.uid}`}</strong><span>{entry.enabled ? 'Активна' : 'Отключена'}</span></div><div className="inspector-tags">{[...entry.keys,...entry.secondaryKeys].map((key,index)=><span key={`${entry.uid}-${index}`}>{key}</span>)}</div><p>{entry.content}</p></article>)}</div>}
        </>}
        {tab === 'ai' && <>
          <div className="inspector-metrics"><div><strong>{messages.length}</strong><span>Сообщений в сессии</span></div><div><strong>{relevant.length}</strong><span>Извлечено воспоминаний</span></div><div><strong>{model || '—'}</strong><span>Модель</span></div></div>
          <Field label="API endpoint" value={baseUrl}/><Field label="Последний запрос игрока" value={latestPrompt}/>
          <div className="inspector-section-title">Воспоминания, наиболее релевантные последнему запросу</div>
          {!relevant.length ? <p className="inspector-empty">Нет подходящих воспоминаний для текущего контекста.</p> : relevant.map((memory,index)=><article className="context-memory" key={memory.id}><span>{index+1}</span><p>{memory.content}</p><small>{memory.kind === 'fact' ? 'Факт' : 'Событие'}</small></article>)}
          <p className="inspector-note">API-ключ намеренно не отображается. Текущая версия использует локальное ранжирование BM25 и передаёт модели до 12 релевантных воспоминаний.</p>
        </>}
        {tab === 'world' && <>
          <div className="world-visual"><div className="world-orbit"><span/><span/><span/><div><Network size={27}/></div></div><h3>Состояние игрового мира</h3><p>В текущей версии существует сценарий персонажа, но отдельный World Engine с локациями, объектами, временем и проверяемыми действиями ещё не реализован.</p></div>
          <div className="inspector-grid"><Field label="Текущая сцена" value={character.scenario}/><Field label="Сообщений в истории" value={String(messages.length)}/><Field label="Сохранённых событий памяти" value={String(eventCount)}/><Field label="Сохранённых фактов" value={String(factCount)}/></div>
          <p className="inspector-note">Здесь будут отображаться карта мира, локации, объекты, инвентарь, квесты и изменения состояния. Пустые данные не подменяются демонстрационными значениями.</p>
        </>}
      </div>
      <footer className="inspector-footer"><Activity size={14}/> Данные загружены из локального хранилища браузера</footer>
    </section>
  </div>
}
