import { createContext, createElement, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Champion, Item } from '../types';
import { loadGameData } from './api';

export interface GameData {
  status: 'loading' | 'ready' | 'error';
  version: string | null;
  champions: Champion[];
  items: Item[];
  error: string | null;
  retry: () => void;
}

const GameDataContext = createContext<GameData | null>(null);

/** Loads the data once; mount a single <GameDataProvider> near the app root. */
function useLoadGameData(): GameData {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<GameData, 'retry'>>({
    status: 'loading', version: null, champions: [], items: [], error: null,
  });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, status: 'loading', error: null }));
    loadGameData().then(
      (d) => {
        if (!cancelled) {
          setState({ status: 'ready', version: d.version, champions: d.champions, items: d.items, error: null });
        }
      },
      (e: unknown) => {
        if (!cancelled) {
          setState((s) => ({ ...s, status: 'error', error: e instanceof Error ? e.message : String(e) }));
        }
      },
    );
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, retry };
}

export function GameDataProvider({ children }: { children: ReactNode }) {
  const value = useLoadGameData();
  return createElement(GameDataContext.Provider, { value }, children);
}

/** `{ status, version, champions, items, error, retry }` */
export function useGameData(): GameData {
  const ctx = useContext(GameDataContext);
  if (!ctx) throw new Error('useGameData must be used inside <GameDataProvider>');
  return ctx;
}
