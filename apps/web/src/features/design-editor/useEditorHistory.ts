
import { useCallback, useState } from 'react';

interface HistoryState<T> {
    past: T[];
    present: T;
    future: T[];
}

export default function useEditorHistory<T>(initialState: T) {
    const [history, setHistory] = useState<HistoryState<T>>({
        past: [],
        present: initialState,
        future: [],
    });

    const set = useCallback((newState: T) => {
        setHistory((current) => {
            if (current.present === newState) return current;

            return {
                past: [...current.past, current.present],
                present: newState,
                future: [],
            };
        });
    }, []);

    const undo = useCallback(() => {
        setHistory((current) => {
            if (current.past.length === 0) return current;

            return {
                past: current.past.slice(0, -1),
                present: current.past[current.past.length - 1],
                future: [current.present, ...current.future],
            };
        });
    }, []);

    const redo = useCallback(() => {
        setHistory((current) => {
            if (current.future.length === 0) return current;

            return {
                past: [...current.past, current.present],
                present: current.future[0],
                future: current.future.slice(1),
            };
        });
    }, []);

    const reset = useCallback((initial: T) => {
        setHistory({
            past: [],
            present: initial,
            future: [],
        });
    }, []);

    return {
        state: history.present,
        set,
        undo,
        redo,
        reset,
        canUndo: history.past.length > 0,
        canRedo: history.future.length > 0,
    };
}
