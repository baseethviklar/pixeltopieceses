export type EditorSide = 'front' | 'back';

export type EditorObjectRole =
    | 'imported-design'
    | 'ocr-text'
    | 'extracted-logo'
    | 'template-element'
    | 'user-element';

export type DesignFitMode = 'trim' | 'safe' | 'bleed';

export interface ProductDimensions {
    trimWidthMm: number;
    trimHeightMm: number;
    bleedMm: number;
    safetyMarginMm: number;
    dpi: number;
}

export interface CanvasSize {
    width: number;
    height: number;
}

export interface ExportDimensions {
    width: number;
    height: number;
}

export interface DisplayBounds {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface EditorDocument {
    productId: string;
    productSlug: string;
    dimensions: ProductDimensions;
    sides: {
        front: Record<string, unknown> | null;
        back: Record<string, unknown> | null;
    };
    activeSide: EditorSide;
}

export interface PrintGuideVisibility {
    bleed: boolean;
    trim: boolean;
    safeZone: boolean;
}

export interface EditorLayer {
    id: string;
    name: string;
    type: string;
    role?: EditorObjectRole;
    visible: boolean;
    locked: boolean;
}

export type AlignAction =
    | 'left'
    | 'center-h'
    | 'right'
    | 'top'
    | 'center-v'
    | 'bottom';

export type LayerOrderAction = 'front' | 'forward' | 'backward' | 'back';

export type ShapeKind = 'rect' | 'circle' | 'triangle' | 'line';

export interface SelectedObjectStyle {
    kind: 'none' | 'text' | 'shape' | 'image';
    shapeType?: string;
    text: string;
    fontFamily: string;
    fontSize: number;
    fontWeight: string;
    fontStyle: string;
    underline: boolean;
    textAlign: 'left' | 'center' | 'right';
    charSpacing: number;
    lineHeight: number;
    fill: string;
    stroke: string;
    strokeWidth: number;
    rx: number;
    opacity: number;
    effectiveDpi?: number | null;
    role?: EditorObjectRole;
    hasOriginalBackup?: boolean;
}

export interface PixelBbox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

export type BackgroundComplexity = 'simple' | 'moderate' | 'complex';

export interface OcrDetectedLine {
    id: string;
    text: string;
    confidence: number;
    bbox: PixelBbox;
    canvasLeft: number;
    canvasTop: number;
    canvasWidth: number;
    canvasHeight: number;
    fontSize: number;
    fontWeight: 'normal' | 'bold';
    textAlign: 'left' | 'center' | 'right';
    fill: string;
    backgroundColor: string;
    backgroundStdDev: number;
    backgroundComplexity: BackgroundComplexity;
    included: boolean;
    maskBackground: boolean;
}

export interface OcrProgressState {
    active: boolean;
    status: string;
    progress: number;
}

export interface TemplateDefinition {
    id: string;
    name: string;
    category: 'visiting-card' | 'letterhead' | 'flyer' | 'envelope';
    sku: string;
    description: string;
    accentColor: string;
    tags: string[];
    buildSides: (dimensions: ProductDimensions) => {
        front: Record<string, unknown>;
        back: Record<string, unknown> | null;
    };
}

export interface PreflightSummary {
    status: 'PASSED' | 'WARNING' | 'FAILED';
    dpi: number;
    isDpiValid: boolean;
    bleedCompliant: boolean;
    colorSpace: string;
    warnings: string[];
    errors: string[];
}

export interface EditorSavePayload {
    document: EditorDocument;
    frontFileId: string;
    frontPreviewUrl: string;
    frontFileSize: number;
    backFileId?: string | null;
    backPreviewUrl?: string | null;
    preflight?: PreflightSummary | null;
    exportDimensions: ExportDimensions;
}
