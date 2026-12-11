import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConnectionState } from '../types';

/** 后端推送的命名事件类型 */
export type SSEEventName = 'snapshot' | 'metrics' | 'status' | 'alarm' | 'stats';

/** 事件监听器，data 为已 JSON.parse 的负载（解析失败时保留原始字符串） */
export type SSEMessageHandler = (data: unknown) => void;

/** 需要监听的所有命名事件 */
const NAMED_EVENTS: SSEEventName[] = ['snapshot', 'metrics', 'status', 'alarm', 'stats'];

/** 最大重连次数，超过后置为「断开」状态 */
const MAX_RETRIES = 12;
/** 重连最大间隔（毫秒） */
const MAX_DELAY = 15000;

export interface UseSSEResult {
  /** 当前连接状态 */
  state: ConnectionState;
  /** 订阅某个命名事件，返回取消订阅函数 */
  subscribe: (event: SSEEventName, handler: SSEMessageHandler) => () => void;
}

/**
 * 封装浏览器原生 EventSource：
 * - 显式监听 snapshot / metrics / status / alarm / stats 命名事件
 * - 断开后按指数退避自动重连，并维护连接状态
 * - 断线重连成功（且此前已连接过）时回调 onReconnect，用于重新拉取全量数据
 */
export function useSSE(url: string, onReconnect?: () => void): UseSSEResult {
  const [state, setState] = useState<ConnectionState>('connecting');
  const listenersRef = useRef<Map<SSEEventName, Set<SSEMessageHandler>>>(new Map());
  const sourceRef = useRef<EventSource | null>(null);
  const retryRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const everConnectedRef = useRef(false);
  const onReconnectRef = useRef(onReconnect);
  onReconnectRef.current = onReconnect;

  /** 订阅：使用 ref 保存监听器，避免每次订阅都重建 EventSource */
  const subscribe = useCallback((event: SSEEventName, handler: SSEMessageHandler) => {
    let set = listenersRef.current.get(event);
    if (!set) {
      set = new Set<SSEMessageHandler>();
      listenersRef.current.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }, []);

  useEffect(() => {
    let disposed = false;

    const dispatch = (event: SSEEventName, raw: string): void => {
      const set = listenersRef.current.get(event);
      if (!set || set.size === 0) return;
      let parsed: unknown = raw;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw;
      }
      set.forEach((handler) => handler(parsed));
    };

    const clearTimer = (): void => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const connect = (): void => {
      if (disposed) return;
      clearTimer();
      setState(everConnectedRef.current ? 'reconnecting' : 'connecting');

      const source = new EventSource(url);
      sourceRef.current = source;

      source.onopen = () => {
        if (disposed) return;
        const wasConnected = everConnectedRef.current;
        everConnectedRef.current = true;
        retryRef.current = 0;
        setState('connected');
        // 断线恢复后重新拉取一次全量数据
        if (wasConnected) {
          onReconnectRef.current?.();
        }
      };

      NAMED_EVENTS.forEach((name) => {
        source.addEventListener(name, (evt: Event) => {
          const message = evt as MessageEvent<string>;
          dispatch(name, message.data);
        });
      });

      source.onerror = () => {
        if (disposed) return;
        source.close();
        sourceRef.current = null;
        retryRef.current += 1;
        if (retryRef.current > MAX_RETRIES) {
          setState('disconnected');
          return;
        }
        setState('reconnecting');
        const delay = Math.min(1000 * 2 ** (retryRef.current - 1), MAX_DELAY);
        timerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimer();
      sourceRef.current?.close();
      sourceRef.current = null;
    };
  }, [url]);

  return { state, subscribe };
}
