import { useEffect, useMemo, useState } from 'react'
import { Heart, PawPrint, Mail, Camera, Smile, Sparkles, Plus, Copy, Check, HeartHandshake, Settings, Send, CalendarHeart, LockKeyhole } from 'lucide-react'
import { supabase, startDate } from './lib'
import Dashboard from './Dashboard'
import type { Note, Mood, Memory } from './lib'

type Tab = 'home' | 'messages' | 'memories' | 'mood'
const moods = [{e:'🥰',t:'Влюблённое'},{e:'🥺',t:'Хочу внимания'},{e:'😴',t:'Устал(а)'},{e:'😊',t:'Всё хорошо'},{e:'😔',t:'Грустно'},{e:'🤪',t:'Дурачусь'}]
const starterNotes = ['Ты — моё любимое уведомление 💗','Если день тяжёлый, помни: я на твоей стороне.','Обнимаю на расстоянии. Это считается!','Ты делаешь мой мир уютнее.']

function App() {
  const [tab,setTab] = useState<Tab>('home')
  const [room,setRoom] = useState(localStorage.getItem('olw-room') || '')
  const [roomInput,setRoomInput] = useState('')
  const [name,setName] = useState(localStorage.getItem('olw-name') || '')
  const [nameInput,setNameInput] = useState('')
  const [notes,setNotes] = useState<Note[]>(() => { try { return JSON.parse(localStorage.getItem('olw-notes') || '[]') } catch { return [] } })
  const [memories,setMemories] = useState<Memory[]>(() => { try { return JSON.parse(localStorage.getItem('olw-memories') || '[]') } catch { return [] } })
  const [moodList,setMoodList] = useState<Mood[]>(() => { try { return JSON.parse(localStorage.getItem('olw-moods') || '[]') } catch { return [] } })
  const [draft,setDraft] = useState('')
  const [memoryDraft,setMemoryDraft] = useState('')
  const [petLevel,setPetLevel] = useState(Number(localStorage.getItem('olw-pet') || 1))
  const [copied,setCopied] = useState(false)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [localMood,setLocalMood] = useState('')

  const days = useMemo(() => Math.max(0, Math.floor((Date.now()-new Date(startDate+'T00:00:00').getTime())/86400000)),[])
  const connected = !!supabase

  useEffect(() => {
    if (connected) return
    localStorage.setItem('olw-notes', JSON.stringify(notes))
  }, [notes, connected])

  useEffect(() => {
    if (connected) return
    localStorage.setItem('olw-memories', JSON.stringify(memories))
  }, [memories, connected])

  useEffect(() => {
    if (connected) return
    localStorage.setItem('olw-moods', JSON.stringify(moodList))
  }, [moodList, connected])

  useEffect(() => {
    if (!room || !supabase) return
    let alive = true
    const load = async () => {
      const [n,m,mo] = await Promise.all([
        supabase!.from('notes').select('*').eq('room_code',room).order('created_at',{ascending:false}).limit(50),
        supabase!.from('memories').select('*').eq('room_code',room).order('created_at',{ascending:false}).limit(50),
        supabase!.from('moods').select('*').eq('room_code',room).order('created_at',{ascending:false}).limit(20)
      ])
      if (!alive) return
      if (n.data) setNotes(n.data as Note[])
      if (m.data) setMemories(m.data as Memory[])
      if (mo.data) setMoodList(mo.data as Mood[])
    }
    load()
    const channel = supabase.channel('room-'+room)
      .on('postgres_changes',{event:'*',schema:'public',table:'notes',filter:`room_code=eq.${room}`},load)
      .on('postgres_changes',{event:'*',schema:'public',table:'memories',filter:`room_code=eq.${room}`},load)
      .on('postgres_changes',{event:'*',schema:'public',table:'moods',filter:`room_code=eq.${room}`},load)
      .subscribe()
    return () => { alive=false; supabase?.removeChannel(channel) }
  },[room])

  async function enterRoom(code:string, person:string) {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,24)
    const displayName = person.trim().slice(0,40)
    if (!clean || !displayName) { setNotice('Введи код вашей комнаты и своё имя.'); return }
    if (supabase) {
      setBusy(true)
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) throw sessionError
        if (!sessionData.session) {
          const { error: signInError } = await supabase.auth.signInAnonymously()
          if (signInError) throw new Error('Включи Anonymous Sign-Ins в Supabase Auth: '+signInError.message)
        }
        const { error: joinError } = await supabase.rpc('join_room', { p_room_code: clean, p_display_name: displayName })
        if (joinError) throw new Error('Не удалось войти в комнату: '+joinError.message)
      } catch (error) {
        setBusy(false)
        setNotice(error instanceof Error ? error.message : 'Не удалось подключиться к комнате.')
        return
      }
      setBusy(false)
    }
    setRoom(clean); setName(displayName); localStorage.setItem('olw-room',clean); localStorage.setItem('olw-name',displayName); setNotice('')
  }
  async function sendNote() {
    if (!draft.trim()) return
    if (supabase && room) {
      setBusy(true); const {error}=await supabase.from('notes').insert({room_code:room,text:draft.trim(),author:name})
      setBusy(false); if(error){setNotice('Не удалось отправить. Проверь подключение базы.');return}
    } else setNotes(p=>[{id:crypto.randomUUID(),text:draft.trim(),author:name||'Я',created_at:new Date().toISOString()},...p])
    setDraft('')
  }
  async function addMemory() {
    if (!memoryDraft.trim()) return
    if (supabase && room) {
      const {error}=await supabase.from('memories').insert({room_code:room,text:memoryDraft.trim(),author:name})
      if(error){setNotice('Не удалось сохранить воспоминание.');return}
    } else setMemories(p=>[{id:crypto.randomUUID(),text:memoryDraft.trim(),author:name||'Я',created_at:new Date().toISOString()},...p])
    setMemoryDraft('')
  }
  async function chooseMood(mood:string) {
    setLocalMood(mood)
    if (supabase && room) {
      const {error}=await supabase.from('moods').insert({room_code:room,mood,author:name})
      if(error) setNotice('Настроение не отправилось. Проверь подключение.')
    } else setMoodList(p=>[{id:crypto.randomUUID(),mood,author:name||'Я',created_at:new Date().toISOString()},...p])
  }
  function feedPet() { const next=Math.min(10,petLevel+1);setPetLevel(next);localStorage.setItem('olw-pet',String(next));setNotice(next===10?'Питомец счастлив на все 100%! 🥹':'Питомец стал чуточку счастливее!') }
  async function copyRoom(){try{await navigator.clipboard.writeText(room);setCopied(true);setTimeout(()=>setCopied(false),1500)}catch{setNotice('Код комнаты: '+room)}}
  const dateLabel = (s:string) => new Date(s).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  const demo = !connected

  if (!room || !name) return <main className="welcome"><div className="welcome-card"><div className="brand-icon"><Heart fill="currentColor"/></div><span className="eyebrow">ВАШ МАЛЕНЬКИЙ МИР</span><h1>Два телефона.<br/><em>Один мир.</em></h1><p className="muted">Создайте общую комнату для записок, настроений и маленьких моментов.</p><label>Твоё имя</label><input value={nameInput} onChange={e=>setNameInput(e.target.value)} placeholder="Например, Антон"/><label>Код вашей комнаты</label><input value={roomInput} onChange={e=>setRoomInput(e.target.value)} placeholder="Например, KSUSHA-ANTON"/><button className="primary full" disabled={busy} onClick={()=>void enterRoom(roomInput,nameInput)}>Войти в наш мир <Heart size={17}/></button><div className="hint"><LockKeyhole size={15}/> Придумайте один общий код и введите его на обоих телефонах.</div><p className="tiny">Без регистрации. Не используйте личные пароли в качестве кода комнаты.</p></div></main>

  return <main className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-icon small"><Heart fill="currentColor" size={17}/></div><div><b>our little world</b><span>ваше место для двоих</span></div></div><button className="icon-btn" onClick={()=>{localStorage.removeItem('olw-room');localStorage.removeItem('olw-name');setRoom('');setName('')}} aria-label="Настройки"><Settings size={19}/></button></header>
    {demo && <div className="demo-banner"><Sparkles size={15}/> Демо-режим: данные пока хранятся только на этом устройстве.</div>}
    {notice && <button className="notice" onClick={()=>setNotice('')}>{notice} <span>×</span></button>}
    <section className="hero"><div className="hero-glow"/><div className="hero-content"><span className="eyebrow">ANTON ♡ KSUSHA</span><h1>Маленький мир,<br/><em>большая любовь.</em></h1><p>Даже если вы не рядом — у вас есть общее место.</p><div className="days-pill"><CalendarHeart size={16}/> {days} дней с выбранной даты</div></div><div className="hero-heart">♡</div></section>
    <section className="room-strip"><div><span>ВАШ КОД КОМНАТЫ</span><b>{room}</b></div><button onClick={copyRoom}>{copied?<Check size={17}/>:<Copy size={17}/>} {copied?'Скопировано':'Поделиться кодом'}</button></section>
    {tab==='home' && <Dashboard room={room} name={name}/>}
    {false && tab==='home' && <div className="content">
      <div className="section-heading"><div><span className="eyebrow">ВАШ МИНИ-МИР</span><h2>Как дела у вашего мира?</h2></div><HeartHandshake color="#d77ca5"/></div>
      <div className="daily-widgets">
        <button className="daily-prompt" onClick={()=>setTab('memories')}>
          <span className="widget-kicker">✦ ВАШ МАЛЕНЬКИЙ РИТУАЛ</span>
          <strong>Вопрос дня</strong>
          <span className="prompt-copy">{['Какой момент с нами хочется пережить ещё раз?','Что сегодня заставило тебя улыбнуться?','Какое наше маленькое приключение устроим дальше?','За что ты сегодня хочешь сказать друг другу спасибо?'][days % 4]}</span>
          <span className="widget-link">Сохранить ответ <span>↗</span></span>
        </button>
        <button className="quick-note" onClick={()=>setTab('messages')}>
          <span className="quick-note-icon">💌</span>
          <strong>Оставить сюрприз</strong>
          <span>Пусть у кого-то будет повод улыбнуться</span>
          <b>Написать записку →</b>
        </button>
      </div>
      <div className="feature-grid">
        <button className="feature pet-card" onClick={feedPet}><div className="feature-top"><span>ОБЩИЙ ПИТОМЕЦ</span><PawPrint size={17}/></div><div className="pet">🐻</div><h3>Плюшик</h3><p>Уровень счастья: {petLevel}/10</p><div className="progress"><i style={{width:`${petLevel*10}%`}}/></div><small>Нажми, чтобы погладить ♡</small></button>
        <button className="feature note-card" onClick={()=>setTab('messages')}><div className="feature-top"><span>ПОСЛАНИЕ</span><Mail size={17}/></div><div className="big-emoji">💌</div><h3>Тебе кое-что</h3><p>{notes.length ? 'У вас уже есть записки' : 'Оставь тёплые слова'}</p><small>Открыть записки →</small></button>
        <button className="feature mood-card" onClick={()=>setTab('mood')}><div className="feature-top"><span>НАСТРОЕНИЕ</span><Smile size={17}/></div><div className="big-emoji">{localMood || '🌷'}</div><h3>Как ты?</h3><p>Можно ответить одним эмодзи</p><small>Поделиться настроением →</small></button>
        <button className="feature memory-card" onClick={()=>setTab('memories')}><div className="feature-top"><span>ВАШИ МОМЕНТЫ</span><Camera size={17}/></div><div className="big-emoji">📸</div><h3>Маленькие воспоминания</h3><p>{memories.length} сохранено</p><small>Добавить момент →</small></button>
      </div>
      <div className="quote-card"><span>МАЛЕНЬКОЕ НАПОМИНАНИЕ</span><p>«{starterNotes[days % starterNotes.length]}»</p><Heart fill="#e58eb2" color="#e58eb2" size={18}/></div>
    </div>}
    {tab==='messages' && <div className="content"><div className="section-heading"><div><span className="eyebrow">НЕЖНОСТЬ В СООБЩЕНИЯХ</span><h2>Записки друг другу</h2></div><Mail color="#d77ca5"/></div><div className="composer"><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Напиши что-нибудь тёплое…"/><button className="primary" disabled={!draft.trim()||busy} onClick={sendNote}><Send size={16}/> Отправить</button></div><div className="feed">{notes.map(n=><article className="feed-card" key={n.id}><div className="feed-meta"><b>{n.author}</b><span>{dateLabel(n.created_at)}</span></div><p>{n.text}</p><Heart size={15} color="#dc8cad"/></article>)}{!notes.length&&<div className="empty">💌<b>Здесь пока тихо</b><span>Оставь первую записку — пусть она станет началом.</span></div>}</div></div>}
    {tab==='memories' && <div className="content"><div className="section-heading"><div><span className="eyebrow">ВАША ИСТОРИЯ</span><h2>Маленькие моменты</h2></div><Camera color="#d77ca5"/></div><div className="composer"><textarea value={memoryDraft} onChange={e=>setMemoryDraft(e.target.value)} placeholder="Например: наш смешной созвон сегодня…"/><button className="primary" disabled={!memoryDraft.trim()} onClick={addMemory}><Plus size={16}/> Сохранить момент</button></div><div className="feed">{memories.map(m=><article className="feed-card memory-entry" key={m.id}><div className="feed-meta"><b>♡ {m.author}</b><span>{dateLabel(m.created_at)}</span></div><p>{m.text}</p></article>)}{!memories.length&&<div className="empty">📷<b>Ваша история начинается здесь</b><span>Сохраняйте смешные, милые и важные моменты.</span></div>}</div></div>}
    {tab==='mood' && <div className="content"><div className="section-heading"><div><span className="eyebrow">БЫТЬ РЯДОМ</span><h2>Как ты себя чувствуешь?</h2></div><Smile color="#d77ca5"/></div><div className="mood-grid">{moods.map(m=><button className={`mood-option ${localMood===m.e?'selected':''}`} key={m.e} onClick={()=>chooseMood(m.e)}><span>{m.e}</span><b>{m.t}</b></button>)}</div><h3 className="subheading">Последние настроения</h3><div className="feed">{moodList.map(m=><article className="feed-card mood-entry" key={m.id}><span className="mood-emoji">{m.mood}</span><div><b>{m.author}</b><small>{dateLabel(m.created_at)}</small></div></article>)}{!moodList.length&&<div className="empty">🌷<b>Поделись настроением</b><span>Иногда одного эмодзи достаточно.</span></div>}</div></div>}
    <nav className="bottom-nav"><button className={tab==='home'?'active':''} onClick={()=>setTab('home')}><Heart size={19}/><span>Главная</span></button><button className={tab==='messages'?'active':''} onClick={()=>setTab('messages')}><Mail size={19}/><span>Записки</span></button><button className={tab==='memories'?'active':''} onClick={()=>setTab('memories')}><Camera size={19}/><span>Моменты</span></button><button className={tab==='mood'?'active':''} onClick={()=>setTab('mood')}><Smile size={19}/><span>Настроение</span></button></nav>
    <footer>Сделано с теплом для Антона и Ксюши <Heart size={12} fill="currentColor"/></footer>
  </main>
}
export default App
