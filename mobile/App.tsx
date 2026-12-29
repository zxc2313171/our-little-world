import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { PairBackend } from './src/services/pairBackend';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const supabase: SupabaseClient | null = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } })
  : null;
const pairBackend = supabase ? new PairBackend(supabase) : null;

type Mood = { emoji: string; label: string };
const moods: Mood[] = [
  { emoji: '🥰', label: 'Влюблён(а)' }, { emoji: '😊', label: 'Хорошо' },
  { emoji: '🥱', label: 'Устал(а)' }, { emoji: '😔', label: 'Грущу' },
  { emoji: '🤒', label: 'Не очень' }, { emoji: '🤩', label: 'На подъёме' }
];
type Note = { id: string; text: string; by: string; time: string };

export default function App() {
  const [name, setName] = useState('Я');
  const [partner, setPartner] = useState('Второй участник');
  const [roomCode, setRoomCode] = useState('');
  const [roomId, setRoomId] = useState('');
  const [myMood, setMyMood] = useState<Mood>(moods[0]);
  const [partnerMood, setPartnerMood] = useState<Mood>({ emoji: '⏳', label: 'Ожидает подключения' });
  const [noteText, setNoteText] = useState('');
  const [notes, setNotes] = useState<Note[]>([]);
  const [petLevel, setPetLevel] = useState(1);
  const [petHunger, setPetHunger] = useState(76);
  const [petHappiness, setPetHappiness] = useState(92);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState('Домой');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [strokes, setStrokes] = useState<{d:string;color:string;width:number}[]>([]);
  const [brushColor, setBrushColor] = useState('#8E7BBE');
  const [brushWidth, setBrushWidth] = useState(4);
  const [stickers, setStickers] = useState<string[]>(['✨']);
  const [missYou, setMissYou] = useState(false);
  const heartScale = useRef(new Animated.Value(0.7)).current;

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('owl-state-v1');
        if (raw) {
          const s = JSON.parse(raw);
          if (s.name) setName(s.name);
          if (s.partner) setPartner(s.partner);
          if (s.roomCode) setRoomCode(s.roomCode);
          if (s.roomId) setRoomId(s.roomId);
          if (s.petLevel) setPetLevel(s.petLevel);
          if (s.strokes) setStrokes(s.strokes);
          if (s.stickers) setStickers(s.stickers);
        }
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          setConnected(!!data.session);
          if (data.session && pairBackend) {
            const room = await pairBackend.getMyRoom();
            if (room) { setRoomCode(room.invite_code); setRoomId(room.id); }
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!loading) AsyncStorage.setItem('owl-state-v1', JSON.stringify({ name, partner, roomCode, roomId, petLevel, strokes, stickers })).catch(() => {});
  }, [name, partner, roomCode, roomId, notes, petLevel, strokes, stickers, loading]);

  const inviteCode = useMemo(() => roomCode, [roomCode]);

  useEffect(() => {
    if (!pairBackend || !roomId) return;
    let active = true;
    const load = async () => {
      try {
        const [remoteNotes, remoteMoods, pet, members, doodles, distance] = await Promise.all([
          pairBackend.getNotes(roomId), pairBackend.getMoods(roomId), pairBackend.getPet(roomId), pairBackend.getMembers(roomId), pairBackend.getDoodles(roomId, 1), pairBackend.getDistance(roomId),
        ]);
        if (!active) return;
        setNotes(remoteNotes.map(n => ({ id: n.id, text: n.content, by: members.find(m => m.user_id === n.author_id)?.display_name ?? 'Участник', time: new Date(n.created_at).toLocaleString() })));
        const ownId = (await supabase!.auth.getUser()).data.user?.id;
        const mine = remoteMoods.find(m => m.user_id === ownId);
        const theirs = remoteMoods.find(m => m.user_id !== ownId);
        if (mine) setMyMood(moods.find(m => m.emoji === mine.emoji && m.label === mine.status) ?? { emoji: mine.emoji, label: mine.status });
        if (theirs) { setPartner(members.find(m => m.user_id === theirs.user_id)?.display_name ?? 'Близкий человек'); setPartnerMood({ emoji: theirs.emoji, label: theirs.status }); }
        setPetLevel(pet.level); setPetHunger(pet.hunger); setPetHappiness(pet.happiness); setDistanceMeters(distance?.distance_meters ?? null);
        if (doodles[0]) setStrokes(doodles[0].drawing.map(line => ({ d: line.path, color: line.color, width: line.width })));
      } catch (error: any) { if (active) Alert.alert('Ошибка синхронизации', error?.message ?? 'Не удалось загрузить комнату.'); }
    };
    load();
    const channel = pairBackend.subscribeToRoom(roomId, () => { load(); });
    return () => { active = false; void pairBackend.unsubscribe(channel); };
  }, [roomId]);

  const saveMood = async (m: Mood) => {
    setMyMood(m);
    if (pairBackend && roomId) {
      try { await pairBackend.updateMood(roomId, m.emoji, m.label); }
      catch (error: any) { Alert.alert('Не удалось обновить настроение', error?.message ?? 'Попробуй ещё раз.'); }
    }
  };

  const sendHeart = async () => {
    if (!pairBackend || !roomId) {
      Alert.alert('Сначала подключите комнату', 'Сердечко появится у второго участника только после подключения общей комнаты.');
      return;
    }
    try {
      await pairBackend.createNote(roomId, '💗 Я скучаю и отправляю тебе сердечко!');
      setMissYou(true);
      heartScale.setValue(0.65);
      Animated.spring(heartScale, { toValue: 1, useNativeDriver: true, friction: 4, tension: 65 }).start();
    } catch (error: any) {
      Alert.alert('Не удалось отправить сердечко', error?.message ?? 'Проверь подключение и попробуй ещё раз.');
    }
  };
  const drawStart = (e:any) => { const x=e.nativeEvent.locationX*320/300, y=e.nativeEvent.locationY*250/220; setStrokes(v=>[...v,{d:'M '+x+' '+y,color:brushColor,width:brushWidth}]); };
  const drawMove = (e:any) => { const x=e.nativeEvent.locationX*320/300, y=e.nativeEvent.locationY*250/220; setStrokes(v=>{if(!v.length)return v;const n=[...v];const z=n[n.length-1];n[n.length-1]={...z,d:z.d+' L '+x+' '+y};return n;}); };

  const ensureSession = async () => {
    if (!supabase) throw new Error('Сначала нужно добавить ключи Supabase в настройки сборки.');
    const { data: current } = await supabase.auth.getSession();
    if (current.session) return;
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
  };

  const addNote = async () => {
    const value = noteText.trim();
    if (!value) return;
    if (!pairBackend || !roomId) {
      Alert.alert('Нет общей комнаты', 'Сначала создай комнату или подключись по коду.');
      return;
    }
    if (pairBackend && roomId) {
      try { await pairBackend.createNote(roomId, value); setNoteText(''); return; }
      catch (e: any) { Alert.alert('Не удалось отправить', e?.message ?? 'Проверь подключение к комнате.'); return; }
    }
    Alert.alert('Нет общей комнаты', 'Создай комнату или подключись по коду — тогда записка будет доставлена второму участнику.');
  };

  const createRoom = async () => {
    if (!pairBackend) { Alert.alert('Нет подключения', 'Для общей комнаты нужны настройки Supabase и применённая миграция.'); return; }
    try {
      await ensureSession();
      const room = await pairBackend.createRoom(name);
      setRoomCode(room.invite_code); setRoomId(room.id); setConnected(true);
      Alert.alert('Комната создана', `Передай Ксюше шестизначный код: ${room.invite_code}`);
    } catch (e: any) { Alert.alert('Не удалось создать комнату', e?.message ?? 'Проверь настройки Supabase.'); }
  };

  const joinRoom = async () => {
    const code = roomCode.trim().replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) { Alert.alert('Проверь код', 'Введи шестизначный код из приглашения.'); return; }
    if (!pairBackend) { Alert.alert('Нет подключения', 'Для общей комнаты нужны настройки Supabase и применённая миграция.'); return; }
    try {
      await ensureSession();
      const id = await pairBackend.joinRoom(code, name);
      setRoomId(id); setRoomCode(code); setConnected(true);
      Alert.alert('Готово!', 'Ты подключён(а) к общей комнате.');
    } catch (e: any) { Alert.alert('Не удалось подключиться', e?.message ?? 'Проверь код и настройки Supabase.'); }
  };

  const Header = () => (
    <View style={styles.header}>
      <View>
        <Text style={styles.eyebrow}>OUR LITTLE WORLD  ·  MADE FOR TWO</Text>
        <Text style={styles.heading}>Привет, {name} <Text style={styles.spark}>✦</Text></Text>
      </View>
      <View style={styles.headerAvatar}><Text style={{fontSize:23}}>♡</Text></View>
    </View>
  );
  const CardTitle = ({children}: {children: React.ReactNode}) => <Text style={styles.cardTitle}>{children}</Text>;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#09090E" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Header />
        {activeTab === 'Домой' && <>
          <View style={styles.glassHero}>
            <View style={styles.glassHeroTop}>
              <View><Text style={styles.glassKicker}>YOUR SHARED SPACE</Text><Text style={styles.glassHeroTitle}>Ближе, чем кажется.</Text><Text style={styles.glassSub}>Маленькие сигналы для вас двоих.</Text></View>
              <View style={styles.glassLive}><View style={styles.liveDot}/><Text style={styles.glassLiveText}>{roomId ? 'LIVE' : 'OFFLINE'}</Text></View>
            </View>
            <View style={styles.glassPeople}>
              <View style={styles.glassPerson}><View style={styles.glassAvatar}><Text style={styles.glassAvatarText}>Я</Text></View><Text style={styles.glassName}>{name}</Text><Text style={styles.glassMood}>{myMood.emoji} {myMood.label}</Text></View>
              <Text style={styles.glassConnector}>✦</Text>
              <View style={styles.glassPerson}><View style={[styles.glassAvatar,styles.glassAvatarPartner]}><Text style={styles.glassAvatarText}>♡</Text></View><Text style={styles.glassName}>{partner}</Text><Text style={styles.glassMood}>{partnerMood.emoji} {partnerMood.label}</Text></View>
            </View>
            <Text style={styles.glassFoot}>{roomId ? 'ЗАЩИЩЁННАЯ ОБЩАЯ КОМНАТА' : 'ПОДКЛЮЧИТЕ ОБЩУЮ КОМНАТУ ДЛЯ СИНХРОНИЗАЦИИ'}</Text>
          </View>
          <View style={styles.glassSectionHead}><Text style={styles.glassSectionTitle}>Live widgets</Text><Text style={styles.glassSectionHint}>ВАШ МАЛЕНЬКИЙ МИР</Text></View>
          <View style={styles.glassGrid}>
            <View style={styles.glassWidget}>
              <View style={styles.glassWidgetTop}><Text style={styles.glassKicker}>LIVE DISTANCE</Text><Text style={styles.glassTinyIcon}>⌖</Text></View>
              <View style={styles.glassMiniPerson}><View style={styles.glassMiniAvatar}><Text style={{color:'#F4F3F8',fontSize:12,fontWeight:'700'}}>К</Text></View><View><Text style={styles.glassName}>{partner}</Text><Text style={styles.glassMuted}>{partnerMood.label}</Text></View></View>
              <Text style={styles.glassDistance}>{distanceMeters === null ? '—' : distanceMeters >= 1000 ? (distanceMeters / 1000).toFixed(1) : String(distanceMeters)} <Text style={styles.glassUnit}>{distanceMeters === null ? 'км' : distanceMeters >= 1000 ? 'км' : 'м'}</Text></Text>
              <Text style={styles.glassMuted}>{distanceMeters === null ? 'Расстояние ещё не опубликовано' : 'Последнее опубликованное значение'}</Text>
            </View>
            <TouchableOpacity style={styles.glassWidget} activeOpacity={0.82} onPress={sendHeart}>
              <View style={styles.glassWidgetTop}><Text style={styles.glassKicker}>MISS YOU · PULSE</Text><Text style={styles.glassTinyIcon}>♡</Text></View>
              <View style={styles.glassHeartArea}><Animated.Text style={[styles.glassHeart,{transform:[{scale:heartScale}]}]}>♥</Animated.Text></View>
              <Text style={styles.glassCenterTitle}>Отправить импульс</Text><Text style={styles.glassMutedCenter}>{roomId ? 'Коснись, чтобы отправить сердечко' : 'Сначала подключите комнату'}</Text>
            </TouchableOpacity>
            <View style={[styles.glassWidget,styles.glassWidgetWide]}>
              <View style={styles.glassWidgetTop}><Text style={styles.glassKicker}>OUR LITTLE COMPANION</Text><Text style={styles.glassTinyIcon}>✦</Text></View>
              <View style={styles.glassPetRow}>
                <View style={styles.glassPetOrb}><Text style={styles.glassPetEmoji}>🐈</Text></View>
                <View style={styles.glassPetStats}>
                  <Text style={styles.glassPetName}>Мисо · уровень {petLevel}</Text>
                  <Text style={styles.glassMuted}>Энергия · {petHunger}%</Text><View style={styles.glassTrack}><View style={[styles.glassFill,{width:petHunger+'%'}]}/></View>
                  <Text style={styles.glassMuted}>Настроение · {petHappiness}%</Text><View style={styles.glassTrack}><View style={[styles.glassFill,styles.glassFillLilac,{width:petHappiness+'%'}]}/></View>
                </View>
              </View>
              <View style={styles.glassActions}>
                {([{action:'feed',label:'✦ Покормить'},{action:'pet',label:'♡ Погладить'}] as const).map(item=><TouchableOpacity key={item.action} style={styles.glassAction} onPress={async()=>{if(!pairBackend||!roomId){Alert.alert('Нет общей комнаты','Подключите второго участника, чтобы заботиться о питомце вместе.');return;}try{const p=await pairBackend.performPetAction(roomId,item.action);setPetLevel(p.level);setPetHunger(p.hunger);setPetHappiness(p.happiness);}catch(e:any){Alert.alert('Не получилось',e?.message??'Попробуй ещё раз.');}}}><Text style={styles.glassActionText}>{item.label}</Text></TouchableOpacity>)}
              </View>
            </View>
            <View style={[styles.glassWidget,styles.glassWidgetWide]}>
              <View style={styles.glassWidgetTop}><Text style={styles.glassKicker}>VIBE DOCK · YOUR STATUS</Text><Text style={styles.glassTinyIcon}>◌</Text></View>
              <Text style={styles.glassDockTitle}>Как ты сейчас?</Text>
              <View style={styles.glassVibes}>{moods.slice(0,4).map(m=><TouchableOpacity key={m.label} style={[styles.glassVibe,myMood.label===m.label&&styles.glassVibeActive]} onPress={()=>saveMood(m)}><Text style={styles.glassVibeEmoji}>{m.emoji}</Text><Text style={styles.glassVibeText}>{m.label}</Text></TouchableOpacity>)}</View>
              <Text style={styles.glassMuted}>Статус появится у второго участника после синхронизации.</Text>
            </View>
          </View>
          <View style={styles.glassSectionHead}><Text style={styles.glassSectionTitle}>Ваш маленький мир</Text><Text style={styles.glassSectionHint}>RECENT</Text></View>
          <View style={styles.glassNoteCard}><Text style={styles.glassKicker}>ПОСЛЕДНЯЯ ЗАПИСКА</Text><Text style={styles.glassNoteText}>{notes[0]?.text ?? 'Оставьте друг другу первое тёплое сообщение.'}</Text><TouchableOpacity onPress={()=>setActiveTab('Заметки')}><Text style={styles.glassLink}>Открыть записки  ↗</Text></TouchableOpacity></View>
          <TouchableOpacity style={styles.glassRoomButton} onPress={()=>setActiveTab('Комната')}><Text style={styles.glassRoomButtonText}>{roomId ? 'Настроить общую комнату' : 'Подключить второго участника'}  ↗</Text></TouchableOpacity>
        </>}
        {activeTab === 'Холст' && <View style={styles.panel}><Text style={styles.panelEyebrow}>ВАША ОТКРЫТКА</Text><CardTitle>Нарисуй что-нибудь 💗</CardTitle><Text style={styles.muted}>Рисуй пальцем, добавляй стикеры и сохраняй рисунок.</Text><View style={styles.canvas} onTouchStart={drawStart} onTouchMove={drawMove}><Svg width="100%" height="220" viewBox="0 0 320 250">{strokes.map((p,i)=><Path key={i} d={p.d} stroke={p.color} strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" fill="none"/> )}</Svg>{stickers.map((x,i)=><Text key={i} style={[styles.canvasSticker,{left:15+(i%4)*68,top:12+Math.floor(i/4)*38}]}>{x}</Text>)}</View><Text style={styles.fieldLabel}>ЦВЕТ КИСТИ</Text><View style={styles.palette}>{['#8E7BBE','#E58D9F','#E9A77D','#6FAE9A','#5E7EAB','#2D2A32'].map(x=><TouchableOpacity key={x} onPress={()=>setBrushColor(x)} style={[styles.colorDot,{backgroundColor:x,borderColor:brushColor===x?'#2D2A32':'#EAE4DE',borderWidth:brushColor===x?3:1}]}/>)}</View><Text style={styles.fieldLabel}>ТОЛЩИНА КИСТИ</Text><View style={styles.brushOptions}>{[3,6,10].map(v=><TouchableOpacity key={v} onPress={()=>setBrushWidth(v)} style={[styles.brushOption,brushWidth===v&&styles.brushOptionActive]}><Text style={styles.brushOptionText}>{v===3?'Тонкая':v===6?'Средняя':'Широкая'}</Text></TouchableOpacity>)}</View><Text style={styles.fieldLabel}>СТИКЕРЫ</Text><View style={styles.palette}>{['💗','✨','🌷','🐻','🌙','🦋'].map(x=><TouchableOpacity key={x} onPress={()=>{setStickers(v=>[...v,x]);}}><Text style={{fontSize:25}}>{x}</Text></TouchableOpacity>)}</View><TouchableOpacity style={styles.secondaryButton} onPress={()=>setStrokes(v=>v.slice(0,-1))}><Text style={styles.secondaryText}>Отменить последний штрих</Text></TouchableOpacity><TouchableOpacity style={styles.primaryButton} onPress={async () => { if (!pairBackend || !roomId) { Alert.alert('Нет общей комнаты', 'Подключи второго участника, чтобы сохранить общую открытку.'); return; } if (!strokes.length) { Alert.alert('Пока пусто', 'Сначала нарисуй что-нибудь на холсте.'); return; } try { await pairBackend.saveDoodle(roomId, strokes.map(line => ({ path: line.d, color: line.color, width: line.width }))); Alert.alert('Сохранено', 'Открытка доступна обоим участникам комнаты.'); } catch (error: any) { Alert.alert('Не удалось сохранить', error?.message ?? 'Попробуй ещё раз.'); } }}><Text style={styles.primaryText}>Сохранить общую открытку ✦</Text></TouchableOpacity><Text style={styles.smallHint}>{roomId ? 'Последняя сохранённая открытка загружается из общей комнаты.' : 'Для общей открытки сначала подключите комнату.'}</Text></View>}

        {activeTab === 'Настроение' && <View style={styles.panel}>
          <Text style={styles.panelEyebrow}>ВАШЕ СОСТОЯНИЕ</Text><CardTitle>Как ты сегодня?</CardTitle><Text style={styles.muted}>Выбери настроение — оно появится в вашем общем мире.</Text>
          <View style={styles.moodGrid}>{moods.map(m => <TouchableOpacity key={m.label} style={[styles.moodButton, myMood.label === m.label && styles.moodSelected]} onPress={() => saveMood(m)}><Text style={styles.moodEmoji}>{m.emoji}</Text><Text style={styles.moodLabel}>{m.label}</Text></TouchableOpacity>)}</View>
          <Text style={styles.smallHint}>Сейчас: {myMood.emoji} {myMood.label}</Text>
        </View>}
        {activeTab === 'Заметки' && <View style={styles.panel}>
          <Text style={styles.panelEyebrow}>СООБЩЕНИЯ ДЛЯ ДВОИХ</Text><CardTitle>Ваши записки 💌</CardTitle><Text style={styles.muted}>Оставляйте друг другу тёплые слова.</Text>
          <TextInput value={noteText} onChangeText={setNoteText} placeholder="Напиши что-нибудь хорошее..." placeholderTextColor="#777F99" multiline style={styles.input} />
          <TouchableOpacity style={styles.primaryButton} onPress={addNote}><Text style={styles.primaryText}>Отправить записку  ↗</Text></TouchableOpacity>
          {notes.map(n => <View key={n.id} style={styles.noteItem}><Text style={styles.noteText}>{n.text}</Text><Text style={styles.noteMeta}>{n.by} · {n.time}</Text></View>)}
        </View>}
        {activeTab === 'Питомец' && <View style={styles.panel}>
          <Text style={styles.panelEyebrow}>ВАШ ОБЩИЙ ДРУГ</Text><Text style={styles.petEmoji}>🐱</Text><CardTitle>Маленький любимец</CardTitle><Text style={styles.muted}>Заботьтесь о нём вместе и открывайте новые уровни.</Text>
          <View style={styles.levelRow}><Text style={styles.levelText}>УРОВЕНЬ {petLevel}</Text><Text style={styles.levelText}>♡ {petLevel * 20}/100</Text></View>
          <View style={styles.progress}><View style={[styles.progressFill, {width: `${Math.min(petLevel * 20,100)}%`}]} /></View>
          <View style={styles.brushOptions}>
            {([{ action: 'feed', label: '🍓 Покормить' }, { action: 'pet', label: '♡ Погладить' }, { action: 'play', label: '⚽ Играть' }] as const).map(item => <TouchableOpacity key={item.action} style={styles.brushOption} onPress={async () => { if (!pairBackend || !roomId) { Alert.alert('Питомец пока не подключён', 'Создай общую комнату, чтобы действия сохранялись для вас обоих.'); return; } try { const pet = await pairBackend.performPetAction(roomId, item.action); setPetLevel(pet.level); setPetHunger(pet.hunger); setPetHappiness(pet.happiness); } catch (e: any) { Alert.alert('Не получилось', e?.message ?? 'Попробуй ещё раз.'); } }}><Text style={styles.brushOptionText}>{item.label}</Text></TouchableOpacity>)}
          </View>
          <Text style={styles.smallHint}>{roomId ? 'Питомец общий: действия синхронизируются между участниками.' : 'Создай комнату, чтобы завести общего питомца.'}</Text>
        </View>}
        {activeTab === 'Комната' && <View style={styles.panel}>
          <Text style={styles.panelEyebrow}>ТОЛЬКО ДЛЯ ВАС ДВОИХ</Text><CardTitle>Общая комната</CardTitle><Text style={styles.muted}>Создай комнату и передай код второму участнику.</Text>
          {roomCode ? <Text style={styles.code}>{inviteCode}</Text> : <Text style={styles.smallHint}>Код появится после создания комнаты.</Text>}
          <TouchableOpacity style={styles.primaryButton} onPress={createRoom}><Text style={styles.primaryText}>Создать приглашение  ↗</Text></TouchableOpacity>
          <Text style={styles.fieldLabel}>ИЛИ ВВЕДИ КОД ПРИГЛАШЕНИЯ</Text>
          <TextInput value={roomCode} onChangeText={setRoomCode} placeholder="Например, 482193" placeholderTextColor="#777F99" autoCapitalize="characters" style={styles.inputSingle} />
          <TouchableOpacity style={styles.secondaryButton} onPress={joinRoom}><Text style={styles.secondaryText}>Подключиться</Text></TouchableOpacity>
          <Text style={styles.smallHint}>{roomId ? 'Комната подключена. Код можно передать второму участнику.' : 'Нужны настройки Supabase и применённая миграция базы данных.'}</Text>
        </View>}
        <View style={styles.footer}><Text style={styles.footerText}>MADE FOR TWO  ·  OUR LITTLE WORLD</Text><Text style={styles.footerSub}>{roomId ? '● Общая комната подключена' : supabase ? (connected ? '● Аккаунт подключён' : 'Ожидает входа в аккаунт') : 'Демо-режим · данные пока на устройстве'}</Text></View>
      </ScrollView>
      <View style={styles.nav}>
        {['Домой','Холст','Настроение','Заметки','Питомец','Комната'].map((tab, i) => { const icons=['home-outline','color-palette-outline','happy-outline','chatbubble-ellipses-outline','paw-outline','people-outline']; return <TouchableOpacity key={tab} style={styles.navItem} onPress={() => {setActiveTab(tab);}}><View style={[styles.navIconWrap,activeTab === tab && styles.navIconActive]}><Ionicons name={icons[i] as any} size={19} color={activeTab===tab?'#2D2A32':'#9A9290'}/></View><Text style={[styles.navLabel,activeTab === tab && styles.navActive]}>{tab}</Text></TouchableOpacity>; })}
      </View>
      {missYou && <View style={styles.missOverlay}><Text style={[styles.confetti,{left:'12%',top:'16%'}]}>💗</Text><Text style={[styles.confetti,{left:'76%',top:'19%'}]}>💖</Text><Text style={[styles.confetti,{left:'17%',top:'72%'}]}>💕</Text><Text style={[styles.confetti,{left:'75%',top:'73%'}]}>💘</Text><Animated.View style={[styles.missModal,{transform:[{scale:heartScale}]}]}><Text style={{fontSize:64}}>💗</Text><Text style={styles.missModalTitle}>Я скучаю!</Text><Text style={styles.missSub}>Записка с сердечком отправлена в общую комнату.</Text><TouchableOpacity style={styles.primaryButton} onPress={()=>setMissYou(false)}><Text style={styles.primaryText}>Отлично ✨</Text></TouchableOpacity></Animated.View></View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:'#09090E'},content:{paddingHorizontal:16,paddingTop:10,paddingBottom:28},
  header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:24},eyebrow:{color:'#A19A98',fontSize:9,letterSpacing:2.1,fontWeight:'800'},heading:{color:'#F4F3F8',fontSize:27,fontWeight:'800',marginTop:7,letterSpacing:-.7},spark:{color:'#8E7BBE'},headerAvatar:{width:46,height:46,borderRadius:16,backgroundColor:'rgba(255,255,255,0.08)',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#343952'},
  hero:{backgroundColor:'#F7F1EC',borderRadius:30,padding:20,overflow:'hidden',borderWidth:1,borderColor:'#EEE5DD'},heroOrb:{position:'absolute',width:230,height:230,borderRadius:115,backgroundColor:'#E6E0F8',right:-100,top:-125,opacity:.22},heroTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start'},heroEyebrow:{color:'#A38DBF',fontSize:9,fontWeight:'800',letterSpacing:1.8},heroTitle:{color:'#2D2A32',fontSize:20,fontWeight:'800',marginTop:8,maxWidth:210,lineHeight:26,letterSpacing:-.4},livePill:{flexDirection:'row',alignItems:'center',backgroundColor:'#EDE7E1',borderRadius:20,paddingHorizontal:10,paddingVertical:7},liveDot:{width:6,height:6,borderRadius:4,backgroundColor:'#82B79A',marginRight:6},liveText:{color:'#8F8588',fontSize:8,fontWeight:'800',letterSpacing:1},
  coupleRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-around',marginTop:25,marginBottom:22},profile:{alignItems:'center',minWidth:90},profileRing:{width:76,height:76,borderRadius:26,borderWidth:1.5,borderColor:'#E0C9B9',backgroundColor:'#FFD6C9',alignItems:'center',justifyContent:'center'},partnerRing:{borderColor:'#D9B6C7',backgroundColor:'#E6E0F8'},profileAvatar:{width:64,height:64,borderRadius:22,backgroundColor:'#FFD6C9',alignItems:'center',justifyContent:'center'},partnerAvatar:{backgroundColor:'#E6E0F8'},profileEmoji:{fontSize:34},profileName:{color:'#2D2A32',fontSize:13,fontWeight:'800',marginTop:9},profileMood:{color:'#918B91',fontSize:10,marginTop:4},heartWrap:{alignItems:'center',justifyContent:'center',marginTop:-8},heartGlyph:{color:'#D98FA8',fontSize:29},heartCaption:{color:'#A19A98',fontSize:7,fontWeight:'800',letterSpacing:1.3,marginTop:2},heroBottom:{borderTopWidth:1,borderTopColor:'#EEEAE5',paddingTop:13,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},heroBottomText:{color:'#918B91',fontSize:10,fontWeight:'600'},heroArrow:{color:'#8E7BBE',fontSize:16},
  sectionHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:27,marginBottom:14},sectionTitle:{color:'#2D2A32',fontSize:19,fontWeight:'800',letterSpacing:-.4},sectionSub:{color:'#A19A98',fontSize:10,marginTop:4},sectionMark:{color:'#8E7BBE',fontSize:22},
  widgetGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between'},widget:{width:'48.2%',minHeight:153,borderRadius:23,padding:15,marginBottom:12,borderWidth:1,overflow:'hidden'},moodWidget:{backgroundColor:'#EAF3EC',borderColor:'#DDE9E0'},noteWidget:{backgroundColor:'#F8E9E8',borderColor:'#EBD9D9'},petWidget:{backgroundColor:'#EEEAF7',borderColor:'#E0D9ED'},roomWidget:{backgroundColor:'#F8EEDF',borderColor:'#EAE0CD'},widgetTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},widgetKicker:{color:'#8E8987',fontSize:8,fontWeight:'800',letterSpacing:1.2},widgetGlyph:{color:'#8E7BBE',fontSize:16},widgetEmoji:{fontSize:28,marginTop:14},widgetTitle:{color:'#2D2A32',fontSize:14,fontWeight:'800',marginTop:8},widgetCaption:{color:'#8D8582',fontSize:10,marginTop:4},
  memoryCard:{backgroundColor:'#FFFFFF',borderRadius:23,padding:18,marginTop:5,borderWidth:1,borderColor:'#EEEAE5'},memoryHead:{flexDirection:'row',justifyContent:'space-between'},memoryKicker:{color:'#A19A98',fontSize:8,fontWeight:'800',letterSpacing:1.5},memoryIcon:{color:'#B7A7FF',fontSize:14},memoryQuote:{color:'#2D2A32',fontSize:14,lineHeight:22,marginTop:14},memoryFoot:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:17},memoryAuthor:{color:'#A19A98',fontSize:10},memoryLink:{color:'#8E7BBE',fontSize:10,fontWeight:'700'},
  panel:{backgroundColor:'#FFFFFF',borderRadius:26,padding:19,borderWidth:1,borderColor:'#F0ECE7',marginTop:3},panelEyebrow:{color:'#A38DBF',fontSize:9,fontWeight:'800',letterSpacing:1.7,marginBottom:10},cardTitle:{color:'#2D2A32',fontSize:19,fontWeight:'800',marginBottom:8,letterSpacing:-.4},muted:{color:'#918B91',fontSize:12,lineHeight:19},
  moodGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',marginTop:18},moodButton:{width:'31.5%',backgroundColor:'#FCF8F4',borderRadius:17,alignItems:'center',paddingVertical:15,marginBottom:10,borderWidth:1,borderColor:'#EEEAE5'},moodSelected:{borderColor:'#8E7BBE',backgroundColor:'#F0EAF7'},moodEmoji:{fontSize:27},moodLabel:{color:'#5D5659',fontSize:10,marginTop:7},smallHint:{color:'#A19A98',fontSize:11,lineHeight:17,marginTop:14},
  input:{backgroundColor:'#FCF8F4',borderRadius:16,color:'#2D2A32',padding:14,minHeight:90,textAlignVertical:'top',marginTop:17,borderWidth:1,borderColor:'#EEEAE5'},inputSingle:{backgroundColor:'#FCF8F4',borderRadius:15,color:'#2D2A32',padding:14,marginTop:10,borderWidth:1,borderColor:'#EEEAE5'},primaryButton:{backgroundColor:'#8E7BBE',padding:15,borderRadius:16,alignItems:'center',marginTop:13},primaryText:{color:'#FFFFFF',fontWeight:'900',fontSize:12,letterSpacing:.2},secondaryButton:{borderWidth:1,borderColor:'#CFC4DF',padding:14,borderRadius:15,alignItems:'center',marginTop:10},secondaryText:{color:'#77669F',fontWeight:'800'},noteItem:{paddingVertical:15,borderBottomWidth:1,borderBottomColor:'#EEEAE5'},noteText:{color:'#2D2A32',fontSize:14,lineHeight:21},noteMeta:{color:'#A19A98',fontSize:10,marginTop:7},petEmoji:{fontSize:72,textAlign:'center',marginVertical:20},levelRow:{flexDirection:'row',justifyContent:'space-between',marginTop:20},levelText:{color:'#5D5659',fontWeight:'800',fontSize:10,letterSpacing:1},progress:{height:8,backgroundColor:'#F0ECE7',borderRadius:8,marginTop:10,overflow:'hidden'},progressFill:{height:8,backgroundColor:'#8E7BBE',borderRadius:8},code:{color:'#8E7BBE',fontSize:27,fontWeight:'900',letterSpacing:2,textAlign:'center',marginVertical:20},fieldLabel:{color:'#9A9FB8',fontSize:9,fontWeight:'800',letterSpacing:1.2,marginTop:22},
  brushOptions:{flexDirection:'row',gap:9,marginTop:8},brushOption:{paddingHorizontal:15,paddingVertical:9,borderRadius:12,backgroundColor:'#F7F3EF',borderWidth:1,borderColor:'#EEE8E2'},brushOptionActive:{borderColor:'#8E7BBE',backgroundColor:'#F0EAF7'},brushOptionText:{fontSize:10,fontWeight:'700',color:'#5D5659'},
  canvas:{height:220,backgroundColor:'#FCF7F1',borderRadius:20,marginTop:16,overflow:'hidden',borderWidth:1,borderColor:'#F0E9E2'},canvasSticker:{position:'absolute',fontSize:24},palette:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:8},colorDot:{width:29,height:29,borderRadius:15},missCard:{backgroundColor:'#EADFF1',borderRadius:23,padding:16,marginTop:15,flexDirection:'row',alignItems:'center'},missTitle:{fontSize:15,fontWeight:'800',color:'#4E4359'},missSub:{fontSize:10,color:'#877B8E',marginTop:4},missOverlay:{...StyleSheet.absoluteFillObject,backgroundColor:'rgba(53,42,55,0.38)',alignItems:'center',justifyContent:'center',padding:24},confetti:{position:'absolute',fontSize:30},missModal:{width:'100%',backgroundColor:'#FFFDF9',borderRadius:28,padding:24,alignItems:'center',elevation:10},missModalTitle:{fontSize:25,fontWeight:'900',color:'#2D2A32',marginTop:6},
  footer:{alignItems:'center',paddingVertical:25},footerText:{color:'#A19A98',fontSize:8,fontWeight:'800',letterSpacing:1.8},footerSub:{color:'#B0A9A5',fontSize:9,marginTop:7},
  nav:{flexDirection:'row',backgroundColor:'rgba(16,16,24,0.96)',borderTopWidth:1,borderTopColor:'rgba(255,255,255,0.12)',paddingTop:9,paddingBottom:7,justifyContent:'space-around',elevation:12,shadowColor:'#9D9187',shadowOpacity:.12,shadowRadius:14,shadowOffset:{width:0,height:-5}},navItem:{alignItems:'center',flex:1},navIconWrap:{width:35,height:29,borderRadius:11,alignItems:'center',justifyContent:'center'},navIconActive:{backgroundColor:'rgba(184,169,255,0.18)'},navIcon:{color:'#A19A98',fontSize:19},navLabel:{color:'rgba(235,233,245,0.58)',fontSize:8,marginTop:3,fontWeight:'600'},navActive:{color:'#D9D0FF'}

  glassHero:{backgroundColor:'rgba(255,255,255,0.075)',borderRadius:34,padding:18,borderWidth:1,borderColor:'rgba(255,255,255,0.18)',overflow:'hidden',shadowColor:'#000',shadowOpacity:.35,shadowRadius:28,elevation:10},
  glassHeroTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start'},glassKicker:{color:'rgba(235,233,245,0.65)',fontSize:9,fontWeight:'700',letterSpacing:1.5},glassHeroTitle:{color:'#F4F3F8',fontSize:27,fontWeight:'700',letterSpacing:-1,marginTop:10},glassSub:{color:'rgba(235,233,245,0.62)',fontSize:11,marginTop:6},glassLive:{flexDirection:'row',alignItems:'center',gap:6,borderRadius:20,paddingHorizontal:10,paddingVertical:7,backgroundColor:'rgba(255,255,255,0.07)',borderWidth:1,borderColor:'rgba(255,255,255,0.14)'},glassLiveText:{color:'#D8D4E1',fontSize:8,fontWeight:'800',letterSpacing:1},
  glassPeople:{flexDirection:'row',justifyContent:'center',alignItems:'center',gap:34,marginTop:23,marginBottom:20},glassPerson:{alignItems:'center',minWidth:80},glassAvatar:{width:52,height:52,borderRadius:19,backgroundColor:'rgba(184,169,255,0.22)',borderWidth:1,borderColor:'rgba(255,255,255,0.22)',alignItems:'center',justifyContent:'center'},glassAvatarPartner:{backgroundColor:'rgba(255,158,188,0.18)'},glassAvatarText:{color:'#F4F3F8',fontSize:20,fontWeight:'600'},glassName:{color:'#F4F3F8',fontSize:12,fontWeight:'700',marginTop:7},glassMood:{color:'rgba(235,233,245,0.62)',fontSize:10,marginTop:3},glassConnector:{color:'#B8A9FF',fontSize:23},glassFoot:{color:'rgba(235,233,245,0.48)',fontSize:8,letterSpacing:1.1,borderTopWidth:1,borderTopColor:'rgba(255,255,255,0.1)',paddingTop:12},
  glassSectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:26,marginBottom:12},glassSectionTitle:{color:'#F4F3F8',fontSize:17,fontWeight:'650',letterSpacing:-.4},glassSectionHint:{color:'rgba(235,233,245,0.45)',fontSize:8,letterSpacing:1.2},glassGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:10},
  glassWidget:{width:'48.2%',minHeight:184,padding:13,borderRadius:25,backgroundColor:'rgba(255,255,255,0.075)',borderWidth:1,borderColor:'rgba(255,255,255,0.18)',overflow:'hidden'},glassWidgetWide:{width:'100%',minHeight:190},glassWidgetTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},glassTinyIcon:{color:'#B8A9FF',fontSize:18},glassMiniPerson:{flexDirection:'row',alignItems:'center',gap:8,marginTop:16},glassMiniAvatar:{width:29,height:29,borderRadius:11,backgroundColor:'rgba(255,158,188,0.2)',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'rgba(255,255,255,0.18)'},glassMuted:{color:'rgba(235,233,245,0.58)',fontSize:9,marginTop:3},glassDistance:{color:'#F4F3F8',fontSize:31,fontWeight:'700',letterSpacing:-1.3,marginTop:13,fontVariant:['tabular-nums']},glassUnit:{color:'#C5C1D0',fontSize:13,fontWeight:'500'},glassHeartArea:{height:88,alignItems:'center',justifyContent:'center'},glassHeart:{color:'#FF9EBC',fontSize:54,textShadowColor:'rgba(255,158,188,0.5)',textShadowRadius:18},glassCenterTitle:{color:'#F4F3F8',fontSize:11,fontWeight:'700',textAlign:'center'},glassMutedCenter:{color:'rgba(235,233,245,0.55)',fontSize:9,textAlign:'center',marginTop:5},
  glassPetRow:{flexDirection:'row',alignItems:'center',gap:17,marginTop:14},glassPetOrb:{width:112,height:112,borderRadius:56,backgroundColor:'rgba(184,169,255,0.11)',borderWidth:1,borderColor:'rgba(255,255,255,0.1)',alignItems:'center',justifyContent:'center'},glassPetEmoji:{fontSize:62},glassPetStats:{flex:1},glassPetName:{color:'#F4F3F8',fontSize:13,fontWeight:'700',marginBottom:9},glassTrack:{height:5,borderRadius:5,backgroundColor:'rgba(255,255,255,0.1)',overflow:'hidden',marginTop:5,marginBottom:9},glassFill:{height:5,borderRadius:5,backgroundColor:'#9CE7C7'},glassFillLilac:{backgroundColor:'#B8A9FF'},glassActions:{flexDirection:'row',gap:8,marginTop:13},glassAction:{flex:1,paddingVertical:11,borderRadius:14,alignItems:'center',backgroundColor:'rgba(255,255,255,0.07)',borderWidth:1,borderColor:'rgba(255,255,255,0.15)'},glassActionText:{color:'#F4F3F8',fontSize:10,fontWeight:'700'},
  glassDockTitle:{color:'#F4F3F8',fontSize:17,fontWeight:'650',marginTop:16},glassVibes:{flexDirection:'row',gap:7,marginTop:13},glassVibe:{flex:1,minHeight:65,borderRadius:15,alignItems:'center',justifyContent:'center',gap:5,backgroundColor:'rgba(255,255,255,0.045)',borderWidth:1,borderColor:'rgba(255,255,255,0.09)'},glassVibeActive:{backgroundColor:'rgba(184,169,255,0.17)',borderColor:'rgba(184,169,255,0.48)'},glassVibeEmoji:{fontSize:18},glassVibeText:{color:'#DAD6E2',fontSize:8,fontWeight:'600'},glassNoteCard:{padding:16,borderRadius:22,backgroundColor:'rgba(255,255,255,0.07)',borderWidth:1,borderColor:'rgba(255,255,255,0.16)'},glassNoteText:{color:'#F4F3F8',fontSize:13,lineHeight:20,marginTop:12,marginBottom:12},glassLink:{color:'#B8A9FF',fontSize:10,fontWeight:'700'},glassRoomButton:{padding:15,borderRadius:17,alignItems:'center',marginTop:12,backgroundColor:'rgba(184,169,255,0.15)',borderWidth:1,borderColor:'rgba(184,169,255,0.3)'},glassRoomButtonText:{color:'#E8E2FF',fontSize:11,fontWeight:'700'},

});
