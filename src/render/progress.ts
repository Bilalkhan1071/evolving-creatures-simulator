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
  /** Height of the line, or null where nothing was measured. */
  value: (r: GenerationRecord) => number | null;
  /** True if it only means something when hunters evolve. */
  hunters?: boolean;
  /** Shaded range around the line, if there is one. */
  range?: (r: GenerationRecord) => [number, number];
  references?: Reference[];
  /** Smallest top value for the scale, so early noise does not fill the chart. */
  atLeast: number;
  read: (r: GenerationRecord) => string;
}

/** Scores measured once with `npm run evolve`. Tests check that they still hold. */
export const HAND_WIRED = { alone: 42.8, hunted: 26.6 };
export const HUNTER = { scripted: 1.0 };
export const RANDOM = { alone: 1.3, hunted: 0.9 };

const CHARTS: ChartSpec[] = [
  {
    title: 'Prey skill, alone',
    value: (r) => r.skill?.alone ?? null,
    references: [
      { value: HAND_WIRED.alone, label: 'wired by hand' },
      { value: RANDOM.alone, label: 'random' },
    ],
    atLeast: 50,
    read: (r) => `${r.skill?.alone.toFixed(1)} food`,
  },
  {
    title: 'Prey skill, hunted',
    value: (r) => r.skill?.hunted ?? null,
    references: [
      { value: HAND_WIRED.hunted, label: 'wired by hand' },
      { value: RANDOM.hunted, label: 'random' },
    ],
    // The same scale as the chart beside it, so the two can be compared by eye.
    atLeast: 50,
    read: (r) => `${r.skill?.hunted.toFixed(1)} food`,
  },
  {
    title: 'Hunter skill',
    hunters: true,
    value: (r) => r.skill?.hunters ?? null,
    references: [{ value: HUNTER.scripted, label: 'scripted' }],
    atLeast: 1.5,
    read: (r) => `${r.skill?.hunters?.toFixed(1)} catches`,
  },
  {
    title: 'Prey fitness',
    value: (r) => r.median,
    range: (r) => [r.worst, r.best],
    atLeast: 10,
    read: (r) => `${r.worst} to ${r.best}, median ${r.median}`,
  },
  {
    title: 'Prey top speed',
    value: (r) => r.meanTopSpeed,
    atLeast: 140,
    read: (r) => r.meanTopSpeed.toFixed(1),
  },
];

/** Small charts that share one horizontal axis: the generation. */
export class ProgressCharts {
  private records: GenerationRecord[] = [];
  private readonly figures: {
    figure: HTMLElement;
    svg: SVGSVGElement;
    readout: HTMLElement;
    spec: ChartSpec;
  }[] = [];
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
      this.figures.push({ figure, svg, readout, spec });

      svg.addEventListener('pointermove', (event) => this.point(svg, event));
      svg.addEventListener('pointerdown', (event) => this.point(svg, event));
      svg.addEventListener('pointerleave', () => {
        this.focus = null;
        this.draw();
      });
    }
    new ResizeObserver(() => this.draw()).observe(container);
  }

  /** Empties the charts for a new run. */
  clear(huntersEvolve: boolean): void {
    for (const { figure, spec } of this.figures) figure.hidden = spec.hunters === true && !huntersEvolve;
    this.records = [];
    this.focus = null;
    this.tableBody.replaceChildren();
    this.draw();
  }

  add(records: GenerationRecord[]): void {
    if (records.length === 0) return;
    this.records.push(...records);
    const skill = (value: number | undefined): string => value?.toFixed(1) ?? '–';
    for (const r of records) {
      const row = document.createElement('tr');
      const cells = [r.generation, skill(r.skill?.alone), skill(r.skill?.hunted), skill(r.skill?.hunters), r.caught, r.best, r.median, r.worst, r.meanTopSpeed.toFixed(1)];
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

    const measured = records.filter((r) => spec.value(r) !== null);
    const valueOf = (r: GenerationRecord): number => spec.value(r) ?? 0;
    const highest = Math.max(
      spec.atLeast,
      ...measured.map((r) => (spec.range ? spec.range(r)[1] : valueOf(r))),
    );
    const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200].find((s) => highest / s <= 4) ?? 500;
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
    const latest = measured[measured.length - 1];
    if (latest) {
      if (spec.range) {
        const { range } = spec;
        const upper = records.map((r): [number, number] => [x(r.generation), y(range(r)[1])]);
        const lower = records.map((r): [number, number] => [x(r.generation), y(range(r)[0])]);
        add('path', { d: `${path([...upper, ...lower.reverse()])}Z`, class: 'range' });
        add('path', { d: path(upper), class: 'edge' });
      }
      add('path', {
        d: path(measured.map((r) => [x(r.generation), y(valueOf(r))])),
        class: 'line',
      });
      // Under the pointer, show the nearest generation that was measured.
      const { focus } = this;
      const shown =
        focus === null
          ? latest
          : measured.reduce((a, b) =>
              Math.abs(b.generation - focus) < Math.abs(a.generation - focus) ? b : a,
            );
      if (this.focus !== null) {
        add('line', { x1: x(shown.generation), x2: x(shown.generation), y1: PAD.top, y2: height - PAD.bottom, class: 'cursor' });
      }
      add('circle', { cx: x(shown.generation), cy: y(valueOf(shown)), r: 4, class: 'dot' });
      readout.textContent = `Generation ${shown.generation}: ${spec.read(shown)}`;
    } else {
      readout.textContent = 'Appears after the first generation.';
    }
    svg.replaceChildren(...parts);
  }
}
