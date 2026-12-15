import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import {
    AlertTriangle,
    Brush,
    Crop,
    Eraser,
    Paintbrush,
    Pipette,
    RotateCcw,
    Scissors,
    Sparkles,
    X,
} from 'lucide-react';

import {
    assessRegionBackgroundComplexity,
    clampCropRect,
    cropPixelBuffer,
    hexToRgb,
    removeBackgroundColorFromPixels,
    rgbToHex,
    sampleCornerRgbColor,
    type CropRect,
} from './imageProcessing.ts';
import type { PixelBufferLike } from './ocrGeometry.ts';
import type { BackgroundComplexity, PixelBbox } from './types.ts';

export type LogoModalMode = 'extract' | 'cleanup';

interface LogoExtractorModalProps {
    isOpen: boolean;
    mode: LogoModalMode;
    sourceDataUrl: string | null;
    naturalWidth: number;
    naturalHeight: number;
    onClose: () => void;
    onApplyExtract: (result: {
        logoDataUrl: string;
        cropRect: CropRect;
        maskSourceRegion: boolean;
    }) => void;
    onApplyCleanup: (logoDataUrl: string) => void;
}

type CleanupTool = 'none' | 'eyedropper' | 'erase' | 'restore';
type BgKeyMode = 'none' | 'flood' | 'global';

