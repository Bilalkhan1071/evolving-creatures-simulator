import { hull, INK } from './chart.ts';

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
