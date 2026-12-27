import { DANGER_RED, hull, INK, predatorShape } from './chart.ts';

/** Fills in the legend using the same shapes as the map. */
export function drawSymbols(): void {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-symbol]')) {
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = 68;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.scale(2, 2);
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    const kind = canvas.dataset['symbol'];

    if (kind === 'food') {
      ctx.fillStyle = '#0f7a55';
      for (const [x, y] of [[12, 9], [21, 13], [14, 17]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'hunting' || kind === 'resting') {
      const path = new Path2D();
      predatorShape(path, 16, 12, 0, 9);
      ctx.fillStyle = kind === 'hunting' ? DANGER_RED : '#ffffff';
      ctx.strokeStyle = kind === 'hunting' ? INK : DANGER_RED;
      ctx.lineWidth = 1.5;
      ctx.fill(path);
      ctx.stroke(path);
    } else if (kind === 'caught') {
      ctx.strokeStyle = DANGER_RED;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(13, 8);
      ctx.lineTo(21, 16);
      ctx.moveTo(21, 8);
      ctx.lineTo(13, 16);
      ctx.stroke();
    } else if (kind === 'wreck') {
      ctx.beginPath();
      ctx.moveTo(10, 12);
      ctx.lineTo(24, 12);
      for (const [x, half] of [[13.5, 2.8], [17, 4.6], [20.5, 2.8]] as const) {
        ctx.moveTo(x, 12 - half);
        ctx.lineTo(x, 12 + half);
      }
      ctx.stroke();
    } else {
      const path = new Path2D();
      hull(path, 17, 12, 0, 8, kind === 'fast' ? 1 : 0.25);
      ctx.fillStyle = kind === 'low' ? '#ffffff' : kind === 'mid' ? '#7e98a6' : INK;
      ctx.fill(path);
      ctx.stroke(path);
    }
  }
}
