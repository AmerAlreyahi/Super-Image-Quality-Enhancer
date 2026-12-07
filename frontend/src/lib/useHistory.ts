import { useCallback, useEffect, useRef, useState } from "react";

const MAX_HISTORY = 30;

/**
 * Bounded Undo/Redo stack for graph/document editors.
 * Keeps `past` and `future` snapshots in refs alongside lightweight lengths for reactive buttons.
 */
export function useHistory<T>(value: T | null, apply: (next: T) => void, resetKey: string | undefined) {
  const pastRef = useRef<T[]>([]);
  const futureRef = useRef<T[]>([]);
  const latestRef = useRef<T | null>(value);
  latestRef.current = value;

  const [counts, setCounts] = useState({ past: 0, future: 0 });
  const prevKeyRef = useRef(resetKey);

  useEffect(() => {
    if (prevKeyRef.current !== resetKey) {
      prevKeyRef.current = resetKey;
      pastRef.current = [];
      futureRef.current = [];
      setCounts({ past: 0, future: 0 });
    }
  }, [resetKey]);

  const record = useCallback(
    (next: T) => {
      const cur = latestRef.current;
      if (cur !== null) {
        pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), structuredClone(cur)];
        futureRef.current = [];
        setCounts({ past: pastRef.current.length, future: 0 });
      }
      apply(next);
    },
    [apply],
  );

  const undo = useCallback(() => {
    const cur = latestRef.current;
    const prev = pastRef.current.pop();
    if (!prev || cur === null) return;
    futureRef.current = [structuredClone(cur), ...futureRef.current.slice(0, MAX_HISTORY - 1)];
    setCounts({ past: pastRef.current.length, future: futureRef.current.length });
    apply(prev);
  }, [apply]);

  const redo = useCallback(() => {
    const cur = latestRef.current;
    const next = futureRef.current.shift();
    if (!next || cur === null) return;
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), structuredClone(cur)];
    setCounts({ past: pastRef.current.length, future: futureRef.current.length });
    apply(next);
  }, [apply]);

  return {
    record,
    undo,
    redo,
    canUndo: counts.past > 0,
    canRedo: counts.future > 0,
  };
}
