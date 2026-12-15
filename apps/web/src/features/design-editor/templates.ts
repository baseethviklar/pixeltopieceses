import {
    getDisplayCanvasSize,
    getSafeDisplayBounds,
    getTrimDisplayBounds,
} from './dimensions.ts';
import type { ProductDimensions, TemplateDefinition } from './types.ts';

function uid(prefix: string, index: number): string {
    return `${prefix}-${index}`;
}

function makeSvgDataUrl(svgBody: string, size = 120): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${svgBody}</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function fabricImageObj(params: {
    id: string;
    name: string;
    src: string;
    left: number;
    top: number;
    targetSize: number;
    sourceSize?: number;
}): Record<string, unknown> {
    const sourceSize = params.sourceSize || 120;
    const scale = params.targetSize / sourceSize;
    return {
        type: 'Image',
        version: '6.9.1',
        originX: 'left',
        originY: 'top',
        left: Math.round(params.left * 10) / 10,
        top: Math.round(params.top * 10) / 10,
        width: sourceSize,
        height: sourceSize,
        scaleX: Math.round(scale * 1000) / 1000,
        scaleY: Math.round(scale * 1000) / 1000,
        angle: 0,
        opacity: 1,
        visible: true,
        src: params.src,
        crossOrigin: null,
        editorId: params.id,
        editorName: params.name,
        editorRole: 'template-element',
    };
}

function fabricTextObj(params: {
    id: string;
    text: string;
    left: number;
    top: number;
    fontSize: number;
    fontFamily?: string;
    fontWeight?: string;
    fontStyle?: string;
    fill?: string;
    textAlign?: 'left' | 'center' | 'right';
    charSpacing?: number;
    lineHeight?: number;
}): Record<string, unknown> {
    return {
        type: 'IText',
        version: '6.9.1',
        originX: 'left',
        originY: 'top',
        left: Math.round(params.left * 10) / 10,
        top: Math.round(params.top * 10) / 10,
        fontSize: Math.max(8, Math.round(params.fontSize)),
        fontFamily: params.fontFamily || 'Inter',
        fontWeight: params.fontWeight || 'normal',
        fontStyle: params.fontStyle || 'normal',
        underline: false,
        textAlign: params.textAlign || 'left',
        charSpacing: params.charSpacing || 0,
        lineHeight: params.lineHeight || 1.18,
        fill: params.fill || '#111827',
        text: params.text,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        opacity: 1,
        visible: true,
        editorId: params.id,
        editorName: params.text.split('\n')[0].slice(0, 28),
        editorRole: 'template-element',
    };
}

function fabricRectObj(params: {
    id: string;
    name: string;
    left: number;
    top: number;
    width: number;
    height: number;
    fill: string;
    stroke?: string;
    strokeWidth?: number;
    rx?: number;
    opacity?: number;
}): Record<string, unknown> {
    return {
        type: 'Rect',
        version: '6.9.1',
        originX: 'left',
        originY: 'top',
        left: Math.round(params.left * 10) / 10,
        top: Math.round(params.top * 10) / 10,
        width: Math.max(2, Math.round(params.width * 10) / 10),
        height: Math.max(2, Math.round(params.height * 10) / 10),
        fill: params.fill,
        stroke: params.stroke || '#173424',
        strokeWidth: params.strokeWidth || 0,
        rx: params.rx || 0,
        ry: params.rx || 0,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        opacity: params.opacity ?? 1,
        visible: true,
        editorId: params.id,
        editorName: params.name,
        editorRole: 'template-element',
    };
}

function fabricCircleObj(params: {
    id: string;
    name: string;
    left: number;
    top: number;
    radius: number;
    fill: string;
    stroke?: string;
    strokeWidth?: number;
    opacity?: number;
}): Record<string, unknown> {
    return {
        type: 'Circle',
        version: '6.9.1',
        originX: 'left',
        originY: 'top',
        left: Math.round(params.left * 10) / 10,
        top: Math.round(params.top * 10) / 10,
        radius: Math.max(4, Math.round(params.radius * 10) / 10),
        fill: params.fill,
        stroke: params.stroke || '#173424',
        strokeWidth: params.strokeWidth || 0,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        opacity: params.opacity ?? 1,
        visible: true,
        editorId: params.id,
        editorName: params.name,
        editorRole: 'template-element',
    };
}

