import {
    AlignCenterHorizontal,
    AlignCenterVertical,
    AlignEndHorizontal,
    AlignEndVertical,
    AlignStartHorizontal,
    AlignStartVertical,
    Copy,
    FlipHorizontal2,
    Maximize2,
    Redo2,
    RotateCw,
    Undo2,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';

import type { AlignAction, EditorSide } from './types';

interface EditorToolbarProps {
    activeSide: EditorSide;
    hasBackArtwork: boolean;
    onSwitchSide: (side: EditorSide) => void;
    onCopyFrontToBack: () => void;
    onFlipOrientation: () => void;
    onUndo: () => void;
    onRedo: () => void;
    canUndo: boolean;
    canRedo: boolean;
    hasSelection: boolean;
    onAlign: (action: AlignAction) => void;
    onDuplicateSelected: () => void;
    zoom: number;
    onZoomChange: (zoom: number) => void;
}

export default function EditorToolbar({
    activeSide,
    hasBackArtwork,
    onSwitchSide,
    onCopyFrontToBack,
    onFlipOrientation,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
    hasSelection,
    onAlign,
    onDuplicateSelected,
    zoom,
    onZoomChange,
}: EditorToolbarProps) {
    return (
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-4 py-2 text-xs">
            {/* History Controls */}
            <div className="flex items-center gap-1 border-r border-gray-200 pr-2">
                <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    title="Undo (Ctrl/Cmd + Z)"
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2.5 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                </button>

                <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo}
                    title="Redo (Ctrl/Cmd + Shift + Z)"
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2.5 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <Redo2 className="h-3.5 w-3.5" />
                    <span>Redo</span>
                </button>
            </div>

            {/* Multi-Side Switcher */}
            <div className="flex items-center gap-1 border-r border-gray-200 pr-2">
                <div className="inline-flex rounded-lg bg-gray-100 p-0.5">
                    <button
                        type="button"
                        onClick={() => onSwitchSide('front')}
                        className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                            activeSide === 'front'
                                ? 'bg-[#173424] text-white shadow-2xs'
                                : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                        Front Side
                    </button>
                    <button
                        type="button"
                        onClick={() => onSwitchSide('back')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition-colors ${
                            activeSide === 'back'
                                ? 'bg-[#173424] text-white shadow-2xs'
                                : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                        <span>Back Side</span>
                        {hasBackArtwork && (
                            <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                    activeSide === 'back' ? 'bg-emerald-300' : 'bg-emerald-600'
                                }`}
                                title="Back side has artwork"
                            />
                        )}
                    </button>
                </div>

                {activeSide === 'back' && (
                    <button
                        type="button"
                        onClick={onCopyFrontToBack}
                        title="Clone Front Side design onto Back Side"
                        className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1.5 font-medium text-gray-700 hover:bg-gray-50"
                    >
                        <FlipHorizontal2 className="h-3.5 w-3.5" />
                        <span>Copy Front</span>
                    </button>
                )}

                <button
                    type="button"
                    onClick={onFlipOrientation}
                    title="Swap Width / Height orientation"
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1.5 font-medium text-gray-700 hover:bg-gray-50"
                >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Flip Orientation</span>
                </button>
            </div>

            {/* Alignment & Duplicate Controls */}
            <div className="flex items-center gap-1 border-r border-gray-200 pr-2">
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={() => onAlign('left')}
                    title="Align Left to Trim"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <AlignStartVertical className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={() => onAlign('center-h')}
                    title="Center Horizontally"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <AlignCenterVertical className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={() => onAlign('right')}
                    title="Align Right to Trim"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <AlignEndVertical className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={() => onAlign('top')}
                    title="Align Top to Trim"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <AlignStartHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={() => onAlign('center-v')}
                    title="Center Vertically"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <AlignCenterHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={() => onAlign('bottom')}
                    title="Align Bottom to Trim"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <AlignEndHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    disabled={!hasSelection}
                    onClick={onDuplicateSelected}
                    title="Duplicate Selected (Ctrl/Cmd + D)"
                    className="ml-1 inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <Copy className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Duplicate</span>
                </button>
            </div>

            {/* Zoom Controls */}
            <div className="ml-auto flex items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => onZoomChange(Math.max(0.25, Number((zoom - 0.1).toFixed(2))))}
                    title="Zoom Out"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50"
                >
                    <ZoomOut className="h-3.5 w-3.5" />
                </button>

                <span className="min-w-12 text-center font-mono font-semibold text-gray-700">
                    {Math.round(zoom * 100)}%
                </span>

                <button
                    type="button"
                    onClick={() => onZoomChange(Math.min(2, Number((zoom + 0.1).toFixed(2))))}
                    title="Zoom In"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50"
                >
                    <ZoomIn className="h-3.5 w-3.5" />
                </button>

                <button
                    type="button"
                    onClick={() => onZoomChange(1)}
                    title="Reset Zoom to 100%"
                    className="rounded-md border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50"
                >
                    <Maximize2 className="h-3.5 w-3.5" />
                </button>
            </div>
        </div>
    );
}
