import { areaAndCentre, Box, clip, countLines, Point, Polygon, roomyBox, spread } from './geometry';

/** What one note looks like on the map right now. */
export interface Cell {
  id: number;
  subject: string;
  title: string;
  /** Where similar notes gather, from 0 to 1 in both directions. */
  home: Point;
  /** How big, compared with the other cells. A cell with a quote gets the room its text needs instead. */
  size: number;
  look: '' | 'dim' | 'read' | 'asking' | 'quoted' | 'aside';
  hovered: boolean;
  /** The sentence an answer used. An empty text means the note was cited but no sentence matched. */
  quote: { text: string; number: number; loose: boolean; pointedAt: boolean } | null;
  /** A second line under the title. */
  extra: string;
}

interface Node {
  cell: Cell;
  path: SVGPathElement;
  label: HTMLElement;
  x: number;
  y: number;
  weight: number;
  share: number; // of the whole map, moving towards `want`
  want: number;
  outer: Polygon; // the exact cell
  inner: Polygon; // the same, pulled in to leave a gap
  neighbours: Node[]; // the notes whose borders shape the cell
  checked: number; // the last round of cutting that looked at this note
  wording: string;
  words: number[]; // the length of each word, to estimate how the lines will break
  head: number[];
  extra: number[];
  box: Box;
  fontSize: number;
  fitted: string; // the box size the text was last fitted to
}

const GAP = 5;
const CORNER = 9; // half the stroke width in map.css, which is what rounds the corners
const INSET = GAP / 2 + CORNER;
const MANY = 100; // above this the notes find their places before they are shown
const TIME = { before: 400, full: 1000, calm: 2200, over: 3200 }; // in milliseconds
const STILL = 0.15; // moving less than this per round counts as standing still
const EDGE = { phone: 5, wide: 12 }; // text keeps this far from the edge of the map
const QUOTE = { max: 23, min: 12.5, letter: 0.55, line: 1.36 };
const TITLE = { max: 17, min: 10.5, letter: 0.475, line: 1.17 };
const BIGGEST_TITLE = 28; // in the huge cells of a brain with only a few notes
const ICON = 17; // the room an icon needs on its own

/** Shown in a cell whose sentence shares few words with the claim. */
export const LOOSE = 'Only a loose match, so check it yourself';

/** From a note to the farthest corner of its cell. */
const reachOf = (polygon: Polygon, { x, y }: Node) =>
  Math.sqrt(polygon.reduce((far, [px, py]) => Math.max(far, (px - x) ** 2 + (py - y) ** 2), 0));

/** Near its home, but never exactly there: the same text saved twice has one home for two cells. */
const startOf = ({ id, home }: Cell, width: number, height: number): Point => [
  home[0] * width + ((id * 0.618) % 1) * 6 - 3,
  home[1] * height + ((id * 0.382) % 1) * 6 - 3,
];

const lengths = (text: string) => (text ? text.split(/\s+/).map((word) => word.length) : []);

/**
 * Lays the notes out as a mosaic: one cell per note, neighbours alike, sizes on request.
 *
 * The cells are a power diagram: the border between two notes lies between them, shifted by
 * their weights. Every frame each weight is nudged until its cell has the area it should have,
 * and each note drifts to the middle of its cell, with a light pull back to its home.
 */
export class Mosaic {
  private nodes: Node[] = [];
  private width = 0;
  private height = 0;
  private frame = 0;
  private quietFrames = 0;
  private startedAt = 0;
  private round = 0;
  private steps = 0;

  /** `still` skips the motion, for people who asked their system for less of it. */
  constructor(private readonly still: boolean) {}

