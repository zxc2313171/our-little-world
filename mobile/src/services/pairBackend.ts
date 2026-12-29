import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

export type PairRoom = {
  id: string;
  invite_code: string;
};

export type PairMember = {
  user_id: string;
  display_name: string;
  joined_at: string;
};

export type PairMood = {
  room_id: string;
  user_id: string;
  emoji: string;
  status: string;
  updated_at: string;
};

export type PairNote = {
  id: string;
  room_id: string;
  author_id: string;
  content: string;
  created_at: string;
  updated_at: string;
};

export type PairDoodle = {
  id: string;
  room_id: string;
  author_id: string;
  drawing: Array<{
    path: string;
    color: string;
    width: number;
  }>;
  created_at: string;
};

export type PairPet = {
  room_id: string;
  name: string;
  species: 'cat' | 'dog' | 'bunny' | 'bear';
  hunger: number;
  happiness: number;
  level: number;
  experience: number;
  updated_at: string;
};

export type PairDistance = {
  room_id: string;
  distance_meters: number;
  updated_by: string;
  updated_at: string;
};

export type PairRealtimeEvent =
  | { table: 'pair_moods'; event: 'INSERT' | 'UPDATE' | 'DELETE'; record: PairMood | null }
  | { table: 'pair_notes'; event: 'INSERT' | 'UPDATE' | 'DELETE'; record: PairNote | null }
  | { table: 'pair_doodles'; event: 'INSERT' | 'UPDATE' | 'DELETE'; record: PairDoodle | null }
  | { table: 'pair_pets'; event: 'INSERT' | 'UPDATE' | 'DELETE'; record: PairPet | null }
  | { table: 'pair_distance'; event: 'INSERT' | 'UPDATE' | 'DELETE'; record: PairDistance | null };

export class PairBackend {
  constructor(private readonly supabase: SupabaseClient) {}

  private async requireUserId(): Promise<string> {
    const { data, error } = await this.supabase.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error('Войдите в аккаунт, чтобы продолжить.');
    return data.user.id;
  }

  async createRoom(displayName: string): Promise<PairRoom> {
    const cleanName = displayName.trim();
    if (!cleanName || cleanName.length > 40) {
      throw new Error('Имя должно содержать от 1 до 40 символов.');
    }

    const { data, error } = await this.supabase.rpc('create_pair_room', {
      display_name: cleanName,
    });
    if (error) throw error;

    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.room_id || !row?.invite_code) {
      throw new Error('Сервер не вернул данные новой комнаты.');
    }

