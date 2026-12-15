import { useEffect, useMemo, useState } from 'react';
import {
    CheckCircle2,
    Download,
    FileImage,
    Layers,
    LayoutTemplate,
    Loader2,
    Sparkles,
    X,
} from 'lucide-react';

import { EDITOR_TEMPLATES } from './templates.ts';
import { SAMPLE_PRINTABLE_DESIGNS, type SampleDesignItem } from './sampleDesigns.ts';
import type { TemplateDefinition } from './types';

type TemplateTab = 'templates' | 'samples';

interface TemplatePickerModalProps {
    isOpen: boolean;
    initialTab?: TemplateTab;
    productSku?: string | null;
    productName: string;
    activeSide: 'front' | 'back';
    onClose: () => void;
    onApplyTemplate: (template: TemplateDefinition, applyBothSides: boolean) => Promise<void>;
    onImportSampleDesign: (sample: SampleDesignItem) => Promise<void>;
}

function skuMatchesProduct(itemSku: string, productSku?: string | null): boolean {
    if (!productSku) return true;
    const normalized = productSku.toUpperCase();
    if (itemSku === 'VISITING_CARD') {
        return normalized.includes('CARD') || normalized.includes('VISITING');
    }
    if (itemSku === 'LETTERHEAD_A4') {
        return normalized.includes('LETTERHEAD') || normalized.includes('A4');
    }
    if (itemSku === 'FLYER_A5') {
        return normalized.includes('FLYER') || normalized.includes('A5');
    }
    if (itemSku === 'ENVELOPE_DL') {
        return normalized.includes('ENVELOPE') || normalized.includes('DL');
    }
    return normalized === itemSku;
}

