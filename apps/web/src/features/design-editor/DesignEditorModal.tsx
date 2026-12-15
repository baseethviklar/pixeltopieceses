import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
    Canvas as FabricCanvas,
    Circle,
    FabricImage,
    FabricObject,
    IText,
    Line,
    Rect,
    Triangle,
} from 'fabric';
import {
    AlertTriangle,
    CheckCircle2,
    Download,
    FileImage,
    ImagePlus,
    LayoutTemplate,
    Loader2,
    Minus as LineIcon,
    PanelLeft,
    Save,
    ScanText,
    Scissors,
    ShieldCheck,
    SlidersHorizontal,
    Square,
    Trash2,
    Triangle as TriangleIcon,
    Type,
    Circle as CircleIcon,
    X,
} from 'lucide-react';

import { prepareImportedDesignAsset } from './designImport.ts';
import { maskRegionsToDataUrl, type CropRect } from './imageProcessing.ts';
import LogoExtractorModal, { type LogoModalMode } from './LogoExtractorModal.tsx';
import {
    filterCandidatesAgainstExistingText,
    mapImageBboxToCanvas,
} from './ocrGeometry.ts';
import {
    runOcrExtraction,
    type OcrContrastMode,
    type OcrScanMode,
} from './ocrService.ts';
import OcrReviewModal from './OcrReviewModal.tsx';
import type { SampleDesignItem } from './sampleDesigns.ts';
import TemplatePickerModal from './TemplatePickerModal.tsx';

import {
    getDisplayCanvasSize,
    getDisplayPixelsPerMm,
    getExportDimensions,
    getSafeDisplayBounds,
    getTrimDisplayBounds,
} from './dimensions';
import {
    hasVisibleArtwork,
    normalizeFabricJsonBackground,
    renderDesignToPngBlob,
    runPreflightCheck,
    uploadArtworkBlob,
} from './exportDesign';
import EditorToolbar from './EditorToolbar';
import LayersPanel from './LayersPanel';
import PrintGuidesOverlay from './PrintGuidesOverlay';
import PropertiesPanel from './PropertiesPanel';
import useEditorHistory from './useEditorHistory';
import type {
    AlignAction,
    DesignFitMode,
    EditorDocument,
    EditorLayer,
    EditorObjectRole,
    EditorSavePayload,
    EditorSide,
    LayerOrderAction,
    OcrDetectedLine,
    OcrProgressState,
    PrintGuideVisibility,
    ProductDimensions,
    SelectedObjectStyle,
    ShapeKind,
    TemplateDefinition,
} from './types';

interface DesignEditorModalProps {
    productId: string;
    productSlug: string;
    productSku?: string | null;
    productName: string;
    dimensions: ProductDimensions;
    initialDocument?: EditorDocument | null;
    fallbackArtwork?: {
        frontFileId: string;
        backFileId?: string | null;
    } | null;
    onClose: () => void;
    onSave: (payload: EditorSavePayload) => void;
}

type EditorObject = FabricObject & {
    editorId?: string;
    editorName?: string;
    editorRole?: EditorObjectRole;
};

const SERIALIZED_PROPS = ['editorId', 'editorName', 'editorRole'];

const DEFAULT_STYLE: SelectedObjectStyle = {
    kind: 'none',
    text: '',
    fontFamily: 'Inter',
    fontSize: 24,
    fontWeight: 'normal',
    fontStyle: 'normal',
    underline: false,
    textAlign: 'left',
    charSpacing: 0,
    lineHeight: 1.16,
    fill: '#111827',
    stroke: '#173424',
    strokeWidth: 0,
    rx: 0,
    opacity: 1,
    effectiveDpi: null,
};

