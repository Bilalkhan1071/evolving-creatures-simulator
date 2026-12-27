/**
 * Spatial index for moving points.
 *
 * Items are bucketed by cell with a counting sort into two flat arrays, so a
 * rebuild takes linear time and allocates nothing.
 */
export class PointGrid {
  private readonly cols: number;
  private readonly rows: number;
  /** Items of cell c are items[start[c]] up to, not including, items[start[c + 1]]. */
  private readonly start: Int32Array;
  private readonly items: Int32Array;
  private readonly cellOf: Int32Array;

  constructor(
    width: number,
    height: number,
    private readonly cellSize: number,
    capacity: number,
  ) {
    this.cols = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    this.start = new Int32Array(this.cols * this.rows + 1);
    this.items = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }

  private col(x: number): number {
    return Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize)));
  }

  private row(y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)));
  }

  rebuild(xs: Float64Array, ys: Float64Array, count: number): void {
    const { start, items, cellOf } = this;
    start.fill(0);
    for (let i = 0; i < count; i++) {
      const c = this.row(ys[i]!) * this.cols + this.col(xs[i]!);
      cellOf[i] = c;
      start[c]!++;
    }
    // Running total: each entry becomes the end of its cell...
    for (let c = 1; c < start.length; c++) start[c]! += start[c - 1]!;
    // ...and filling backwards walks it down to the start, in index order.
    for (let i = count - 1; i >= 0; i--) items[--start[cellOf[i]!]!] = i;
  }

  /**
   * Writes every item that could lie within `radius` of the point into `out`,
   * and returns how many. Callers still check the exact distance.
   */
  query(x: number, y: number, radius: number, out: Int32Array): number {
    const c0 = this.col(x - radius);
    const c1 = this.col(x + radius);
    const r0 = this.row(y - radius);
    const r1 = this.row(y + radius);
    let n = 0;
    for (let r = r0; r <= r1; r++) {
      const end = this.start[r * this.cols + c1 + 1]!;
      for (let k = this.start[r * this.cols + c0]!; k < end; k++) out[n++] = this.items[k]!;
    }
    return n;
  }
}
