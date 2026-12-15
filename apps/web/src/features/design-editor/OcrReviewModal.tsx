import { useEffect, useState } from 'react';
import {
    AlertTriangle,
    CheckSquare,
    Eraser,
    Loader2,
    RefreshCw,
    Sparkles,
    Square,
    Type,
    X,
} from 'lucide-react';

import type { OcrContrastMode, OcrScanMode } from './ocrService.ts';
import type { OcrDetectedLine, OcrProgressState } from './types.ts';

interface OcrReviewModalProps {
    isOpen: boolean;
    progressState: OcrProgressState;
    detectedLines: OcrDetectedLine[];
    error: string | null;
    usedInvertedPass: boolean;
    hasExistingOcrLayers: boolean;
    scanMode: OcrScanMode;
    contrastMode: OcrContrastMode;
    onRescan: (scanMode: OcrScanMode, contrastMode: OcrContrastMode) => void;
    onCancelOcr: () => void;
    onClose: () => void;
    onApply: (options: {
        lines: OcrDetectedLine[];
        replaceExistingOcr: boolean;
    }) => void;
}

export default function OcrReviewModal({
    isOpen,
    progressState,
    detectedLines,
    error,
    usedInvertedPass,
    hasExistingOcrLayers,
    scanMode,
    contrastMode,
    onRescan,
    onCancelOcr,
    onClose,
    onApply,
}: OcrReviewModalProps) {
    const [draftLines, setDraftLines] = useState<OcrDetectedLine[]>(detectedLines);
    const [replaceExistingOcr, setReplaceExistingOcr] = useState(true);
    const [selectedScanMode, setSelectedScanMode] =
        useState<OcrScanMode>(scanMode);
    const [selectedContrastMode, setSelectedContrastMode] =
        useState<OcrContrastMode>(contrastMode);

    useEffect(() => {
        setDraftLines(detectedLines);
    }, [detectedLines]);

    useEffect(() => {
        setSelectedScanMode(scanMode);
        setSelectedContrastMode(contrastMode);
    }, [scanMode, contrastMode]);

    if (!isOpen) return null;

    const includedCount = draftLines.filter((l) => l.included && l.text.trim()).length;
    const maskedCount = draftLines.filter(
        (l) => l.included && l.maskBackground && l.text.trim(),
    ).length;
    const complexCount = draftLines.filter(
        (l) => l.backgroundComplexity === 'complex',
    ).length;

    const updateLine = (id: string, patch: Partial<OcrDetectedLine>) => {
        setDraftLines((prev) =>
            prev.map((line) => (line.id === id ? { ...line, ...patch } : line)),
        );
    };

    const toggleAllMasking = (enabled: boolean) => {
        setDraftLines((prev) =>
            prev.map((line) => ({
                ...line,
                maskBackground:
                    enabled && line.backgroundComplexity !== 'complex'
                        ? true
                        : enabled && line.backgroundComplexity === 'complex'
                          ? true
                          : false,
            })),
        );
    };

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Extract Editable Text (OCR)"
        >
            <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-gray-200 bg-[#0f2318] px-5 py-4 text-white">
                    <div className="flex items-center gap-2.5">
                        <div className="rounded-lg bg-emerald-500/20 p-2 text-emerald-300">
                            <Sparkles className="h-4 w-4" />
                        </div>
                        <div>
                            <h3 className="text-sm font-extrabold tracking-tight">
                                Extract Editable Text &amp; Reconstruct Background
                            </h3>
                            <p className="text-[11px] text-emerald-100/75">
                                Review OCR results, fix any typos, and convert text into editable canvas layers.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={progressState.active ? onCancelOcr : onClose}
                        className="rounded-lg p-1.5 text-gray-300 hover:bg-white/10 hover:text-white"
                        aria-label="Close OCR dialog"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {/* Progress or Error or Review Body */}
                <div className="flex-1 space-y-4 overflow-y-auto p-5">
                    {/* Controls Bar (Scan Mode & Contrast) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-1.5 font-medium text-gray-700">
                                <span>Layout:</span>
                                <select
                                    value={selectedScanMode}
                                    disabled={progressState.active}
                                    onChange={(e) =>
                                        setSelectedScanMode(e.target.value as OcrScanMode)
                                    }
                                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs"
                                >
                                    <option value="auto">Auto Blocks</option>
                                    <option value="sparse">Sparse / Scattered</option>
                                </select>
                            </label>

                            <label className="flex items-center gap-1.5 font-medium text-gray-700">
                                <span>Contrast:</span>
                                <select
                                    value={selectedContrastMode}
                                    disabled={progressState.active}
                                    onChange={(e) =>
                                        setSelectedContrastMode(
                                            e.target.value as OcrContrastMode,
                                        )
                                    }
                                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs"
                                >
                                    <option value="auto">Auto Detect</option>
                                    <option value="standard">Dark Text on Light</option>
                                    <option value="inverted">Light Text on Dark</option>
                                </select>
                            </label>

                            {usedInvertedPass && !progressState.active && (
                                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                                    Inverted contrast used
                                </span>
                            )}
                        </div>

                        <button
                            type="button"
                            disabled={progressState.active}
                            onClick={() =>
                                onRescan(selectedScanMode, selectedContrastMode)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                        >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Re-scan</span>
                        </button>
                    </div>

                    {/* Loading Progress State */}
                    {progressState.active && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
                            <Loader2 className="mx-auto mb-2.5 h-7 w-7 animate-spin text-emerald-700" />
                            <p className="text-xs font-bold text-emerald-950">
                                {progressState.status || 'Running OCR...'}
                            </p>
                            <div className="mx-auto mt-3 h-2 w-full max-w-md overflow-hidden rounded-full bg-emerald-200">
                                <div
                                    className="h-full rounded-full bg-emerald-600 transition-all duration-200"
                                    style={{ width: `${progressState.progress}%` }}
                                />
                            </div>
                            <p className="mt-1.5 font-mono text-[11px] font-semibold text-emerald-800">
                                {progressState.progress}%
                            </p>
                            <button
                                type="button"
                                onClick={onCancelOcr}
                                className="mt-4 rounded-lg border border-rose-300 bg-white px-4 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                                Cancel OCR
                            </button>
                        </div>
                    )}

                    {/* Error State */}
                    {!progressState.active && error && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
                            <div className="flex items-start gap-2.5">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                                <div className="space-y-1">
                                    <p className="font-bold">OCR Error</p>
                                    <p>{error}</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Empty State */}
                    {!progressState.active && !error && draftLines.length === 0 && (
                        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-xs text-gray-600">
                            <Type className="mx-auto mb-2 h-6 w-6 text-gray-400" />
                            <p className="font-bold text-gray-800">
                                No readable text lines were detected.
                            </p>
                            <p className="mt-1 text-gray-500">
                                Try switching Layout to <strong>Sparse / Scattered</strong> or Contrast to{' '}
                                <strong>Light Text on Dark</strong> and clicking <strong>Re-scan</strong>, or add editable text manually with <strong>Add Text</strong>.
                            </p>
                        </div>
                    )}

                    {/* Detected Lines Review List */}
                    {!progressState.active && !error && draftLines.length > 0 && (
                        <>
                            {complexCount > 0 && (
                                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                                    <div>
                                        <span className="font-bold">
                                            {complexCount} region{complexCount === 1 ? '' : 's'} sit over a gradient or textured background.
                                        </span>{' '}
                                        Automatic raster removal is disabled by default for complex regions so artwork isn&apos;t smeared. You can still opt in per line or clean manually with Undo safety.
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-gray-700">
                                    {draftLines.length} line{draftLines.length === 1 ? '' : 's'} detected &bull;{' '}
                                    <span className="text-emerald-700">
                                        {includedCount} selected
                                    </span>{' '}
                                    &bull;{' '}
                                    <span className="text-indigo-700">
                                        {maskedCount} background masked
                                    </span>
                                </span>

                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => toggleAllMasking(true)}
                                        className="rounded border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
                                    >
                                        Mask All
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => toggleAllMasking(false)}
                                        className="rounded border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
                                    >
                                        Unmask All
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-2">
                                {draftLines.map((line) => (
                                    <div
                                        key={line.id}
                                        className={`rounded-xl border p-3 transition-colors ${
                                            line.included
                                                ? 'border-emerald-200 bg-white'
                                                : 'border-gray-200 bg-gray-50 opacity-60'
                                        }`}
                                    >
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateLine(line.id, {
                                                        included: !line.included,
                                                    })
                                                }
                                                className="text-emerald-700"
                                                title={
                                                    line.included
                                                        ? 'Exclude line'
                                                        : 'Include line'
                                                }
                                            >
                                                {line.included ? (
                                                    <CheckSquare className="h-4 w-4" />
                                                ) : (
                                                    <Square className="h-4 w-4 text-gray-400" />
                                                )}
                                            </button>

                                            <input
                                                type="text"
                                                value={line.text}
                                                onChange={(e) =>
                                                    updateLine(line.id, {
                                                        text: e.target.value,
                                                    })
                                                }
                                                aria-label={`Extracted text ${line.id}`}
                                                className="min-w-[180px] flex-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium text-gray-900 focus:border-emerald-600 focus:outline-none"
                                            />

                                            <label
                                                className="flex items-center gap-1 text-[11px] text-gray-600"
                                                title="Estimated font size (px)"
                                            >
                                                <span>Size</span>
                                                <input
                                                    type="number"
                                                    min={8}
                                                    max={200}
                                                    value={line.fontSize}
                                                    onChange={(e) => {
                                                        const parsed = Number(e.target.value);
                                                        if (Number.isFinite(parsed) && parsed >= 8 && parsed <= 200) {
                                                            updateLine(line.id, { fontSize: parsed });
                                                        }
                                                    }}
                                                    className="w-14 rounded border border-gray-300 px-1.5 py-1 text-xs"
                                                />
                                            </label>

                                            <input
                                                type="color"
                                                value={line.fill}
                                                onChange={(e) =>
                                                    updateLine(line.id, {
                                                        fill: e.target.value,
                                                    })
                                                }
                                                title="Detected text color"
                                                className="h-7 w-8 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                                            />
                                        </div>

                                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-6 text-[11px]">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-700">
                                                    {line.confidence}% conf
                                                </span>
                                                <span
                                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                                        line.backgroundComplexity === 'simple'
                                                            ? 'bg-emerald-50 text-emerald-700'
                                                            : line.backgroundComplexity === 'moderate'
                                                              ? 'bg-amber-50 text-amber-700'
                                                              : 'bg-rose-50 text-rose-700'
                                                    }`}
                                                >
                                                    {line.backgroundComplexity === 'simple'
                                                        ? 'Solid bg'
                                                        : line.backgroundComplexity === 'moderate'
                                                          ? 'Smooth gradient bg'
                                                          : 'Complex bg'}
                                                </span>
                                                <span className="text-gray-400">
                                                    {line.fontWeight === 'bold' ? 'Bold' : 'Regular'} &bull;{' '}
                                                    {line.textAlign}
                                                </span>
                                            </div>

                                            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    checked={line.maskBackground}
                                                    onChange={(e) =>
                                                        updateLine(line.id, {
                                                            maskBackground: e.target.checked,
                                                        })
                                                    }
                                                    className="accent-emerald-700"
                                                />
                                                <Eraser className="h-3 w-3 text-gray-500" />
                                                <span>Mask original text</span>
                                            </label>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {hasExistingOcrLayers && (
                                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={replaceExistingOcr}
                                        onChange={(e) =>
                                            setReplaceExistingOcr(e.target.checked)
                                        }
                                        className="accent-emerald-700"
                                    />
                                    <span>
                                        Replace previously extracted OCR text layers (prevents duplicate overlapping text)
                                    </span>
                                </label>
                            )}
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-5 py-3">
                    <span className="text-[11px] text-gray-500">
                        Tip: Extracted text remains editable via double-click &amp; Properties panel, with full Undo support.
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={progressState.active ? onCancelOcr : onClose}
                            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                        >
                            {progressState.active ? 'Cancel' : 'Close'}
                        </button>
                        <button
                            type="button"
                            disabled={progressState.active || includedCount === 0}
                            onClick={() =>
                                onApply({
                                    lines: draftLines.filter(
                                        (l) => l.included && l.text.trim().length > 0,
                                    ),
                                    replaceExistingOcr,
                                })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#173424] px-4 py-2 text-xs font-bold text-white hover:bg-[#122b1d] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <Type className="h-3.5 w-3.5 text-emerald-400" />
                            <span>
                                Convert {includedCount} Line{includedCount === 1 ? '' : 's'} to Editable Text
                            </span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