export default function LogoExtractorModal({
    isOpen,
    mode,
    sourceDataUrl,
    naturalWidth,
    naturalHeight,
    onClose,
    onApplyExtract,
    onApplyCleanup,
}: LogoExtractorModalProps) {
    const sourceCanvasRef = useRef<HTMLCanvasElement>(null);
    const previewCanvasRef = useRef<HTMLCanvasElement>(null);
    const sourcePixelsRef = useRef<PixelBufferLike | null>(null);
    const manualMaskRef = useRef<Int8Array | null>(null);

    const [imageLoaded, setImageLoaded] = useState(false);
    const [cropRect, setCropRect] = useState<CropRect>({
        x: 0,
        y: 0,
        width: 100,
        height: 100,
    });
    const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
        null,
    );

    const [bgKeyMode, setBgKeyMode] = useState<BgKeyMode>(
        mode === 'cleanup' ? 'flood' : 'none',
    );
    const [targetHex, setTargetHex] = useState<string>('#ffffff');
    const [tolerance, setTolerance] = useState<number>(22);
    const [featherEdge, setFeatherEdge] = useState<boolean>(true);
    const [activeTool, setActiveTool] = useState<CleanupTool>('none');
    const [brushSize, setBrushSize] = useState<number>(16);
    const [manualBrushVersion, setManualBrushVersion] = useState<number>(0);

    const [maskOriginalRegion, setMaskOriginalRegion] = useState<boolean>(true);
    const [regionComplexity, setRegionComplexity] =
        useState<BackgroundComplexity>('simple');
    const [paintingPreview, setPaintingPreview] = useState(false);
    const lastBrushPtRef = useRef<{ x: number; y: number } | null>(null);

    // Load source image pixels once when modal opens.
    useEffect(() => {
        if (!isOpen || !sourceDataUrl) {
            setImageLoaded(false);
            sourcePixelsRef.current = null;
            return;
        }

        let cancelled = false;
        setImageLoaded(false);

        const img = new Image();
        img.onload = () => {
            if (cancelled) return;
            const w = img.naturalWidth || naturalWidth;
            const h = img.naturalHeight || naturalHeight;
            const offscreen = document.createElement('canvas');
            offscreen.width = w;
            offscreen.height = h;
            const ctx = offscreen.getContext('2d', { willReadFrequently: true });
            if (!ctx) return;

            ctx.drawImage(img, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            sourcePixelsRef.current = {
                width: w,
                height: h,
                data: imgData.data,
            };

            const defaultRect: CropRect =
                mode === 'cleanup'
                    ? { x: 0, y: 0, width: w, height: h }
                    : {
                          x: Math.round(w * 0.08),
                          y: Math.round(h * 0.12),
                          width: Math.max(24, Math.round(w * 0.3)),
                          height: Math.max(24, Math.round(h * 0.32)),
                      };

            const safeRect = clampCropRect(defaultRect, w, h);
            setCropRect(safeRect);
            manualMaskRef.current = new Int8Array(safeRect.width * safeRect.height);

            const cornerRgb = sampleCornerRgbColor(
                cropPixelBuffer(sourcePixelsRef.current, safeRect),
            );
            setTargetHex(rgbToHex(cornerRgb));
            setBgKeyMode(mode === 'cleanup' ? 'flood' : 'none');
            setActiveTool('none');
            setManualBrushVersion((v) => v + 1);
            setImageLoaded(true);

            // Paint source preview canvas if in extract mode.
            if (sourceCanvasRef.current) {
                sourceCanvasRef.current.width = w;
                sourceCanvasRef.current.height = h;
                const sCtx = sourceCanvasRef.current.getContext('2d');
                sCtx?.drawImage(img, 0, 0, w, h);
            }
        };
        img.src = sourceDataUrl;

        return () => {
            cancelled = true;
        };
    }, [isOpen, mode, naturalHeight, naturalWidth, sourceDataUrl]);

    // Update background complexity diagnostic whenever cropRect settles.
    useEffect(() => {
        if (!imageLoaded || !sourcePixelsRef.current || mode !== 'extract') return;
        const bbox: PixelBbox = {
            x0: cropRect.x,
            y0: cropRect.y,
            x1: cropRect.x + cropRect.width,
            y1: cropRect.y + cropRect.height,
        };
        const assessment = assessRegionBackgroundComplexity(
            sourcePixelsRef.current,
            bbox,
        );
        setRegionComplexity(assessment.complexity);
        setMaskOriginalRegion(assessment.complexity !== 'complex');

        const cropped = cropPixelBuffer(sourcePixelsRef.current, cropRect);
        const cornerRgb = sampleCornerRgbColor(cropped);
        setTargetHex(rgbToHex(cornerRgb));
    }, [cropRect, imageLoaded, mode]);

    // Reset manual brush mask whenever crop dimensions change.
    const croppedBasePixels = useMemo(() => {
        if (!imageLoaded || !sourcePixelsRef.current) return null;
        const sliced = cropPixelBuffer(sourcePixelsRef.current, cropRect);
        if (
            !manualMaskRef.current ||
            manualMaskRef.current.length !== sliced.width * sliced.height
        ) {
            manualMaskRef.current = new Int8Array(sliced.width * sliced.height);
        }
        return sliced;
    }, [cropRect, imageLoaded]);

    // Render live cleaned preview canvas.
    const renderPreviewCanvas = useCallback(() => {
        const previewCanvas = previewCanvasRef.current;
        if (!previewCanvas || !croppedBasePixels) return;

        const { width, height } = croppedBasePixels;
        if (previewCanvas.width !== width || previewCanvas.height !== height) {
            previewCanvas.width = width;
            previewCanvas.height = height;
        }

        const processed =
            bgKeyMode === 'none'
                ? {
                      width,
                      height,
                      data: new Uint8ClampedArray(croppedBasePixels.data),
                  }
                : removeBackgroundColorFromPixels(
                      croppedBasePixels,
                      hexToRgb(targetHex),
                      tolerance,
                      bgKeyMode,
                      featherEdge,
                  );

        const mask = manualMaskRef.current;
        if (mask && mask.length === width * height) {
            for (let p = 0; p < mask.length; p++) {
                if (mask[p] === -1) {
                    processed.data[p * 4 + 3] = 0;
                } else if (mask[p] === 1) {
                    const i = p * 4;
                    processed.data[i] = croppedBasePixels.data[i];
                    processed.data[i + 1] = croppedBasePixels.data[i + 1];
                    processed.data[i + 2] = croppedBasePixels.data[i + 2];
                    processed.data[i + 3] = croppedBasePixels.data[i + 3];
                }
            }
        }

        const ctx = previewCanvas.getContext('2d');
        if (!ctx) return;
        const outImg = new ImageData(
            new Uint8ClampedArray(processed.data),
            width,
            height,
        );
        ctx.putImageData(outImg, 0, 0);
    }, [
        bgKeyMode,
        croppedBasePixels,
        featherEdge,
        targetHex,
        tolerance,
    ]);

    useEffect(() => {
        void manualBrushVersion;
        renderPreviewCanvas();
    }, [manualBrushVersion, renderPreviewCanvas]);

    if (!isOpen || !sourceDataUrl) return null;

    const getSourcePixelCoords = (
        event: ReactPointerEvent<HTMLDivElement>,
    ): { x: number; y: number } => {
        const rect = event.currentTarget.getBoundingClientRect();
        const srcW = sourcePixelsRef.current?.width || naturalWidth;
        const srcH = sourcePixelsRef.current?.height || naturalHeight;
        const relX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
        const relY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
        return {
            x: Math.round((relX / Math.max(1, rect.width)) * srcW),
            y: Math.round((relY / Math.max(1, rect.height)) * srcH),
        };
    };

    const handleSourcePointerDown = (
        event: ReactPointerEvent<HTMLDivElement>,
    ) => {
        if (mode !== 'extract') return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const pt = getSourcePixelCoords(event);
        setDragStart(pt);
        setCropRect(
            clampCropRect(
                { x: pt.x, y: pt.y, width: 12, height: 12 },
                sourcePixelsRef.current?.width || naturalWidth,
                sourcePixelsRef.current?.height || naturalHeight,
            ),
        );
    };

    const handleSourcePointerMove = (
        event: ReactPointerEvent<HTMLDivElement>,
    ) => {
        if (mode !== 'extract' || !dragStart) return;
        const pt = getSourcePixelCoords(event);
        const srcW = sourcePixelsRef.current?.width || naturalWidth;
        const srcH = sourcePixelsRef.current?.height || naturalHeight;
        const x = Math.min(dragStart.x, pt.x);
        const y = Math.min(dragStart.y, pt.y);
        const width = Math.max(8, Math.abs(pt.x - dragStart.x));
        const height = Math.max(8, Math.abs(pt.y - dragStart.y));
        const nextRect = clampCropRect({ x, y, width, height }, srcW, srcH);
        manualMaskRef.current = new Int8Array(nextRect.width * nextRect.height);
        setCropRect(nextRect);
    };

    const handleSourcePointerUp = () => {
        setDragStart(null);
    };

    const getPreviewPixelCoords = (
        event: ReactPointerEvent<HTMLCanvasElement>,
    ): { x: number; y: number } => {
        const canvas = previewCanvasRef.current!;
        const rect = canvas.getBoundingClientRect();
        const px = Math.round(
            ((event.clientX - rect.left) / Math.max(1, rect.width)) *
                canvas.width,
        );
        const py = Math.round(
            ((event.clientY - rect.top) / Math.max(1, rect.height)) *
                canvas.height,
        );
        return {
            x: Math.max(0, Math.min(canvas.width - 1, px)),
            y: Math.max(0, Math.min(canvas.height - 1, py)),
        };
    };

    const applyBrushStroke = (
        fromPt: { x: number; y: number },
        toPt: { x: number; y: number },
        tool: 'erase' | 'restore',
    ) => {
        const mask = manualMaskRef.current;
        const canvas = previewCanvasRef.current;
        if (!mask || !canvas) return;

        const w = canvas.width;
        const h = canvas.height;
        const radius = Math.max(1, Math.round((brushSize / 2) * (w / Math.max(1, canvas.getBoundingClientRect().width))));
        const maskValue = tool === 'erase' ? -1 : 1;

        const steps = Math.max(
            1,
            Math.ceil(Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y)),
        );

        for (let s = 0; s <= steps; s++) {
            const cx = Math.round(fromPt.x + ((toPt.x - fromPt.x) * s) / steps);
            const cy = Math.round(fromPt.y + ((toPt.y - fromPt.y) * s) / steps);

            const minX = Math.max(0, cx - radius);
            const maxX = Math.min(w - 1, cx + radius);
            const minY = Math.max(0, cy - radius);
            const maxY = Math.min(h - 1, cy + radius);

            for (let y = minY; y <= maxY; y++) {
                for (let x = minX; x <= maxX; x++) {
                    if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= radius * radius) {
                        mask[y * w + x] = maskValue;
                    }
                }
            }
        }
        setManualBrushVersion((v) => v + 1);
    };

    const handlePreviewPointerDown = (
        event: ReactPointerEvent<HTMLCanvasElement>,
    ) => {
        if (!croppedBasePixels) return;
        const pt = getPreviewPixelCoords(event);

        if (activeTool === 'eyedropper') {
            const idx = (pt.y * croppedBasePixels.width + pt.x) * 4;
            setTargetHex(
                rgbToHex({
                    r: croppedBasePixels.data[idx],
                    g: croppedBasePixels.data[idx + 1],
                    b: croppedBasePixels.data[idx + 2],
                }),
            );
            if (bgKeyMode === 'none') {
                setBgKeyMode('flood');
            }
            setActiveTool('none');
            return;
        }

        if (activeTool === 'erase' || activeTool === 'restore') {
            event.currentTarget.setPointerCapture(event.pointerId);
            setPaintingPreview(true);
            lastBrushPtRef.current = pt;
            applyBrushStroke(pt, pt, activeTool);
        }
    };

    const handlePreviewPointerMove = (
        event: ReactPointerEvent<HTMLCanvasElement>,
    ) => {
        if (
            !paintingPreview ||
            (activeTool !== 'erase' && activeTool !== 'restore')
        ) {
            return;
        }
        const pt = getPreviewPixelCoords(event);
        const prev = lastBrushPtRef.current || pt;
        applyBrushStroke(prev, pt, activeTool);
        lastBrushPtRef.current = pt;
    };

    const handlePreviewPointerUp = () => {
        setPaintingPreview(false);
        lastBrushPtRef.current = null;
    };

    const handleResetManualCleanup = () => {
        if (croppedBasePixels) {
            manualMaskRef.current = new Int8Array(
                croppedBasePixels.width * croppedBasePixels.height,
            );
            setManualBrushVersion((v) => v + 1);
        }
        setBgKeyMode('none');
        setActiveTool('none');
    };

    const handleCommit = () => {
        const previewCanvas = previewCanvasRef.current;
        if (!previewCanvas) return;
        const logoDataUrl = previewCanvas.toDataURL('image/png');

        if (mode === 'extract') {
            onApplyExtract({
                logoDataUrl,
                cropRect,
                maskSourceRegion: maskOriginalRegion,
            });
        } else {
            onApplyCleanup(logoDataUrl);
        }
    };

    const srcW = sourcePixelsRef.current?.width || naturalWidth || 1;
    const srcH = sourcePixelsRef.current?.height || naturalHeight || 1;
    const cropPct = {
        left: `${(cropRect.x / srcW) * 100}%`,
        top: `${(cropRect.y / srcH) * 100}%`,
        width: `${(cropRect.width / srcW) * 100}%`,
        height: `${(cropRect.height / srcH) * 100}%`,
    };

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={
                mode === 'extract'
                    ? 'Extract & Clean Logo Region'
                    : 'Clean Logo Background'
            }
        >
            <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-gray-200 bg-[#0f2318] px-5 py-4 text-white">
                    <div className="flex items-center gap-2.5">
                        <div className="rounded-lg bg-emerald-500/20 p-2 text-emerald-300">
                            {mode === 'extract' ? (
                                <Scissors className="h-4 w-4" />
                            ) : (
                                <Sparkles className="h-4 w-4" />
                            )}
                        </div>
                        <div>
                            <h3 className="text-sm font-extrabold tracking-tight">
                                {mode === 'extract'
                                    ? 'Extract Logo Region & Clean Background'
                                    : 'Clean Logo Background & Manual Eraser'}
                            </h3>
                            <p className="text-[11px] text-emerald-100/75">
                                {mode === 'extract'
                                    ? 'Drag across the logo area to extract it as an independent movable, resizable, and replaceable layer.'
                                    : 'Remove solid background colors or refine transparency manually with the eraser and restore brushes.'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-1.5 text-gray-300 hover:bg-white/10 hover:text-white"
                        aria-label="Close logo extractor"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {/* Body */}
                <div
                    className={`grid flex-1 gap-4 overflow-y-auto p-5 ${
                        mode === 'extract' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'
                    }`}
                >
                    {/* Left: Crop Selector (in extract mode) */}
                    {mode === 'extract' && (
                        <div className="flex flex-col gap-3 lg:col-span-6">
                            <div className="flex items-center justify-between text-xs">
                                <span className="inline-flex items-center gap-1.5 font-bold text-gray-800">
                                    <Crop className="h-3.5 w-3.5 text-emerald-700" />
                                    <span>1. Drag Over Logo Area</span>
                                </span>
                                <span className="font-mono text-[11px] text-gray-500">
                                    {cropRect.width}×{cropRect.height} px
                                </span>
                            </div>

                            <div className="flex flex-1 items-center justify-center rounded-xl border border-gray-200 bg-slate-100 p-3">
                                <div
                                    onPointerDown={handleSourcePointerDown}
                                    onPointerMove={handleSourcePointerMove}
                                    onPointerUp={handleSourcePointerUp}
                                    className="relative inline-block cursor-crosshair select-none overflow-hidden rounded border border-gray-300 shadow-sm"
                                >
                                    <canvas
                                        ref={sourceCanvasRef}
                                        className="block max-h-[320px] max-w-full object-contain"
                                    />
                                    {/* Darkened mask + bright selection box */}
                                    {imageLoaded && (
                                        <div
                                            className="pointer-events-none absolute border-2 border-emerald-400 bg-emerald-400/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
                                            style={cropPct}
                                        >
                                            <span className="absolute -top-5 left-0 rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                                                Logo Crop
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Background masking toggle for extracted region */}
                            <div
                                className={`rounded-xl border p-3 text-xs ${
                                    regionComplexity === 'complex'
                                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                                        : 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                                }`}
                            >
                                <label className="flex cursor-pointer items-start gap-2 font-semibold">
                                    <input
                                        type="checkbox"
                                        checked={maskOriginalRegion}
                                        onChange={(e) =>
                                            setMaskOriginalRegion(e.target.checked)
                                        }
                                        className="mt-0.5 accent-emerald-700"
                                    />
                                    <span>
                                        Mask original logo area on background design (prevents duplicate behind moved/replaced logo)
                                    </span>
                                </label>
                                {regionComplexity === 'complex' && (
                                    <p className="mt-1.5 flex items-center gap-1.5 pl-5 text-[11px] text-amber-800">
                                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                        <span>
                                            Gradient or textured background detected behind logo; automatic masking may show a patch.
                                        </span>
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Right: Extracted Preview & Background Cleanup Tools */}
                    <div
                        className={`flex flex-col gap-3 ${
                            mode === 'extract' ? 'lg:col-span-6' : 'lg:col-span-12'
                        }`}
                    >
                        <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-bold text-gray-800">
                                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                                <span>
                                    {mode === 'extract'
                                        ? '2. Preview & Clean Logo Background'
                                        : 'Logo Transparency Preview & Cleanup'}
                                </span>
                            </span>
                            <button
                                type="button"
                                onClick={handleResetManualCleanup}
                                className="inline-flex items-center gap-1 rounded border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50"
                            >
                                <RotateCcw className="h-3 w-3" />
                                <span>Reset Cleanup</span>
                            </button>
                        </div>

                        {/* Checkerboard Canvas Preview */}
                        <div
                            className="flex min-h-[240px] flex-1 items-center justify-center rounded-xl border border-gray-300 p-4"
                            style={{
                                backgroundImage:
                                    'linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)',
                                backgroundSize: '16px 16px',
                                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                                backgroundColor: '#f9fafb',
                            }}
                        >
                            <canvas
                                ref={previewCanvasRef}
                                onPointerDown={handlePreviewPointerDown}
                                onPointerMove={handlePreviewPointerMove}
                                onPointerUp={handlePreviewPointerUp}
                                onPointerLeave={handlePreviewPointerUp}
                                className={`max-h-[280px] max-w-full rounded border border-gray-300/80 object-contain shadow-sm ${
                                    activeTool === 'eyedropper'
                                        ? 'cursor-crosshair'
                                        : activeTool === 'erase' || activeTool === 'restore'
                                          ? 'cursor-cell'
                                          : 'cursor-default'
                                }`}
                            />
                        </div>

                        {/* Cleanup Controls */}
                        <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-gray-700">
                                    Auto Background Removal
                                </span>
                                <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
                                    {(
                                        [
                                            { id: 'none', label: 'Keep Original' },
                                            { id: 'flood', label: 'Outer Edges' },
                                            { id: 'global', label: 'All Matching Color' },
                                        ] as const
                                    ).map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setBgKeyMode(opt.id)}
                                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                                bgKeyMode === opt.id
                                                    ? 'bg-[#173424] text-white'
                                                    : 'text-gray-600 hover:text-gray-900'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {bgKeyMode !== 'none' && (
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="color"
                                            value={targetHex}
                                            onChange={(e) => setTargetHex(e.target.value)}
                                            className="h-7 w-9 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                                        />
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setActiveTool(
                                                    activeTool === 'eyedropper'
                                                        ? 'none'
                                                        : 'eyedropper',
                                                )
                                            }
                                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                                                activeTool === 'eyedropper'
                                                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                                    : 'border-gray-300 bg-white text-gray-700'
                                            }`}
                                        >
                                            <Pipette className="h-3 w-3" />
                                            <span>Pick Color</span>
                                        </button>
                                    </div>

                                    <label className="space-y-1">
                                        <span className="block text-[11px] font-medium text-gray-600">
                                            Tolerance ({tolerance})
                                        </span>
                                        <input
                                            type="range"
                                            min={4}
                                            max={80}
                                            value={tolerance}
                                            onChange={(e) =>
                                                setTolerance(Number(e.target.value))
                                            }
                                            className="w-full accent-emerald-700"
                                        />
                                    </label>

                                    <label className="flex cursor-pointer items-center gap-1.5 self-center text-[11px] font-medium text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={featherEdge}
                                            onChange={(e) =>
                                                setFeatherEdge(e.target.checked)
                                            }
                                            className="accent-emerald-700"
                                        />
                                        <span>Smooth anti-aliased edge</span>
                                    </label>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-2.5">
                                <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-gray-700">
                                        Manual Brush:
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setActiveTool(
                                                activeTool === 'erase' ? 'none' : 'erase',
                                            )
                                        }
                                        className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                            activeTool === 'erase'
                                                ? 'border-rose-600 bg-rose-50 text-rose-800'
                                                : 'border-gray-300 bg-white text-gray-700'
                                        }`}
                                    >
                                        <Eraser className="h-3 w-3" />
                                        <span>Eraser</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setActiveTool(
                                                activeTool === 'restore'
                                                    ? 'none'
                                                    : 'restore',
                                            )
                                        }
                                        className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                            activeTool === 'restore'
                                                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                                : 'border-gray-300 bg-white text-gray-700'
                                        }`}
                                    >
                                        <Paintbrush className="h-3 w-3" />
                                        <span>Restore</span>
                                    </button>
                                </div>

                                {(activeTool === 'erase' || activeTool === 'restore') && (
                                    <label className="flex items-center gap-2 text-[11px] text-gray-600">
                                        <Brush className="h-3 w-3" />
                                        <span>Size ({brushSize}px)</span>
                                        <input
                                            type="range"
                                            min={4}
                                            max={48}
                                            value={brushSize}
                                            onChange={(e) =>
                                                setBrushSize(Number(e.target.value))
                                            }
                                            className="w-24 accent-emerald-700"
                                        />
                                    </label>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-5 py-3">
                    <span className="text-[11px] text-gray-500">
                        {mode === 'extract'
                            ? 'Extracted logos are raster PNG layers you can freely move, scale, rotate, replace, or delete.'
                            : 'Cleanup edits create an undoable snapshot on the selected image layer.'}
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={!imageLoaded}
                            onClick={handleCommit}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#173424] px-4 py-2 text-xs font-bold text-white hover:bg-[#122b1d] disabled:opacity-40"
                        >
                            <Scissors className="h-3.5 w-3.5 text-emerald-400" />
                            <span>
                                {mode === 'extract'
                                    ? 'Extract Logo Layer'
                                    : 'Apply Background Cleanup'}
                            </span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
