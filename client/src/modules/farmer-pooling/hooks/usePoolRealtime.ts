import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '../../../core/api/supabaseClient.js';
import type { TransportPoolDto } from '../farmerPooling.service.js';

export type RealtimeStatus = 'live' | 'reconnecting' | 'offline';

interface UsePoolRealtimeOptions {
  enabled?: boolean;
  onInsert: (pool: TransportPoolDto) => void;
  onUpdate: (pool: TransportPoolDto) => void;
  onReconnect?: () => void;
}

export function usePoolRealtime({
  enabled = true,
  onInsert,
  onUpdate,
  onReconnect,
}: UsePoolRealtimeOptions): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>('offline');

  useEffect(() => {
    if (!enabled) {
      setStatus('offline');
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setStatus('offline');
      return;
    }

    let wasDisconnected = false;

    const channel = supabase
      .channel('public:transport_pools:live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'transport_pools' },
        (payload) => {
          if (payload.new) {
            onInsert(payload.new as TransportPoolDto);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'transport_pools' },
        (payload) => {
          if (payload.new) {
            onUpdate(payload.new as TransportPoolDto);
          }
        }
      )
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') {
          setStatus('live');
          if (wasDisconnected) {
            wasDisconnected = false;
            onReconnect?.();
          }
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
          wasDisconnected = true;
          setStatus('reconnecting');
        } else if (state === 'CLOSED') {
          setStatus('offline');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, onInsert, onUpdate, onReconnect]);

  return status;
}
