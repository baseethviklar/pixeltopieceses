import {
    getDisplayCanvasSize,
    getSafeDisplayBounds,
    getTrimDisplayBounds,
} from './dimensions';
import type { PrintGuideVisibility, ProductDimensions } from './types';

interface PrintGuidesOverlayProps {
    dimensions: ProductDimensions;
    visible: PrintGuideVisibility;
    zoom: number;
}

export default function PrintGuidesOverlay({
    dimensions,
    visible,
    zoom,
}: PrintGuidesOverlayProps) {
    const canvas = getDisplayCanvasSize(dimensions);
    const trim = getTrimDisplayBounds(dimensions);
    const safe = getSafeDisplayBounds(dimensions);

    return (
        <div
            className="pointer-events-none absolute left-0 top-0"
            style={{
                width: canvas.width,
                height: canvas.height,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
            }}
        >
            {/* Outer Bleed Edge (Red Dashed) */}
            {visible.bleed && (
                <div className="absolute inset-0 border-2 border-dashed border-red-500/90">
                    <span className="absolute left-1.5 top-1 rounded bg-red-600/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                        Bleed +{dimensions.bleedMm}mm
                    </span>
                </div>
            )}

            {/* Finished Trim Cut Boundary (Cyan Solid + Corner Crop Marks) */}
            {visible.trim && (
                <div
                    className="absolute border border-cyan-500"
                    style={{
                        left: trim.left,
                        top: trim.top,
                        width: trim.width,
                        height: trim.height,
                    }}
                >
                    <span className="absolute right-1.5 top-1 rounded bg-cyan-600/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                        Trim {dimensions.trimWidthMm}×{dimensions.trimHeightMm}mm
                    </span>

                    {/* Corner Crop Ticks */}
                    <span className="absolute -left-2 -top-0.5 h-0.5 w-2 bg-cyan-500" />
                    <span className="absolute -left-0.5 -top-2 h-2 w-0.5 bg-cyan-500" />
                    <span className="absolute -right-2 -top-0.5 h-0.5 w-2 bg-cyan-500" />
                    <span className="absolute -right-0.5 -top-2 h-2 w-0.5 bg-cyan-500" />
                    <span className="absolute -bottom-0.5 -left-2 h-0.5 w-2 bg-cyan-500" />
                    <span className="absolute -bottom-2 -left-0.5 h-2 w-0.5 bg-cyan-500" />
                    <span className="absolute -bottom-0.5 -right-2 h-0.5 w-2 bg-cyan-500" />
                    <span className="absolute -bottom-2 -right-0.5 h-2 w-0.5 bg-cyan-500" />
                </div>
            )}

            {/* Safe Margin Box (Green Dashed) */}
            {visible.safeZone && (
                <div
                    className="absolute border border-dashed border-emerald-500/95"
                    style={{
                        left: safe.left,
                        top: safe.top,
                        width: safe.width,
                        height: safe.height,
                    }}
                >
                    <span className="absolute bottom-1 left-1.5 rounded bg-emerald-600/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                        Safe Zone ({dimensions.safetyMarginMm}mm)
                    </span>
                </div>
            )}
        </div>
    );
}