  /** `paths` and `labels` are the page elements of the cells, in the same order. */
  update(cells: Cell[], paths: SVGPathElement[], labels: HTMLElement[]): void {
    const known = new Map(this.nodes.map((node) => [node.cell.id, node]));
    this.nodes = cells.map((cell, i) => {
      const node = known.get(cell.id) ?? this.newNode(cell);
      const { quote, title, extra } = cell;
      const wording = [title, extra, quote?.text, quote?.loose].join('|');
      if (node.wording !== wording) {
        node.wording = wording;
        node.words = lengths(quote ? quote.text : title);
        node.head = lengths(title);
        node.extra = lengths(quote?.loose ? LOOSE : extra);
        node.fitted = '';
      }
      node.neighbours = []; // one of them may be gone
      return Object.assign(node, { cell, path: paths[i], label: labels[i] });
    });
    this.start();
  }

  resize(width: number, height: number): void {
    if (!width || !height) return;
    if (this.width) {
      const grown = (width * height) / (this.width * this.height);
      for (const node of this.nodes) {
        node.x *= width / this.width;
        node.y *= height / this.height;
        node.weight *= grown;
      }
    } else {
      for (const node of this.nodes) [node.x, node.y] = startOf(node.cell, width, height);
    }
    this.width = width;
    this.height = height;
    this.start();
  }

