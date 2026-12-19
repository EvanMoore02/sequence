import { useEffect, useRef, useState } from 'react';
import type { Stats } from './types';
import { readSavedData } from './appState';

export type StatsSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export function usePlayerStatsSync(stats: Stats, onStats: (stats: Stats) => void): StatsSyncStatus {
  const [uid, setUid] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<StatsSyncStatus>('local');
  const currentStats = useRef(stats);
  const onStatsRef = useRef(onStats);
  currentStats.current = stats;
  onStatsRef.current = onStats;

  useEffect(() => {
    let active = true;
    let currentUid: string | null = null;
    let stopWatchingAuth: (() => void) | undefined;
    let stopWatchingStats: (() => void) | undefined;

    import('./firebaseClient').then(({ watchAuthentication, syncPlayerStats, watchPlayerStats }) => {
      if (!active) return;
      stopWatchingAuth = watchAuthentication((user) => {
        const nextUid = user && !user.isAnonymous ? user.uid : null;
        if (nextUid === currentUid) return;
        currentUid = nextUid;
        stopWatchingStats?.();
        stopWatchingStats = undefined;
        setUid(nextUid);
        setReady(false);
        setStatus(nextUid ? 'syncing' : 'local');
        if (!nextUid) return;

        const localStats = readSavedData()?.stats ?? currentStats.current;
        void syncPlayerStats(nextUid, localStats).then((mergedStats) => {
          if (!active || currentUid !== nextUid) return;
          onStatsRef.current(mergedStats);
          setReady(true);
          setStatus('synced');
          stopWatchingStats = watchPlayerStats(nextUid, (remoteStats) => {
            if (active && currentUid === nextUid) {
              onStatsRef.current(remoteStats);
              setStatus('synced');
            }
          }, () => setStatus('error'));
        }).catch(() => {
          if (active && currentUid === nextUid) {
            setReady(false);
            setStatus('error');
          }
        });
      });
    }).catch(() => {});

    return () => {
      active = false;
      stopWatchingAuth?.();
      stopWatchingStats?.();
    };
  }, []);

  useEffect(() => {
    if (!uid || !ready) return;
    import('./firebaseClient').then(({ savePlayerStats }) => savePlayerStats(uid, stats))
      .then(() => setStatus('synced'))
      .catch(() => setStatus('error'));
  }, [uid, ready, stats]);

  return status;
}