export default function TemplatePickerModal({
    isOpen,
    initialTab = 'templates',
    productSku,
    productName,
    activeSide,
    onClose,
    onApplyTemplate,
    onImportSampleDesign,
}: TemplatePickerModalProps) {
    const [tab, setTab] = useState<TemplateTab>(initialTab);
    const [showAllProducts, setShowAllProducts] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            setTab(initialTab);
            setActionError(null);
        }
    }, [initialTab, isOpen]);

    const hasMatchingTemplates = useMemo(
        () => EDITOR_TEMPLATES.some((tpl) => skuMatchesProduct(tpl.sku, productSku)),
        [productSku],
    );

    const hasMatchingSamples = useMemo(
        () => SAMPLE_PRINTABLE_DESIGNS.some((smp) => skuMatchesProduct(smp.sku, productSku)),
        [productSku],
    );

    const visibleTemplates = useMemo(() => {
        if (showAllProducts || !productSku || !hasMatchingTemplates) {
            return EDITOR_TEMPLATES;
        }
        return EDITOR_TEMPLATES.filter((tpl) => skuMatchesProduct(tpl.sku, productSku));
    }, [hasMatchingTemplates, productSku, showAllProducts]);

    const visibleSamples = useMemo(() => {
        if (showAllProducts || !productSku || !hasMatchingSamples) {
            return SAMPLE_PRINTABLE_DESIGNS;
        }
        return SAMPLE_PRINTABLE_DESIGNS.filter((smp) =>
            skuMatchesProduct(smp.sku, productSku),
        );
    }, [hasMatchingSamples, productSku, showAllProducts]);

    if (!isOpen) return null;

    const sideLabel = activeSide === 'front' ? 'Front Side' : 'Back Side';

    const handleTemplateClick = async (
        template: TemplateDefinition,
        applyBothSides: boolean,
    ) => {
        setActionError(null);
        setBusyId(`${template.id}-${applyBothSides ? 'both' : 'single'}`);
        try {
            await onApplyTemplate(template, applyBothSides);
            onClose();
        } catch (err: unknown) {
            setActionError(
                err instanceof Error
                    ? err.message
                    : 'Unable to apply template to canvas.',
            );
        } finally {
            setBusyId(null);
        }
    };

    const handleSampleClick = async (sample: SampleDesignItem) => {
        setActionError(null);
        setBusyId(sample.id);
        try {
            await onImportSampleDesign(sample);
            onClose();
        } catch (err: unknown) {
            setActionError(
                err instanceof Error
                    ? err.message
                    : 'Unable to import sample design image.',
            );
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-5"
            role="dialog"
            aria-modal="true"
            aria-label="Templates and Sample Printable Designs"
        >
            <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-gray-200 bg-[#0f2318] px-5 py-3.5 text-white">
                    <div className="flex items-center gap-2.5">
                        <LayoutTemplate className="h-5 w-5 text-emerald-400" />
                        <div>
                            <h3 className="text-sm font-extrabold tracking-tight">
                                Templates &amp; Sample Printables
                            </h3>
                            <p className="text-[11px] text-emerald-100/75">
                                {productName} • Load multi-layer templates or sample 300 DPI cards to test OCR &amp; logo editing
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busyId !== null}
                        aria-label="Close templates and samples dialog"
                        className="rounded-lg p-1.5 text-gray-300 hover:bg-white/10 hover:text-white disabled:opacity-50"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {/* Navigation Tabs & Product Filter */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-5 py-2.5">
                    <div className="flex items-center gap-1.5 rounded-lg bg-gray-200/70 p-1">
                        <button
                            type="button"
                            onClick={() => setTab('templates')}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                                tab === 'templates'
                                    ? 'bg-white text-emerald-950 shadow-sm'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            <Layers className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Editable Templates ({EDITOR_TEMPLATES.length})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('samples')}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                                tab === 'samples'
                                    ? 'bg-white text-indigo-950 shadow-sm'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            <FileImage className="h-3.5 w-3.5 text-indigo-700" />
                            <span>
                                Sample Images for OCR Testing ({SAMPLE_PRINTABLE_DESIGNS.length})
                            </span>
                        </button>
                    </div>

                    {productSku && (
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-700">
                            <input
                                type="checkbox"
                                checked={showAllProducts}
                                onChange={(e) => setShowAllProducts(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>Show templates for all product sizes</span>
                        </label>
                    )}
                </div>

                {actionError && (
                    <div className="border-b border-rose-200 bg-rose-50 px-5 py-2 text-xs font-medium text-rose-800">
                        {actionError}
                    </div>
                )}

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5">
                    {tab === 'templates' ? (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
                                <div className="flex items-center gap-2">
                                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-700" />
                                    <span>
                                        Every template loads as <strong>independent Fabric.js text, logo, and shape layers</strong> that adapt cleanly to your product canvas. Use Undo (<kbd className="rounded bg-white px-1 py-0.5 text-[10px] font-bold shadow-sm">Ctrl/Cmd+Z</kbd>) anytime to revert.
                                    </span>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                {visibleTemplates.map((tpl) => {
                                    const hasBack = tpl.category === 'visiting-card';
                                    const isBusySingle = busyId === `${tpl.id}-single`;
                                    const isBusyBoth = busyId === `${tpl.id}-both`;

                                    return (
                                        <div
                                            key={tpl.id}
                                            className="flex flex-col justify-between overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-shadow hover:shadow-md"
                                        >
                                            <div>
                                                <div
                                                    className="flex h-16 items-center justify-between px-4"
                                                    style={{ backgroundColor: tpl.accentColor }}
                                                >
                                                    <div className="min-w-0">
                                                        <span className="inline-block rounded bg-white/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                                                            {tpl.category.replace('-', ' ')}
                                                        </span>
                                                        <h4 className="mt-1 truncate text-sm font-extrabold text-white">
                                                            {tpl.name}
                                                        </h4>
                                                    </div>
                                                    {hasBack && (
                                                        <span className="shrink-0 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-100 ring-1 ring-emerald-300/40">
                                                            Front + Back
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="space-y-2.5 p-4">
                                                    <p className="text-xs leading-relaxed text-gray-600">
                                                        {tpl.description}
                                                    </p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {tpl.tags.map((tag) => (
                                                            <span
                                                                key={tag}
                                                                className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-700"
                                                            >
                                                                {tag}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 bg-gray-50/80 px-4 py-3">
                                                <button
                                                    type="button"
                                                    disabled={busyId !== null}
                                                    onClick={() => void handleTemplateClick(tpl, false)}
                                                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
                                                >
                                                    {isBusySingle ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                                                    )}
                                                    <span>Apply to {sideLabel}</span>
                                                </button>

                                                {hasBack && (
                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() => void handleTemplateClick(tpl, true)}
                                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                                                    >
                                                        {isBusyBoth ? (
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                        ) : (
                                                            <Layers className="h-3.5 w-3.5" />
                                                        )}
                                                        <span>Load Front &amp; Back</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950">
                                These flattened <strong>300 DPI PNG artwork samples</strong> let you test importing an external design, extracting raster text via OCR, masking the background, and cropping/replacing logos. Click <strong>Import onto Canvas</strong>, then click <strong>Extract Text (OCR)</strong> or <strong>Extract Logo</strong> in the left sidebar.
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                {visibleSamples.map((sample) => {
                                    const isImporting = busyId === sample.id;
                                    return (
                                        <div
                                            key={sample.id}
                                            className="flex flex-col justify-between overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-shadow hover:shadow-md"
                                        >
                                            <div>
                                                <div className="relative flex h-44 items-center justify-center overflow-hidden border-b border-gray-100 bg-gray-100 p-3">
                                                    <img
                                                        src={sample.url}
                                                        alt={sample.name}
                                                        loading="lazy"
                                                        className="max-h-full max-w-full rounded border border-gray-200/80 object-contain shadow-sm"
                                                    />
                                                    <span className="absolute right-2.5 top-2.5 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                                                        {sample.categoryLabel}
                                                    </span>
                                                </div>

                                                <div className="space-y-1.5 p-3.5">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <h4 className="text-xs font-extrabold text-gray-900">
                                                            {sample.name}
                                                        </h4>
                                                        <span className="shrink-0 font-mono text-[10px] font-semibold text-gray-500">
                                                            {sample.dimensionsLabel}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] font-semibold text-indigo-700">
                                                        {sample.highlights}
                                                    </p>
                                                    <p className="text-[11px] leading-relaxed text-gray-600">
                                                        {sample.description}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 border-t border-gray-100 bg-gray-50/80 px-3.5 py-2.5">
                                                <button
                                                    type="button"
                                                    disabled={busyId !== null}
                                                    onClick={() => void handleSampleClick(sample)}
                                                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                                                >
                                                    {isImporting ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <FileImage className="h-3.5 w-3.5" />
                                                    )}
                                                    <span>
                                                        {isImporting
                                                            ? 'Importing...'
                                                            : 'Import onto Canvas'}
                                                    </span>
                                                </button>

                                                <a
                                                    href={sample.url}
                                                    download={sample.filename}
                                                    title={`Download ${sample.filename}`}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                                                >
                                                    <Download className="h-3.5 w-3.5" />
                                                    <span>PNG</span>
                                                </a>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
