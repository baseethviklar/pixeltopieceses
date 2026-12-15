import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addPngDpiMetadata } from '../apps/web/src/features/design-editor/pngMetadata.ts';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT_DIR = path.resolve(
    import.meta.dirname,
    '../apps/web/public/sample-designs',
);

const RENDER_SCRIPT = `(() => {
    function makeCanvas(w, h) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return { c, ctx: c.getContext('2d') };
    }

    function drawLogoEmblem(ctx, x, y, size, bg, accent, fg) {
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(0, 0, size, size, size * 0.2);
        ctx.fill();

        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(3, size * 0.08);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(size * 0.24, size * 0.72);
        ctx.lineTo(size * 0.5, size * 0.22);
        ctx.lineTo(size * 0.76, size * 0.72);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(size * 0.5, size * 0.56, size * 0.09, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawDiamondLogo(ctx, x, y, size, outer, inner, dot) {
        ctx.save();
        ctx.translate(x, y);
        const half = size / 2;
        ctx.fillStyle = outer;
        ctx.beginPath();
        ctx.moveTo(half, 0);
        ctx.lineTo(size, half);
        ctx.lineTo(half, size);
        ctx.lineTo(0, half);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = inner;
        ctx.beginPath();
        ctx.moveTo(half, size * 0.2);
        ctx.lineTo(size * 0.8, half);
        ctx.lineTo(half, size * 0.8);
        ctx.lineTo(size * 0.2, half);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = dot;
        ctx.beginPath();
        ctx.arc(half, half, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    const outputs = {};

    // 1. Minimalist Solid Card (1075x720)
    {
        const { c, ctx } = makeCanvas(1075, 720);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 1075, 720);

        ctx.fillStyle = '#173424';
        ctx.fillRect(92, 92, 160, 8);

        ctx.fillStyle = '#111827';
        ctx.font = 'bold 54px Helvetica, Arial, sans-serif';
        ctx.fillText('Ananya Deshmukh', 92, 196);

        ctx.fillStyle = '#059669';
        ctx.font = 'bold 28px Helvetica, Arial, sans-serif';
        ctx.fillText('Principal Product Designer', 92, 248);

        ctx.fillStyle = '#4b5563';
        ctx.font = '600 26px Helvetica, Arial, sans-serif';
        ctx.fillText('KITEWORKS STUDIO', 92, 326);

        ctx.strokeStyle = '#e5e7eb';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(92, 415);
        ctx.lineTo(983, 415);
        ctx.stroke();

        ctx.fillStyle = '#1f2937';
        ctx.font = '26px Helvetica, Arial, sans-serif';
        ctx.fillText('+91 98450 22119', 92, 485);
        ctx.fillText('ananya@kiteworks.example', 92, 535);
        ctx.fillText('www.kiteworks.example', 92, 585);
        outputs['visiting-card-minimalist-solid.png'] = c.toDataURL('image/png');
    }

    // 2. Corporate Multi-Style Card (1075x720)
    {
        const { c, ctx } = makeCanvas(1075, 720);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, 1075, 720);

        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(0, 0, 74, 720);

        ctx.fillStyle = '#1e3a8a';
        ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
        ctx.fillText('MERIDIAN FREIGHT SYSTEMS', 132, 130);

        ctx.fillStyle = '#64748b';
        ctx.font = 'italic 24px Georgia, serif';
        ctx.fillText('Precision Global Logistics & Cold-Chain Operations', 132, 174);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 52px Helvetica, Arial, sans-serif';
        ctx.fillText('Vikramaditya Rao', 132, 315);

        ctx.fillStyle = '#2563eb';
        ctx.font = 'bold 28px Helvetica, Arial, sans-serif';
        ctx.fillText('VP of Supply Chain', 132, 365);

        ctx.fillStyle = '#334155';
        ctx.font = '25px "Courier New", monospace';
        ctx.fillText('Phone: +91 80 4412 9900', 132, 470);
        ctx.fillText('Email: vikram@meridianfreight.example', 132, 518);
        ctx.fillText('Web:   www.meridianfreight.example', 132, 566);
        outputs['visiting-card-corporate-multistyle.png'] = c.toDataURL('image/png');
    }

    // 3. Modern Card with Logo & Graphics (1075x720)
    {
        const { c, ctx } = makeCanvas(1075, 720);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 1075, 720);

        // Decorative bottom-right accent bars
        ctx.fillStyle = '#173424';
        ctx.fillRect(0, 668, 1075, 52);
        ctx.fillStyle = '#10b981';
        ctx.fillRect(720, 0, 355, 22);

        // Distinct geometric logo on clean white background
        drawLogoEmblem(ctx, 96, 86, 136, '#173424', '#34d399', '#ffffff');

        ctx.fillStyle = '#173424';
        ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
        ctx.fillText('VERDANT LABS', 268, 146);

        ctx.fillStyle = '#059669';
        ctx.font = '24px Helvetica, Arial, sans-serif';
        ctx.fillText('Sustainable Packaging Engineering', 268, 190);

        ctx.fillStyle = '#111827';
        ctx.font = 'bold 52px Helvetica, Arial, sans-serif';
        ctx.fillText('Neha Kulkarni', 96, 340);

        ctx.fillStyle = '#4b5563';
        ctx.font = '600 28px Helvetica, Arial, sans-serif';
        ctx.fillText('Creative Director', 96, 390);

        ctx.fillStyle = '#1f2937';
        ctx.font = '25px Helvetica, Arial, sans-serif';
        ctx.fillText('+91 99001 44556', 96, 488);
        ctx.fillText('neha@verdantlabs.example', 96, 536);
        ctx.fillText('www.verdantlabs.example', 96, 584);
        outputs['visiting-card-modern-logo-graphics.png'] = c.toDataURL('image/png');
    }

    // 4. Dark Background Card (1075x720)
    {
        const { c, ctx } = makeCanvas(1075, 720);
        ctx.fillStyle = '#0f2318';
        ctx.fillRect(0, 0, 1075, 720);

        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 4;
        ctx.strokeRect(48, 48, 979, 624);

        drawDiamondLogo(ctx, 92, 92, 120, '#f59e0b', '#0f2318', '#fbbf24');

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 32px Helvetica, Arial, sans-serif';
        ctx.fillText('NORTHSTAR ATELIER', 240, 152);

        ctx.fillStyle = '#a7f3d0';
        ctx.font = '22px Helvetica, Arial, sans-serif';
        ctx.fillText('Architecture & Spatial Design', 240, 190);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 52px Helvetica, Arial, sans-serif';
        ctx.fillText('Rohan Sen', 92, 355);

        ctx.fillStyle = '#fcd34d';
        ctx.font = '600 28px Helvetica, Arial, sans-serif';
        ctx.fillText('Lead Structural Architect', 92, 405);

        ctx.fillStyle = '#e5e7eb';
        ctx.font = '25px Helvetica, Arial, sans-serif';
        ctx.fillText('+91 98200 77654  |  rohan@northstar.example', 92, 520);
        ctx.fillText('www.northstar.example  |  Bengaluru 560001', 92, 572);
        outputs['visiting-card-dark-background.png'] = c.toDataURL('image/png');
    }

    // 5. Gradient / Complex Background Card (1075x720)
    {
        const { c, ctx } = makeCanvas(1075, 720);
        const grad = ctx.createLinearGradient(0, 0, 1075, 720);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.5, '#312e81');
        grad.addColorStop(1, '#7c3aed');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1075, 720);

        // Overlapping high-contrast geometric ribbons & shapes behind text (intentionally complex!)
        ctx.fillStyle = 'rgba(236, 72, 153, 0.55)';
        ctx.beginPath();
        ctx.arc(360, 440, 175, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(14, 165, 233, 0.55)';
        ctx.beginPath();
        ctx.moveTo(0, 560);
        ctx.lineTo(1075, 320);
        ctx.lineTo(1075, 430);
        ctx.lineTo(0, 670);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(244, 114, 182, 0.25)';
        ctx.beginPath();
        ctx.arc(820, 190, 220, 0, Math.PI * 2);
        ctx.fill();

        drawDiamondLogo(ctx, 90, 88, 108, '#38bdf8', '#1e1b4b', '#f472b6');

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 30px Helvetica, Arial, sans-serif';
        ctx.fillText('PRISMCRAFT MEDIA', 224, 152);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 52px Helvetica, Arial, sans-serif';
        ctx.fillText('Tara Nair', 90, 330);

        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 28px Helvetica, Arial, sans-serif';
        ctx.fillText('Brand Strategist', 90, 382);

        ctx.fillStyle = '#e0e7ff';
        ctx.font = '25px Helvetica, Arial, sans-serif';
        ctx.fillText('+91 98800 33112', 90, 490);
        ctx.fillText('tara@prismcraft.example', 90, 540);
        ctx.fillText('www.prismcraft.example', 90, 590);
        outputs['visiting-card-gradient-complex.png'] = c.toDataURL('image/png');
    }

    // 6. Corporate Letterhead A4 (2551x3579)
    {
        const { c, ctx } = makeCanvas(2551, 3579);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 2551, 3579);

        ctx.fillStyle = '#173424';
        ctx.fillRect(0, 0, 2551, 110);

        drawLogoEmblem(ctx, 180, 190, 210, '#173424', '#34d399', '#ffffff');

        ctx.fillStyle = '#173424';
        ctx.font = 'bold 72px Helvetica, Arial, sans-serif';
        ctx.fillText('NORTHSTAR SYSTEMS PVT. LTD.', 440, 275);

        ctx.fillStyle = '#4b5563';
        ctx.font = '44px Helvetica, Arial, sans-serif';
        ctx.fillText('Enterprise Cloud & Industrial Automation', 440, 345);

        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(180, 470);
        ctx.lineTo(2371, 470);
        ctx.stroke();

        ctx.fillStyle = '#1f2937';
        ctx.font = 'bold 46px Helvetica, Arial, sans-serif';
        ctx.fillText('Date: 12 December 2026', 180, 620);
        ctx.font = '42px Helvetica, Arial, sans-serif';
        ctx.fillText('Ref: NS/BLR/2026-108', 180, 690);
        ctx.fillText('Subject: Annual Print Supply Agreement', 180, 820);

        // Light subtle body guide lines
        ctx.fillStyle = '#e5e7eb';
        for (let i = 0; i < 10; i++) {
            ctx.fillRect(180, 960 + i * 130, i % 3 === 2 ? 1650 : 2190, 18);
        }

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(180, 3260);
        ctx.lineTo(2371, 3260);
        ctx.stroke();

        ctx.fillStyle = '#374151';
        ctx.font = '36px Helvetica, Arial, sans-serif';
        ctx.fillText('44 Residency Rd, Bengaluru 560025  |  +91 80 4112 8890  |  hello@northstar.example', 180, 3350);

        ctx.fillStyle = '#173424';
        ctx.fillRect(0, 3469, 2551, 110);
        outputs['letterhead-a4-sample.png'] = c.toDataURL('image/png');
    }

    // 7. Marketing Flyer A5 (1819x2551)
    {
        const { c, ctx } = makeCanvas(1819, 2551);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 1819, 2551);

        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(0, 0, 1819, 1080);

        drawDiamondLogo(ctx, 130, 130, 160, '#f59e0b', '#0f172a', '#fbbf24');

        ctx.fillStyle = '#93c5fd';
        ctx.font = 'bold 48px Helvetica, Arial, sans-serif';
        ctx.fillText('PRISMCRAFT STUDIO', 330, 225);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 124px Helvetica, Arial, sans-serif';
        ctx.fillText('AUTUMN', 130, 500);
        ctx.fillText('COLLECTION', 130, 645);
        ctx.fillText('2026', 130, 790);

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(1460, 1080, 170, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 12;
        ctx.stroke();

        ctx.fillStyle = '#111827';
        ctx.font = 'bold 68px Helvetica, Arial, sans-serif';
        ctx.fillText('25%', 1392, 1075);
        ctx.font = 'bold 50px Helvetica, Arial, sans-serif';
        ctx.fillText('OFF', 1405, 1138);

        ctx.fillStyle = '#1e3a8a';
        ctx.font = 'bold 60px Helvetica, Arial, sans-serif';
        ctx.fillText('Wholesale Packaging & Brand Kits', 130, 1360);

        ctx.fillStyle = '#374151';
        ctx.font = '46px Helvetica, Arial, sans-serif';
        ctx.fillText('350 GSM FSC-certified paper stocks', 130, 1510);
        ctx.fillText('48-hour express offset turnaround', 130, 1605);
        ctx.fillText('Complimentary prepress bleed check', 130, 1700);

        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(130, 2120, 1559, 190, 32);
        ctx.fill();

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 46px Helvetica, Arial, sans-serif';
        ctx.fillText('WWW.PRISMCRAFT.EXAMPLE  |  +91 98800 33112', 200, 2232);
        outputs['flyer-a5-sample.png'] = c.toDataURL('image/png');
    }

    // 8. Executive Envelope DL (2669x1370)
    {
        const { c, ctx } = makeCanvas(2669, 1370);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 2669, 1370);

        drawLogoEmblem(ctx, 140, 140, 180, '#173424', '#34d399', '#ffffff');

        ctx.fillStyle = '#173424';
        ctx.font = 'bold 54px Helvetica, Arial, sans-serif';
        ctx.fillText('VERDANT LABS INDIA', 360, 200);

        ctx.fillStyle = '#374151';
        ctx.font = '38px Helvetica, Arial, sans-serif';
        ctx.fillText('Plot 19, Koramangala 4th Block, Bengaluru 560034', 360, 262);
        ctx.fillText('hello@verdantlabs.example  |  www.verdantlabs.example', 360, 318);

        ctx.fillStyle = '#6b7280';
        ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
        ctx.fillText('CONFIDENTIAL COMMERCIAL CORRESPONDENCE', 140, 1170);

        ctx.fillStyle = '#173424';
        ctx.fillRect(0, 1260, 2669, 110);
        outputs['envelope-dl-sample.png'] = c.toDataURL('image/png');
    }

    return outputs;
})()`;

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxp-chrome-gen-'));

    const chrome = spawn(
        CHROME_PATH,
        [
            '--headless=new',
            '--no-sandbox',
            '--disable-gpu',
            '--remote-debugging-port=0',
            `--user-data-dir=${userDataDir}`,
            'about:blank',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    const wsUrl = await new Promise((resolve, reject) => {
        let stderr = '';
        const timer = setTimeout(
            () => reject(new Error(`Timed out waiting for Chrome DevTools: ${stderr}`)),
            15000,
        );
        chrome.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
            const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
            if (match) {
                clearTimeout(timer);
                resolve(match[1]);
            }
        });
        chrome.on('exit', (code) => {
            clearTimeout(timer);
            reject(new Error(`Chrome exited early (${code}): ${stderr}`));
        });
    });

    try {
        const listRes = await fetch(
            wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '/json/list'),
        );
        const targets = await listRes.json();
        const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
        if (!pageTarget?.webSocketDebuggerUrl) {
            throw new Error('No page target returned by headless Chrome.');
        }

        const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve, { once: true });
            ws.addEventListener('error', reject, { once: true });
        });

        let msgId = 1;
        const sendCdp = (method, params = {}) =>
            new Promise((resolve, reject) => {
                const id = msgId++;
                const onMsg = (ev) => {
                    const data = JSON.parse(ev.data);
                    if (data.id === id) {
                        ws.removeEventListener('message', onMsg);
                        if (data.error) reject(new Error(data.error.message));
                        else resolve(data.result);
                    }
                };
                ws.addEventListener('message', onMsg);
                ws.send(JSON.stringify({ id, method, params }));
            });

        const evalRes = await sendCdp('Runtime.evaluate', {
            expression: RENDER_SCRIPT,
            returnByValue: true,
        });

        const images = evalRes.result?.value;
        if (!images || typeof images !== 'object') {
            throw new Error('Failed to generate sample PNG images.');
        }

        for (const [filename, dataUrl] of Object.entries(images)) {
            const base64 = String(dataUrl).replace(/^data:image\/png;base64,/, '');
            const rawBuf = Buffer.from(base64, 'base64');
            const withDpiBlob = await addPngDpiMetadata(
                new Blob([rawBuf], { type: 'image/png' }),
                300,
            );
            const finalBuf = Buffer.from(await withDpiBlob.arrayBuffer());
            const dest = path.join(OUT_DIR, filename);
            fs.writeFileSync(dest, finalBuf);
            console.log(`Generated ${filename} (${finalBuf.length} bytes)`);
        }

        ws.close();
    } finally {
        const exited = new Promise((resolve) => chrome.once('exit', resolve));
        chrome.kill('SIGTERM');
        await Promise.race([
            exited,
            new Promise((resolve) => setTimeout(resolve, 2000)),
        ]);
        try {
            fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3 });
        } catch {
            // Ignore temp profile lock on exit.
        }
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