const createEditorId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return `editor-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

function readLogoImageFileAsDataUrl(file: File): Promise<string> {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/svg+xml'];
    const lowerName = file.name.toLowerCase();
    const hasValidExt =
        lowerName.endsWith('.png') ||
        lowerName.endsWith('.jpg') ||
        lowerName.endsWith('.jpeg') ||
        lowerName.endsWith('.svg');

    if (!allowedTypes.includes(file.type) && !hasValidExt) {
        return Promise.reject(
            new Error('Please upload a PNG, JPG, JPEG, or SVG logo/image.'),
        );
    }
    if (file.size > 10 * 1024 * 1024) {
        return Promise.reject(
            new Error('Logo/image size must be less than 10 MB.'),
        );
    }

    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('Unable to read image.'));
            }
        };
        reader.onerror = () =>
            reject(reader.error || new Error('Image reading failed.'));
        reader.readAsDataURL(file);
    });
}

export default function DesignEditorModal({
    productId,
    productSlug,
    productSku,
    productName,
    dimensions,
    initialDocument,
    fallbackArtwork,
    onClose,
    onSave,
}: DesignEditorModalProps) {
    const canvasElementRef = useRef<HTMLCanvasElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const replaceImageInputRef = useRef<HTMLInputElement>(null);
    const designImportInputRef = useRef<HTMLInputElement>(null);
    const fabricCanvasRef = useRef<FabricCanvas | null>(null);
    const originalDesignSourcesRef = useRef<Map<string, string>>(new Map());
    const ocrAbortControllerRef = useRef<AbortController | null>(null);
    const ocrTargetImageIdRef = useRef<string | null>(null);
    const logoTargetImageIdRef = useRef<string | null>(null);
    const restoringRef = useRef(false);
    const pendingHistoryRestoreRef = useRef(false);
    const textHistoryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [activeDimensions, setActiveDimensions] = useState<ProductDimensions>(
        () => initialDocument?.dimensions || dimensions,
    );
    const [activeSide, setActiveSide] = useState<EditorSide>(
        () => initialDocument?.activeSide || 'front',
    );
    const activeSideRef = useRef<EditorSide>(activeSide);
    activeSideRef.current = activeSide;

    const sidesRef = useRef<{
        front: Record<string, unknown> | null;
        back: Record<string, unknown> | null;
    }>({
        front: initialDocument?.sides.front ?? null,
        back: initialDocument?.sides.back ?? null,
    });

    const [hasBackArtwork, setHasBackArtwork] = useState<boolean>(
        () =>
            hasVisibleArtwork(initialDocument?.sides.back) ||
            Boolean(fallbackArtwork?.backFileId),
    );

    const frontHistory = useEditorHistory<string>('');
    const backHistory = useEditorHistory<string>('');
    const {
        state: frontHistoryState,
        set: pushFrontHistory,
        undo: undoFront,
        redo: redoFront,
        reset: resetFrontHistory,
        canUndo: canUndoFront,
        canRedo: canRedoFront,
    } = frontHistory;
    const {
        state: backHistoryState,
        set: pushBackHistory,
        undo: undoBack,
        redo: redoBack,
        reset: resetBackHistory,
        canUndo: canUndoBack,
        canRedo: canRedoBack,
    } = backHistory;

    const activeHistoryState =
        activeSide === 'front' ? frontHistoryState : backHistoryState;
    const canUndo = activeSide === 'front' ? canUndoFront : canUndoBack;
    const canRedo = activeSide === 'front' ? canRedoFront : canRedoBack;

    const [zoom, setZoom] = useState(1);
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;

    const [layers, setLayers] = useState<EditorLayer[]>([]);
    const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
    const [selectedStyle, setSelectedStyle] = useState<SelectedObjectStyle>(DEFAULT_STYLE);
    const [backgroundColor, setBackgroundColor] = useState<string>('#ffffff');
    const [safeZoneWarnings, setSafeZoneWarnings] = useState<number>(0);

    const [guides, setGuides] = useState<PrintGuideVisibility>({
        bleed: true,
        trim: true,
        safeZone: true,
    });

    const [exporting, setExporting] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [importingDesign, setImportingDesign] = useState(false);
    const [mobileDrawer, setMobileDrawer] = useState<'none' | 'layers' | 'properties'>('none');
    const [templatePickerState, setTemplatePickerState] = useState<{
        isOpen: boolean;
        tab: 'templates' | 'samples';
    }>({
        isOpen: false,
        tab: 'templates',
    });
    const [editorError, setEditorError] = useState<string | null>(null);
    const [editorWarning, setEditorWarning] = useState<string | null>(null);

    // OCR extraction & review state
    const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
    const [ocrProgress, setOcrProgress] = useState<OcrProgressState>({
        active: false,
        status: '',
        progress: 0,
    });
    const [ocrLines, setOcrLines] = useState<OcrDetectedLine[]>([]);
    const [ocrError, setOcrError] = useState<string | null>(null);
    const [ocrUsedInverted, setOcrUsedInverted] = useState(false);
    const [ocrScanMode, setOcrScanMode] = useState<OcrScanMode>('auto');
    const [ocrContrastMode, setOcrContrastMode] =
        useState<OcrContrastMode>('auto');

    // Logo extraction & background cleanup modal state
    const [logoModalState, setLogoModalState] = useState<{
        isOpen: boolean;
        mode: LogoModalMode;
        sourceDataUrl: string | null;
        naturalWidth: number;
        naturalHeight: number;
    }>({
        isOpen: false,
        mode: 'extract',
        sourceDataUrl: null,
        naturalWidth: 0,
        naturalHeight: 0,
    });

    const canvasSize = getDisplayCanvasSize(activeDimensions);
    const exportDims = getExportDimensions(activeDimensions);

    const computeSafeZoneWarnings = useCallback(
        (canvas: FabricCanvas, dims: ProductDimensions) => {
            const safe = getSafeDisplayBounds(dims);
            let outOfSafeCount = 0;

            for (const obj of canvas.getObjects()) {
                if (obj.visible === false) continue;
                if (obj.type === 'i-text') {
                    const rect = obj.getBoundingRect();
                    if (
                        rect.left < safe.left - 0.5 ||
                        rect.top < safe.top - 0.5 ||
                        rect.left + rect.width > safe.left + safe.width + 0.5 ||
                        rect.top + rect.height > safe.top + safe.height + 0.5
                    ) {
                        outOfSafeCount++;
                    }
                }
            }

            setSafeZoneWarnings(outOfSafeCount);
        },
        [],
    );

    const syncLayers = useCallback(
        (canvas: FabricCanvas) => {
            const updatedLayers: EditorLayer[] = canvas
                .getObjects()
                .map((object, index) => {
                    const editorObject = object as EditorObject;
                    if (!editorObject.editorId) {
                        editorObject.editorId = createEditorId();
                    }

                    const type = object.type || 'object';
                    const defaultName =
                        type === 'i-text'
                            ? ((object as IText).text || 'Text').split('\n')[0] || 'Text'
                            : type === 'image'
                                ? `Image ${index + 1}`
                                : `${type.charAt(0).toUpperCase()}${type.slice(1)} ${index + 1}`;
                    const name =
                        type === 'i-text'
                            ? defaultName
                            : editorObject.editorName || defaultName;

                    return {
                        id: editorObject.editorId,
                        name,
                        type,
                        role: editorObject.editorRole,
                        visible: object.visible !== false,
                        locked: Boolean(object.lockMovementX && object.lockMovementY),
                    };
                });

            setLayers(updatedLayers);
            setBackgroundColor(
                typeof canvas.backgroundColor === 'string'
                    ? canvas.backgroundColor
                    : '#ffffff',
            );
            computeSafeZoneWarnings(canvas, activeDimensions);

            const activeObject = canvas.getActiveObject() as
                | (FabricObject & EditorObject)
                | undefined;

            if (!activeObject) {
                setSelectedLayerId(null);
                setSelectedStyle(DEFAULT_STYLE);
                return;
            }

            setSelectedLayerId(activeObject.editorId || null);

            if (activeObject.type === 'i-text') {
                const textObj = activeObject as IText;
                setSelectedStyle({
                    ...DEFAULT_STYLE,
                    kind: 'text',
                    text: textObj.text || '',
                    fontFamily: textObj.fontFamily || 'Inter',
                    fontSize: textObj.fontSize || 24,
                    fontWeight: String(textObj.fontWeight || 'normal'),
                    fontStyle: String(textObj.fontStyle || 'normal'),
                    underline: Boolean(textObj.underline),
                    textAlign:
                        textObj.textAlign === 'center' || textObj.textAlign === 'right'
                            ? textObj.textAlign
                            : 'left',
                    charSpacing: Number(textObj.charSpacing || 0),
                    lineHeight: Number(textObj.lineHeight || 1.16),
                    fill: typeof textObj.fill === 'string' ? textObj.fill : '#111827',
                    opacity: typeof textObj.opacity === 'number' ? textObj.opacity : 1,
                });
            } else if (activeObject.type === 'image') {
                const imgObj = activeObject as FabricImage;
                const naturalWidth = imgObj.width || 0;
                const placedPx = imgObj.getScaledWidth();
                const pxPerMm = getDisplayPixelsPerMm(activeDimensions);
                const placedInches = placedPx / pxPerMm / 25.4;
                const effectiveDpi =
                    placedInches > 0 && naturalWidth > 0
                        ? Math.round(naturalWidth / placedInches)
                        : null;

                setSelectedStyle({
                    ...DEFAULT_STYLE,
                    kind: 'image',
                    opacity: typeof imgObj.opacity === 'number' ? imgObj.opacity : 1,
                    effectiveDpi,
                    role: activeObject.editorRole,
                    hasOriginalBackup: Boolean(
                        activeObject.editorId &&
                            originalDesignSourcesRef.current.has(activeObject.editorId),
                    ),
                });
            } else if (
                activeObject.type === 'rect' ||
                activeObject.type === 'circle' ||
                activeObject.type === 'triangle' ||
                activeObject.type === 'line'
            ) {
                const rectObj = activeObject as Rect;
                setSelectedStyle({
                    ...DEFAULT_STYLE,
                    kind: 'shape',
                    shapeType: activeObject.type,
                    fill:
                        typeof activeObject.fill === 'string'
                            ? activeObject.fill
                            : '#60a5fa',
                    stroke:
                        typeof activeObject.stroke === 'string'
                            ? activeObject.stroke
                            : '#173424',
                    strokeWidth: Number(activeObject.strokeWidth || 0),
                    rx: activeObject.type === 'rect' ? Number(rectObj.rx || 0) : 0,
                    opacity:
                        typeof activeObject.opacity === 'number'
                            ? activeObject.opacity
                            : 1,
                });
            } else {
                setSelectedStyle(DEFAULT_STYLE);
            }
        },
        [activeDimensions, computeSafeZoneWarnings],
    );

    const persistCurrentSideToRef = useCallback((canvas: FabricCanvas) => {
        const serialized = canvas.toObject(SERIALIZED_PROPS) as Record<string, unknown>;
        const side = activeSideRef.current;
        sidesRef.current[side] = serialized;
        if (side === 'back') {
            setHasBackArtwork(hasVisibleArtwork(serialized));
        }
        return serialized;
    }, []);

    const saveHistory = useCallback(
        (canvas: FabricCanvas) => {
            if (restoringRef.current) return;

            const serialized = persistCurrentSideToRef(canvas);
            const snapshot = JSON.stringify(serialized);
            if (activeSideRef.current === 'front') {
                pushFrontHistory(snapshot);
            } else {
                pushBackHistory(snapshot);
            }
        },
        [persistCurrentSideToRef, pushBackHistory, pushFrontHistory],
    );

    const handleCanvasChange = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || restoringRef.current) return;

        syncLayers(canvas);
        saveHistory(canvas);
    }, [saveHistory, syncLayers]);

    const syncSelection = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (canvas) syncLayers(canvas);
    }, [syncLayers]);

    // Initialize Fabric.js canvas whenever activeDimensions (or orientation) changes.
    useEffect(() => {
        const element = canvasElementRef.current;
        if (!element) return;

        let cancelled = false;

        const canvas = new FabricCanvas(element, {
            width: canvasSize.width,
            height: canvasSize.height,
            backgroundColor: '#ffffff',
            selection: true,
            preserveObjectStacking: true,
        });

        fabricCanvasRef.current = canvas;

        canvas.on('object:added', handleCanvasChange);
        canvas.on('object:modified', handleCanvasChange);
        canvas.on('object:removed', handleCanvasChange);

        canvas.on('selection:created', syncSelection);
        canvas.on('selection:updated', syncSelection);
        canvas.on('selection:cleared', syncSelection);

        const loadFallbackSideArtwork = async (side: EditorSide) => {
            const fallbackId =
                side === 'front'
                    ? fallbackArtwork?.frontFileId
                    : fallbackArtwork?.backFileId;
            if (!fallbackId) return;

            const image = await FabricImage.fromURL(`/api/v1/uploads/${fallbackId}`);
            if (!image.width || !image.height) return;

            const scaleX = canvasSize.width / image.width;
            const scaleY = canvasSize.height / image.height;
            image.set({
                left: 0,
                top: 0,
                scaleX,
                scaleY,
                selectable: true,
                evented: true,
                hasControls: true,
                hasBorders: true,
            });
            (image as EditorObject).editorId = createEditorId();
            canvas.add(image);
        };

        const initCanvasState = async () => {
            const currentSide = activeSideRef.current;
            const initialJson = sidesRef.current[currentSide];
            if (initialJson) {
                const normalizedJson = normalizeFabricJsonBackground(initialJson);
                restoringRef.current = true;
                try {
                    await canvas.loadFromJSON(normalizedJson);
                    if (!canvas.backgroundColor) {
                        canvas.backgroundColor = '#ffffff';
                    }
                    if (!cancelled) {
                        setBackgroundColor(
                            typeof canvas.backgroundColor === 'string'
                                ? canvas.backgroundColor
                                : '#ffffff',
                        );
                        canvas.renderAll();
                    }
                } finally {
                    restoringRef.current = false;
                }
            } else if (fallbackArtwork) {
                restoringRef.current = true;
                try {
                    await loadFallbackSideArtwork(currentSide);
                    if (!cancelled) {
                        canvas.renderAll();
                        persistCurrentSideToRef(canvas);
                    }
                } catch (err) {
                    console.error('Failed to recover saved side artwork:', err);
                } finally {
                    restoringRef.current = false;
                }
            }

            if (cancelled) return;

            const currentSnapshot = JSON.stringify(canvas.toObject(SERIALIZED_PROPS));
            if (activeSideRef.current === 'front') {
                resetFrontHistory(currentSnapshot);
                if (sidesRef.current.back) {
                    resetBackHistory(JSON.stringify(sidesRef.current.back));
                }
            } else {
                resetBackHistory(currentSnapshot);
                if (sidesRef.current.front) {
                    resetFrontHistory(JSON.stringify(sidesRef.current.front));
                }
            }

            syncLayers(canvas);
        };

        void initCanvasState();

        return () => {
            cancelled = true;
            fabricCanvasRef.current = null;
            void canvas.dispose();
        };
    }, [
        canvasSize.width,
        canvasSize.height,
        fallbackArtwork,
        handleCanvasChange,
        persistCurrentSideToRef,
        resetBackHistory,
        resetFrontHistory,
        syncLayers,
        syncSelection,
    ]);

    const loadNormalizedJsonOntoCanvas = useCallback(
        async (canvas: FabricCanvas, rawJson: Record<string, unknown>) => {
            await canvas.loadFromJSON(normalizeFabricJsonBackground(rawJson));
            if (!canvas.backgroundColor) {
                canvas.backgroundColor = '#ffffff';
            }
            const nextBg =
                typeof canvas.backgroundColor === 'string'
                    ? canvas.backgroundColor
                    : '#ffffff';
            setBackgroundColor(nextBg);
        },
        [],
    );

    const restoreHistory = useCallback(
        async (snapshot: string) => {
            const canvas = fabricCanvasRef.current;
            if (!canvas || !snapshot) return;

            restoringRef.current = true;

            try {
                canvas.discardActiveObject();
                const parsed = JSON.parse(snapshot) as Record<string, unknown>;
                await loadNormalizedJsonOntoCanvas(canvas, parsed);
                canvas.renderAll();
                persistCurrentSideToRef(canvas);
                syncLayers(canvas);
            } finally {
                restoringRef.current = false;
            }
        },
        [loadNormalizedJsonOntoCanvas, persistCurrentSideToRef, syncLayers],
    );

    useEffect(() => {
        if (!pendingHistoryRestoreRef.current || !activeHistoryState) return;

        pendingHistoryRestoreRef.current = false;
        void restoreHistory(activeHistoryState);
    }, [activeHistoryState, restoreHistory]);

    const undo = useCallback(() => {
        if (!canUndo) return;
        pendingHistoryRestoreRef.current = true;
        if (activeSideRef.current === 'front') {
            undoFront();
        } else {
            undoBack();
        }
    }, [canUndo, undoBack, undoFront]);

    const redo = useCallback(() => {
        if (!canRedo) return;
        pendingHistoryRestoreRef.current = true;
        if (activeSideRef.current === 'front') {
            redoFront();
        } else {
            redoBack();
        }
    }, [canRedo, redoBack, redoFront]);

    const switchSide = async (nextSide: EditorSide) => {
        if (nextSide === activeSide) return;
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        // Flush current side to ref before loading target side.
        persistCurrentSideToRef(canvas);

        restoringRef.current = true;
        try {
            canvas.discardActiveObject();
            canvas.clear();
            canvas.backgroundColor = '#ffffff';

            const targetJson = sidesRef.current[nextSide];
            if (targetJson) {
                await loadNormalizedJsonOntoCanvas(canvas, targetJson);
            } else if (nextSide === 'back' && fallbackArtwork?.backFileId) {
                try {
                    const backImg = await FabricImage.fromURL(
                        `/api/v1/uploads/${fallbackArtwork.backFileId}`,
                    );
                    if (backImg.width && backImg.height) {
                        backImg.set({
                            left: 0,
                            top: 0,
                            scaleX: canvasSize.width / backImg.width,
                            scaleY: canvasSize.height / backImg.height,
                            selectable: true,
                            evented: true,
                            hasControls: true,
                            hasBorders: true,
                        });
                        (backImg as EditorObject).editorId = createEditorId();
                        canvas.add(backImg);
                    }
                } catch (err) {
                    console.error('Failed to recover back-side artwork:', err);
                }
            }

            canvas.renderAll();
            setBackgroundColor(
                typeof canvas.backgroundColor === 'string'
                    ? canvas.backgroundColor
                    : '#ffffff',
            );
            activeSideRef.current = nextSide;
            setActiveSide(nextSide);

            const snapshot = JSON.stringify(canvas.toObject(SERIALIZED_PROPS));
            if (nextSide === 'back' && !backHistoryState) {
                resetBackHistory(snapshot);
            } else if (nextSide === 'front' && !frontHistoryState) {
                resetFrontHistory(snapshot);
            }

            syncLayers(canvas);
        } finally {
            restoringRef.current = false;
        }
    };

    const copyFrontToBack = async () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || activeSide !== 'back' || !sidesRef.current.front) return;

        const clonedFront = JSON.parse(
            JSON.stringify(sidesRef.current.front),
        ) as Record<string, unknown>;
        restoringRef.current = true;
        try {
            canvas.discardActiveObject();
            await loadNormalizedJsonOntoCanvas(canvas, clonedFront);
            // Regenerate editorIds for cloned objects on the back side.
            for (const obj of canvas.getObjects()) {
                (obj as EditorObject).editorId = createEditorId();
            }
            canvas.renderAll();
        } finally {
            restoringRef.current = false;
        }

        syncLayers(canvas);
        saveHistory(canvas);
    };

    const flipOrientation = () => {
        const canvas = fabricCanvasRef.current;
        if (canvas) {
            persistCurrentSideToRef(canvas);
        }
        setZoom(1);
        setActiveDimensions((prev) => ({
            ...prev,
            trimWidthMm: prev.trimHeightMm,
            trimHeightMm: prev.trimWidthMm,
        }));
    };

    const changeZoom = (value: number) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const nextZoom = Math.min(2, Math.max(0.25, value));
        canvas.setDimensions({
            width: Math.round(canvasSize.width * nextZoom),
            height: Math.round(canvasSize.height * nextZoom),
        });
        canvas.setZoom(nextZoom);
        canvas.renderAll();
        setZoom(nextZoom);
    };

    const addText = () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const trim = getTrimDisplayBounds(activeDimensions);
        const text = new IText('Your Business Name', {
            left: trim.left + 24,
            top: trim.top + 24,
            fontSize: 24,
            fill: '#111827',
            fontFamily: 'Inter',
        });

        (text as EditorObject).editorId = createEditorId();
        canvas.add(text);
        canvas.setActiveObject(text);
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const addShape = (kind: ShapeKind) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const trim = getTrimDisplayBounds(activeDimensions);
        const centerX = trim.left + trim.width / 2;
        const centerY = trim.top + trim.height / 2;

        let shape: FabricObject;
        if (kind === 'circle') {
            shape = new Circle({
                left: centerX - 45,
                top: centerY - 45,
                radius: 45,
                fill: '#10b981',
                stroke: '#173424',
                strokeWidth: 0,
            });
        } else if (kind === 'triangle') {
            shape = new Triangle({
                left: centerX - 50,
                top: centerY - 45,
                width: 100,
                height: 90,
                fill: '#f59e0b',
                stroke: '#b45309',
                strokeWidth: 0,
            });
        } else if (kind === 'line') {
            shape = new Line([trim.left + 24, centerY, trim.left + trim.width - 24, centerY], {
                stroke: '#173424',
                strokeWidth: 3,
            });
        } else {
            shape = new Rect({
                left: centerX - 70,
                top: centerY - 40,
                width: 140,
                height: 80,
                fill: '#173424',
                stroke: '#064e3b',
                strokeWidth: 0,
                rx: 6,
                ry: 6,
            });
        }

        (shape as EditorObject).editorId = createEditorId();
        canvas.add(shape);
        canvas.setActiveObject(shape);
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const addImage = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setEditorError(null);
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        try {
            const dataUrl = await readLogoImageFileAsDataUrl(file);

            const image = await FabricImage.fromURL(dataUrl);
            if (!image.width || !image.height) {
                throw new Error('Invalid image dimensions.');
            }

            const safe = getSafeDisplayBounds(activeDimensions);
            const scale = Math.min(
                (safe.width * 0.7) / image.width,
                (safe.height * 0.7) / image.height,
                1,
            );

            image.set({
                left: safe.left + (safe.width - image.width * scale) / 2,
                top: safe.top + (safe.height - image.height * scale) / 2,
                scaleX: scale,
                scaleY: scale,
                selectable: true,
                evented: true,
                hasControls: true,
                hasBorders: true,
            });

            (image as EditorObject).editorId = createEditorId();
            (image as EditorObject).editorName = 'Uploaded Image';
            (image as EditorObject).editorRole = 'user-element';
            canvas.add(image);
            canvas.setActiveObject(image);
            canvas.renderAll();
            syncLayers(canvas);
            saveHistory(canvas);
        } catch (error) {
            console.error('Image upload failed:', error);
            setEditorError('Unable to load that image onto the canvas. Please try another file.');
        }
    };

    const loadImportedDesignFile = async (file: File) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || importingDesign) return;

        setEditorError(null);
        setEditorWarning(null);
        setImportingDesign(true);

        try {
            const prepared = await prepareImportedDesignAsset(
                file,
                activeDimensions,
                'trim',
            );

            const image = await FabricImage.fromURL(prepared.dataUrl);
            if (!image.width || !image.height) {
                throw new Error('Decoded image has invalid dimensions.');
            }

            const editorId = createEditorId();
            const isCanvasCurrentlyEmpty = canvas.getObjects().length === 0;

            image.set({
                left: prepared.placement.left,
                top: prepared.placement.top,
                scaleX: prepared.placement.scaleX,
                scaleY: prepared.placement.scaleY,
                selectable: true,
                evented: true,
                hasControls: true,
                hasBorders: true,
            });
            (image as EditorObject).editorId = editorId;
            (image as EditorObject).editorName = 'Imported Design';
            (image as EditorObject).editorRole = 'imported-design';

            originalDesignSourcesRef.current.set(editorId, prepared.originalDataUrl);

            if (
                isCanvasCurrentlyEmpty &&
                prepared.edgeBackgroundColor &&
                (typeof canvas.backgroundColor !== 'string' ||
                    canvas.backgroundColor.toLowerCase() === '#ffffff')
            ) {
                canvas.backgroundColor = prepared.edgeBackgroundColor;
                setBackgroundColor(prepared.edgeBackgroundColor);
            }

            restoringRef.current = true;
            try {
                canvas.add(image);
                if (!isCanvasCurrentlyEmpty) {
                    canvas.sendObjectToBack(image);
                }
                canvas.setActiveObject(image);
                canvas.renderAll();
            } finally {
                restoringRef.current = false;
            }
            syncLayers(canvas);
            saveHistory(canvas);

            const warningItems = [...prepared.placement.warnings];
            if (prepared.wasOptimizedForStorage) {
                warningItems.push(
                    'High-resolution photo normalized to preserve >=300 DPI print clarity within browser storage limits.',
                );
            }
            if (warningItems.length > 0) {
                setEditorWarning(warningItems.join(' '));
            }
        } catch (err: unknown) {
            const message =
                err instanceof Error
                    ? err.message
                    : 'Unable to import that design file. Please upload a valid PNG or JPG.';
            setEditorError(message);
            throw err;
        } finally {
            setImportingDesign(false);
        }
    };

    const importExistingDesign = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        try {
            await loadImportedDesignFile(file);
        } catch {
            // Editor banner already reports the error message cleanly.
        }
    };

    const handleImportSampleDesign = async (sample: SampleDesignItem) => {
        const response = await fetch(sample.url);
        if (!response.ok) {
            throw new Error(
                `Unable to load sample design "${sample.name}" (HTTP ${response.status}).`,
            );
        }
        const blob = await response.blob();
        const file = new File([blob], sample.filename, {
            type: 'image/png',
        });
        await loadImportedDesignFile(file);
    };

    const applyTemplate = async (
        template: TemplateDefinition,
        applyBothSides: boolean,
    ) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        setEditorError(null);
        setEditorWarning(null);

        const built = template.buildSides(activeDimensions);
        const targetSideJson =
            activeSideRef.current === 'front'
                ? built.front
                : built.back ?? built.front;
        const clonedTarget = JSON.parse(
            JSON.stringify(targetSideJson),
        ) as Record<string, unknown>;

        restoringRef.current = true;
        try {
            canvas.discardActiveObject();
            canvas.clear();
            canvas.backgroundColor = '#ffffff';
            await loadNormalizedJsonOntoCanvas(canvas, clonedTarget);
            for (const obj of canvas.getObjects()) {
                (obj as EditorObject).editorId = createEditorId();
                obj.set({
                    selectable: true,
                    evented: true,
                    hasControls: true,
                    hasBorders: true,
                });
            }
            canvas.renderAll();
        } finally {
            restoringRef.current = false;
        }

        if (applyBothSides) {
            if (activeSideRef.current === 'front' && built.back) {
                const clonedBack = JSON.parse(
                    JSON.stringify(built.back),
                ) as Record<string, unknown>;
                sidesRef.current.back = clonedBack;
                setHasBackArtwork(hasVisibleArtwork(clonedBack));
                resetBackHistory(JSON.stringify(clonedBack));
            } else if (activeSideRef.current === 'back') {
                const clonedFront = JSON.parse(
                    JSON.stringify(built.front),
                ) as Record<string, unknown>;
                sidesRef.current.front = clonedFront;
                resetFrontHistory(JSON.stringify(clonedFront));
                if (built.back) {
                    setHasBackArtwork(true);
                }
            }
        }

        syncLayers(canvas);
        saveHistory(canvas);
    };

    const deleteSelected = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const selected = canvas.getActiveObject();
        if (!selected) return;

        canvas.remove(selected);
        canvas.discardActiveObject();
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    }, [saveHistory, syncLayers]);

    const duplicateSelected = useCallback(async () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const selected = canvas.getActiveObject();
        if (!selected) return;

        const cloned = await selected.clone(SERIALIZED_PROPS);
        (cloned as EditorObject).editorId = createEditorId();
        cloned.set({
            left: (selected.left || 0) + 16,
            top: (selected.top || 0) + 16,
        });

        canvas.add(cloned);
        canvas.setActiveObject(cloned);
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    }, [saveHistory, syncLayers]);

    const alignSelected = (action: AlignAction) => {
        const canvas = fabricCanvasRef.current;
        const active = canvas?.getActiveObject();
        if (!canvas || !active) return;

        const trim = getTrimDisplayBounds(activeDimensions);
        const rect = active.getBoundingRect();

        let dx = 0;
        let dy = 0;

        if (action === 'left') dx = trim.left - rect.left;
        if (action === 'center-h') dx = trim.left + trim.width / 2 - (rect.left + rect.width / 2);
        if (action === 'right') dx = trim.left + trim.width - (rect.left + rect.width);
        if (action === 'top') dy = trim.top - rect.top;
        if (action === 'center-v') dy = trim.top + trim.height / 2 - (rect.top + rect.height / 2);
        if (action === 'bottom') dy = trim.top + trim.height - (rect.top + rect.height);

        active.set({
            left: (active.left || 0) + dx,
            top: (active.top || 0) + dy,
        });
        active.setCoords();
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const findObjectById = (canvas: FabricCanvas, id: string) =>
        canvas.getObjects().find((item) => (item as EditorObject).editorId === id);

    const selectLayer = (id: string) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const object = findObjectById(canvas, id);
        if (object) {
            canvas.setActiveObject(object);
            canvas.renderAll();
            syncLayers(canvas);
        }
    };

    const reorderLayer = (id: string, action: LayerOrderAction) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const object = findObjectById(canvas, id);
        if (!object) return;

        if (action === 'front') canvas.bringObjectToFront(object);
        if (action === 'forward') canvas.bringObjectForward(object);
        if (action === 'backward') canvas.sendObjectBackwards(object);
        if (action === 'back') canvas.sendObjectToBack(object);

        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const toggleLayerVisibility = (id: string) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const object = findObjectById(canvas, id);
        if (!object) return;

        const nextVisible = object.visible === false;
        object.set('visible', nextVisible);
        if (!nextVisible && canvas.getActiveObject() === object) {
            canvas.discardActiveObject();
        }
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const toggleLayerLock = (id: string) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const object = findObjectById(canvas, id);
        if (!object) return;

        const nextLocked = !(object.lockMovementX && object.lockMovementY);
        object.set({
            lockMovementX: nextLocked,
            lockMovementY: nextLocked,
            lockRotation: nextLocked,
            lockScalingX: nextLocked,
            lockScalingY: nextLocked,
            hasControls: !nextLocked,
            selectable: !nextLocked,
        });

        if (nextLocked && canvas.getActiveObject() === object) {
            canvas.discardActiveObject();
        }
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const deleteLayer = (id: string) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const object = findObjectById(canvas, id);
        if (!object) return;

        canvas.remove(object);
        if (canvas.getActiveObject() === object) {
            canvas.discardActiveObject();
        }
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const updateBackgroundColor = (nextBg: string) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        canvas.backgroundColor = nextBg;
        canvas.renderAll();
        setBackgroundColor(nextBg);
        saveHistory(canvas);
    };

    const scheduleTextHistorySave = (canvas: FabricCanvas) => {
        if (textHistoryTimerRef.current) {
            clearTimeout(textHistoryTimerRef.current);
        }
        textHistoryTimerRef.current = setTimeout(() => {
            saveHistory(canvas);
        }, 250);
    };

    const updateSelectedText = (value: string) => {
        const canvas = fabricCanvasRef.current;
        const object = canvas?.getActiveObject();
        if (!canvas || !object || object.type !== 'i-text') return;

        (object as IText).set('text', value);
        object.setCoords();
        canvas.renderAll();
        syncLayers(canvas);
        scheduleTextHistorySave(canvas);
    };

    const updateTextStyle = (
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
    ) => {
        const canvas = fabricCanvasRef.current;
        const object = canvas?.getActiveObject();
        if (!canvas || !object || object.type !== 'i-text') return;

        if (
            typeof updates.fontSize === 'number' &&
            (!Number.isFinite(updates.fontSize) || updates.fontSize < 1 || updates.fontSize > 200)
        ) {
            return;
        }

        const textObj = object as IText;
        textObj.set(updates);
        textObj.initDimensions();
        textObj.set('dirty', true);
        textObj.setCoords();
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);

        if (updates.fontFamily && typeof document !== 'undefined' && document.fonts) {
            const loadFont = document.fonts.load
                ? document.fonts.load(`16px "${updates.fontFamily}"`).catch(() => [])
                : Promise.resolve([]);
            void Promise.all([loadFont, document.fonts.ready]).then(() => {
                textObj.initDimensions();
                textObj.set('dirty', true);
                textObj.setCoords();
                canvas.requestRenderAll();
            });
        }
    };

    const updateShapeStyle = (
        updates: Partial<
            Pick<SelectedObjectStyle, 'fill' | 'stroke' | 'strokeWidth' | 'rx' | 'opacity'>
        >,
    ) => {
        const canvas = fabricCanvasRef.current;
        const object = canvas?.getActiveObject();
        if (!canvas || !object) return;

        if (object.type === 'rect' && typeof updates.rx === 'number') {
            (object as Rect).set({ rx: updates.rx, ry: updates.rx });
        }
        object.set(updates);
        object.setCoords();
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const updateImageOpacity = (opacity: number) => {
        const canvas = fabricCanvasRef.current;
        const object = canvas?.getActiveObject();
        if (!canvas || !object || object.type !== 'image') return;

        object.set('opacity', opacity);
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const fitImageToBounds = (mode: DesignFitMode) => {
        const canvas = fabricCanvasRef.current;
        const object = canvas?.getActiveObject();
        if (!canvas || !object || object.type !== 'image') return;

        const img = object as FabricImage;
        if (!img.width || !img.height) return;

        const box =
            mode === 'safe'
                ? getSafeDisplayBounds(activeDimensions)
                : mode === 'trim'
                  ? getTrimDisplayBounds(activeDimensions)
                  : { left: 0, top: 0, width: canvasSize.width, height: canvasSize.height };

        const scale =
            mode === 'bleed'
                ? Math.max(box.width / img.width, box.height / img.height)
                : Math.min(box.width / img.width, box.height / img.height);

        img.set({
            scaleX: scale,
            scaleY: scale,
            left: box.left + (box.width - img.width * scale) / 2,
            top: box.top + (box.height - img.height * scale) / 2,
        });
        img.setCoords();
        canvas.renderAll();
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const resolveTargetImageForProcessing = useCallback((): FabricImage | null => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return null;

        const active = canvas.getActiveObject();
        if (active && active.type === 'image') {
            return active as FabricImage;
        }

        const objects = canvas.getObjects();
        const imported = objects.find(
            (obj) =>
                obj.type === 'image' &&
                (obj as EditorObject).editorRole === 'imported-design',
        );
        if (imported) return imported as FabricImage;

        const fallbackImg = objects.find((obj) => obj.type === 'image');
        return fallbackImg ? (fallbackImg as FabricImage) : null;
    }, []);

    const executeOcrScan = async (
        targetImg: FabricImage,
        scanMode: OcrScanMode,
        contrastMode: OcrContrastMode,
    ) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const targetId = (targetImg as EditorObject).editorId || createEditorId();
        (targetImg as EditorObject).editorId = targetId;
        ocrTargetImageIdRef.current = targetId;

        if (ocrAbortControllerRef.current) {
            ocrAbortControllerRef.current.abort();
        }
        const abortController = new AbortController();
        ocrAbortControllerRef.current = abortController;

        setOcrScanMode(scanMode);
        setOcrContrastMode(contrastMode);
        setOcrError(null);
        setOcrLines([]);
        setOcrProgress({
            active: true,
            status: 'Preparing image for OCR...',
            progress: 5,
        });
        setIsOcrModalOpen(true);

        try {
            // Prefer unmasked original image backup if available so re-scans still see original pixels.
            const backupSrc = originalDesignSourcesRef.current.get(targetId);
            let sourceEl: HTMLImageElement | HTMLCanvasElement;
            let naturalWidth = targetImg.width || 0;
            let naturalHeight = targetImg.height || 0;

            if (backupSrc) {
                const backupImg = await new Promise<HTMLImageElement>(
                    (resolve, reject) => {
                        const imgEl = new Image();
                        imgEl.onload = () => resolve(imgEl);
                        imgEl.onerror = () =>
                            reject(new Error('Failed to load original image pixels.'));
                        imgEl.src = backupSrc;
                    },
                );
                sourceEl = backupImg;
                naturalWidth = backupImg.naturalWidth || backupImg.width;
                naturalHeight = backupImg.naturalHeight || backupImg.height;
            } else {
                const rawEl = targetImg.getElement();
                if (
                    !(rawEl instanceof HTMLImageElement) &&
                    !(rawEl instanceof HTMLCanvasElement)
                ) {
                    throw new Error('Selected image source cannot be read for OCR.');
                }
                sourceEl = rawEl;
                if (rawEl instanceof HTMLImageElement) {
                    naturalWidth = rawEl.naturalWidth || targetImg.width || 0;
                    naturalHeight = rawEl.naturalHeight || targetImg.height || 0;
                }
            }

            if (!naturalWidth || !naturalHeight) {
                throw new Error('Image dimensions are invalid for OCR.');
            }

            const result = await runOcrExtraction({
                sourceImage: sourceEl,
                naturalWidth,
                naturalHeight,
                imageTransform: {
                    left: targetImg.left || 0,
                    top: targetImg.top || 0,
                    scaleX: targetImg.scaleX || 1,
                    scaleY: targetImg.scaleY || 1,
                    angle: targetImg.angle || 0,
                },
                scanMode,
                contrastMode,
                signal: abortController.signal,
                onProgress: (status, progress) => {
                    if (ocrAbortControllerRef.current !== abortController) return;
                    setOcrProgress({ active: true, status, progress });
                },
            });

            if (ocrAbortControllerRef.current !== abortController) {
                return;
            }

            if (!originalDesignSourcesRef.current.has(targetId)) {
                originalDesignSourcesRef.current.set(targetId, result.sourceDataUrl);
            }

            setOcrUsedInverted(result.usedInvertedPass);
            setOcrLines(result.lines);
            setOcrProgress({ active: false, status: 'Complete', progress: 100 });
        } catch (err: unknown) {
            if (ocrAbortControllerRef.current !== abortController) {
                return;
            }
            if (err instanceof DOMException && err.name === 'AbortError') {
                setOcrProgress({ active: false, status: 'Cancelled', progress: 0 });
                setIsOcrModalOpen(false);
                return;
            }
            const msg =
                err instanceof Error ? err.message : 'OCR extraction failed.';
            setOcrError(msg);
            setOcrProgress({ active: false, status: 'Failed', progress: 0 });
        } finally {
            if (ocrAbortControllerRef.current === abortController) {
                ocrAbortControllerRef.current = null;
            }
        }
    };

    const handleStartOcr = () => {
        setEditorError(null);
        const targetImg = resolveTargetImageForProcessing();
        if (!targetImg) {
            setEditorError(
                'Import an existing design or upload an image first before extracting editable text.',
            );
            return;
        }
        void executeOcrScan(targetImg, ocrScanMode, ocrContrastMode);
    };

    const handleCancelOcr = () => {
        if (ocrAbortControllerRef.current) {
            ocrAbortControllerRef.current.abort();
            ocrAbortControllerRef.current = null;
        }
        setOcrProgress({ active: false, status: 'Cancelled', progress: 0 });
        setIsOcrModalOpen(false);
    };

    const handleApplyOcrLines = async ({
        lines,
        replaceExistingOcr,
    }: {
        lines: OcrDetectedLine[];
        replaceExistingOcr: boolean;
    }) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || lines.length === 0) return;

        const targetId = ocrTargetImageIdRef.current;
        const targetImg = targetId
            ? (findObjectById(canvas, targetId) as FabricImage | undefined)
            : resolveTargetImageForProcessing();

        setIsOcrModalOpen(false);
        setEditorError(null);

        try {
            let maskedDataUrl: string | null = null;
            const linesToMask = lines.filter((l) => l.maskBackground);

            if (targetImg && linesToMask.length > 0) {
                const resolvedId =
                    (targetImg as EditorObject).editorId || createEditorId();
                (targetImg as EditorObject).editorId = resolvedId;
                const backupSrc =
                    originalDesignSourcesRef.current.get(resolvedId) ||
                    targetImg.getSrc();

                const sourceEl = await new Promise<HTMLImageElement>(
                    (resolve, reject) => {
                        const imgEl = new Image();
                        imgEl.onload = () => resolve(imgEl);
                        imgEl.onerror = () =>
                            reject(new Error('Failed to load image for text masking.'));
                        imgEl.src = backupSrc;
                    },
                );
                if (!originalDesignSourcesRef.current.has(resolvedId)) {
                    originalDesignSourcesRef.current.set(resolvedId, backupSrc);
                }

                const natW = sourceEl.naturalWidth || sourceEl.width;
                const natH = sourceEl.naturalHeight || sourceEl.height;
                maskedDataUrl = maskRegionsToDataUrl(
                    sourceEl,
                    natW,
                    natH,
                    linesToMask.map((l) => ({ bbox: l.bbox })),
                );
            }

            if (targetImg && maskedDataUrl) {
                await targetImg.setSrc(maskedDataUrl);
            }

            const existingCanvasTextBoxes = canvas
                .getObjects()
                .filter(
                    (obj) =>
                        obj.type === 'i-text' &&
                        (!replaceExistingOcr ||
                            (obj as EditorObject).editorRole !== 'ocr-text'),
                )
                .map((obj) => {
                    const rect = obj.getBoundingRect();
                    return {
                        text: (obj as IText).text || '',
                        left: rect.left,
                        top: rect.top,
                        width: rect.width,
                        height: rect.height,
                    };
                });

            const filteredLines = replaceExistingOcr
                ? lines
                : filterCandidatesAgainstExistingText(lines, existingCanvasTextBoxes);

            let firstAddedText: IText | null = null;

            restoringRef.current = true;
            try {
                if (replaceExistingOcr) {
                    const oldOcr = canvas
                        .getObjects()
                        .filter(
                            (obj) =>
                                obj.type === 'i-text' &&
                                (obj as EditorObject).editorRole === 'ocr-text',
                        );
                    for (const oldObj of oldOcr) {
                        canvas.remove(oldObj);
                    }
                }

                const targetAngle = targetImg?.angle || 0;

                for (const line of filteredLines) {
                    const textObj = new IText(line.text, {
                        left: line.canvasLeft,
                        top: line.canvasTop,
                        fontSize: line.fontSize,
                        fontFamily: 'Inter',
                        fontWeight: line.fontWeight,
                        textAlign: line.textAlign,
                        fill: line.fill,
                        angle: targetAngle,
                    });
                    (textObj as EditorObject).editorId = createEditorId();
                    (textObj as EditorObject).editorName = line.text.slice(0, 32);
                    (textObj as EditorObject).editorRole = 'ocr-text';
                    canvas.add(textObj);
                    if (!firstAddedText) {
                        firstAddedText = textObj;
                    }
                }

                if (firstAddedText) {
                    canvas.setActiveObject(firstAddedText);
                }
                canvas.renderAll();
            } finally {
                restoringRef.current = false;
            }

            syncLayers(canvas);
            saveHistory(canvas);

            const skippedDuplicates = lines.length - filteredLines.length;
            if (skippedDuplicates > 0) {
                setEditorWarning(
                    `Added ${filteredLines.length} editable text layer(s) and skipped ${skippedDuplicates} duplicate overlapping text line(s).`,
                );
            } else if (lines.some((l) => !l.maskBackground)) {
                setEditorWarning(
                    'Some complex-background text regions were kept unmasked. Move or edit the extracted text layers directly, or use Undo / Background Cleanup.',
                );
            }
        } catch (err: unknown) {
            const msg =
                err instanceof Error
                    ? err.message
                    : 'Failed to apply OCR text layers.';
            setEditorError(msg);
        }
    };

    const restoreOriginalSelectedImage = async () => {
        const canvas = fabricCanvasRef.current;
        const object = canvas?.getActiveObject();
        if (!canvas || !object || object.type !== 'image') return;

        const editorId = (object as EditorObject).editorId;
        if (!editorId) return;
        const originalSrc = originalDesignSourcesRef.current.get(editorId);
        if (!originalSrc) return;

        restoringRef.current = true;
        try {
            await (object as FabricImage).setSrc(originalSrc);
            object.setCoords();
            canvas.renderAll();
        } finally {
            restoringRef.current = false;
        }
        syncLayers(canvas);
        saveHistory(canvas);
    };

    const openLogoModal = (mode: LogoModalMode, explicitImage?: FabricImage | null) => {
        setEditorError(null);
        const targetImg = explicitImage || resolveTargetImageForProcessing();
        if (!targetImg) {
            setEditorError(
                'Import a design or select an image/logo layer first.',
            );
            return;
        }

        const targetId = (targetImg as EditorObject).editorId || createEditorId();
        (targetImg as EditorObject).editorId = targetId;
        logoTargetImageIdRef.current = targetId;

        const src = targetImg.getSrc();
        const el = targetImg.getElement();
        const natW =
            el instanceof HTMLImageElement
                ? el.naturalWidth || targetImg.width || 1
                : targetImg.width || 1;
        const natH =
            el instanceof HTMLImageElement
                ? el.naturalHeight || targetImg.height || 1
                : targetImg.height || 1;

        setLogoModalState({
            isOpen: true,
            mode,
            sourceDataUrl: src,
            naturalWidth: natW,
            naturalHeight: natH,
        });
    };

    const handleApplyLogoExtract = async ({
        logoDataUrl,
        cropRect,
        maskSourceRegion,
    }: {
        logoDataUrl: string;
        cropRect: CropRect;
        maskSourceRegion: boolean;
    }) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const targetId = logoTargetImageIdRef.current;
        const targetImg = targetId
            ? (findObjectById(canvas, targetId) as FabricImage | undefined)
            : resolveTargetImageForProcessing();

        setLogoModalState((prev) => ({ ...prev, isOpen: false }));
        setEditorError(null);

        try {
            let maskedSourceUrl: string | null = null;
            if (targetImg && maskSourceRegion) {
                const resolvedId =
                    (targetImg as EditorObject).editorId || createEditorId();
                (targetImg as EditorObject).editorId = resolvedId;
                const currentSrc = targetImg.getSrc();
                if (!originalDesignSourcesRef.current.has(resolvedId)) {
                    originalDesignSourcesRef.current.set(resolvedId, currentSrc);
                }

                const sourceEl = await new Promise<HTMLImageElement>(
                    (resolve, reject) => {
                        const imgEl = new Image();
                        imgEl.onload = () => resolve(imgEl);
                        imgEl.onerror = () =>
                            reject(new Error('Failed to load background for logo masking.'));
                        imgEl.src = currentSrc;
                    },
                );
                const natW = sourceEl.naturalWidth || sourceEl.width;
                const natH = sourceEl.naturalHeight || sourceEl.height;

                maskedSourceUrl = maskRegionsToDataUrl(sourceEl, natW, natH, [
                    {
                        bbox: {
                            x0: cropRect.x,
                            y0: cropRect.y,
                            x1: cropRect.x + cropRect.width,
                            y1: cropRect.y + cropRect.height,
                        },
                        padding: 2,
                    },
                ]);
            }

            const logoImage = await FabricImage.fromURL(logoDataUrl);
            if (!logoImage.width || !logoImage.height) {
                throw new Error('Extracted logo has invalid dimensions.');
            }

            const safe = getSafeDisplayBounds(activeDimensions);
            const placement = targetImg
                ? mapImageBboxToCanvas(
                      {
                          x0: cropRect.x,
                          y0: cropRect.y,
                          x1: cropRect.x + cropRect.width,
                          y1: cropRect.y + cropRect.height,
                      },
                      {
                          left: targetImg.left || 0,
                          top: targetImg.top || 0,
                          scaleX: targetImg.scaleX || 1,
                          scaleY: targetImg.scaleY || 1,
                          angle: targetImg.angle || 0,
                      },
                  )
                : {
                      left: safe.left + 16,
                      top: safe.top + 16,
                      width: logoImage.width,
                      height: logoImage.height,
                  };

            const scaleX = targetImg
                ? targetImg.scaleX || 1
                : Math.min((safe.width * 0.4) / logoImage.width, 1);
            const scaleY = targetImg
                ? targetImg.scaleY || 1
                : Math.min((safe.height * 0.4) / logoImage.height, 1);

            logoImage.set({
                left: placement.left,
                top: placement.top,
                scaleX,
                scaleY,
                angle: targetImg?.angle || 0,
                selectable: true,
                evented: true,
                hasControls: true,
                hasBorders: true,
            });
            (logoImage as EditorObject).editorId = createEditorId();
            (logoImage as EditorObject).editorName = 'Extracted Logo';
            (logoImage as EditorObject).editorRole = 'extracted-logo';

            restoringRef.current = true;
            try {
                if (targetImg && maskedSourceUrl) {
                    await targetImg.setSrc(maskedSourceUrl);
                }
                canvas.add(logoImage);
                canvas.setActiveObject(logoImage);
                canvas.renderAll();
            } finally {
                restoringRef.current = false;
            }
            syncLayers(canvas);
            saveHistory(canvas);
        } catch (err: unknown) {
            const msg =
                err instanceof Error ? err.message : 'Logo extraction failed.';
            setEditorError(msg);
        }
    };

    const handleApplyLogoCleanup = async (cleanedDataUrl: string) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const targetId = logoTargetImageIdRef.current;
        const targetImg = targetId
            ? (findObjectById(canvas, targetId) as FabricImage | undefined)
            : resolveTargetImageForProcessing();

        setLogoModalState((prev) => ({ ...prev, isOpen: false }));
        if (!targetImg) return;

        try {
            const resolvedId =
                (targetImg as EditorObject).editorId || createEditorId();
            (targetImg as EditorObject).editorId = resolvedId;
            if (!originalDesignSourcesRef.current.has(resolvedId)) {
                originalDesignSourcesRef.current.set(resolvedId, targetImg.getSrc());
            }

            const prevCenter = targetImg.getCenterPoint();
            const prevScaleX = targetImg.scaleX || 1;
            const prevScaleY = targetImg.scaleY || 1;

            restoringRef.current = true;
            try {
                await targetImg.setSrc(cleanedDataUrl);
                targetImg.set({ scaleX: prevScaleX, scaleY: prevScaleY });
                targetImg.setPositionByOrigin(prevCenter, 'center', 'center');
                targetImg.setCoords();
                canvas.renderAll();
            } finally {
                restoringRef.current = false;
            }
            syncLayers(canvas);
            saveHistory(canvas);
        } catch (err: unknown) {
            const msg =
                err instanceof Error
                    ? err.message
                    : 'Failed to apply background cleanup.';
            setEditorError(msg);
        }
    };

    const handleReplaceSelectedImage = async (
        event: ChangeEvent<HTMLInputElement>,
    ) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        const canvas = fabricCanvasRef.current;
        const active = canvas?.getActiveObject();
        if (!canvas || !active || active.type !== 'image') return;

        setEditorError(null);

        try {
            const dataUrl = await readLogoImageFileAsDataUrl(file);

            const imgObj = active as FabricImage;
            const prevPlacedWidth = imgObj.getScaledWidth();
            const prevPlacedHeight = imgObj.getScaledHeight();
            const prevCenter = imgObj.getCenterPoint();

            restoringRef.current = true;
            try {
                await imgObj.setSrc(dataUrl);
                const newW = imgObj.width || 1;
                const newH = imgObj.height || 1;
                const nextScale = Math.min(
                    prevPlacedWidth / newW,
                    prevPlacedHeight / newH,
                );
                imgObj.set({
                    scaleX: nextScale,
                    scaleY: nextScale,
                });
                imgObj.setPositionByOrigin(prevCenter, 'center', 'center');
                imgObj.setCoords();

                const editorObj = imgObj as EditorObject;
                if (editorObj.editorId) {
                    originalDesignSourcesRef.current.delete(editorObj.editorId);
                }
                editorObj.editorName = `Logo (${file.name.replace(/\.[^.]+$/, '').slice(0, 18)})`;
                canvas.renderAll();
            } finally {
                restoringRef.current = false;
            }
            syncLayers(canvas);
            saveHistory(canvas);
        } catch (err: unknown) {
            const msg =
                err instanceof Error
                    ? err.message
                    : 'Unable to replace image with that file.';
            setEditorError(msg);
        }
    };

    // Keyboard shortcuts (Undo/Redo/Duplicate/Delete/Arrow-key nudge).
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const tag = target?.tagName?.toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') {
                return;
            }

            const canvas = fabricCanvasRef.current;
            const activeObj = canvas?.getActiveObject() as IText | undefined;
            if (activeObj && activeObj.type === 'i-text' && activeObj.isEditing) {
                return;
            }

            const isMod = event.metaKey || event.ctrlKey;
            if (isMod && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                if (event.shiftKey) {
                    redo();
                } else {
                    undo();
                }
                return;
            }

            if (isMod && event.key.toLowerCase() === 'y') {
                event.preventDefault();
                redo();
                return;
            }

            if (isMod && event.key.toLowerCase() === 'd') {
                event.preventDefault();
                void duplicateSelected();
                return;
            }

            if (event.key === 'Delete' || event.key === 'Backspace') {
                if (activeObj) {
                    event.preventDefault();
                    deleteSelected();
                }
                return;
            }

            if (
                canvas &&
                activeObj &&
                ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)
            ) {
                event.preventDefault();
                const step = event.shiftKey ? 10 : 1;
                if (event.key === 'ArrowLeft') activeObj.set('left', (activeObj.left || 0) - step);
                if (event.key === 'ArrowRight') activeObj.set('left', (activeObj.left || 0) + step);
                if (event.key === 'ArrowUp') activeObj.set('top', (activeObj.top || 0) - step);
                if (event.key === 'ArrowDown') activeObj.set('top', (activeObj.top || 0) + step);
                activeObj.setCoords();
                canvas.renderAll();
                syncLayers(canvas);
                saveHistory(canvas);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [deleteSelected, duplicateSelected, redo, saveHistory, syncLayers, undo]);

    const handleDownloadPreviewPng = async () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || downloading) return;

        setEditorError(null);
        setDownloading(true);
        try {
            const sideJson = persistCurrentSideToRef(canvas);
            const { blob } = await renderDesignToPngBlob(
                sideJson,
                activeDimensions,
            );
            const filename = `${productSlug}-${activeSide}-300dpi.png`;
            const objectUrl = URL.createObjectURL(blob);

            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();

            setTimeout(() => {
                URL.revokeObjectURL(objectUrl);
            }, 60000);
        } catch (err: any) {
            setEditorError(err?.message || 'Failed to generate PNG preview.');
        } finally {
            setDownloading(false);
        }
    };

    const handleExportAndAttach = async () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || exporting) return;

        setEditorError(null);
        setExporting(true);

        try {
            // Capture the active side before exporting.
            persistCurrentSideToRef(canvas);

            const frontJson = sidesRef.current.front;
            const backJson = sidesRef.current.back;
            const backIncluded = hasVisibleArtwork(backJson);

            if (!frontJson || !hasVisibleArtwork(frontJson)) {
                setEditorError(
                    'Your Front Side canvas is blank. Add text, shapes, or a logo before attaching to cart.',
                );
                setExporting(false);
                return;
            }

            // 1. Export Front Side at 300 DPI and upload to MinIO.
            const frontRender = await renderDesignToPngBlob(frontJson, activeDimensions);
            const frontUpload = await uploadArtworkBlob(
                frontRender.blob,
                `${productSlug}-front-300dpi.png`,
            );

            // 2. Validate Front Side against Pre-Flight API.
            const preflight = await runPreflightCheck(frontUpload.fileId, productSku);

            // 3. Export & upload Back Side if populated (or preserve unedited recovered back fileId).
            let backFileId: string | null = null;
            let backPreviewUrl: string | null = null;
            if (backJson && backIncluded) {
                const backRender = await renderDesignToPngBlob(backJson, activeDimensions);
                const backUpload = await uploadArtworkBlob(
                    backRender.blob,
                    `${productSlug}-back-300dpi.png`,
                );
                backFileId = backUpload.fileId;
                backPreviewUrl = backRender.dataUrl;
            } else if (!backJson && fallbackArtwork?.backFileId) {
                backFileId = fallbackArtwork.backFileId;
                backPreviewUrl = `/api/v1/uploads/${fallbackArtwork.backFileId}`;
            }

            const documentPayload: EditorDocument = {
                productId,
                productSlug,
                dimensions: activeDimensions,
                sides: {
                    front: frontJson,
                    back: backIncluded ? backJson : null,
                },
                activeSide: activeSideRef.current,
            };

            onSave({
                document: documentPayload,
                frontFileId: frontUpload.fileId,
                frontPreviewUrl: frontRender.dataUrl,
                frontFileSize: frontRender.blob.size,
                backFileId,
                backPreviewUrl,
                preflight,
                exportDimensions: {
                    width: frontRender.width,
                    height: frontRender.height,
                },
            });
        } catch (err: any) {
            setEditorError(
                err?.message || 'Failed to export and upload your print design. Please try again.',
            );
        } finally {
            setExporting(false);
        }
    };

    const zoomedWidth = Math.round(canvasSize.width * zoom);
    const zoomedHeight = Math.round(canvasSize.height * zoom);

    return (
        <div
            className="fixed inset-0 z-50 flex flex-col bg-gray-100"
            role="dialog"
            aria-modal="true"
            aria-label="In-Browser Print Design Editor"
        >
            {/* Header */}
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-[#0f2318] px-5 py-3 text-white">
                <div className="flex items-center gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-base font-extrabold tracking-tight">
                                Print Design Studio
                            </h2>
                            <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                                {activeDimensions.trimWidthMm}×{activeDimensions.trimHeightMm}mm •{' '}
                                {activeDimensions.dpi} DPI
                            </span>
                        </div>
                        <p className="text-xs text-emerald-100/75">
                            {productName} • Export target: {exportDims.width}×{exportDims.height} px
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        onClick={handleDownloadPreviewPng}
                        disabled={downloading || exporting}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                    >
                        {downloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <Download className="h-3.5 w-3.5" />
                        )}
                        <span>Download PNG</span>
                    </button>

                    <button
                        type="button"
                        onClick={onClose}
                        disabled={exporting}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-gray-200 hover:bg-white/10 disabled:opacity-50"
                    >
                        <X className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExportAndAttach}
                        disabled={exporting}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-[#0f2318] shadow-md hover:bg-emerald-400 disabled:opacity-50"
                    >
                        {exporting ? (
                            <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Exporting 300 DPI...</span>
                            </>
                        ) : (
                            <>
                                <Save className="h-3.5 w-3.5" />
                                <span>Save &amp; Attach to Order</span>
                            </>
                        )}
                    </button>
                </div>
            </header>

            {/* Toolbar */}
            <EditorToolbar
                activeSide={activeSide}
                hasBackArtwork={hasBackArtwork}
                onSwitchSide={(side) => void switchSide(side)}
                onCopyFrontToBack={() => void copyFrontToBack()}
                onFlipOrientation={flipOrientation}
                onUndo={undo}
                onRedo={redo}
                canUndo={canUndo}
                canRedo={canRedo}
                hasSelection={selectedLayerId !== null}
                onAlign={alignSelected}
                onDuplicateSelected={() => void duplicateSelected()}
                zoom={zoom}
                onZoomChange={changeZoom}
            />

            {/* Error & Warning Banners */}
            {editorError && (
                <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-5 py-2 text-xs text-rose-800">
                    <div className="flex items-center gap-2 font-medium">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                        <span>{editorError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setEditorError(null)}
                        className="font-bold text-rose-600 hover:text-rose-800"
                    >
                        Dismiss
                    </button>
                </div>
            )}
            {editorWarning && (
                <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900">
                    <div className="flex items-center gap-2 font-medium">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span>{editorWarning}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setEditorWarning(null)}
                        className="font-bold text-amber-700 hover:text-amber-900"
                    >
                        Dismiss
                    </button>
                </div>
            )}

            {/* Main Studio Workspace */}
            <div className="flex min-h-0 flex-1">
                {/* Left Tools Sidebar */}
                <aside className="flex w-44 shrink-0 flex-col justify-between overflow-y-auto border-r border-gray-200 bg-white p-3 lg:w-48">
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Design Input
                            </h3>

                            <button
                                type="button"
                                disabled={importingDesign || ocrProgress.active}
                                onClick={() =>
                                    setTemplatePickerState({
                                        isOpen: true,
                                        tab: 'templates',
                                    })
                                }
                                className="flex w-full items-center gap-2 rounded-lg border border-amber-300/80 bg-amber-50/70 px-3 py-2 text-left text-xs font-bold text-amber-950 hover:bg-amber-100/70 disabled:opacity-50"
                            >
                                <LayoutTemplate className="h-4 w-4 shrink-0 text-amber-700" />
                                <div className="min-w-0">
                                    <span className="block truncate">Templates &amp; Samples</span>
                                    <span className="block text-[10px] font-medium text-amber-800/80">
                                        Editable cards &amp; test PNGs
                                    </span>
                                </div>
                            </button>

                            <input
                                ref={designImportInputRef}
                                type="file"
                                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                className="hidden"
                                onChange={importExistingDesign}
                            />
                            <button
                                type="button"
                                disabled={importingDesign}
                                onClick={() => designImportInputRef.current?.click()}
                                className="flex w-full items-center gap-2 rounded-lg border border-emerald-600/40 bg-emerald-50/70 px-3 py-2 text-left text-xs font-bold text-emerald-950 hover:bg-emerald-100/70 disabled:opacity-50"
                            >
                                {importingDesign ? (
                                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-700" />
                                ) : (
                                    <FileImage className="h-4 w-4 shrink-0 text-emerald-700" />
                                )}
                                <div className="min-w-0">
                                    <span className="block truncate">
                                        {importingDesign ? 'Importing...' : 'Import Design'}
                                    </span>
                                    <span className="block text-[10px] font-medium text-emerald-700/90">
                                        PNG / JPG printable
                                    </span>
                                </div>
                            </button>
                            <button
                                type="button"
                                disabled={importingDesign || ocrProgress.active}
                                onClick={handleStartOcr}
                                className="flex w-full items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-left text-xs font-bold text-indigo-950 hover:bg-indigo-100/70 disabled:opacity-50"
                            >
                                {ocrProgress.active ? (
                                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-700" />
                                ) : (
                                    <ScanText className="h-4 w-4 shrink-0 text-indigo-700" />
                                )}
                                <div className="min-w-0">
                                    <span className="block truncate">
                                        {ocrProgress.active ? 'Scanning...' : 'Extract Text (OCR)'}
                                    </span>
                                    <span className="block text-[10px] font-medium text-indigo-700/90">
                                        Make image text editable
                                    </span>
                                </div>
                            </button>

                            <button
                                type="button"
                                disabled={importingDesign || ocrProgress.active}
                                onClick={() => openLogoModal('extract')}
                                className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-xs font-bold text-gray-800 hover:border-emerald-600 hover:bg-emerald-50/40 disabled:opacity-50"
                            >
                                <Scissors className="h-4 w-4 shrink-0 text-emerald-700" />
                                <div className="min-w-0">
                                    <span className="block truncate">Extract Logo</span>
                                    <span className="block text-[10px] font-medium text-gray-500">
                                        Crop &amp; clean graphic
                                    </span>
                                </div>
                            </button>

                            <input
                                ref={replaceImageInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/svg+xml"
                                className="hidden"
                                onChange={(e) => void handleReplaceSelectedImage(e)}
                            />
                        </div>

                        <div className="space-y-2">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Add Elements
                            </h3>

                            <button
                                type="button"
                                onClick={addText}
                                className="flex w-full items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-left text-xs font-semibold text-gray-800 hover:border-emerald-600 hover:bg-emerald-50/40"
                            >
                                <Type className="h-4 w-4 text-emerald-700" />
                                <span>Add Text</span>
                            </button>

                            <input
                                ref={imageInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/svg+xml"
                                className="hidden"
                                onChange={addImage}
                            />
                            <button
                                type="button"
                                onClick={() => imageInputRef.current?.click()}
                                className="flex w-full items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-left text-xs font-semibold text-gray-800 hover:border-emerald-600 hover:bg-emerald-50/40"
                            >
                                <ImagePlus className="h-4 w-4 text-emerald-700" />
                                <span>Upload Logo / Image</span>
                            </button>
                        </div>

                        <div className="space-y-2">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                                Shapes
                            </h4>
                            <div className="grid grid-cols-2 gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => addShape('rect')}
                                    className="flex items-center justify-center gap-1 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                    <Square className="h-3.5 w-3.5" />
                                    <span>Rect</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => addShape('circle')}
                                    className="flex items-center justify-center gap-1 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                    <CircleIcon className="h-3.5 w-3.5" />
                                    <span>Circle</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => addShape('triangle')}
                                    className="flex items-center justify-center gap-1 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                    <TriangleIcon className="h-3.5 w-3.5" />
                                    <span>Triangle</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => addShape('line')}
                                    className="flex items-center justify-center gap-1 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                >
                                    <LineIcon className="h-3.5 w-3.5" />
                                    <span>Line</span>
                                </button>
                            </div>
                        </div>

                        <button
                            type="button"
                            disabled={!selectedLayerId}
                            onClick={deleteSelected}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete Selected</span>
                        </button>

                        <hr className="border-gray-200" />

                        {/* Print Guide Toggles */}
                        <div className="space-y-2">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Print Guides
                            </h3>

                            {([
                                { key: 'bleed', label: 'Bleed Edge', color: 'bg-red-500' },
                                { key: 'trim', label: 'Trim Cut Line', color: 'bg-cyan-500' },
                                { key: 'safeZone', label: 'Safe Zone', color: 'bg-emerald-500' },
                            ] as const).map((guide) => (
                                <label
                                    key={guide.key}
                                    className="flex cursor-pointer items-center gap-2 text-xs text-gray-700"
                                >
                                    <input
                                        type="checkbox"
                                        checked={guides[guide.key]}
                                        onChange={(event) =>
                                            setGuides((current) => ({
                                                ...current,
                                                [guide.key]: event.target.checked,
                                            }))
                                        }
                                        className="accent-emerald-700"
                                    />
                                    <span className={`h-2 w-2 rounded-full ${guide.color}`} />
                                    <span>{guide.label}</span>
                                </label>
                            ))}
                        </div>
                    </div>

                    {/* Live Prepress Safety Status */}
                    <div
                        className={`mt-4 rounded-xl border p-2.5 text-[11px] ${
                            safeZoneWarnings > 0
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                    >
                        <div className="flex items-center gap-1.5 font-bold">
                            {safeZoneWarnings > 0 ? (
                                <>
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    <span>Safe Zone Check</span>
                                </>
                            ) : (
                                <>
                                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                                    <span>Prepress Safe</span>
                                </>
                            )}
                        </div>
                        <p className="mt-1 text-[10px] leading-snug">
                            {safeZoneWarnings > 0
                                ? `${safeZoneWarnings} text layer${safeZoneWarnings === 1 ? '' : 's'} extend outside the green safe margin.`
                                : 'All text layers sit safely inside the print trim margin.'}
                        </p>
                    </div>
                </aside>

                {/* Layers Sidebar */}
                <div
                    className={`${
                        mobileDrawer === 'layers'
                            ? 'fixed inset-y-20 left-0 z-40 flex shadow-2xl'
                            : 'hidden'
                    } lg:static lg:z-auto lg:flex lg:shadow-none`}
                >
                    <LayersPanel
                        layers={layers}
                        selectedLayerId={selectedLayerId}
                        onSelectLayer={selectLayer}
                        onReorderLayer={reorderLayer}
                        onToggleVisibility={toggleLayerVisibility}
                        onToggleLock={toggleLayerLock}
                        onDeleteLayer={deleteLayer}
                    />
                </div>

                {/* Canvas Stage */}
                <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-200/80">
                    <div className="flex flex-1 overflow-auto p-6">
                        <div
                            className="relative m-auto shrink-0 bg-white shadow-2xl ring-1 ring-black/10"
                            style={{
                                width: zoomedWidth,
                                height: zoomedHeight,
                            }}
                        >
                            <canvas ref={canvasElementRef} />

                            <PrintGuidesOverlay
                                dimensions={activeDimensions}
                                visible={guides}
                                zoom={zoom}
                            />
                        </div>
                    </div>

                    {/* Bottom Status Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-white px-4 py-1.5 text-[11px] text-gray-500">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-semibold text-gray-700">
                                Editing: {activeSide === 'front' ? 'Front Side' : 'Back Side'}
                            </span>
                            <span>•</span>
                            <span>
                                Canvas: {activeDimensions.trimWidthMm}×{activeDimensions.trimHeightMm}mm (+
                                {activeDimensions.bleedMm}mm bleed)
                            </span>
                            <div className="flex items-center gap-1.5 lg:hidden">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setMobileDrawer((prev) =>
                                            prev === 'layers' ? 'none' : 'layers',
                                        )
                                    }
                                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${
                                        mobileDrawer === 'layers'
                                            ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                            : 'border-gray-300 bg-white text-gray-700'
                                    }`}
                                >
                                    <PanelLeft className="h-3 w-3" />
                                    <span>Layers</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setMobileDrawer((prev) =>
                                            prev === 'properties' ? 'none' : 'properties',
                                        )
                                    }
                                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${
                                        mobileDrawer === 'properties'
                                            ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                            : 'border-gray-300 bg-white text-gray-700'
                                    }`}
                                >
                                    <SlidersHorizontal className="h-3 w-3" />
                                    <span>Properties</span>
                                </button>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                                Exports lossless {exportDims.width}×{exportDims.height} px PNG @{' '}
                                {activeDimensions.dpi} DPI
                            </span>
                        </div>
                    </div>
                </main>

                {/* Properties Sidebar */}
                <div
                    className={`${
                        mobileDrawer === 'properties'
                            ? 'fixed inset-y-20 right-0 z-40 flex shadow-2xl'
                            : 'hidden'
                    } lg:static lg:z-auto lg:flex lg:shadow-none`}
                >
                    <PropertiesPanel
                        style={selectedStyle}
                        backgroundColor={backgroundColor}
                        onBackgroundColorChange={updateBackgroundColor}
                        onTextChange={updateSelectedText}
                        onTextStyleChange={updateTextStyle}
                        onShapeStyleChange={updateShapeStyle}
                        onImageOpacityChange={updateImageOpacity}
                        onFitImageToTrim={() => fitImageToBounds('trim')}
                        onFitImageToSafeZone={() => fitImageToBounds('safe')}
                        onFillImageToBleed={() => fitImageToBounds('bleed')}
                        onRestoreOriginalImage={() => void restoreOriginalSelectedImage()}
                        onExtractLogoFromSelected={() => {
                            const active = fabricCanvasRef.current?.getActiveObject();
                            if (active && active.type === 'image') {
                                openLogoModal('extract', active as FabricImage);
                            }
                        }}
                        onCleanSelectedImageBackground={() => {
                            const active = fabricCanvasRef.current?.getActiveObject();
                            if (active && active.type === 'image') {
                                openLogoModal('cleanup', active as FabricImage);
                            }
                        }}
                        onReplaceSelectedImage={() => replaceImageInputRef.current?.click()}
                    />
                </div>
            </div>

            <TemplatePickerModal
                isOpen={templatePickerState.isOpen}
                initialTab={templatePickerState.tab}
                productSku={productSku}
                productName={productName}
                activeSide={activeSide}
                onClose={() =>
                    setTemplatePickerState((prev) => ({ ...prev, isOpen: false }))
                }
                onApplyTemplate={applyTemplate}
                onImportSampleDesign={handleImportSampleDesign}
            />

            <LogoExtractorModal
                isOpen={logoModalState.isOpen}
                mode={logoModalState.mode}
                sourceDataUrl={logoModalState.sourceDataUrl}
                naturalWidth={logoModalState.naturalWidth}
                naturalHeight={logoModalState.naturalHeight}
                onClose={() =>
                    setLogoModalState((prev) => ({ ...prev, isOpen: false }))
                }
                onApplyExtract={(res) => void handleApplyLogoExtract(res)}
                onApplyCleanup={(url) => void handleApplyLogoCleanup(url)}
            />

            <OcrReviewModal
                isOpen={isOcrModalOpen}
                progressState={ocrProgress}
                detectedLines={ocrLines}
                error={ocrError}
                usedInvertedPass={ocrUsedInverted}
                hasExistingOcrLayers={layers.some((l) => l.role === 'ocr-text')}
                scanMode={ocrScanMode}
                contrastMode={ocrContrastMode}
                onRescan={(nextScan, nextContrast) => {
                    const targetImg = ocrTargetImageIdRef.current
                        ? (findObjectById(
                              fabricCanvasRef.current!,
                              ocrTargetImageIdRef.current,
                          ) as FabricImage | undefined)
                        : resolveTargetImageForProcessing();
                    if (targetImg) {
                        void executeOcrScan(targetImg, nextScan, nextContrast);
                    }
                }}
                onCancelOcr={handleCancelOcr}
                onClose={() => setIsOcrModalOpen(false)}
                onApply={(opts) => void handleApplyOcrLines(opts)}
            />
        </div>
    );
}
