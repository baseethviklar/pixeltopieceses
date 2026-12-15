import {
    AlignCenter,
    AlignLeft,
    AlignRight,
    Bold,
    Eraser,
    Italic,
    Maximize,
    Replace,
    RotateCcw,
    Scissors,
    Underline,
} from 'lucide-react';

import type { SelectedObjectStyle } from './types';

const FONT_FAMILIES = [
    'Inter',
    'Montserrat',
    'Roboto',
    'Playfair Display',
    'Lora',
    'Space Mono',
    'Arial',
    'Georgia',
    'Courier New',
];

const BACKGROUND_SWATCHES = [
    '#ffffff',
    '#f8fafc',
    '#fef3c7',
    '#ecfdf5',
    '#173424',
    '#0f172a',
    '#1e3a8a',
    '#7f1d1d',
];

const COLOR_SWATCHES = [
    '#111827',
    '#ffffff',
    '#173424',
    '#059669',
    '#2563eb',
    '#dc2626',
    '#d97706',
    '#7c3aed',
];

interface PropertiesPanelProps {
    style: SelectedObjectStyle;
    backgroundColor: string;
    onBackgroundColorChange: (color: string) => void;
    onTextChange: (value: string) => void;
    onTextStyleChange: (
        updates: Partial<
            Pick<
                SelectedObjectStyle,
                | 'fontFamily'
                | 'fontSize'
                | 'fontWeight'
                | 'fontStyle'
                | 'underline'
                | 'textAlign'
                | 'charSpacing'
                | 'lineHeight'
                | 'fill'
                | 'opacity'
            >
        >,
    ) => void;
    onShapeStyleChange: (
        updates: Partial<
            Pick<
                SelectedObjectStyle,
                'fill' | 'stroke' | 'strokeWidth' | 'rx' | 'opacity'
            >
        >,
    ) => void;
    onImageOpacityChange: (opacity: number) => void;
    onFitImageToTrim: () => void;
    onFitImageToSafeZone: () => void;
    onFillImageToBleed: () => void;
    onRestoreOriginalImage?: () => void;
    onExtractLogoFromSelected?: () => void;
    onCleanSelectedImageBackground?: () => void;
    onReplaceSelectedImage?: () => void;
}

