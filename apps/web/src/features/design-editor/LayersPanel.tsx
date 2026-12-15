import {
    ArrowDown,
    ArrowUp,
    Eye,
    EyeOff,
    Lock,
    Trash2,
    Unlock,
} from 'lucide-react';

import type { EditorLayer, LayerOrderAction } from './types';

interface LayersPanelProps {
    layers: EditorLayer[];
    selectedLayerId: string | null;
    onSelectLayer: (id: string) => void;
    onReorderLayer: (id: string, action: LayerOrderAction) => void;
    onToggleVisibility: (id: string) => void;
    onToggleLock: (id: string) => void;
    onDeleteLayer: (id: string) => void;
}

export default function LayersPanel({
    layers,
    selectedLayerId,
    onSelectLayer,
    onReorderLayer,
    onToggleVisibility,
    onToggleLock,
    onDeleteLayer,
}: LayersPanelProps) {
    // Display top-most layer first to match standard design tools.
    const topDownLayers = [...layers].reverse();

    return (
        <aside className="flex w-52 shrink-0 flex-col border-r border-gray-200 bg-white p-3">
            <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                    Layers
                </h3>
                <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-600">
                    {layers.length}
                </span>
            </div>

            {topDownLayers.length === 0 ? (
                <p className="rounded-lg border border-dashed border-gray-200 p-4 text-center text-xs text-gray-500">
                    Add text, shapes, or logos to build your design.
                </p>
            ) : (
                <ul className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                    {topDownLayers.map((layer, displayIdx) => {
                        const isTop = displayIdx === 0;
                        const isBottom = displayIdx === topDownLayers.length - 1;
                        const isSelected = selectedLayerId === layer.id;

                        return (
                            <li
                                key={layer.id}
                                className={`rounded-lg border p-2 transition-colors ${
                                    isSelected
                                        ? 'border-emerald-600 bg-emerald-50/70'
                                        : 'border-gray-200 hover:border-gray-300'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => onSelectLayer(layer.id)}
                                        className="min-w-0 flex-1 text-left"
                                    >
                                        <span className="block truncate text-xs font-semibold text-gray-900">
                                            {layer.name}
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-gray-400">
                                            <span>{layer.type}</span>
                                            {layer.role === 'imported-design' && (
                                                <span className="rounded bg-slate-100 px-1 py-0.2 font-semibold text-slate-600">
                                                    Imported
                                                </span>
                                            )}
                                            {layer.role === 'ocr-text' && (
                                                <span className="rounded bg-emerald-100 px-1 py-0.2 font-semibold text-emerald-700">
                                                    OCR
                                                </span>
                                            )}
                                            {layer.role === 'extracted-logo' && (
                                                <span className="rounded bg-indigo-100 px-1 py-0.2 font-semibold text-indigo-700">
                                                    Logo
                                                </span>
                                            )}
                                        </span>
                                    </button>

                                    <div className="flex items-center gap-0.5">
                                        <button
                                            type="button"
                                            disabled={isTop}
                                            onClick={() => onReorderLayer(layer.id, 'forward')}
                                            aria-label={`Bring ${layer.name} forward`}
                                            title="Bring Forward"
                                            className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
                                        >
                                            <ArrowUp className="h-3 w-3" />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isBottom}
                                            onClick={() => onReorderLayer(layer.id, 'backward')}
                                            aria-label={`Send ${layer.name} backward`}
                                            title="Send Backward"
                                            className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
                                        >
                                            <ArrowDown className="h-3 w-3" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onToggleVisibility(layer.id)}
                                            aria-label={`Toggle visibility for ${layer.name}`}
                                            title={layer.visible ? 'Hide Layer' : 'Show Layer'}
                                            className="rounded p-1 text-gray-500 hover:bg-gray-100"
                                        >
                                            {layer.visible ? (
                                                <Eye className="h-3 w-3" />
                                            ) : (
                                                <EyeOff className="h-3 w-3 text-amber-600" />
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onToggleLock(layer.id)}
                                            aria-label={`Toggle lock for ${layer.name}`}
                                            title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                                            className="rounded p-1 text-gray-500 hover:bg-gray-100"
                                        >
                                            {layer.locked ? (
                                                <Lock className="h-3 w-3 text-amber-600" />
                                            ) : (
                                                <Unlock className="h-3 w-3" />
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onDeleteLayer(layer.id)}
                                            aria-label={`Delete ${layer.name}`}
                                            title="Delete Layer"
                                            className="rounded p-1 text-rose-500 hover:bg-rose-50"
                                        >
                                            <Trash2 className="h-3 w-3" />
                                        </button>
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </aside>
    );
}