    return { id: row.room_id, invite_code: row.invite_code };
  }

  async joinRoom(inviteCode: string, displayName: string): Promise<string> {
    const code = inviteCode.replace(/\s/g, '');
    const cleanName = displayName.trim();

    if (!/^\d{6}$/.test(code)) {
      throw new Error('Код комнаты должен состоять из шести цифр.');
    }
    if (!cleanName || cleanName.length > 40) {
      throw new Error('Имя должно содержать от 1 до 40 символов.');
    }

    const { data, error } = await this.supabase.rpc('join_pair_room', {
      entered_code: code,
      display_name: cleanName,
    });
    if (error) throw error;
    if (typeof data !== 'string') {
      throw new Error('Сервер не вернул идентификатор комнаты.');
    }
    return data;
  }

  async getMyRoom(): Promise<PairRoom | null> {
    const userId = await this.requireUserId();
    const { data, error } = await this.supabase
      .from('pair_room_members')
      .select('room_id, pair_rooms!inner(id, invite_code)')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const room = data.pair_rooms as unknown as { id: string; invite_code: string };
    return { id: room.id, invite_code: room.invite_code };
  }

  async getMembers(roomId: string): Promise<PairMember[]> {
    const { data, error } = await this.supabase
      .from('pair_room_members')
      .select('user_id, display_name, joined_at')
      .eq('room_id', roomId)
      .order('joined_at', { ascending: true });

    if (error) throw error;
    return (data ?? []) as PairMember[];
  }

  async updateMood(roomId: string, emoji: string, status: string): Promise<void> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase.from('pair_moods').upsert(
      {
        room_id: roomId,
        user_id: userId,
        emoji,
        status,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'room_id,user_id' },
    );
    if (error) throw error;
  }

  async getMoods(roomId: string): Promise<PairMood[]> {
    const { data, error } = await this.supabase
      .from('pair_moods')
      .select('*')
      .eq('room_id', roomId)
      .order('updated_at', { ascending: false });

    if (error) throw error;
    return (data ?? []) as PairMood[];
  }

  async createNote(roomId: string, content: string): Promise<PairNote> {
    const userId = await this.requireUserId();
    const cleanContent = content.trim();
    if (!cleanContent || cleanContent.length > 2000) {
      throw new Error('Записка должна содержать от 1 до 2000 символов.');
    }

    const { data, error } = await this.supabase
      .from('pair_notes')
      .insert({ room_id: roomId, author_id: userId, content: cleanContent })
      .select('*')
      .single();

    if (error) throw error;
    return data as PairNote;
  }

  async getNotes(roomId: string, limit = 50): Promise<PairNote[]> {
    const { data, error } = await this.supabase
      .from('pair_notes')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 100));

    if (error) throw error;
    return (data ?? []) as PairNote[];
  }

  async saveDoodle(
    roomId: string,
    drawing: PairDoodle['drawing'],
  ): Promise<PairDoodle> {
    const userId = await this.requireUserId();
    if (!drawing.length || drawing.length > 300) {
      throw new Error('Рисунок пустой или содержит слишком много линий.');
    }

    const { data, error } = await this.supabase
      .from('pair_doodles')
      .insert({ room_id: roomId, author_id: userId, drawing })
      .select('*')
      .single();

    if (error) throw error;
    return data as PairDoodle;
  }

  async getDoodles(roomId: string, limit = 20): Promise<PairDoodle[]> {
    const { data, error } = await this.supabase
      .from('pair_doodles')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 50));

    if (error) throw error;
    return (data ?? []) as PairDoodle[];
  }

  async getPet(roomId: string): Promise<PairPet> {
    const { data, error } = await this.supabase
      .from('pair_pets')
      .select('*')
      .eq('room_id', roomId)
      .single();

    if (error) throw error;
    return data as PairPet;
  }

  async performPetAction(
    roomId: string,
    action: 'feed' | 'pet' | 'play',
  ): Promise<PairPet> {
    const { data, error } = await this.supabase.rpc('perform_pair_pet_action', {
      target_room_id: roomId,
      pet_action: action,
    });

    if (error) throw error;
    return data as PairPet;
  }

  async getDistance(roomId: string): Promise<PairDistance | null> {
    const { data, error } = await this.supabase
      .from('pair_distance')
      .select('*')
      .eq('room_id', roomId)
      .maybeSingle();

    if (error) throw error;
    return data as PairDistance | null;
  }

  async publishDistance(roomId: string, distanceMeters: number): Promise<void> {
    const userId = await this.requireUserId();
    if (!Number.isInteger(distanceMeters) || distanceMeters < 0 || distanceMeters > 50000000) {
      throw new Error('Некорректное значение расстояния.');
    }

    const { error } = await this.supabase.from('pair_distance').upsert(
      {
        room_id: roomId,
        distance_meters: distanceMeters,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'room_id' },
    );

    if (error) throw error;
  }

  subscribeToRoom(
    roomId: string,
    onEvent: (event: PairRealtimeEvent) => void,
  ): RealtimeChannel {
    const channel = this.supabase.channel('pair-room-' + roomId);

    const tables: PairRealtimeEvent['table'][] = [
      'pair_moods',
      'pair_notes',
      'pair_doodles',
      'pair_pets',
      'pair_distance',
    ];

    tables.forEach((table) => {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: 'room_id=eq.' + roomId,
        },
        (payload) => {
          onEvent({
            table,
            event: payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE',
            record: (payload.eventType === 'DELETE' ? payload.old : payload.new) as never,
          } as PairRealtimeEvent);
        },
      );
    });

    return channel.subscribe();
  }

  async unsubscribe(channel: RealtimeChannel): Promise<void> {
    await this.supabase.removeChannel(channel);
  }
}
