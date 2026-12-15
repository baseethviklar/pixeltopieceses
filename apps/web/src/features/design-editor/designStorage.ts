import type { EditorDocument, PreflightSummary } from './types';

export interface StoredDesignRecord {
    document: EditorDocument;
    frontFileId: string;
    backFileId?: string | null;
    preflight?: PreflightSummary | null;
    updatedAt: string;
}

export interface StorageSaveResult {
    ok: boolean;
    quotaExceeded: boolean;
    bytes: number;
    draftSaved: boolean;
    error?: string;
}

const FILE_KEY_PREFIX = 'pxp:design:file:';
const DRAFT_KEY_PREFIX = 'pxp:design:draft:';

function safeReadJson<T>(key: string): T | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null;
    }
}

function isQuotaError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const maybeErr = err as { name?: string; code?: number };
    return (
        maybeErr.name === 'QuotaExceededError' ||
        maybeErr.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        maybeErr.code === 22 ||
        maybeErr.code === 1014
    );
}

function tryWriteJson(
    key: string,
    serialized: string,
): { ok: boolean; quotaExceeded: boolean; error?: string } {
    if (typeof window === 'undefined' || !window.localStorage) {
        return { ok: false, quotaExceeded: false };
    }
    try {
        window.localStorage.setItem(key, serialized);
        return { ok: true, quotaExceeded: false };
    } catch (err) {
        const quotaExceeded = isQuotaError(err);
        return {
            ok: false,
            quotaExceeded,
            error: quotaExceeded
                ? 'Browser localStorage quota exceeded for editable layer draft.'
                : 'Unable to save editable design draft locally.',
        };
    }
}

function safeRemoveKey(key: string): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        window.localStorage.removeItem(key);
    } catch {
        // Ignore storage errors.
    }
}

export function saveDesignForFileId(
    frontFileId: string,
    record: Omit<StoredDesignRecord, 'updatedAt'>,
): StorageSaveResult {
    const payload: StoredDesignRecord = {
        ...record,
        updatedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(payload);
    const fileWrite = tryWriteJson(`${FILE_KEY_PREFIX}${frontFileId}`, serialized);
    let draftSaved = false;

    if (record.document.productSlug) {
        const draftWrite = tryWriteJson(
            `${DRAFT_KEY_PREFIX}${record.document.productSlug}`,
            serialized,
        );
        draftSaved = draftWrite.ok;
    }

    return {
        ok: fileWrite.ok,
        quotaExceeded: fileWrite.quotaExceeded,
        bytes: serialized.length,
        draftSaved,
        error: fileWrite.error,
    };
}

export function saveDesignDraft(
    document: EditorDocument,
    frontFileId = '',
    backFileId: string | null = null,
    preflight: PreflightSummary | null = null,
): StorageSaveResult {
    if (!document.productSlug) {
        return {
            ok: false,
            quotaExceeded: false,
            bytes: 0,
            draftSaved: false,
        };
    }
    const payload: StoredDesignRecord = {
        document,
        frontFileId,
        backFileId,
        preflight,
        updatedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(payload);
    const writeResult = tryWriteJson(
        `${DRAFT_KEY_PREFIX}${document.productSlug}`,
        serialized,
    );

    return {
        ok: writeResult.ok,
        quotaExceeded: writeResult.quotaExceeded,
        bytes: serialized.length,
        draftSaved: writeResult.ok,
        error: writeResult.error,
    };
}

export function loadDesignByFileId(
    frontFileId: string,
): StoredDesignRecord | null {
    return safeReadJson<StoredDesignRecord>(`${FILE_KEY_PREFIX}${frontFileId}`);
}

export function loadDesignDraft(
    productSlug: string,
): StoredDesignRecord | null {
    return safeReadJson<StoredDesignRecord>(`${DRAFT_KEY_PREFIX}${productSlug}`);
}

export function clearDesignDraft(productSlug: string): void {
    safeRemoveKey(`${DRAFT_KEY_PREFIX}${productSlug}`);
}
