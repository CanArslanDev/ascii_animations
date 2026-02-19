const dotBits = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];

function seededRandom(seed) {
    let s = seed;
    return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 0xffffffff; };
}

// --- Pendulum ---
function genPendulum(width, maxSpread) {
    const totalFrames = 120, pixelCols = width * 2, frames = [];
    for (let t = 0; t < totalFrames; t++) {
        const codes = Array.from({ length: width }, () => 0x2800);
        const progress = t / totalFrames;
        const spread = Math.sin(Math.PI * progress) * maxSpread;
        const basePhase = progress * Math.PI * 8;
        for (let pc = 0; pc < pixelCols; pc++) {
            const swing = Math.sin(basePhase + pc * spread);
            const center = (1 - swing) * 1.5;
            for (let row = 0; row < 4; row++) {
                if (Math.abs(row - center) < 0.7) {
                    codes[Math.floor(pc / 2)] |= dotBits[row][pc % 2];
                }
            }
        }
        frames.push(codes.map(c => String.fromCharCode(c)).join(''));
    }
    return frames;
}

// --- Compress ---
function genCompress(width) {
    const totalFrames = 100, pixelCols = width * 2, totalDots = pixelCols * 4, frames = [];
    const rand = seededRandom(42), importance = [];
    for (let i = 0; i < totalDots; i++) importance.push(rand());
    for (let t = 0; t < totalFrames; t++) {
        const codes = Array.from({ length: width }, () => 0x2800);
        const progress = t / totalFrames;
        const sieveThreshold = Math.max(0.1, 1 - progress * 1.2);
        const squeeze = Math.min(1, progress / 0.85);
        const activeWidth = Math.max(1, pixelCols * (1 - squeeze * 0.95));
        for (let pc = 0; pc < pixelCols; pc++) {
            const mappedPc = (pc / pixelCols) * activeWidth;
            if (mappedPc >= activeWidth) continue;
            const targetPc = Math.round(mappedPc);
            if (targetPc >= pixelCols) continue;
            const charIdx = Math.floor(targetPc / 2), dc = targetPc % 2;
            for (let row = 0; row < 4; row++) {
                if (importance[pc * 4 + row] < sieveThreshold) {
                    codes[charIdx] |= dotBits[row][dc];
                }
            }
        }
        frames.push(codes.map(c => String.fromCharCode(c)).join(''));
    }
    return frames;
}

// --- Sort ---
function genSort(width) {
    const pixelCols = width * 2, totalFrames = 100, frames = [];
    const rand = seededRandom(19), shuffled = [], target = [];
    for (let i = 0; i < pixelCols; i++) { shuffled.push(rand() * 3); target.push((i / (pixelCols - 1)) * 3); }
    for (let t = 0; t < totalFrames; t++) {
        const codes = Array.from({ length: width }, () => 0x2800);
        const progress = t / totalFrames, cursor = progress * pixelCols * 1.2;
        for (let pc = 0; pc < pixelCols; pc++) {
            const charIdx = Math.floor(pc / 2), dc = pc % 2;
            const d = pc - cursor;
            let center;
            if (d < -3) { center = target[pc]; }
            else if (d < 2) {
                const blend = 1 - (d + 3) / 5, ease = blend * blend * (3 - 2 * blend);
                center = shuffled[pc] + (target[pc] - shuffled[pc]) * ease;
                if (Math.abs(d) < 0.8) { for (let r = 0; r < 4; r++) codes[charIdx] |= dotBits[r][dc]; continue; }
            } else {
                center = shuffled[pc] + Math.sin(progress * Math.PI * 16 + pc * 2.7) * 0.6 + Math.sin(progress * Math.PI * 9 + pc * 1.3) * 0.4;
            }
            center = Math.max(0, Math.min(3, center));
            for (let r = 0; r < 4; r++) { if (Math.abs(r - center) < 0.7) codes[charIdx] |= dotBits[r][dc]; }
        }
        frames.push(codes.map(c => String.fromCharCode(c)).join(''));
    }
    return frames;
}

// --- Animate ---
function animate(el, frames, interval) {
    let i = 0;
    el.textContent = frames[0];
    setInterval(() => { i = (i + 1) % frames.length; el.textContent = frames[i]; }, interval);
}

// --- GIF Export ---
async function exportGif(frames, color, name, interval, btn) {
    btn.disabled = true;
    btn.textContent = 'Generating...';

    const workerRes = await fetch('https://cdnjs.cloudflare.com/ajax/libs/gif.js/0.2.0/gif.worker.js');
    const workerBlob = new Blob([await workerRes.text()], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(workerBlob);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.font = '28px monospace';
    const textWidth = Math.ceil(ctx.measureText(frames[0]).width);
    canvas.width = textWidth + 20;
    canvas.height = 44;

    const minDelay = 20;
    const step = interval < minDelay ? Math.round(minDelay / interval) : 1;
    const delay = interval < minDelay ? step * interval : interval;
    const bg = '#00FF00';
    const transparentColor = parseInt(bg.replace('#', ''), 16);
    const gif = new GIF({
        workers: 2,
        quality: 1,
        width: canvas.width,
        height: canvas.height,
        workerScript: workerUrl,
        transparent: transparentColor
    });

    for (let i = 0; i < frames.length; i += step) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '28px monospace';
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.fillText(frames[i], 10, canvas.height / 2);
        gif.addFrame(ctx, { copy: true, delay, dispose: 2, transparent: transparentColor });
    }

    gif.on('finished', (blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${name}.gif`;
        a.click();
        URL.revokeObjectURL(a.href);
        URL.revokeObjectURL(workerUrl);
        btn.disabled = false;
        btn.textContent = 'Export GIF';
    });

    gif.render();
}

// --- Init ---
const animations = {
    pendulum: { frames: genPendulum(10, 1), color: '#1DDB7D', interval: 12 },
    compress: { frames: genCompress(10), color: '#f87171', interval: 40 },
    sort: { frames: genSort(10), color: '#60a5fa', interval: 40 }
};

for (const [name, anim] of Object.entries(animations)) {
    animate(document.getElementById(name), anim.frames, anim.interval);
    document.getElementById(`export-${name}`).addEventListener('click', function () {
        exportGif(anim.frames, anim.color, name, anim.interval, this);
    });
}