function fabricLineObj(params: {
    id: string;
    name: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    stroke: string;
    strokeWidth: number;
}): Record<string, unknown> {
    return {
        type: 'Line',
        version: '6.9.1',
        originX: 'left',
        originY: 'top',
        left: Math.min(params.x1, params.x2),
        top: Math.min(params.y1, params.y2),
        x1: params.x1 - (params.x1 + params.x2) / 2,
        y1: params.y1 - (params.y1 + params.y2) / 2,
        x2: params.x2 - (params.x1 + params.x2) / 2,
        y2: params.y2 - (params.y1 + params.y2) / 2,
        stroke: params.stroke,
        strokeWidth: params.strokeWidth,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        opacity: 1,
        visible: true,
        editorId: params.id,
        editorName: params.name,
        editorRole: 'template-element',
    };
}

const EMERALD_CREST_SVG = makeSvgDataUrl(
    '<rect x="8" y="8" width="104" height="104" rx="22" fill="#173424"/><path d="M34 78 L60 28 L86 78 Z" fill="none" stroke="#34d399" stroke-width="8" stroke-linejoin="round"/><circle cx="60" cy="64" r="10" fill="#10b981"/>',
);

const EMERALD_CREST_LIGHT_SVG = makeSvgDataUrl(
    '<rect x="8" y="8" width="104" height="104" rx="22" fill="#ffffff" fill-opacity="0.12" stroke="#34d399" stroke-width="5"/><path d="M34 78 L60 28 L86 78 Z" fill="none" stroke="#6ee7b7" stroke-width="8" stroke-linejoin="round"/><circle cx="60" cy="64" r="10" fill="#ffffff"/>',
);

const GEOMETRIC_SLATE_SVG = makeSvgDataUrl(
    '<polygon points="60,8 112,60 60,112 8,60" fill="#f59e0b"/><polygon points="60,26 94,60 60,94 26,60" fill="#0f172a"/><circle cx="60" cy="60" r="11" fill="#fbbf24"/>',
);

const MONOGRAM_EDITORIAL_SVG = makeSvgDataUrl(
    '<circle cx="60" cy="60" r="52" fill="none" stroke="#1f2937" stroke-width="5"/><circle cx="60" cy="60" r="42" fill="none" stroke="#9ca3af" stroke-width="1.5"/><text x="60" y="73" text-anchor="middle" font-family="Georgia, serif" font-size="44" font-weight="bold" fill="#1f2937">A</text>',
);

const GOLD_HEX_LOGO_SVG = makeSvgDataUrl(
    '<polygon points="60,10 104,35 104,85 60,110 16,85 16,35" fill="none" stroke="#f59e0b" stroke-width="6"/><polygon points="60,28 88,44 88,76 60,92 32,76 32,44" fill="#f59e0b" fill-opacity="0.2" stroke="#fbbf24" stroke-width="3"/><circle cx="60" cy="60" r="9" fill="#fbbf24"/>',
);

