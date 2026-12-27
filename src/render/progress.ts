import type { GenerationRecord } from '../sim/evolution.ts';

const SVG = 'http://www.w3.org/2000/svg';
/** Space for axis labels, inside each chart. */
const PAD = { left: 34, right: 12, top: 8, bottom: 24 };

interface Reference {
  value: number;
  label: string;
}

interface ChartSpec {
  title: string;
  /** Line drawn for each generation. */
  value: (r: GenerationRecord) => number;
  /** Shaded range around the line, if there is one. */
  range?: (r: GenerationRecord) => [number, number];
  references?: Reference[];
  /** Smallest top value for the scale, so early noise does not fill the chart. */
  atLeast: number;
  read: (r: GenerationRecord) => string;
}

/** Scores measured once with `npm run evolve`. Tests check that they still hold. */
export const HAND_WIRED = { alone: 30.6, hunted: 19.6 };
export const RANDOM = { alone: 1.6, hunted: 1.0 };

const CHARTS: ChartSpec[] = [
  {
    title: 'Skill with no predators',
    value: (r) => r.testScore,
    references: [
      { value: HAND_WIRED.alone, label: 'wired by hand' },
      { value: RANDOM.alone, label: 'random' },
    ],
    atLeast: 36,
    read: (r) => r.testScore.toFixed(1),
  },
  {
    title: 'Skill with predators',
    value: (r) => r.testScoreHunted,
    references: [
      { value: HAND_WIRED.hunted, label: 'wired by hand' },
      { value: RANDOM.hunted, label: 'random' },
    ],
    // The same scale as the chart beside it, so the two can be compared by eye.
    atLeast: 36,
    read: (r) => r.testScoreHunted.toFixed(1),
  },
  {
    title: 'Fitness: best, median, and worst',
    value: (r) => r.median,
    range: (r) => [r.worst, r.best],
    atLeast: 10,
    read: (r) => `${r.best}, ${r.median}, ${r.worst}`,
  },
  {
    title: 'Average top speed at birth',
    value: (r) => r.meanTopSpeed,
    atLeast: 140,
    read: (r) => r.meanTopSpeed.toFixed(1),
  },
];

/** Small charts that share one horizontal axis: the generation. */
export class ProgressCharts {
  private records: GenerationRecord[] = [];
  private readonly figures: { svg: SVGSVGElement; readout: HTMLElement; spec: ChartSpec }[] = [];
  /** Generation under the pointer, or null. */
  private focus: number | null = null;

  constructor(
    container: HTMLElement,
    private readonly tableBody: HTMLElement,
  ) {
    for (const spec of CHARTS) {
      const figure = document.createElement('figure');
      const caption = document.createElement('figcaption');
      const readout = document.createElement('span');
      const title = document.createElement('span');
      title.textContent = spec.title;
      readout.className = 'readout';
      caption.append(title, readout);
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', `${spec.title}, per generation. The table below has the numbers.`);
      figure.append(caption, svg);
      container.append(figure);
      this.figures.push({ svg, readout, spec });

      svg.addEventListener('pointermove', (event) => this.point(svg, event));
      svg.addEventListener('pointerdown', (event) => this.point(svg, event));
      svg.addEventListener('pointerleave', () => {
        this.focus = null;
        this.draw();
      });
    }
    new ResizeObserver(() => this.draw()).observe(container);
  }

  clear(): void {
    this.records = [];
    this.focus = null;
    this.tableBody.replaceChildren();
    this.draw();
  }

  add(records: GenerationRecord[]): void {
    if (records.length === 0) return;
    this.records.push(...records);
    for (const r of records) {
      const row = document.createElement('tr');
      const cells = [r.generation, r.testScore.toFixed(1), r.testScoreHunted.toFixed(1), r.caught, r.best, r.median, r.worst, r.meanTopSpeed.toFixed(1)];
      for (const value of cells) {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        row.append(cell);
      }
      this.tableBody.prepend(row);
    }
    this.draw();
  }

  /** The last generation on the axis. It grows in steps, so the lines do not rescale constantly. */
  private get span(): number {
    const n = this.records.length;
    for (const size of [10, 20, 40, 60, 100]) if (n <= size) return size;
    return Math.ceil(n / 100) * 100;
  }

  private point(svg: SVGSVGElement, event: PointerEvent): void {
    if (this.records.length === 0) return;
    const box = svg.getBoundingClientRect();
    const share = (event.clientX - box.left - PAD.left) / (box.width - PAD.left - PAD.right);
    const generation = Math.round(1 + share * (this.span - 1));
    this.focus = Math.max(1, Math.min(this.records.length, generation));
    this.draw();
  }

  private draw(): void {
    for (const { svg, readout, spec } of this.figures) this.drawOne(svg, readout, spec);
  }

  private drawOne(svg: SVGSVGElement, readout: HTMLElement, spec: ChartSpec): void {
    const { records } = this;
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    if (width === 0) return;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    const highest = Math.max(
      spec.atLeast,
      ...records.map((r) => (spec.range ? spec.range(r)[1] : spec.value(r))),
    );
    const step = [5, 10, 20, 50, 100, 200].find((s) => highest / s <= 4) ?? 500;
    const top = Math.max(highest, step);
    const x = (generation: number): number =>
      PAD.left + ((generation - 1) / (this.span - 1)) * (width - PAD.left - PAD.right);
    const y = (value: number): number =>
      height - PAD.bottom - (value / top) * (height - PAD.top - PAD.bottom);

    const parts: SVGElement[] = [];
    const add = (name: string, attributes: Record<string, string | number>, text?: string): void => {
      const node = document.createElementNS(SVG, name);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
      if (text !== undefined) node.textContent = text;
      parts.push(node);
    };

    for (let v = 0; v <= top; v += step) {
      add('line', { x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' });
      add('text', { x: PAD.left - 7, y: y(v), class: 'tick value' }, String(v));
    }
    add('text', { x: PAD.left, y: height - 7, class: 'tick' }, 'Generation 1');
    add('text', { x: width - PAD.right, y: height - 7, class: 'tick end' }, String(this.span));

    for (const reference of spec.references ?? []) {
      const at = y(reference.value);
      add('line', { x1: PAD.left, x2: width - PAD.right, y1: at, y2: at, class: 'reference' });
      add('text', { x: width - PAD.right, y: at - 4, class: 'tick end' }, reference.label);
    }

    const path = (points: [number, number][]): string =>
      points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
    const latest = records[records.length - 1];
    if (latest) {
      if (spec.range) {
        const { range } = spec;
        const upper = records.map((r): [number, number] => [x(r.generation), y(range(r)[1])]);
        const lower = records.map((r): [number, number] => [x(r.generation), y(range(r)[0])]);
        add('path', { d: `${path([...upper, ...lower.reverse()])}Z`, class: 'range' });
        add('path', { d: path(upper), class: 'edge' });
      }
      add('path', {
        d: path(records.map((r) => [x(r.generation), y(spec.value(r))])),
        class: 'line',
      });
      const shown = this.focus === null ? latest : records[this.focus - 1]!;
      if (this.focus !== null) {
        add('line', { x1: x(shown.generation), x2: x(shown.generation), y1: PAD.top, y2: height - PAD.bottom, class: 'cursor' });
      }
      add('circle', { cx: x(shown.generation), cy: y(spec.value(shown)), r: 4, class: 'dot' });
      readout.textContent = `Generation ${shown.generation}: ${spec.read(shown)}`;
    } else {
      readout.textContent = 'Appears after the first generation.';
    }
    svg.replaceChildren(...parts);
  }
}