export default function PropertiesPanel({
    style,
    backgroundColor,
    onBackgroundColorChange,
    onTextChange,
    onTextStyleChange,
    onShapeStyleChange,
    onImageOpacityChange,
    onFitImageToTrim,
    onFitImageToSafeZone,
    onFillImageToBleed,
    onRestoreOriginalImage,
    onExtractLogoFromSelected,
    onCleanSelectedImageBackground,
    onReplaceSelectedImage,
}: PropertiesPanelProps) {
    return (
        <aside className="flex w-64 shrink-0 flex-col gap-5 overflow-y-auto border-l border-gray-200 bg-white p-3.5">
            {/* Canvas Background Controls (Always Available) */}
            <section className="space-y-2.5 border-b border-gray-100 pb-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                    Canvas Background
                </h3>

                <div className="flex items-center gap-2.5">
                    <input
                        id="editor-canvas-bg"
                        type="color"
                        value={backgroundColor}
                        onChange={(event) => onBackgroundColorChange(event.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                    />
                    <span className="font-mono text-xs uppercase text-gray-600">
                        {backgroundColor}
                    </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {BACKGROUND_SWATCHES.map((swatch) => (
                        <button
                            key={swatch}
                            type="button"
                            onClick={() => onBackgroundColorChange(swatch)}
                            aria-label={`Set background color ${swatch}`}
                            className={`h-5 w-5 rounded border transition-transform hover:scale-110 ${
                                backgroundColor.toLowerCase() === swatch
                                    ? 'border-emerald-700 ring-2 ring-emerald-500/40'
                                    : 'border-gray-300'
                            }`}
                            style={{ backgroundColor: swatch }}
                        />
                    ))}
                </div>
            </section>

            {/* Text Properties */}
            {style.kind === 'text' && (
                <section className="space-y-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                        Text Properties
                    </h3>

                    <div className="space-y-1">
                        <label
                            htmlFor="editor-prop-text"
                            className="block text-xs font-medium text-gray-600"
                        >
                            Content
                        </label>
                        <textarea
                            id="editor-prop-text"
                            rows={2}
                            value={style.text}
                            onChange={(event) => onTextChange(event.target.value)}
                            className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs text-gray-900 focus:border-emerald-600 focus:outline-none"
                        />
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="editor-prop-font-family"
                            className="block text-xs font-medium text-gray-600"
                        >
                            Font Family
                        </label>
                        <select
                            id="editor-prop-font-family"
                            value={style.fontFamily}
                            onChange={(event) =>
                                onTextStyleChange({ fontFamily: event.target.value })
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:border-emerald-600 focus:outline-none"
                        >
                            {FONT_FAMILIES.map((font) => (
                                <option key={font} value={font}>
                                    {font}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                            <label
                                htmlFor="editor-prop-font-size"
                                className="block text-xs font-medium text-gray-600"
                            >
                                Size (px)
                            </label>
                            <input
                                id="editor-prop-font-size"
                                type="number"
                                min={8}
                                max={200}
                                value={style.fontSize}
                                onChange={(event) => {
                                    const parsed = Number(event.target.value);
                                    if (Number.isFinite(parsed)) {
                                        onTextStyleChange({ fontSize: parsed });
                                    }
                                }}
                                className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs text-gray-900 focus:border-emerald-600 focus:outline-none"
                            />
                        </div>

                        <div className="space-y-1">
                            <span className="block text-xs font-medium text-gray-600">
                                Style
                            </span>
                            <div className="flex gap-1">
                                <button
                                    type="button"
                                    onClick={() =>
                                        onTextStyleChange({
                                            fontWeight:
                                                style.fontWeight === 'bold' ? 'normal' : 'bold',
                                        })
                                    }
                                    title="Bold"
                                    className={`flex-1 rounded border p-1.5 ${
                                        style.fontWeight === 'bold'
                                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                            : 'border-gray-300 text-gray-700'
                                    }`}
                                >
                                    <Bold className="mx-auto h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        onTextStyleChange({
                                            fontStyle:
                                                style.fontStyle === 'italic' ? 'normal' : 'italic',
                                        })
                                    }
                                    title="Italic"
                                    className={`flex-1 rounded border p-1.5 ${
                                        style.fontStyle === 'italic'
                                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                            : 'border-gray-300 text-gray-700'
                                    }`}
                                >
                                    <Italic className="mx-auto h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        onTextStyleChange({ underline: !style.underline })
                                    }
                                    title="Underline"
                                    className={`flex-1 rounded border p-1.5 ${
                                        style.underline
                                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                            : 'border-gray-300 text-gray-700'
                                    }`}
                                >
                                    <Underline className="mx-auto h-3.5 w-3.5" />
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-1">
                        <span className="block text-xs font-medium text-gray-600">
                            Text Alignment
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                            {(['left', 'center', 'right'] as const).map((align) => {
                                const Icon =
                                    align === 'left'
                                        ? AlignLeft
                                        : align === 'center'
                                            ? AlignCenter
                                            : AlignRight;
                                return (
                                    <button
                                        key={align}
                                        type="button"
                                        onClick={() => onTextStyleChange({ textAlign: align })}
                                        className={`rounded border py-1.5 ${
                                            style.textAlign === align
                                                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                                : 'border-gray-300 text-gray-700'
                                        }`}
                                    >
                                        <Icon className="mx-auto h-3.5 w-3.5" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor="editor-prop-color"
                            className="block text-xs font-medium text-gray-600"
                        >
                            Text Color
                        </label>
                        <div className="flex items-center gap-2.5">
                            <input
                                id="editor-prop-color"
                                type="color"
                                value={style.fill}
                                onChange={(event) =>
                                    onTextStyleChange({ fill: event.target.value })
                                }
                                className="h-8 w-10 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                            />
                            <span className="font-mono text-xs uppercase text-gray-600">
                                {style.fill}
                            </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {COLOR_SWATCHES.map((swatch) => (
                                <button
                                    key={swatch}
                                    type="button"
                                    onClick={() => onTextStyleChange({ fill: swatch })}
                                    aria-label={`Set text color ${swatch}`}
                                    className="h-5 w-5 rounded border border-gray-300 transition-transform hover:scale-110"
                                    style={{ backgroundColor: swatch }}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                            <label
                                htmlFor="editor-prop-spacing"
                                className="block text-[11px] font-medium text-gray-600"
                            >
                                Letter Spacing ({style.charSpacing})
                            </label>
                            <input
                                id="editor-prop-spacing"
                                type="range"
                                min={-100}
                                max={400}
                                step={10}
                                value={style.charSpacing}
                                onChange={(event) =>
                                    onTextStyleChange({
                                        charSpacing: Number(event.target.value),
                                    })
                                }
                                className="w-full accent-emerald-700"
                            />
                        </div>
                        <div className="space-y-1">
                            <label
                                htmlFor="editor-prop-line-height"
                                className="block text-[11px] font-medium text-gray-600"
                            >
                                Line Height ({style.lineHeight.toFixed(1)})
                            </label>
                            <input
                                id="editor-prop-line-height"
                                type="range"
                                min={0.8}
                                max={2.5}
                                step={0.1}
                                value={style.lineHeight}
                                onChange={(event) =>
                                    onTextStyleChange({
                                        lineHeight: Number(event.target.value),
                                    })
                                }
                                className="w-full accent-emerald-700"
                            />
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="editor-prop-text-opacity"
                            className="block text-[11px] font-medium text-gray-600"
                        >
                            Opacity ({Math.round(style.opacity * 100)}%)
                        </label>
                        <input
                            id="editor-prop-text-opacity"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={style.opacity}
                            onChange={(event) =>
                                onTextStyleChange({ opacity: Number(event.target.value) })
                            }
                            className="w-full accent-emerald-700"
                        />
                    </div>
                </section>
            )}

            {/* Shape Properties */}
            {style.kind === 'shape' && (
                <section className="space-y-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                        Shape Properties
                    </h3>

                    {style.shapeType !== 'line' && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor="editor-prop-shape-fill"
                                className="block text-xs font-medium text-gray-600"
                            >
                                Fill Color
                            </label>
                            <div className="flex items-center gap-2.5">
                                <input
                                    id="editor-prop-shape-fill"
                                    type="color"
                                    value={style.fill}
                                    onChange={(event) =>
                                        onShapeStyleChange({ fill: event.target.value })
                                    }
                                    className="h-8 w-10 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                                />
                                <span className="font-mono text-xs uppercase text-gray-600">
                                    {style.fill}
                                </span>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                            <label
                                htmlFor="editor-prop-shape-stroke"
                                className="block text-xs font-medium text-gray-600"
                            >
                                Stroke Color
                            </label>
                            <input
                                id="editor-prop-shape-stroke"
                                type="color"
                                value={style.stroke}
                                onChange={(event) =>
                                    onShapeStyleChange({ stroke: event.target.value })
                                }
                                className="h-8 w-full cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                            />
                        </div>
                        <div className="space-y-1">
                            <label
                                htmlFor="editor-prop-stroke-width"
                                className="block text-xs font-medium text-gray-600"
                            >
                                Stroke (px)
                            </label>
                            <input
                                id="editor-prop-stroke-width"
                                type="number"
                                min={0}
                                max={30}
                                value={style.strokeWidth}
                                onChange={(event) => {
                                    const parsed = Number(event.target.value);
                                    if (Number.isFinite(parsed) && parsed >= 0) {
                                        onShapeStyleChange({ strokeWidth: parsed });
                                    }
                                }}
                                className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs text-gray-900"
                            />
                        </div>
                    </div>

                    {style.shapeType === 'rect' && (
                        <div className="space-y-1">
                            <label
                                htmlFor="editor-prop-corner-radius"
                                className="block text-[11px] font-medium text-gray-600"
                            >
                                Corner Radius ({style.rx}px)
                            </label>
                            <input
                                id="editor-prop-corner-radius"
                                type="range"
                                min={0}
                                max={40}
                                value={style.rx}
                                onChange={(event) =>
                                    onShapeStyleChange({ rx: Number(event.target.value) })
                                }
                                className="w-full accent-emerald-700"
                            />
                        </div>
                    )}

                    <div className="space-y-1">
                        <label
                            htmlFor="editor-prop-shape-opacity"
                            className="block text-[11px] font-medium text-gray-600"
                        >
                            Opacity ({Math.round(style.opacity * 100)}%)
                        </label>
                        <input
                            id="editor-prop-shape-opacity"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={style.opacity}
                            onChange={(event) =>
                                onShapeStyleChange({ opacity: Number(event.target.value) })
                            }
                            className="w-full accent-emerald-700"
                        />
                    </div>
                </section>
            )}

            {/* Image Properties */}
            {style.kind === 'image' && (
                <section className="space-y-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                        Image / Logo Properties
                    </h3>

                    {typeof style.effectiveDpi === 'number' && (
                        <div
                            className={`rounded-lg border p-2.5 text-[11px] ${
                                style.effectiveDpi >= 300
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                        >
                            <span className="font-bold">
                                Effective Print Resolution: ~{style.effectiveDpi} DPI
                            </span>
                            <p className="mt-0.5 text-[10px] opacity-90">
                                {style.effectiveDpi >= 300
                                    ? 'Sharp quality for commercial offset press.'
                                    : 'Scale down or upload a higher-resolution logo for crisp 300 DPI print.'}
                            </p>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        {onExtractLogoFromSelected && (
                            <button
                                type="button"
                                onClick={onExtractLogoFromSelected}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-100"
                            >
                                <Scissors className="h-3.5 w-3.5" />
                                <span>Extract / Crop Logo</span>
                            </button>
                        )}
                        {onCleanSelectedImageBackground && (
                            <button
                                type="button"
                                onClick={onCleanSelectedImageBackground}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                            >
                                <Eraser className="h-3.5 w-3.5" />
                                <span>Clean Background / Eraser</span>
                            </button>
                        )}
                        {onReplaceSelectedImage && (
                            <button
                                type="button"
                                onClick={onReplaceSelectedImage}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                            >
                                <Replace className="h-3.5 w-3.5" />
                                <span>Replace Logo / Image</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onFitImageToTrim}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                            <Maximize className="h-3.5 w-3.5" />
                            <span>Fit Inside Trim Box</span>
                        </button>
                        <button
                            type="button"
                            onClick={onFitImageToSafeZone}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                            <Maximize className="h-3.5 w-3.5" />
                            <span>Fit Inside Safe Zone</span>
                        </button>
                        <button
                            type="button"
                            onClick={onFillImageToBleed}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                            Fill Full Bleed Background
                        </button>
                        {style.hasOriginalBackup && onRestoreOriginalImage && (
                            <button
                                type="button"
                                onClick={onRestoreOriginalImage}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Restore Original Background</span>
                            </button>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="editor-prop-image-opacity"
                            className="block text-[11px] font-medium text-gray-600"
                        >
                            Opacity ({Math.round(style.opacity * 100)}%)
                        </label>
                        <input
                            id="editor-prop-image-opacity"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={style.opacity}
                            onChange={(event) =>
                                onImageOpacityChange(Number(event.target.value))
                            }
                            className="w-full accent-emerald-700"
                        />
                    </div>
                </section>
            )}

            {/* Empty Selection Hint */}
            {style.kind === 'none' && (
                <section className="rounded-xl border border-gray-100 bg-gray-50 p-3.5 text-xs text-gray-600 space-y-2">
                    <p className="font-semibold text-gray-800">Prepress Tips</p>
                    <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-gray-500">
                        <li>Select any layer on the canvas to style fonts, colors, strokes, or opacity.</li>
                        <li>Extend background graphics to the red <strong>Bleed</strong> edge.</li>
                        <li>Keep logos and text inside the green <strong>Safe Zone</strong>.</li>
                    </ul>
                </section>
            )}
        </aside>
    );
}