export const EDITOR_TEMPLATES: TemplateDefinition[] = [
    {
        id: 'tpl-card-executive-emerald',
        name: 'Executive Emerald',
        category: 'visiting-card',
        sku: 'VISITING_CARD',
        description:
            'Balanced corporate visiting card with left emerald accent strip, crest logo, and front/back layouts.',
        accentColor: '#173424',
        tags: ['Corporate', 'Front + Back', 'Logo'],
        buildSides: (dimensions: ProductDimensions) => {
            const canvas = getDisplayCanvasSize(dimensions);
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);

            const accentW = Math.round(trim.left + 12);
            const contentLeft = safe.left + 14;
            const logoSize = Math.min(54, Math.round(safe.height * 0.22));

            return {
                front: {
                    version: '6.9.1',
                    background: '#ffffff',
                    objects: [
                        fabricRectObj({
                            id: uid('ee-bar', 1),
                            name: 'Emerald Accent Strip',
                            left: 0,
                            top: 0,
                            width: accentW,
                            height: canvas.height,
                            fill: '#173424',
                        }),
                        fabricImageObj({
                            id: uid('ee-logo', 2),
                            name: 'Brand Crest Logo',
                            src: EMERALD_CREST_SVG,
                            left: contentLeft,
                            top: safe.top + 8,
                            targetSize: logoSize,
                        }),
                        fabricTextObj({
                            id: uid('ee-co', 3),
                            text: 'MERIDIAN INFRASTRUCTURE',
                            left: contentLeft + logoSize + 12,
                            top: safe.top + 16,
                            fontSize: 13,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#173424',
                            charSpacing: 60,
                        }),
                        fabricTextObj({
                            id: uid('ee-sub', 4),
                            text: 'Precision Civil & Urban Engineering',
                            left: contentLeft + logoSize + 12,
                            top: safe.top + 34,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fill: '#6b7280',
                        }),
                        fabricTextObj({
                            id: uid('ee-name', 5),
                            text: 'Aarav Deshmukh',
                            left: contentLeft,
                            top: safe.top + Math.round(safe.height * 0.42),
                            fontSize: 22,
                            fontFamily: 'Inter',
                            fontWeight: 'bold',
                            fill: '#111827',
                        }),
                        fabricTextObj({
                            id: uid('ee-role', 6),
                            text: 'Senior Principal Architect',
                            left: contentLeft,
                            top: safe.top + Math.round(safe.height * 0.42) + 27,
                            fontSize: 12,
                            fontFamily: 'Inter',
                            fontWeight: 'bold',
                            fill: '#059669',
                        }),
                        fabricLineObj({
                            id: uid('ee-div', 7),
                            name: 'Divider Line',
                            x1: contentLeft,
                            y1: safe.top + safe.height - 54,
                            x2: safe.left + safe.width - 8,
                            y2: safe.top + safe.height - 54,
                            stroke: '#d1fae5',
                            strokeWidth: 2,
                        }),
                        fabricTextObj({
                            id: uid('ee-contact', 8),
                            text: '+91 98450 11223  •  aarav@meridianinfra.in',
                            left: contentLeft,
                            top: safe.top + safe.height - 44,
                            fontSize: 10,
                            fontFamily: 'Space Mono',
                            fill: '#374151',
                        }),
                        fabricTextObj({
                            id: uid('ee-web', 9),
                            text: 'www.meridianinfra.in  |  Bengaluru, India',
                            left: contentLeft,
                            top: safe.top + safe.height - 26,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fill: '#6b7280',
                        }),
                    ],
                },
                back: {
                    version: '6.9.1',
                    background: '#173424',
                    objects: [
                        fabricRectObj({
                            id: uid('ee-b-frame', 10),
                            name: 'Inner Gold Trim Frame',
                            left: safe.left + 8,
                            top: safe.top + 8,
                            width: safe.width - 16,
                            height: safe.height - 16,
                            fill: 'transparent',
                            stroke: '#34d399',
                            strokeWidth: 1.5,
                            rx: 6,
                            opacity: 0.45,
                        }),
                        fabricImageObj({
                            id: uid('ee-b-logo', 11),
                            name: 'Back Crest Logo',
                            src: EMERALD_CREST_LIGHT_SVG,
                            left: trim.left + trim.width / 2 - 32,
                            top: trim.top + trim.height / 2 - 52,
                            targetSize: 64,
                        }),
                        fabricTextObj({
                            id: uid('ee-b-co', 12),
                            text: 'MERIDIAN INFRASTRUCTURE',
                            left: safe.left + 20,
                            top: trim.top + trim.height / 2 + 22,
                            fontSize: 15,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#ffffff',
                            charSpacing: 110,
                        }),
                        fabricTextObj({
                            id: uid('ee-b-url', 13),
                            text: 'www.meridianinfra.in',
                            left: safe.left + 20,
                            top: trim.top + trim.height / 2 + 44,
                            fontSize: 11,
                            fontFamily: 'Space Mono',
                            fill: '#6ee7b7',
                        }),
                    ],
                },
            };
        },
    },
    {
        id: 'tpl-card-modern-geometric',
        name: 'Modern Slate Geometric',
        category: 'visiting-card',
        sku: 'VISITING_CARD',
        description:
            'Bold dark slate & amber geometric card with diamond brand mark and crisp hierarchy.',
        accentColor: '#0f172a',
        tags: ['Modern', 'Creative', 'Front + Back'],
        buildSides: (dimensions: ProductDimensions) => {
            const canvas = getDisplayCanvasSize(dimensions);
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);
            const topBandH = Math.round(trim.top + trim.height * 0.36);

            return {
                front: {
                    version: '6.9.1',
                    background: '#f8fafc',
                    objects: [
                        fabricRectObj({
                            id: uid('mg-top', 1),
                            name: 'Slate Header Band',
                            left: 0,
                            top: 0,
                            width: canvas.width,
                            height: topBandH,
                            fill: '#0f172a',
                        }),
                        fabricRectObj({
                            id: uid('mg-stripe', 2),
                            name: 'Amber Divider Accent',
                            left: 0,
                            top: topBandH,
                            width: canvas.width,
                            height: 6,
                            fill: '#f59e0b',
                        }),
                        fabricCircleObj({
                            id: uid('mg-circle', 3),
                            name: 'Decorative Corner Disc',
                            left: canvas.width - 76,
                            top: -22,
                            radius: 46,
                            fill: '#1e293b',
                            opacity: 0.9,
                        }),
                        fabricImageObj({
                            id: uid('mg-logo', 4),
                            name: 'Diamond Studio Logo',
                            src: GEOMETRIC_SLATE_SVG,
                            left: safe.left + 4,
                            top: safe.top + 8,
                            targetSize: 48,
                        }),
                        fabricTextObj({
                            id: uid('mg-brand', 5),
                            text: 'KITEWORKS STUDIO',
                            left: safe.left + 64,
                            top: safe.top + 18,
                            fontSize: 15,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#ffffff',
                            charSpacing: 70,
                        }),
                        fabricTextObj({
                            id: uid('mg-tag', 6),
                            text: 'Digital Products & Brand Systems',
                            left: safe.left + 64,
                            top: safe.top + 38,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fill: '#fbbf24',
                        }),
                        fabricTextObj({
                            id: uid('mg-name', 7),
                            text: 'Neha Kulkarni',
                            left: safe.left + 4,
                            top: topBandH + 22,
                            fontSize: 22,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#0f172a',
                        }),
                        fabricTextObj({
                            id: uid('mg-title', 8),
                            text: 'Creative Director',
                            left: safe.left + 4,
                            top: topBandH + 50,
                            fontSize: 12,
                            fontFamily: 'Inter',
                            fontWeight: 'bold',
                            fill: '#d97706',
                        }),
                        fabricTextObj({
                            id: uid('mg-phone', 9),
                            text: '+91 99001 44556',
                            left: safe.left + 4,
                            top: safe.top + safe.height - 42,
                            fontSize: 11,
                            fontFamily: 'Space Mono',
                            fill: '#334155',
                        }),
                        fabricTextObj({
                            id: uid('mg-email', 10),
                            text: 'neha@kiteworks.studio  •  kiteworks.studio',
                            left: safe.left + 4,
                            top: safe.top + safe.height - 22,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fill: '#475569',
                        }),
                    ],
                },
                back: {
                    version: '6.9.1',
                    background: '#0f172a',
                    objects: [
                        fabricImageObj({
                            id: uid('mg-b-logo', 11),
                            name: 'Back Diamond Logo',
                            src: GEOMETRIC_SLATE_SVG,
                            left: trim.left + trim.width / 2 - 36,
                            top: trim.top + trim.height / 2 - 50,
                            targetSize: 72,
                        }),
                        fabricTextObj({
                            id: uid('mg-b-text', 12),
                            text: 'KITEWORKS STUDIO',
                            left: safe.left + 32,
                            top: trim.top + trim.height / 2 + 30,
                            fontSize: 16,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#f8fafc',
                            charSpacing: 120,
                        }),
                    ],
                },
            };
        },
    },
    {
        id: 'tpl-card-editorial-minimal',
        name: 'Clean Editorial Minimalist',
        category: 'visiting-card',
        sku: 'VISITING_CARD',
        description:
            'Warm ivory editorial visiting card pairing Playfair Display serif typography with hairline rules.',
        accentColor: '#1f2937',
        tags: ['Minimalist', 'Serif', 'Front + Back'],
        buildSides: (dimensions: ProductDimensions) => {
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);

            return {
                front: {
                    version: '6.9.1',
                    background: '#faf8f5',
                    objects: [
                        fabricImageObj({
                            id: uid('em-logo', 1),
                            name: 'Monogram Crest Logo',
                            src: MONOGRAM_EDITORIAL_SVG,
                            left: safe.left + safe.width - 54,
                            top: safe.top + 6,
                            targetSize: 48,
                        }),
                        fabricTextObj({
                            id: uid('em-name', 2),
                            text: 'Ananya Sharma',
                            left: safe.left + 6,
                            top: safe.top + 14,
                            fontSize: 24,
                            fontFamily: 'Playfair Display',
                            fontWeight: 'bold',
                            fill: '#111827',
                        }),
                        fabricTextObj({
                            id: uid('em-role', 3),
                            text: 'FOUNDER & EDITORIAL LEAD',
                            left: safe.left + 6,
                            top: safe.top + 48,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fontWeight: 'bold',
                            fill: '#6b7280',
                            charSpacing: 90,
                        }),
                        fabricLineObj({
                            id: uid('em-rule', 4),
                            name: 'Hairline Rule',
                            x1: safe.left + 6,
                            y1: safe.top + Math.round(safe.height * 0.56),
                            x2: safe.left + safe.width - 6,
                            y2: safe.top + Math.round(safe.height * 0.56),
                            stroke: '#d1d5db',
                            strokeWidth: 1.5,
                        }),
                        fabricTextObj({
                            id: uid('em-studio', 5),
                            text: 'ATELIER VERA PRESS',
                            left: safe.left + 6,
                            top: safe.top + safe.height - 62,
                            fontSize: 11,
                            fontFamily: 'Lora',
                            fontWeight: 'bold',
                            fill: '#1f2937',
                        }),
                        fabricTextObj({
                            id: uid('em-contact', 6),
                            text: '+91 98111 77889   |   ananya@ateliervera.in',
                            left: safe.left + 6,
                            top: safe.top + safe.height - 40,
                            fontSize: 10,
                            fontFamily: 'Space Mono',
                            fill: '#374151',
                        }),
                        fabricTextObj({
                            id: uid('em-addr', 7),
                            text: '14 Indiranagar 100ft Rd, Bengaluru 560038',
                            left: safe.left + 6,
                            top: safe.top + safe.height - 20,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fill: '#6b7280',
                        }),
                    ],
                },
                back: {
                    version: '6.9.1',
                    background: '#1f2937',
                    objects: [
                        fabricImageObj({
                            id: uid('em-b-logo', 8),
                            name: 'Back Monogram',
                            src: EMERALD_CREST_LIGHT_SVG,
                            left: trim.left + trim.width / 2 - 28,
                            top: trim.top + trim.height / 2 - 44,
                            targetSize: 56,
                        }),
                        fabricTextObj({
                            id: uid('em-b-title', 9),
                            text: 'ATELIER VERA PRESS',
                            left: safe.left + 32,
                            top: trim.top + trim.height / 2 + 22,
                            fontSize: 14,
                            fontFamily: 'Playfair Display',
                            fontWeight: 'bold',
                            fill: '#faf8f5',
                            charSpacing: 110,
                        }),
                    ],
                },
            };
        },
    },
    {
        id: 'tpl-card-midnight-gold',
        name: 'Midnight Gold Luxury',
        category: 'visiting-card',
        sku: 'VISITING_CARD',
        description:
            'Dark-mode luxury visiting card with amber gold hairline frame, hex emblem, and crisp contrast.',
        accentColor: '#d97706',
        tags: ['Dark Mode', 'Luxury', 'Front + Back'],
        buildSides: (dimensions: ProductDimensions) => {
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);

            return {
                front: {
                    version: '6.9.1',
                    background: '#111827',
                    objects: [
                        fabricRectObj({
                            id: uid('mgold-border', 1),
                            name: 'Gold Border Frame',
                            left: safe.left + 2,
                            top: safe.top + 2,
                            width: safe.width - 4,
                            height: safe.height - 4,
                            fill: 'transparent',
                            stroke: '#f59e0b',
                            strokeWidth: 1.5,
                            rx: 4,
                            opacity: 0.7,
                        }),
                        fabricImageObj({
                            id: uid('mgold-logo', 2),
                            name: 'Gold Hex Logo',
                            src: GOLD_HEX_LOGO_SVG,
                            left: safe.left + 16,
                            top: safe.top + 16,
                            targetSize: 50,
                        }),
                        fabricTextObj({
                            id: uid('mgold-co', 3),
                            text: 'AURORA CAPITAL',
                            left: safe.left + 76,
                            top: safe.top + 28,
                            fontSize: 15,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#fbbf24',
                            charSpacing: 90,
                        }),
                        fabricTextObj({
                            id: uid('mgold-name', 4),
                            text: 'Rohan Malhotra',
                            left: safe.left + 16,
                            top: safe.top + Math.round(safe.height * 0.45),
                            fontSize: 22,
                            fontFamily: 'Playfair Display',
                            fontWeight: 'bold',
                            fill: '#ffffff',
                        }),
                        fabricTextObj({
                            id: uid('mgold-role', 5),
                            text: 'Managing Partner  •  Private Advisory',
                            left: safe.left + 16,
                            top: safe.top + Math.round(safe.height * 0.45) + 30,
                            fontSize: 11,
                            fontFamily: 'Inter',
                            fill: '#fcd34d',
                        }),
                        fabricTextObj({
                            id: uid('mgold-contact', 6),
                            text: '+91 98200 55441  |  rohan@auroracapital.in',
                            left: safe.left + 16,
                            top: safe.top + safe.height - 32,
                            fontSize: 10,
                            fontFamily: 'Space Mono',
                            fill: '#d1d5db',
                        }),
                    ],
                },
                back: {
                    version: '6.9.1',
                    background: '#111827',
                    objects: [
                        fabricImageObj({
                            id: uid('mgold-b-logo', 7),
                            name: 'Back Gold Emblem',
                            src: GOLD_HEX_LOGO_SVG,
                            left: trim.left + trim.width / 2 - 34,
                            top: trim.top + trim.height / 2 - 48,
                            targetSize: 68,
                        }),
                        fabricTextObj({
                            id: uid('mgold-b-web', 8),
                            text: 'WWW.AURORACAPITAL.IN',
                            left: safe.left + 32,
                            top: trim.top + trim.height / 2 + 28,
                            fontSize: 12,
                            fontFamily: 'Space Mono',
                            fontWeight: 'bold',
                            fill: '#fbbf24',
                            charSpacing: 120,
                        }),
                    ],
                },
            };
        },
    },
    {
        id: 'tpl-letterhead-corporate',
        name: 'Executive Corporate Letterhead (A4)',
        category: 'letterhead',
        sku: 'LETTERHEAD_A4',
        description:
            'ISO A4 corporate stationery layout with header crest, contact block, and footer rule.',
        accentColor: '#173424',
        tags: ['A4 Letterhead', 'Stationery'],
        buildSides: (dimensions: ProductDimensions) => {
            const canvas = getDisplayCanvasSize(dimensions);
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);

            return {
                front: {
                    version: '6.9.1',
                    background: '#ffffff',
                    objects: [
                        fabricRectObj({
                            id: uid('lh-top', 1),
                            name: 'Top Brand Bar',
                            left: 0,
                            top: 0,
                            width: canvas.width,
                            height: trim.top + 8,
                            fill: '#173424',
                        }),
                        fabricImageObj({
                            id: uid('lh-logo', 2),
                            name: 'Corporate Logo',
                            src: EMERALD_CREST_SVG,
                            left: safe.left + 4,
                            top: safe.top + 14,
                            targetSize: 38,
                        }),
                        fabricTextObj({
                            id: uid('lh-co', 3),
                            text: 'NORTHSTAR SYSTEMS PVT. LTD.',
                            left: safe.left + 50,
                            top: safe.top + 18,
                            fontSize: 13,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#173424',
                            charSpacing: 50,
                        }),
                        fabricTextObj({
                            id: uid('lh-tag', 4),
                            text: 'Enterprise Cloud & Industrial Automation',
                            left: safe.left + 50,
                            top: safe.top + 35,
                            fontSize: 9,
                            fontFamily: 'Inter',
                            fill: '#6b7280',
                        }),
                        fabricLineObj({
                            id: uid('lh-rule-top', 5),
                            name: 'Header Rule',
                            x1: safe.left + 4,
                            y1: safe.top + 60,
                            x2: safe.left + safe.width - 4,
                            y2: safe.top + 60,
                            stroke: '#059669',
                            strokeWidth: 1.5,
                        }),
                        fabricTextObj({
                            id: uid('lh-body-date', 6),
                            text: 'Date: 12 December 2026\nRef: NS/BLR/2026-108',
                            left: safe.left + 4,
                            top: safe.top + 74,
                            fontSize: 9,
                            fontFamily: 'Inter',
                            fill: '#374151',
                        }),
                        fabricLineObj({
                            id: uid('lh-rule-bot', 7),
                            name: 'Footer Rule',
                            x1: safe.left + 4,
                            y1: safe.top + safe.height - 32,
                            x2: safe.left + safe.width - 4,
                            y2: safe.top + safe.height - 32,
                            stroke: '#d1d5db',
                            strokeWidth: 1,
                        }),
                        fabricTextObj({
                            id: uid('lh-footer', 8),
                            text: 'Reg. Office: 44 Residency Rd, Bengaluru 560025  •  +91 80 4112 8890  •  hello@northstarsystems.in',
                            left: safe.left + 4,
                            top: safe.top + safe.height - 22,
                            fontSize: 8,
                            fontFamily: 'Inter',
                            fill: '#4b5563',
                        }),
                        fabricRectObj({
                            id: uid('lh-bot', 9),
                            name: 'Bottom Accent Bar',
                            left: 0,
                            top: canvas.height - (trim.top + 6),
                            width: canvas.width,
                            height: trim.top + 6,
                            fill: '#173424',
                        }),
                    ],
                },
                back: null,
            };
        },
    },
    {
        id: 'tpl-flyer-promo',
        name: 'Product Launch Promo Flyer (A5)',
        category: 'flyer',
        sku: 'FLYER_A5',
        description:
            'High-impact A5 promotional flyer with hero block, offer badge, highlight bullets, and CTA bar.',
        accentColor: '#1e3a8a',
        tags: ['A5 Flyer', 'Marketing'],
        buildSides: (dimensions: ProductDimensions) => {
            const canvas = getDisplayCanvasSize(dimensions);
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);
            const heroH = Math.round(trim.top + trim.height * 0.42);

            return {
                front: {
                    version: '6.9.1',
                    background: '#ffffff',
                    objects: [
                        fabricRectObj({
                            id: uid('fl-hero', 1),
                            name: 'Hero Banner',
                            left: 0,
                            top: 0,
                            width: canvas.width,
                            height: heroH,
                            fill: '#1e3a8a',
                        }),
                        fabricImageObj({
                            id: uid('fl-logo', 2),
                            name: 'Brand Logo',
                            src: GEOMETRIC_SLATE_SVG,
                            left: safe.left + 6,
                            top: safe.top + 8,
                            targetSize: 34,
                        }),
                        fabricTextObj({
                            id: uid('fl-brand', 3),
                            text: 'PRISMCRAFT STUDIO',
                            left: safe.left + 48,
                            top: safe.top + 16,
                            fontSize: 11,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#93c5fd',
                            charSpacing: 60,
                        }),
                        fabricTextObj({
                            id: uid('fl-head', 4),
                            text: 'AUTUMN\nCOLLECTION\n2026',
                            left: safe.left + 6,
                            top: safe.top + 54,
                            fontSize: 22,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#ffffff',
                            lineHeight: 1.08,
                        }),
                        fabricCircleObj({
                            id: uid('fl-badge', 5),
                            name: 'Offer Callout Disc',
                            left: safe.left + safe.width - 70,
                            top: heroH - 36,
                            radius: 32,
                            fill: '#f59e0b',
                            stroke: '#ffffff',
                            strokeWidth: 2,
                        }),
                        fabricTextObj({
                            id: uid('fl-offer', 6),
                            text: '25%\nOFF',
                            left: safe.left + safe.width - 54,
                            top: heroH - 22,
                            fontSize: 12,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#111827',
                            textAlign: 'center',
                            lineHeight: 1.05,
                        }),
                        fabricTextObj({
                            id: uid('fl-sub', 7),
                            text: 'Wholesale Custom Packaging & Brand Kits',
                            left: safe.left + 6,
                            top: heroH + 22,
                            fontSize: 13,
                            fontFamily: 'Inter',
                            fontWeight: 'bold',
                            fill: '#1e3a8a',
                        }),
                        fabricTextObj({
                            id: uid('fl-bullets', 8),
                            text: '• 350 GSM FSC-certified paper stocks\n• 48-hour express press turnaround\n• Complimentary prepress bleed check',
                            left: safe.left + 6,
                            top: heroH + 48,
                            fontSize: 10,
                            fontFamily: 'Inter',
                            fill: '#374151',
                            lineHeight: 1.45,
                        }),
                        fabricRectObj({
                            id: uid('fl-cta-bg', 9),
                            name: 'CTA Footer Bar',
                            left: safe.left + 6,
                            top: safe.top + safe.height - 42,
                            width: safe.width - 12,
                            height: 36,
                            fill: '#0f172a',
                            rx: 8,
                        }),
                        fabricTextObj({
                            id: uid('fl-cta', 10),
                            text: 'ORDER NOW AT WWW.PRISMCRAFT.IN  •  +91 98800 33112',
                            left: safe.left + 16,
                            top: safe.top + safe.height - 29,
                            fontSize: 9,
                            fontFamily: 'Space Mono',
                            fontWeight: 'bold',
                            fill: '#fbbf24',
                        }),
                    ],
                },
                back: null,
            };
        },
    },
    {
        id: 'tpl-envelope-dl',
        name: 'Executive DL Envelope',
        category: 'envelope',
        sku: 'ENVELOPE_DL',
        description:
            'DL business envelope layout with corner logo, return address, and bottom brand stripe.',
        accentColor: '#173424',
        tags: ['DL Envelope', 'Direct Mail'],
        buildSides: (dimensions: ProductDimensions) => {
            const canvas = getDisplayCanvasSize(dimensions);
            const trim = getTrimDisplayBounds(dimensions);
            const safe = getSafeDisplayBounds(dimensions);

            return {
                front: {
                    version: '6.9.1',
                    background: '#ffffff',
                    objects: [
                        fabricImageObj({
                            id: uid('env-logo', 1),
                            name: 'Corner Return Logo',
                            src: EMERALD_CREST_SVG,
                            left: safe.left + 8,
                            top: safe.top + 8,
                            targetSize: 38,
                        }),
                        fabricTextObj({
                            id: uid('env-co', 2),
                            text: 'VERDANT LABS INDIA',
                            left: safe.left + 54,
                            top: safe.top + 10,
                            fontSize: 12,
                            fontFamily: 'Montserrat',
                            fontWeight: 'bold',
                            fill: '#173424',
                            charSpacing: 60,
                        }),
                        fabricTextObj({
                            id: uid('env-ret', 3),
                            text: 'Plot 19, Koramangala 4th Block, Bengaluru 560034\nhello@verdantlabs.in  •  www.verdantlabs.in',
                            left: safe.left + 54,
                            top: safe.top + 28,
                            fontSize: 9,
                            fontFamily: 'Inter',
                            fill: '#4b5563',
                            lineHeight: 1.35,
                        }),
                        fabricRectObj({
                            id: uid('env-bar', 4),
                            name: 'Bottom Envelope Stripe',
                            left: 0,
                            top: canvas.height - (trim.top + 10),
                            width: canvas.width,
                            height: trim.top + 10,
                            fill: '#173424',
                        }),
                        fabricTextObj({
                            id: uid('env-note', 5),
                            text: 'CONFIDENTIAL COMMERCIAL CORRESPONDENCE',
                            left: safe.left + 8,
                            top: safe.top + safe.height - 22,
                            fontSize: 8,
                            fontFamily: 'Space Mono',
                            fill: '#6b7280',
                            charSpacing: 70,
                        }),
                    ],
                },
                back: null,
            };
        },
    },
];
