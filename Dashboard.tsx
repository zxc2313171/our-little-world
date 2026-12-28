import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './lib'
import { Activity, Battery, Check, CloudSun, Copy, Heart, MapPin, Music2, PawPrint, Pencil, Plus, Send, Settings2, Sparkles, Trash2 } from 'lucide-react'
import './dashboard.css'

type Wish = { id:string; text:string; done:boolean; by:string }
type SharedState = {
  status:string; activity:string; missCount:number; streak:number; lastMissDay:string;
  canvasText:string; drawing:string; petLevel:number; petMood:string; wishes:Wish[];
  city:string; music:string; distance:string; updatedAt:string; theme:string; size:string; style:string
}
const initial:SharedState={status:'🥰 На связи',activity:'Скучаю',missCount:0,streak:0,lastMissDay:'',canvasText:'Оставь здесь маленькое послание…',drawing:'',petLevel:1,petMood:'Счастлив',wishes:[{id:'w1',text:'Посмотреть фильм вместе',done:false,by:'Вы'},{id:'w2',text:'Устроить прогулку',done:false,by:'Вы'}],city:'Не указан',music:'Пока тишина',distance:'Не делимся геолокацией',updatedAt:'',theme:'#fbe6f0',size:'medium',style:'glass'}
const statuses=['🥰 На связи','🎧 В наушниках','😴 Сплю','🚶 В дороге','📚 Занят(а)','🥺 Скучаю','✨ Хорошее настроение']
const activities=['Скучаю','Отдыхаю','Учусь','Работаю','Слушаю музыку','Гуляю']
const palettes=[{name:'Розовый',value:'#fbe6f0'},{name:'Лавандовый',value:'#eee9ff'},{name:'Мятный',value:'#e4f3ec'},{name:'Ночной',value:'#252238'}]
const today=()=>new Date().toISOString().slice(0,10)
type Props={room:string;name:string}
export default function Dashboard({room,name}:Props){
  const [data,setData]=useState<SharedState>(initial)
  const [loaded,setLoaded]=useState(false)
  const [notice,setNotice]=useState('')
  const [status,setStatus]=useState(initial.status)
  const [activity,setActivity]=useState(initial.activity)
  const [wish,setWish]=useState('')
  const [canvasText,setCanvasText]=useState('')
  const [city,setCity]=useState('')
  const [music,setMusic]=useState('')
  const theme=data.theme, size=data.size, style=data.style
  const [selected,setSelected]=useState('status')
  const canvasRef=useRef<HTMLCanvasElement|null>(null)
  const drawingRef=useRef(false)
  const channelName='widgets-'+room

  const save=useCallback(async(next:SharedState)=>{
    setData(next)
    if(!supabase){localStorage.setItem('olw-widget-state-'+room,JSON.stringify(next));return}
    const {error}=await supabase.from('widget_state').upsert({room_code:room,state:next,updated_by:name,updated_at:new Date().toISOString()},{onConflict:'room_code'})
    if(error)setNotice('Не удалось синхронизировать. Проверьте таблицу widget_state и права Supabase.')
  },[room,name])

  const patch=useCallback((part:Partial<SharedState>)=>{
    const next={...data,...part,updatedAt:new Date().toISOString()}
    void save(next)
  },[data,save])

  useEffect(()=>{
    let active=true
    const load=async()=>{
      if(supabase){
        const {data:row,error}=await supabase.from('widget_state').select('state').eq('room_code',room).maybeSingle()
        if(!active)return
        if(row?.state){const merged={...initial,...row.state} as SharedState;setData(merged);setStatus(merged.status);setActivity(merged.activity)}
        else if(!error) await supabase.from('widget_state').upsert({room_code:room,state:initial,updated_by:name},{onConflict:'room_code'})
      }else{
        try{const local=localStorage.getItem('olw-widget-state-'+room);if(local&&active)setData({...initial,...JSON.parse(local)})}catch{}
      }
      if(active)setLoaded(true)
    }
    void load()
    if(!supabase)return()=>{active=false}
    const channel=supabase.channel(channelName).on('postgres_changes',{event:'*',schema:'public',table:'widget_state',filter:'room_code=eq.'+room},payload=>{
      const row=(payload.new as {state?:SharedState})?.state
      if(row&&active){setData({...initial,...row});setStatus(row.status);setActivity(row.activity)}
    }).subscribe()
    return()=>{active=false;void supabase?.removeChannel(channel)}
  },[room,name,channelName])

  useEffect(()=>{
    const canvas=canvasRef.current
    if(!canvas||!data.drawing)return
    const ctx=canvas.getContext('2d');if(!ctx)return
    const img=new Image();img.onload=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)};img.src=data.drawing
  },[data.drawing,selected])

  const sendMiss=()=>{
    const day=today(),same=data.lastMissDay===day
    const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10)
    patch({missCount:data.missCount+1,streak:same?data.streak:(data.lastMissDay===yesterday?data.streak+1:1),lastMissDay:day})
    setNotice('Твой «скучаю» уже летит в общий мир 💗')
  }
  const drawStart=(e:React.PointerEvent<HTMLCanvasElement>)=>{const c=canvasRef.current;if(!c)return;drawingRef.current=true;c.setPointerCapture(e.pointerId);const r=c.getBoundingClientRect();const x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;const ctx=c.getContext('2d');if(ctx){ctx.beginPath();ctx.moveTo(x,y);ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#c66f9a'}}
  const drawMove=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(!drawingRef.current)return;const c=canvasRef.current;if(!c)return;const r=c.getBoundingClientRect();const ctx=c.getContext('2d');if(ctx){ctx.lineTo((e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height);ctx.stroke()}}
  const drawEnd=()=>{if(!drawingRef.current)return;drawingRef.current=false;const c=canvasRef.current;if(c)patch({drawing:c.toDataURL('image/png')})}
  const addWish=()=>{if(!wish.trim())return;patch({wishes:[{id:crypto.randomUUID(),text:wish.trim(),done:false,by:name},...data.wishes]});setWish('')}
  const toggleWish=(id:string)=>patch({wishes:data.wishes.map(w=>w.id===id?{...w,done:!w.done}:w)})
  const cardClass='live-widget '+(style==='neon'?'neon':style==='retro'?'retro':'glass')
  const syncLabel=supabase?'Supabase Realtime':'Локальный демо-режим'
  if(!loaded)return <div className="widget-loading">Собираем ваш общий мир…</div>
  return <section className="builder">
    <div className="builder-head"><div><span className="builder-kicker">LIVE WIDGET STUDIO</span><h2>Ваш мир на одном экране</h2><p>Меняйте виджеты — изменения синхронизируются между участниками комнаты.</p></div><span className={'sync-state '+(supabase?'online':'offline')}><i/>{syncLabel}</span></div>
    {notice&&<button className="widget-notice" onClick={()=>setNotice('')}>{notice}　×</button>}
    <div className="builder-layout">
      <div className="phone-stage">
        <div className={'phone-frame preview-'+size}><div className="phone-island"/><div className="phone-top"><span>9:41</span><span>●●●　◖</span></div><div className="phone-greeting"><small>ВАШ МАЛЕНЬКИЙ МИР</small><b>Привет, {name} ♡</b></div>
          <div className="phone-widgets">
            <div className={cardClass+' status-widget'} style={{background:theme}} onClick={()=>setSelected('status')}><div className="widget-label">LIVE STATUS <Activity size={13}/></div><strong>{data.status}</strong><span>{data.activity} · {data.city}</span><button className="mini-action" onClick={e=>{e.stopPropagation();sendMiss()}}>Тыкнуть 💗</button></div>
            <div className={cardClass+' pet-widget'} style={{background:theme}} onClick={()=>setSelected('pet')}><div className="widget-label">CO-OP PET <PawPrint size={13}/></div><div className="pet-face">🐻</div><b>Плюшик · ур. {data.petLevel}</b><small>{data.petMood}</small></div>
            <div className={cardClass+' canvas-widget'} style={{background:theme}} onClick={()=>setSelected('canvas')}><div className="widget-label">LIVE CANVAS <Pencil size={13}/></div>{data.drawing?<img src={data.drawing} alt="Общий рисунок"/>:<p>{data.canvasText}</p>}</div>
            <div className={cardClass+' distance-widget'} style={{background:theme}} onClick={()=>setSelected('distance')}><div className="widget-label">DISTANCE & MUSIC <MapPin size={13}/></div><b>{data.distance}</b><small><Music2 size={12}/> {data.music}</small></div>
            <div className={cardClass+' wishlist-widget'} style={{background:theme}} onClick={()=>setSelected('wishlist')}><div className="widget-label">BUCKET LIST <Check size={13}/></div><b>{data.wishes.filter(w=>w.done).length}/{data.wishes.length} планов</b><div className="wish-mini">{data.wishes.slice(0,2).map(w=><span key={w.id}>{w.done?'✓':'○'} {w.text}</span>)}</div></div>
          </div><div className="phone-bottom">♡　⌂　✧　◌</div></div>
        <div className="preview-caption"><Sparkles size={14}/> Превью главного экрана</div>
      </div>
      <div className="controls-panel">
        <div className="control-title"><div><span className="builder-kicker">CUSTOMIZE</span><h3>Конструктор виджетов</h3></div><Settings2 size={19}/></div>
        <div className="widget-tabs">{[{id:'status',label:'Статус',icon:'💗'},{id:'canvas',label:'Холст',icon:'🎨'},{id:'pet',label:'Питомец',icon:'🐻'},{id:'distance',label:'Рядом',icon:'🎵'},{id:'wishlist',label:'Планы',icon:'✨'}].map(t=><button key={t.id} className={selected===t.id?'chosen':''} onClick={()=>setSelected(t.id)}><span>{t.icon}</span>{t.label}</button>)}</div>
        <div className="widget-controls">
          {selected==='status'&&<><h4>Статус и вайб</h4><label>Мой статус</label><select value={status} onChange={e=>setStatus(e.target.value)}>{statuses.map(s=><option key={s}>{s}</option>)}</select><label>Чем занят(а)</label><select value={activity} onChange={e=>setActivity(e.target.value)}>{activities.map(s=><option key={s}>{s}</option>)}</select><button className="widget-primary" onClick={()=>patch({status,activity})}>Обновить статус <Send size={14}/></button><div className="stat-pills"><span>💗 Тычков: {data.missCount}</span><span>🔥 Серия: {data.streak} дн.</span></div><button className="widget-secondary" onClick={sendMiss}>Отправить «Скучаю»</button></>}
          {selected==='canvas'&&<><h4>Общий холст</h4><label>Послание на доске</label><textarea value={canvasText} onChange={e=>setCanvasText(e.target.value)} placeholder="Нарисуй или напиши что-нибудь…"/><button className="widget-primary" onClick={()=>patch({canvasText,drawing:''})}>Отправить записку <Send size={14}/></button><label>Рисуй пальцем или мышью</label><canvas ref={canvasRef} width={600} height={300} className="drawing-canvas" onPointerDown={drawStart} onPointerMove={drawMove} onPointerUp={drawEnd} onPointerCancel={drawEnd}/><button className="widget-secondary" onClick={()=>{const c=canvasRef.current;if(c){c.getContext('2d')?.clearRect(0,0,c.width,c.height);patch({drawing:''})}}}>Очистить рисунок</button></>}
          {selected==='pet'&&<><h4>Ваш общий питомец</h4><div className="pet-big">🐻</div><p className="pet-description">Плюшик растёт от ваших совместных забот. Уровень хранится в общей комнате.</p><div className="pet-meter"><i style={{width:(data.petLevel*10)+'%'}}/></div><b>Уровень {data.petLevel} из 10</b><div className="button-row"><button className="widget-primary" onClick={()=>patch({petLevel:Math.min(10,data.petLevel+1),petMood:'Счастлив и накормлен'})}>🍓 Покормить</button><button className="widget-secondary" onClick={()=>patch({petMood:'Сладко спит 😴'})}>🌙 Уложить</button></div></>}
          {selected==='distance'&&<><h4>Музыка и расстояние</h4><p className="privacy-hint">Здесь только добровольно введённые данные. Геолокация не собирается и не отправляется автоматически.</p><label>Мой город (по желанию)</label><input value={city} onChange={e=>setCity(e.target.value)} placeholder="Например, Москва"/><label>Что я слушаю</label><input value={music} onChange={e=>setMusic(e.target.value)} placeholder="Исполнитель — трек"/><label>Расстояние (можно оставить пустым)</label><input value={data.distance==='Не делимся геолокацией'?'':data.distance} onChange={e=>patch({distance:e.target.value||'Не делимся геолокацией'})} placeholder="Например, 12 км"/><button className="widget-primary" onClick={()=>patch({city:city||'Не указан',music:music||'Пока тишина'})}>Поделиться данными <MapPin size={14}/></button></>}
          {selected==='wishlist'&&<><h4>Общие планы</h4><div className="wish-add"><input value={wish} onChange={e=>setWish(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addWish()} placeholder="Добавить идею…"/><button onClick={addWish} aria-label="Добавить"><Plus size={17}/></button></div><div className="wish-list">{data.wishes.map(w=><div className={'wish-row '+(w.done?'is-done':'')} key={w.id}><button className="wish-check" onClick={()=>toggleWish(w.id)}>{w.done?<Check size={14}/>:null}</button><span>{w.text}</span><small>{w.by}</small><button className="wish-delete" onClick={()=>patch({wishes:data.wishes.filter(x=>x.id!==w.id)})} aria-label="Удалить"><Trash2 size={13}/></button></div>)}</div></>}
        </div>
        <div className="appearance"><h4>Внешний вид</h4><label>Тема</label><div className="palette-row">{palettes.map(p=><button key={p.name} title={p.name} className={theme===p.value?'palette-active':''} style={{background:p.value}} onClick={()=>patch({theme:p.value})}/>)}</div><label>Стиль</label><div className="style-row"><button className={style==='glass'?'active':''} onClick={()=>patch({style:'glass'})}>Стекло</button><button className={style==='neon'?'active':''} onClick={()=>patch({style:'neon'})}>Неон</button><button className={style==='retro'?'active':''} onClick={()=>patch({style:'retro'})}>Пиксель</button></div><label>Размер превью</label><div className="style-row">{['small','medium','large'].map((s,i)=><button key={s} className={size===s?'active':''} onClick={()=>patch({size:s})}>{['2×2','4×2','4×4'][i]}</button>)}</div></div>
      </div>
    </div>
    <p className="builder-footnote">* Браузерная версия: это живые карточки внутри приложения. Для настоящих виджетов на домашнем экране Android/iOS потребуются нативные модули. Push, автозаряд батареи и интеграция музыкальных сервисов подключаются отдельно с разрешениями пользователя.</p>
  </section>
}