  /** The outline of a cell, for opening it into its note. */
  outline(id: number, points: number): Polygon | null {
    const inner = this.nodes.find((node) => node.cell.id === id)?.inner ?? [];
    return inner.length > 2 ? spread(inner, points) : null;
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private get onPhone(): boolean {
    return this.width < 520;
  }

  private newNode(cell: Cell): Node {
    const [x, y] = startOf(cell, this.width, this.height);
    return {
      cell,
      x,
      y,
      weight: 0,
      share: 0.002, // a new note starts as a speck and grows into place
      want: 0,
      outer: [],
      inner: [],
      neighbours: [],
      checked: 0,
      wording: '',
      words: [],
      head: [],
      extra: [],
      box: { x: 0, y: 0, width: 0, height: 0 },
      fontSize: 0,
      fitted: '',
    } as unknown as Node; // path and label are filled in by update()
  }

  private start(): void {
    if (!this.width || !this.nodes.length) return;
    this.setSizes();
    this.quietFrames = 0;
    this.steps = 0;
    this.startedAt = performance.now();
    const firstTime = this.nodes.every((node) => !node.outer.length);
    if (firstTime && this.nodes.length > MANY) {
      while (performance.now() < this.startedAt + TIME.before && this.step(0.3) > STILL);
      this.startedAt = performance.now();
    }
    if (this.still) {
      for (let n = 0; n < 260 && this.step(1) > STILL; n++);
      this.settle();
    } else if (!this.frame) {
      this.frame = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    const time = performance.now() - this.startedAt;
    const energy = Math.max(0, Math.min(1, (TIME.calm - time) / (TIME.calm - TIME.full)));
    let moved = 0;
    for (let n = 0; n < 3; n++) moved = this.step(0.075, energy);
    this.quietFrames = moved < STILL ? this.quietFrames + 1 : 0;
    if (this.quietFrames > 12 || time > TIME.over) {
      this.frame = 0;
      this.settle();
    } else {
      this.draw(false);
      this.frame = requestAnimationFrame(() => this.tick());
    }
  }

  private settle(): void {
    for (const node of this.nodes) this.cut(node, true);
    this.draw(true);
  }

  /** Quotes get the pixels their text needs, then the other cells share what is left. */
  private setSizes(): void {
    const all = this.width * this.height;
    const usable = all * 0.9; // the gaps take the rest
    const phone = this.onPhone;
    const quoted = this.nodes.filter((node) => node.cell.quote);
    const pixels = (node: Node) => {
      const { quote, title, hovered } = node.cell;
      if (!quote) return 0;
      const letters = quote.text.length + (quote.loose ? 40 : 0) + title.length / 2;
      const forText = letters * (phone ? 260 : 470) + 24_000;
      const area = Math.min(all * 0.34, Math.max((all * 0.24) / quoted.length ** 0.7, forText));
      return area * (quote.pointedAt || hovered ? 1.18 : 1);
    };
    const asked = quoted.reduce((sum, node) => sum + pixels(node), 0);
    const squeeze = Math.min(1, (usable * (phone ? 0.8 : 0.66)) / (asked || 1));
    const rest = this.nodes.reduce((sum, n) => sum + (n.cell.quote ? 0 : n.cell.size), 0);
    const unit = (usable - asked * squeeze) / (rest || 1);
    for (const node of this.nodes) {
      const { quote, size, hovered } = node.cell;
      // Among hundreds of notes a cell is too small to read, so the one you point at grows.
      const area = quote ? pixels(node) * squeeze : Math.max(size * unit, hovered ? all * 0.02 : 0);
      node.want = area / usable;
    }
    const sum = this.nodes.reduce((total, node) => total + node.want, 0);
    for (const node of this.nodes) node.want /= sum;
  }

  /** One round: cut the cells, then nudge weights and positions. Returns the biggest move. */
  private step(speed: number, energy = 1): number {
    const { nodes, width, height } = this;
    for (const node of nodes) node.share += (node.want - node.share) * speed;
    // Cells move slowly, so a new neighbour is nearly always a neighbour of a neighbour.
    const lookAtAll = this.steps++ % 10 === 0;
    for (const node of nodes) this.cut(node, lookAtAll);

    let moved = 0;
    const total = (width + 2) * (height + 2);
    for (const node of nodes) {
      const { area, x, y } = areaAndCentre(node.outer);
      const target = node.share * total;
      const push = 0.05 + 0.15 * energy; // two notes in nearly the same place overreact to a big one
      node.weight += Math.max(-4000, Math.min(4000, (target - area) * push));
      const [homeX, homeY] = [node.cell.home[0] * width, node.cell.home[1] * height];
      const alive = area > 1;
      const dx = (((alive ? x : homeX) - node.x) * 0.12 + (homeX - node.x) * 0.012) * energy;
      const dy = (((alive ? y : homeY) - node.y) * 0.12 + (homeY - node.y) * 0.012) * energy;
      node.x += dx;
      node.y += dy;
      moved = Math.max(moved, Math.abs(dx), Math.abs(dy), Math.abs(target - area) / 3000);
    }
    const mean = nodes.reduce((sum, node) => sum + node.weight, 0) / nodes.length;
    for (const node of nodes) node.weight -= mean; // only the differences matter
    return moved;
  }

  /** Start with the whole map and cut off everything that is closer to another note. */
  private cut(node: Node, lookAtAll: boolean): void {
    const { width, height } = this;
    let outer: Polygon = [
      [-1, -1],
      [width + 1, -1],
      [width + 1, height + 1],
      [-1, height + 1],
    ];
    let inner = outer;
    let reach = reachOf(outer, node);
    const cutters: { other: Node; dx: number; dy: number; at: number }[] = [];
    const round = ++this.round;
    node.checked = round;
    const cutOff = (other: Node) => {
      if (other.checked === round || !outer.length) return;
      other.checked = round;
      const dx = other.x - node.x;
      const dy = other.y - node.y;
      const gap = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      // How far from this note the border lies, in the direction of the other one.
      const border = (gap * gap + node.weight - other.weight) / (2 * gap);
      if (border - INSET > reach) return; // too far away to touch
      const at = border * gap + dx * node.x + dy * node.y;
      const innerAt = at - INSET * gap;
      const [before, innerBefore] = [outer, inner];
      outer = clip(outer, dx, dy, at);
      inner = clip(inner, dx, dy, innerAt);
      if (outer !== before) reach = reachOf(outer, node);
      if (outer !== before || inner !== innerBefore) cutters.push({ other, dx, dy, at: innerAt });
    };
    // The neighbours of last time make the cell small at once, so the others are mostly too far away.
    node.neighbours.forEach(cutOff);
    // A cell that was squeezed to nothing has no neighbours to start from.
    if (lookAtAll || !node.neighbours.length) this.nodes.forEach(cutOff);
    else for (const { neighbours } of node.neighbours) neighbours.forEach(cutOff);
    // Others cut something off that a later one cut off anyway. Only those at the final border count.
    node.neighbours = cutters
      .filter(({ dx, dy, at }) => outer.some(([x, y]) => dx * x + dy * y > at))
      .map(({ other }) => other);
    node.outer = outer;
    node.inner = outer.length ? inner : [];
  }

  private draw(settled: boolean): void {
    for (const node of this.nodes) {
      const { inner, path, label, cell } = node;
      path.setAttribute(
        'd',
        inner.length > 2
          ? `M${inner.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`
          : '',
      );
      const room = this.awayFromEdges(inner);
      if (room.length < 3) {
        label.style.visibility = 'hidden';
        node.fitted = '';
        continue;
      }
      const box = roomyBox(room, cell.quote ? 1.5 : 1.25);
      if (!cell.quote) {
        box.width *= 1.1; // centred lines are rarely all full, so they may use the corners
        box.height *= 1.14;
      }
      // Fit the text again only on a real change, or the words jitter while the cells move.
      const grain = settled ? 1 : 12;
      const fitted = `${Math.round(box.width / grain)} ${Math.round(box.height / grain)}`;
      if (fitted !== node.fitted) {
        node.fitted = fitted;
        node.box = box;
        this.fitText(node);
      }
      if (settled) this.checkText(node);
      const [x, y] = [box.x - node.box.width / 2, box.y - node.box.height / 2];
      label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  private awayFromEdges(polygon: Polygon): Polygon {
    const edge = this.onPhone ? EDGE.phone : EDGE.wide;
    let out = clip(polygon, -1, 0, -edge);
    out = clip(out, 1, 0, this.width - edge);
    out = clip(out, 0, -1, -edge);
    return clip(out, 0, 1, this.height - edge);
  }

  private fitText(node: Node): void {
    const { box, label, cell } = node;
    const withIcon = this.fontSizeFor(node, true);
    node.fontSize = withIcon || this.fontSizeFor(node, false);
    const smallest = cell.quote ? QUOTE.min : TITLE.min;
    // Too little room for both: the title says more than the icon.
    label.classList.toggle('no-icon', !cell.quote && !withIcon && !!node.fontSize);
    label.classList.toggle('only-icon', !cell.quote && !node.fontSize);
    const empty = !cell.quote && !node.fontSize && Math.min(box.width, box.height) < ICON;
    Object.assign(label.style, {
      visibility: empty ? 'hidden' : 'visible', // the colour alone still says the subject
      width: `${box.width}px`,
      height: `${box.height}px`,
      fontSize: `${node.fontSize || smallest}px`,
    });
  }

  /** The largest size at which the text should fit its box, or 0. An estimate, so no layout is needed. */
  private fontSizeFor({ cell, words, head, extra, box }: Node, icon: boolean): number {
    const { max, min, letter, line } = cell.quote ? QUOTE : TITLE;
    const longest = Math.max(0, ...words);
    const start = cell.quote ? max : Math.max(max, Math.min(BIGGEST_TITLE, box.width / 10));
    for (let size = start; size >= min; size -= 0.5) {
      if (longest * letter * size > box.width) continue;
      const body = countLines(words, size, box.width, letter) * line * size;
      const title = cell.quote ? 18 + 18 * countLines(head, 14, box.width - 30, 0.52) : 0;
      const top = title || (icon ? size * 1.6 : 0);
      const below = extra.length
        ? size * 1.35 * countLines(extra, size * 0.82, box.width, 0.45)
        : 0;
      if (top + body + below <= box.height) return size;
    }
    return 0;
  }

  /** The estimate can be a little off, so measure the real text once things stand still. */
  private checkText(node: Node): void {
    const { label, cell } = node;
    const tooBig = () =>
      label.scrollHeight > label.clientHeight + 1 || label.scrollWidth > label.clientWidth + 1;
    const smallest = cell.quote ? QUOTE.min : TITLE.min;
    let size = node.fontSize;
    while (size > smallest && tooBig()) label.style.fontSize = `${(size -= 0.5)}px`;
    if (cell.quote || !size || !tooBig()) return;
    label.classList.add('no-icon');
    if (tooBig()) label.classList.replace('no-icon', 'only-icon');
  }
}
