import React, { useEffect, useMemo, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const supabase: SupabaseClient | null = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } })
  : null;

type Mood = { emoji: string; label: string };
const moods: Mood[] = [
  { emoji: '🥰', label: 'Влюблён(а)' }, { emoji: '😊', label: 'Хорошо' },
  { emoji: '🥱', label: 'Устал(а)' }, { emoji: '😔', label: 'Грущу' },
  { emoji: '🤒', label: 'Не очень' }, { emoji: '🤩', label: 'На подъёме' }
];
type Note = { id: string; text: string; by: string; time: string };

export default function App() {
  const [name, setName] = useState('Антон');
  const [partner, setPartner] = useState('Ксюша');
  const [roomCode, setRoomCode] = useState('');
  const [myMood, setMyMood] = useState<Mood>(moods[0]);
  const [partnerMood, setPartnerMood] = useState<Mood>({ emoji: '🌷', label: 'Думает о тебе' });
  const [noteText, setNoteText] = useState('');
  const [notes, setNotes] = useState<Note[]>([
    { id: '1', text: 'Сегодня обязательно найдём время друг для друга 💗', by: 'Ксюша', time: 'сегодня' },
    { id: '2', text: 'Ты — моё любимое уведомление', by: 'Антон', time: 'вчера' }
  ]);
  const [petLevel, setPetLevel] = useState(3);
  const [activeTab, setActiveTab] = useState('Домой');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('owl-state-v1');
        if (raw) {
          const s = JSON.parse(raw);
          if (s.name) setName(s.name);
          if (s.partner) setPartner(s.partner);
          if (s.roomCode) setRoomCode(s.roomCode);
          if (s.notes) setNotes(s.notes);
          if (s.petLevel) setPetLevel(s.petLevel);
        }
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          setConnected(!!data.session);
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!loading) AsyncStorage.setItem('owl-state-v1', JSON.stringify({ name, partner, roomCode, notes, petLevel })).catch(() => {});
  }, [name, partner, roomCode, notes, petLevel, loading]);

  const inviteCode = useMemo(() => roomCode || 'LOVE-2026', [roomCode]);

  useEffect(() => {
    if (!supabase || !roomCode) return;
    let active = true;
    const load = async () => {
      const { data, error } = await supabase!.from('notes').select('id,text,author,created_at').eq('room_code', roomCode).order('created_at', { ascending: false }).limit(50);
      if (!error && active && data) setNotes(data.map((n: any) => ({ id: n.id, text: n.text, by: n.author, time: new Date(n.created_at).toLocaleString() })));
    };
    load();
    const channel = supabase.channel('notes-' + roomCode).on('postgres_changes', { event: '*', schema: 'public', table: 'notes', filter: 'room_code=eq.' + roomCode }, () => load()).subscribe();
    return () => { active = false; supabase!.removeChannel(channel); };
  }, [roomCode]);

  const saveMood = (m: Mood) => {
    setMyMood(m);
    Alert.alert('Настроение обновлено', `Теперь у тебя статус: ${m.label}`);
  };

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
    if (supabase && roomCode) {
      try {
        await ensureSession();
        const { error } = await supabase.from('notes').insert({ room_code: roomCode, text: value, author: name });
        if (error) throw error;
        setNoteText('');
        return;
      } catch (e: any) {
        Alert.alert('Не удалось отправить', e?.message ?? 'Проверь подключение к комнате.');
        return;
      }
    }
    setNotes([{ id: String(Date.now()), text: value, by: name, time: 'только что' }, ...notes]);
    setNoteText('');
  };

  const createRoom = async () => {
    const code = 'LOVE-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    if (supabase) {
      try {
        await ensureSession();
        const { error } = await supabase.rpc('join_room', { p_room_code: code, p_display_name: name });
        if (error) throw error;
      } catch (e: any) {
        Alert.alert('Не удалось создать комнату', e?.message ?? 'Проверь настройки Supabase.');
        return;
      }
    }
    setRoomCode(code);
    Alert.alert('Комната создана', `Передай Ксюше этот код: ${code}`);
  };

  const joinRoom = async () => {
    const code = roomCode.trim().toUpperCase();
    if (code.length < 4) {
      Alert.alert('Проверь код', 'Введи код комнаты, который прислал близкий человек.');
      return;
    }
    if (supabase) {
      try {
        await ensureSession();
        const { error } = await supabase.rpc('join_room', { p_room_code: code, p_display_name: name });
        if (error) throw error;
      } catch (e: any) {
        Alert.alert('Не удалось подключиться', e?.message ?? 'Проверь код и настройки Supabase.');
        return;
      }
    }
    setRoomCode(code);
    Alert.alert('Код принят', supabase ? 'Ты подключён(а) к общей комнате.' : 'Код сохранён локально. Для общей синхронизации нужны ключи Supabase.');
  };

  const Header = () => (
    <View style={styles.header}>
      <View>
        <Text style={styles.eyebrow}>ВАШ МАЛЕНЬКИЙ МИР</Text>
        <Text style={styles.heading}>Привет, {name} <Text>✦</Text></Text>
      </View>
      <View style={styles.avatar}><Text style={{fontSize:24}}>💞</Text></View>
    </View>
  );

  const CardTitle = ({children}: {children: React.ReactNode}) => <Text style={styles.cardTitle}>{children}</Text>;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#11101F" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Header />
        <View style={styles.hero}>
          <View style={styles.heroGlow} />
          <Text style={styles.heroLabel}>СЕЙЧАС МЕЖДУ ВАМИ</Text>
          <Text style={styles.heroTitle}>Одно большое чувство</Text>
          <Text style={styles.heroSub}>Даже если вы не рядом — вы в одном мире.</Text>
          <View style={styles.peopleRow}>
            <View style={styles.person}>
              <View style={styles.personAvatar}><Text style={styles.personEmoji}>🧑🏻</Text></View>
              <Text style={styles.personName}>{name}</Text>
              <Text style={styles.personMood}>{myMood.emoji} {myMood.label}</Text>
            </View>
            <View style={styles.heart}><Text style={{fontSize:28}}>♡</Text></View>
            <View style={styles.person}>
              <View style={[styles.personAvatar, styles.pinkAvatar]}><Text style={styles.personEmoji}>👩🏻</Text></View>
              <Text style={styles.personName}>{partner}</Text>
              <Text style={styles.personMood}>{partnerMood.emoji} {partnerMood.label}</Text>
            </View>
          </View>
          <View style={styles.connection}><View style={styles.dot} /><Text style={styles.connectionText}>{roomCode ? 'Ваша комната создана' : 'Ваш мир ждёт второго участника'}</Text></View>
        </View>

        {activeTab === 'Домой' && <>
          <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Ваш день</Text><Text style={styles.muted}>маленькие моменты ✨</Text></View>
          <View style={styles.grid}>
            <TouchableOpacity style={styles.tile} onPress={() => setActiveTab('Настроение')}>
              <Text style={styles.tileIcon}>🌤️</Text><Text style={styles.tileTitle}>Настроение</Text><Text style={styles.tileSub}>Расскажи, как ты</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tile} onPress={() => setActiveTab('Заметки')}>
              <Text style={styles.tileIcon}>💌</Text><Text style={styles.tileTitle}>Записки</Text><Text style={styles.tileSub}>{notes.length} общих сообщений</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tile} onPress={() => setActiveTab('Питомец')}>
              <Text style={styles.tileIcon}>🐾</Text><Text style={styles.tileTitle}>Ваш питомец</Text><Text style={styles.tileSub}>Уровень {petLevel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tile} onPress={() => setActiveTab('Комната')}>
              <Text style={styles.tileIcon}>🔐</Text><Text style={styles.tileTitle}>Ваша комната</Text><Text style={styles.tileSub}>Пригласить друг друга</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.card}>
            <CardTitle>💗 Маленькое напоминание</CardTitle>
            <Text style={styles.quote}>«Любовь — это когда обычный день становится особенным просто потому, что вы есть друг у друга».</Text>
            <Text style={styles.quoteBy}>— для вас двоих</Text>
          </View>
          <View style={styles.card}>
            <View style={styles.cardRow}><CardTitle>Последняя записка</CardTitle><TouchableOpacity onPress={() => setActiveTab('Заметки')}><Text style={styles.link}>Все →</Text></TouchableOpacity></View>
            <Text style={styles.noteText}>{notes[0]?.text ?? 'Напишите друг другу что-нибудь хорошее.'}</Text>
            <Text style={styles.noteMeta}>{notes[0]?.by ?? ''} · {notes[0]?.time ?? ''}</Text>
          </View>
        </>}

        {activeTab === 'Настроение' && <View style={styles.card}>
          <CardTitle>Как ты сегодня?</CardTitle><Text style={styles.muted}>Выбери настроение — оно появится в вашем общем мире.</Text>
          <View style={styles.moodGrid}>{moods.map(m => <TouchableOpacity key={m.label} style={[styles.moodButton, myMood.label === m.label && styles.moodSelected]} onPress={() => saveMood(m)}><Text style={styles.moodEmoji}>{m.emoji}</Text><Text style={styles.moodLabel}>{m.label}</Text></TouchableOpacity>)}</View>
          <Text style={styles.smallHint}>Сейчас: {myMood.emoji} {myMood.label}</Text>
        </View>}

        {activeTab === 'Заметки' && <View style={styles.card}>
          <CardTitle>Ваши записки 💌</CardTitle><Text style={styles.muted}>Оставляйте друг другу тёплые слова.</Text>
          <TextInput value={noteText} onChangeText={setNoteText} placeholder="Напиши что-нибудь хорошее..." placeholderTextColor="#77738D" multiline style={styles.input} />
          <TouchableOpacity style={styles.primaryButton} onPress={addNote}><Text style={styles.primaryText}>Отправить записку ✨</Text></TouchableOpacity>
          {notes.map(n => <View key={n.id} style={styles.noteItem}><Text style={styles.noteText}>{n.text}</Text><Text style={styles.noteMeta}>{n.by} · {n.time}</Text></View>)}
        </View>}

        {activeTab === 'Питомец' && <View style={styles.card}>
          <Text style={styles.petEmoji}>🐱</Text><CardTitle>Ваш общий пушистик</CardTitle><Text style={styles.muted}>Заботьтесь о нём вместе и открывайте новые уровни.</Text>
          <View style={styles.levelRow}><Text style={styles.levelText}>Уровень {petLevel}</Text><Text style={styles.levelText}>❤️ {petLevel * 20}/100</Text></View>
          <View style={styles.progress}><View style={[styles.progressFill, {width: `${Math.min(petLevel * 20,100)}%`}]} /></View>
          <TouchableOpacity style={styles.primaryButton} onPress={() => setPetLevel(v => Math.min(v + 1, 5))}><Text style={styles.primaryText}>Покормить и поиграть 🥕</Text></TouchableOpacity>
          <Text style={styles.smallHint}>Пока это локальный питомец на этом устройстве. Общий прогресс включим вместе с синхронизацией.</Text>
        </View>}

        {activeTab === 'Комната' && <View style={styles.card}>
          <CardTitle>Ваша общая комната 🔐</CardTitle><Text style={styles.muted}>Создай комнату и передай код второму участнику.</Text>
          <Text style={styles.code}>{inviteCode}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={createRoom}><Text style={styles.primaryText}>Создать код приглашения</Text></TouchableOpacity>
          <Text style={styles.fieldLabel}>Или введи код Ксюши / Антона</Text>
          <TextInput value={roomCode} onChangeText={setRoomCode} placeholder="Например, LOVE-A7K2" placeholderTextColor="#77738D" autoCapitalize="characters" style={styles.inputSingle} />
          <TouchableOpacity style={styles.secondaryButton} onPress={joinRoom}><Text style={styles.secondaryText}>Подключиться</Text></TouchableOpacity>
          <Text style={styles.smallHint}>Реальное объединение двух аккаунтов заработает после подключения Supabase и применения схемы базы данных.</Text>
        </View>}

        <View style={styles.footer}><Text style={styles.footerText}>Сделано с теплом для двоих · Our Little World</Text><Text style={styles.footerSub}>{supabase ? (connected ? 'Сервис подключён' : 'Ожидает входа в аккаунт') : 'Демо-режим · данные пока хранятся на устройстве'}</Text></View>
      </ScrollView>
      <View style={styles.nav}>
        {['Домой','Настроение','Заметки','Питомец','Комната'].map((tab, i) => <TouchableOpacity key={tab} style={styles.navItem} onPress={() => setActiveTab(tab)}><Text style={[styles.navIcon, activeTab === tab && styles.navActive]}>{['⌂','☼','✉','♡','◈'][i]}</Text><Text style={[styles.navLabel, activeTab === tab && styles.navActive]}>{tab}</Text></TouchableOpacity>)}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:'#11101F'}, content:{padding:20,paddingBottom:30}, header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:8,marginBottom:22}, eyebrow:{color:'#A69DBD',fontSize:10,letterSpacing:2,fontWeight:'700'}, heading:{color:'#FFF9FF',fontSize:27,fontWeight:'800',marginTop:5}, avatar:{width:48,height:48,borderRadius:17,backgroundColor:'#28223E',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#51446A'},
  hero:{backgroundColor:'#28203F',borderRadius:28,padding:22,overflow:'hidden',borderWidth:1,borderColor:'#514268'},heroGlow:{position:'absolute',width:180,height:180,borderRadius:90,backgroundColor:'#70466C',right:-60,top:-90,opacity:.35},heroLabel:{color:'#D7B5D9',fontSize:10,fontWeight:'800',letterSpacing:2},heroTitle:{color:'#FFF5FF',fontSize:23,fontWeight:'800',marginTop:10},heroSub:{color:'#C6BBD2',fontSize:13,marginTop:6},peopleRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-around',marginTop:23},person:{alignItems:'center',minWidth:90},personAvatar:{width:64,height:64,borderRadius:23,backgroundColor:'#51415F',alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:'#A78BAF'},pinkAvatar:{backgroundColor:'#69465E',borderColor:'#D49AB6'},personEmoji:{fontSize:32},personName:{color:'#FFF',fontWeight:'700',marginTop:8},personMood:{color:'#D0C3D7',fontSize:11,marginTop:4},heart:{width:44,height:44,borderRadius:22,backgroundColor:'#49334D',alignItems:'center',justifyContent:'center'},connection:{flexDirection:'row',alignItems:'center',alignSelf:'center',marginTop:22,backgroundColor:'#1E1A30',paddingHorizontal:13,paddingVertical:8,borderRadius:20},dot:{width:7,height:7,borderRadius:4,backgroundColor:'#D88EB6',marginRight:8},connectionText:{color:'#D8CADD',fontSize:11},
  sectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:27,marginBottom:13},sectionTitle:{color:'#FFF',fontSize:19,fontWeight:'800'},muted:{color:'#9F98B2',fontSize:12,lineHeight:18},grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between'},tile:{width:'48%',backgroundColor:'#1D1A2D',borderRadius:21,padding:16,marginBottom:12,borderWidth:1,borderColor:'#302A43',minHeight:126},tileIcon:{fontSize:25},tileTitle:{color:'#F8F1FF',fontWeight:'700',fontSize:14,marginTop:11},tileSub:{color:'#9690A8',fontSize:11,marginTop:4},
  card:{backgroundColor:'#1D1A2D',borderRadius:22,padding:19,marginTop:14,borderWidth:1,borderColor:'#302A43'},cardTitle:{color:'#FFF4FF',fontSize:17,fontWeight:'800',marginBottom:8},quote:{color:'#E4D7E8',fontSize:14,lineHeight:23,marginTop:8},quoteBy:{color:'#A99CB4',fontSize:11,marginTop:10},cardRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},link:{color:'#E7A8CA',fontWeight:'700'},noteText:{color:'#F3EAF5',fontSize:14,lineHeight:21},noteMeta:{color:'#9189A2',fontSize:11,marginTop:7},
  moodGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',marginTop:18},moodButton:{width:'31%',backgroundColor:'#29243A',borderRadius:17,alignItems:'center',paddingVertical:15,marginBottom:10,borderWidth:1,borderColor:'#39314B'},moodSelected:{borderColor:'#D68DB6',backgroundColor:'#3B2940'},moodEmoji:{fontSize:27},moodLabel:{color:'#D9D0E1',fontSize:10,marginTop:7},smallHint:{color:'#A59CB4',fontSize:11,lineHeight:17,marginTop:14},
  input:{backgroundColor:'#29243A',borderRadius:15,color:'#FFF',padding:14,minHeight:90,textAlignVertical:'top',marginTop:16,borderWidth:1,borderColor:'#3A334C'},inputSingle:{backgroundColor:'#29243A',borderRadius:14,color:'#FFF',padding:14,marginTop:9,borderWidth:1,borderColor:'#3A334C'},primaryButton:{backgroundColor:'#C77FA9',padding:15,borderRadius:15,alignItems:'center',marginTop:12},primaryText:{color:'#211626',fontWeight:'800',fontSize:13},secondaryButton:{borderWidth:1,borderColor:'#A77B9F',padding:14,borderRadius:14,alignItems:'center',marginTop:10},secondaryText:{color:'#E7B5D2',fontWeight:'700'},noteItem:{paddingVertical:15,borderBottomWidth:1,borderBottomColor:'#373047'},petEmoji:{fontSize:72,textAlign:'center',marginVertical:15},levelRow:{flexDirection:'row',justifyContent:'space-between',marginTop:20},levelText:{color:'#E9D7EC',fontWeight:'700',fontSize:12},progress:{height:9,backgroundColor:'#373047',borderRadius:8,marginTop:10,overflow:'hidden'},progressFill:{height:9,backgroundColor:'#D78CB7',borderRadius:8},code:{color:'#F4B7D7',fontSize:28,fontWeight:'900',letterSpacing:2,textAlign:'center',marginVertical:18},fieldLabel:{color:'#D8CADD',fontSize:12,marginTop:20},
  footer:{alignItems:'center',paddingVertical:25},footerText:{color:'#9E91AB',fontSize:11},footerSub:{color:'#6F687F',fontSize:10,marginTop:5},nav:{flexDirection:'row',backgroundColor:'#1A1728',borderTopWidth:1,borderTopColor:'#302A43',paddingTop:10,paddingBottom:7,justifyContent:'space-around'},navItem:{alignItems:'center',flex:1},navIcon:{color:'#777087',fontSize:21},navLabel:{color:'#777087',fontSize:9,marginTop:3},navActive:{color:'#E6A6CA'}
});
