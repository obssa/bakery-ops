import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { fontsReady, settledAnimations } from "./a11y";

// The pictures of the in-app Help guides (ADR 0034, decision 4): a screen at 1180 x 820, in English and in Amharic, with numbered markers
// (1, 2, 3, ...) over the controls the guide's text names, in that order. CI makes them and uploads test-results/screens/ as the "screens"
// artifact; the owner reviews them and commits them. Every label a spec looks for comes from the message files by key (`msg`, `fmt`,
// `pattern`), so a guide's spec follows the screens' words in both languages. A picture whose marked controls do not show whole, clear of
// the bars pinned to the window's edges, is never taken: `mark` scrolls, widens or lengthens the window until they do, or fails naming the
// marker.

export type GuideLocale = "en" | "am";
export const GUIDE_LOCALES: readonly GuideLocale[] = ["en", "am"];

const MESSAGES: Record<GuideLocale, unknown> = { en, am };
const SHOTS = path.join("test-results", "screens", "guide");

/** The brand red of the markers (brand-700). */
const MARK_COLOUR = "#c81e1e";

/** The message at a dotted key, as written in messages/<locale>.json (placeholders untouched); throws when it is missing. */
export function msg(locale: GuideLocale, key: string): string {
  let node: unknown = MESSAGES[locale];
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object" || !(part in node)) throw new Error(`message ${locale}:${key} is missing`);
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") throw new Error(`message ${locale}:${key} is not a string`);
  return node;
}

type Values = Record<string, string | number>;

/** The index of the brace that closes the one at `open`. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  throw new Error(`unbalanced braces in "${text}"`);
}

/** The ICU messages the screens use, as next-intl formats them: {name}, and {n, plural, =0 {..} one {..} other {..}} and select. */
function format(text: string, values: Values, locale: GuideLocale, hash?: number): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "#" && hash !== undefined) {
      out += String(hash);
      continue;
    }
    if (c !== "{") {
      out += c;
      continue;
    }
    const end = closing(text, i);
    out += argument(text.slice(i + 1, end), values, locale);
    i = end;
  }
  return out;
}

function argument(inner: string, values: Values, locale: GuideLocale): string {
  const first = inner.indexOf(",");
  const name = (first < 0 ? inner : inner.slice(0, first)).trim();
  const value = values[name];
  if (value === undefined) throw new Error(`no value for {${name}}`);
  if (first < 0) return String(value);
  const rest = inner.slice(first + 1);
  const second = rest.indexOf(",");
  const kind = rest.slice(0, second).trim();
  const options = new Map<string, string>();
  const body = rest.slice(second + 1);
  for (let i = 0; i < body.length; ) {
    const open = body.indexOf("{", i);
    if (open < 0) break;
    const end = closing(body, open);
    options.set(body.slice(i, open).trim(), body.slice(open + 1, end));
    i = end + 1;
  }
  if (kind === "plural") {
    const n = Number(value);
    const chosen = options.get(`=${n}`) ?? options.get(new Intl.PluralRules(locale).select(n)) ?? options.get("other");
    if (chosen === undefined) throw new Error(`no plural case for ${n} in {${inner}}`);
    return format(chosen, values, locale, n);
  }
  const chosen = options.get(String(value)) ?? options.get("other");
  if (chosen === undefined) throw new Error(`no case for ${String(value)} in {${inner}}`);
  return format(chosen, values, locale);
}

/** The message at `key` with its placeholders filled in (plural and select included), as the screen shows it. */
export function fmt(locale: GuideLocale, key: string, values: Values = {}): string {
  return format(msg(locale, key), values, locale);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A whole-text RegExp of a simple message: each {placeholder} given in `values` is filled in, any other one matches any text. */
export function pattern(locale: GuideLocale, key: string, values: Values = {}): RegExp {
  const text = msg(locale, key);
  if (/\{\s*\w+\s*,/.test(text)) throw new Error(`message ${locale}:${key} has a plural or a select: use fmt`);
  const parts = text.split(/\{(\w+)\}/);
  const source = parts.map((part, i) => (i % 2 === 0 ? escape(part) : values[part] !== undefined ? escape(String(values[part])) : ".+?")).join("");
  return new RegExp(`^${source}$`);
}

/**
 * A field's label, whole: the message itself, or the message and the "(optional)" a Field adds after it (components/ui.tsx). A short label
 * ("TIN") then never matches a longer one that holds it ("Printing"), and an optional field is still found.
 */
export function field(locale: GuideLocale, key: string, values: Values = {}): RegExp {
  return new RegExp(`^${escape(fmt(locale, key, values))}${String.raw`(?: \([^)]+\))?`}$`);
}

type Box = { x: number; y: number; width: number; height: number };

/** What a picture keeps in view besides its markers. */
export interface ShotOptions {
  /**
   * What the step's text names besides the marked controls (a column's heading, the block above a count, a button its tip names): kept
   * whole in the picture and clear of the bars, without a number of its own.
   */
  show?: Locator[];
}

/** "marker 2", or "shown 1" for what `show` keeps in the picture. */
function who(i: number, markers: number): string {
  return i < markers ? `marker ${i + 1}` : `shown ${i - markers + 1}`;
}

async function boxesOf(targets: Locator[], markers = targets.length): Promise<Box[]> {
  const boxes: Box[] = [];
  for (const [i, target] of targets.entries()) {
    const box = await target.boundingBox();
    if (!box) throw new Error(`${who(i, markers)} has no box on the page (${String(target)})`);
    boxes.push(box);
  }
  return boxes;
}

/** Room kept between a marked control and the bars or the window's edge it is scrolled against: for its number and its label. */
const MARGIN = 32;
/** What a box may lose and still count as whole: a sub-pixel edge, a border. */
const SLACK = 2;
/** The widest window a picture takes: just under `desk` (1366 px, globals.css), so the screen keeps a tablet's layout. */
const MAX_WIDTH = 1365;
/** The tallest window a picture takes. */
const MAX_HEIGHT = 2400;
/** The size of a marker's number. */
const BADGE = 26;

/** How a marked control (or one `show` keeps) stands in the window. */
interface Seen {
  box: Box;
  /** how much of it the window's edges, or a box that clips it (a scrolling list, a dialog's body, a table that scrolls sideways), cut off */
  cut: { top: number; bottom: number; left: number; right: number };
  /** how much of it a fixed or sticky element paints over (the station's top bar, the kitchen's stock strip), from its top and its foot */
  covered: { top: number; bottom: number; by: string };
  /** inside a bar pinned to the window's edge (the top bar's shift chip): scrolling never moves it */
  pinned: boolean;
}

interface Scene {
  seen: Seen[];
  /** the foot of the bars pinned along the window's top (0 with none showing) */
  top: number;
  /** the top of the bars pinned along the window's foot (the window's height with none showing) */
  bottom: number;
}

/** Where each of `all` stands in the window, and the bars along its top and its foot. */
async function survey(page: Page, all: Locator[]): Promise<Scene> {
  const handles = await Promise.all(all.map((target) => target.elementHandle()));
  try {
    return await page.evaluate((elements) => {
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      const layer = document.getElementById("guide-marks");
      // whether `element` (or something in it) is what the screen paints at that point
      const onTop = (element: Element, x: number, y: number) => {
        const hit = document.elementFromPoint(Math.min(Math.max(x, 0), width - 1), Math.min(Math.max(y, 0), height - 1));
        return hit !== null && element.contains(hit);
      };
      const describe = (element: Element) => {
        const name = element.getAttribute("aria-label") ?? element.getAttribute("data-testid") ?? element.id;
        return `<${element.tagName.toLowerCase()}${name ? ` "${name}"` : ""}>`;
      };
      const pins: { element: Element; rect: DOMRect }[] = [];
      for (const element of Array.from(document.body.querySelectorAll("*"))) {
        if (layer?.contains(element)) continue;
        const style = getComputedStyle(element);
        if ((style.position !== "fixed" && style.position !== "sticky") || style.visibility === "hidden") continue;
        const rect = element.getBoundingClientRect();
        if (rect.width >= 1 && rect.height >= 1) pins.push({ element, rect });
      }
      // the bars: at least half the window wide, less than half its height, along its top or its foot, and painted there (a dialog's
      // backdrop hides the station's top bar, which then holds nothing back)
      const bars = pins.filter(
        ({ element, rect }) => rect.width >= width / 2 && rect.height < height / 2 && onTop(element, rect.left + rect.width / 2, rect.top + rect.height / 2),
      );
      let top = 0;
      for (const { rect } of [...bars].sort((a, b) => a.rect.top - b.rect.top)) {
        if (rect.top <= top + 1 && rect.bottom < height / 2) top = Math.max(top, rect.bottom);
      }
      let bottom = height;
      for (const { rect } of [...bars].sort((a, b) => b.rect.bottom - a.rect.bottom)) {
        if (rect.bottom >= bottom - 1 && rect.top > height / 2) bottom = Math.min(bottom, rect.top);
      }
      const seen = elements.map((element) => {
        const rect = element.getBoundingClientRect();
        // the part of the window it may show in: the window, narrowed by every parent that clips (up to a fixed one, which nothing around clips)
        let left = 0;
        let right = width;
        let upper = 0;
        let lower = height;
        const fixed = getComputedStyle(element).position === "fixed";
        for (let parent = element.parentElement; !fixed && parent && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if (style.display === "inline" || style.display === "contents") continue;
          const box = parent.getBoundingClientRect();
          if (style.overflowX !== "visible") {
            left = Math.max(left, box.left + parent.clientLeft);
            right = Math.min(right, box.left + parent.clientLeft + parent.clientWidth);
          }
          if (style.overflowY !== "visible") {
            upper = Math.max(upper, box.top + parent.clientTop);
            lower = Math.min(lower, box.top + parent.clientTop + parent.clientHeight);
          }
          if (style.position === "fixed") break;
        }
        // a fixed or sticky element that is neither in it nor holds it, painted over it
        const covered = { top: 0, bottom: 0, by: "" };
        for (const { element: pin, rect: area } of pins) {
          if (pin.contains(element) || element.contains(pin)) continue;
          const x0 = Math.max(rect.left, area.left, 0);
          const x1 = Math.min(rect.right, area.right, width);
          const y0 = Math.max(rect.top, area.top, 0);
          const y1 = Math.min(rect.bottom, area.bottom, height);
          if (x1 - x0 < 3 || y1 - y0 < 3 || !onTop(pin, (x0 + x1) / 2, (y0 + y1) / 2)) continue;
          if (area.top + area.height / 2 <= rect.top + rect.height / 2) covered.top = Math.max(covered.top, y1 - rect.top);
          else covered.bottom = Math.max(covered.bottom, rect.bottom - y0);
          if (!covered.by) covered.by = describe(pin);
        }
        return {
          box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          cut: { top: Math.max(0, upper - rect.top), bottom: Math.max(0, rect.bottom - lower), left: Math.max(0, left - rect.left), right: Math.max(0, rect.right - right) },
          covered,
          pinned: bars.some(({ element: bar }) => bar.contains(element)),
        };
      });
      return { seen, top, bottom };
    }, handles);
  } finally {
    await Promise.all(handles.map((handle) => handle.dispose()));
  }
}

function hidden({ cut, covered }: Seen): boolean {
  return Math.max(cut.top, cut.bottom, cut.left, cut.right, covered.top, covered.bottom) > SLACK;
}

/** What keeps a picture from showing each of its marked controls whole: one line per marker cut off or covered, none when all is well. */
function trouble(scene: Scene, markers: number): string[] {
  const px = (n: number) => `${Math.round(n)} px`;
  return scene.seen.flatMap(({ cut, covered }, i) => {
    const found: string[] = [];
    const edges = (["top", "bottom", "left", "right"] as const).filter((edge) => cut[edge] > SLACK).map((edge) => `${px(cut[edge])} at its ${edge}`);
    if (edges.length > 0) found.push(`${who(i, markers)} is cut off by the window's edge or a box that clips it (${edges.join(", ")})`);
    if (Math.max(covered.top, covered.bottom) > SLACK) found.push(`${who(i, markers)} is under ${covered.by} (${px(Math.max(covered.top, covered.bottom))})`);
    return found;
  });
}

/** How much is missing at the sides, and at the tops and feet (cut off, or under a bar), of the worst placed of them. */
function missing(scene: Scene): { sideways: number; upright: number } {
  return {
    sideways: Math.max(...scene.seen.map(({ cut }) => cut.left + cut.right)),
    upright: Math.max(...scene.seen.map(({ cut, covered }) => cut.top + cut.bottom + covered.top + covered.bottom)),
  };
}

/** Waits (3 s at most) until none of `all` moves between two looks 100 ms apart: a part that loads late (the till's drawer figure in the top bar) moves the rest. */
async function steady(page: Page, all: Locator[], markers: number): Promise<void> {
  let last = "";
  for (let look = 0; look < 30; look++) {
    const now = JSON.stringify((await boxesOf(all, markers)).map((box) => [box.x, box.y, box.width, box.height].map(Math.round)));
    if (now === last) return;
    last = now;
    await page.waitForTimeout(100);
  }
}

async function resize(page: Page, size: { width: number; height: number }, all: Locator[], markers: number): Promise<void> {
  await page.setViewportSize(size);
  await settledAnimations(page);
  await steady(page, all, markers);
}

/**
 * The window, and every box on the page that scrolls (a dialog's body, a drawer, an order panel's lines, the pad's menu grid, a table
 * sideways), back at its top and its start: each picture starts from the same place, so the English and the Amharic one show the same part
 * of the screen, and only what must move is moved after. A box left scrolled by an earlier step (the menu grid, whose first row then lost
 * its photos under the category bar) is put back too, not only those around the targets.
 */
async function toTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    for (const element of Array.from(document.querySelectorAll("*"))) {
      if (element.scrollTop !== 0 || element.scrollLeft !== 0) element.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  });
}

/** Scrolls `target` up to `margin` px above the foot of every box that scrolls it: as little as brings its foot into view. */
async function scrollAbove(target: Locator, margin: number): Promise<void> {
  await target.evaluate((element, margin) => {
    const html = element as HTMLElement;
    const before = html.style.scrollMarginBottom;
    html.style.scrollMarginBottom = `${margin}px`;
    html.scrollIntoView({ block: "end", inline: "nearest", behavior: "instant" });
    html.style.scrollMarginBottom = before;
  }, margin);
}

/** Of the ones scrolling moves (not those in a bar), the one whose foot is lowest. */
function lowestOf(scene: Scene): number | null {
  let best: number | null = null;
  for (const [i, { box, pinned }] of scene.seen.entries()) {
    if (pinned) continue;
    if (best === null || box.y + box.height > scene.seen[best].box.y + scene.seen[best].box.height) best = i;
  }
  return best;
}

/** Room kept under the lowest one when the screen is scrolled back up (`scrollBack`): its ring and a little air. */
const BREATH = 16;

/**
 * Scrolls each box that scrolls one of `all` (the window first) back up as far as it goes with every one of them still whole and clear of
 * the bars, the lowest `BREATH` px above the window's foot: what is above the first marker (the page's heading, a dialog's title) shows
 * whenever the window has room for it. A binary search on each box's scroll offset.
 */
async function scrollBack(page: Page, all: Locator[], markers: number): Promise<Scene> {
  const handles = await Promise.all(all.map((target) => target.elementHandle()));
  let count = 0;
  try {
    count = await page.evaluate((elements) => {
      const scrollers: Element[] = [];
      const root = document.scrollingElement ?? document.documentElement;
      if (root.scrollTop > 0) scrollers.push(root);
      for (const element of elements) {
        for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
          if (parent.scrollTop > 0 && !scrollers.includes(parent)) scrollers.push(parent);
        }
      }
      scrollers.forEach((scroller, i) => scroller.setAttribute("data-guide-scroller", String(i)));
      return scrollers.length;
    }, handles);
  } finally {
    await Promise.all(handles.map((handle) => handle.dispose()));
  }
  const good = (scene: Scene) =>
    trouble(scene, markers).length === 0 && scene.seen.every(({ box, pinned }) => pinned || box.y + box.height <= scene.bottom - BREATH);
  try {
    for (let i = 0; i < count; i++) {
      const scroller = page.locator(`[data-guide-scroller="${i}"]`);
      const set = (top: number) => scroller.evaluate((element, top) => element.scrollTo({ top, behavior: "instant" }), top);
      const start = await scroller.evaluate((element) => element.scrollTop);
      let low = 0;
      let high = start;
      while (high - low > 4) {
        const middle = Math.floor((low + high) / 2);
        await set(middle);
        if (good(await survey(page, all))) high = middle;
        else low = middle + 1;
      }
      await set(low);
      if (!good(await survey(page, all))) await set(high);
    }
  } finally {
    await page.evaluate(() => document.querySelectorAll("[data-guide-scroller]").forEach((element) => element.removeAttribute("data-guide-scroller")));
  }
  return survey(page, all);
}

/** The room a window made taller to show its markers whole also gets for what is above them. */
const CONTEXT = 120;
/** How tall a window grows, with the screen kept at its top, before the screen is scrolled instead (a square picture at tablet width). */
const SOFT_HEIGHT = 1180;

/**
 * Brings each of `all` (the markers, then what `show` keeps) whole into the window and clear of the bars pinned to its edges, and answers
 * where they stand; throws, naming the marker, when one cannot be. Every picture starts with the screen at its top (`toTop`), so the
 * English and the Amharic picture show the same part of the screen, and a picture that is right there is taken there. Otherwise, in rounds:
 *  - the window widened (up to 1365 px) while one is cut at a side;
 *  - the window made taller (up to 1180 px) when that is all the lowest one needs, the screen still at its top, so the page's heading stays;
 *  - else the screen scrolled only as far as the lowest one needs to clear the window's foot (and the bars along it) by 32 px, and when
 *    that hides the highest, the window made taller by what is missing and 120 px more (up to 2400 px), and the screen scrolled from its
 *    top again.
 * Each one still hidden is then scrolled into view on its own; last, the screen is scrolled back up as far as every one stays whole
 * (`scrollBack`).
 */
async function fit(page: Page, all: Locator[], markers: number, label: string): Promise<Scene> {
  const ok = (scene: Scene) => trouble(scene, markers).length === 0;
  await toTop(page);
  let scene = await survey(page, all);
  let grows = true;
  for (let round = 0; round < 10 && !ok(scene); round++) {
    const size = page.viewportSize() ?? { width: 1180, height: 820 };
    const { sideways, upright } = missing(scene);
    if (sideways > SLACK && size.width < MAX_WIDTH) {
      await resize(page, { width: Math.min(MAX_WIDTH, size.width + Math.ceil(sideways) + 24), height: size.height }, all, markers);
      await toTop(page);
      scene = await survey(page, all);
      continue;
    }
    // a little taller with the screen at its top, when that is enough; a box that does not follow the window's height (one of fixed height
    // that scrolls inside) is scrolled instead
    const taller = size.height + Math.ceil(upright) + MARGIN;
    if (grows && upright > SLACK && taller <= SOFT_HEIGHT) {
      await resize(page, { width: size.width, height: taller }, all, markers);
      await toTop(page);
      const grown = await survey(page, all);
      if (missing(grown).upright < upright - 1) {
        scene = grown;
        continue;
      }
      await resize(page, size, all, markers);
      await toTop(page);
      scene = await survey(page, all);
      grows = false;
    }
    const lowest = lowestOf(scene);
    if (lowest === null) break;
    await scrollAbove(all[lowest], size.height - scene.bottom + MARGIN);
    scene = await survey(page, all);
    const left = missing(scene).upright;
    if (ok(scene) || left <= SLACK || size.height >= MAX_HEIGHT) break;
    // with room for what is above the highest too (the place's intro, a column's heading), which `scrollBack` brings in
    await resize(page, { width: size.width, height: Math.min(MAX_HEIGHT, size.height + Math.ceil(left) + MARGIN + CONTEXT) }, all, markers);
    await toTop(page);
    scene = await survey(page, all);
  }
  if (!ok(scene)) {
    for (const [i, seen] of scene.seen.entries()) {
      if (hidden(seen)) await all[i].evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    }
    scene = await survey(page, all);
  }
  const left = trouble(scene, markers);
  if (left.length > 0) throw new Error(`${label}: ${left.join("; ")}`);
  return scrollBack(page, all, markers);
}

/**
 * The card each marker sits in (its list item, article, or table row), when the card is short enough to keep whole beside it: a picture
 * then never cuts a marker's own card at its foot (the red "why waiting" line under a count, a batch's people). At most 45% of the window
 * tall; one per card.
 */
async function cardsOf(page: Page, targets: Locator[]): Promise<Locator[]> {
  const height = page.viewportSize()?.height ?? 820;
  const cards: Locator[] = [];
  const seen: Box[] = [];
  for (const target of targets) {
    const card = target.locator("xpath=ancestor::*[self::li or self::article or self::tr or @role='listitem' or @role='row' or @role='article'][1]");
    if ((await card.count()) !== 1 || !(await card.isVisible())) continue;
    const box = await card.boundingBox();
    if (!box || box.height > height * 0.45 || seen.some((other) => !moved(other, box))) continue;
    seen.push(box);
    cards.push(card);
  }
  return cards;
}

/**
 * Draws the numbered markers over `targets` at `boxes` (target i gets the number i + 1): a 3 px rounded ring in the brand red, 4 px around
 * the control (kept inside the window: a ring that would run off an edge is drawn along it), and a filled red badge with the white number
 * beside the ring. The badge's place is chosen among ten around the ring: first the four that sit on the ring's own corners, then the middle
 * of its left and right sides, and above and below its two ends. A place is ruled out when it leaves the window, rises above the bars
 * along its top, or lies on another number; and all but ruled out when something else (another control or field, a label, a line of text,
 * another ring) is as near the badge's centre as its own control is, so it is never a guess which control a number belongs to. Of the rest,
 * the one that covers the least text (the values in fields too, and touching a word counts), controls and other rings, and has the most
 * room towards its nearest neighbour. One fixed overlay (#guide-marks) that no pointer reaches.
 */
async function draw(page: Page, targets: Locator[], boxes: Box[], barFoot: number): Promise<void> {
  const handles = await Promise.all(targets.map((target) => target.elementHandle()));
  try {
    await page.evaluate(
      ({ elements, boxes, colour, badge, barFoot }) => {
        type Rect = { left: number; top: number; right: number; bottom: number };
        type Thing = { rect: Rect; element: Element; kind: "text" | "field" | "control" };
        const width = document.documentElement.clientWidth;
        const height = document.documentElement.clientHeight;
        const overlap = (a: Rect, b: Rect) =>
          Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        const away = (x: number, y: number, r: Rect) => Math.hypot(Math.max(0, r.left - x, x - r.right), Math.max(0, r.top - y, y - r.bottom));
        const grow = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by });
        const boxRect = (b: { x: number; y: number; width: number; height: number }): Rect => ({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height });
        const showing = (r: Rect) => r.right > 0 && r.bottom > 0 && r.left < width && r.top < height;
        // painted at that point (not under a dialog's backdrop, a bar or a drawer)
        const onTop = (element: Element, r: Rect) => {
          const x = Math.min(Math.max((r.left + r.right) / 2, 0), width - 1);
          const y = Math.min(Math.max((r.top + r.bottom) / 2, 0), height - 1);
          const hit = document.elementFromPoint(x, y);
          return hit !== null && (hit === element || element.contains(hit) || hit.contains(element));
        };

        // what a number must keep off and stay clear of: each line of text a reader sees (not a reader-only one), each field (its value
        // is text to keep off too), each control
        const things: Thing[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (!node.nodeValue?.trim() || !parent || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const holder = parent.getBoundingClientRect();
          if (holder.width < 2 || holder.height < 2) continue;
          range.selectNodeContents(node);
          for (const line of Array.from(range.getClientRects())) {
            if (line.width >= 1 && line.height >= 1 && showing(line) && onTop(parent, line)) things.push({ rect: line, element: parent, kind: "text" });
          }
        }
        for (const element of Array.from(
          document.querySelectorAll(
            'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="combobox"], [role="link"], [role="textbox"], [contenteditable="true"]',
          ),
        )) {
          if (!element.checkVisibility({ visibilityProperty: true })) continue;
          const rect = element.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2 || !showing(rect) || !onTop(element, rect)) continue;
          const tag = element.tagName.toLowerCase();
          const typed = tag === "input" ? ((element as HTMLInputElement).type ?? "text") : "";
          const field = tag === "select" || tag === "textarea" || element.getAttribute("role") === "textbox" || (tag === "input" && !["checkbox", "radio", "button", "submit", "reset", "range"].includes(typed));
          // a field drawn inside a frame of its own (the search box with its icon) is as large as the frame
          const frame = element.parentElement;
          const held = frame?.getBoundingClientRect();
          const framed =
            field && frame && held && getComputedStyle(frame).borderTopWidth !== "0px" && held.height <= rect.height + 16 && frame.querySelectorAll("input, select, textarea, button").length === 1;
          things.push({ rect: framed ? held : rect, element, kind: field ? "field" : "control" });
        }

        const rings: Rect[] = boxes.map((box) => ({
          left: Math.max(box.x - 4, 0),
          top: Math.max(box.y - 4, 0),
          right: Math.min(box.x + box.width + 4, width),
          bottom: Math.min(box.y + box.height + 4, height),
        }));
        const placed: Rect[] = [];
        const layer = document.createElement("div");
        layer.id = "guide-marks";
        layer.setAttribute("aria-hidden", "true");
        Object.assign(layer.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "2147483647" });

        boxes.forEach((_, i) => {
          const ring = rings[i];
          const own = elements[i];
          // what belongs to this marker: its control and what is in it, the labels that name it, and a box around it hardly bigger
          const named: Element[] = [own];
          if ("labels" in own && (own as HTMLInputElement).labels) named.push(...Array.from((own as HTMLInputElement).labels ?? []));
          for (const id of (own.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean)) {
            const label = document.getElementById(id);
            if (label) named.push(label);
          }
          const area = Math.max(1, (ring.right - ring.left) * (ring.bottom - ring.top));
          const mine = (element: Element) =>
            named.some((n) => n === element || n.contains(element)) ||
            (element.contains(own) && element.getBoundingClientRect().width * element.getBoundingClientRect().height <= area * 3);
          // the other rings, less one around this one (a card marked with a button in it): the button's number belongs inside the card
          const near = rings.filter(
            (other, j) => j !== i && !(other.left <= ring.left && other.top <= ring.top && other.right >= ring.right && other.bottom >= ring.bottom),
          );
          // and the ones around it: the number may sit inside such a ring or outside it, but on its line it would read as that ring's own
          const around = rings.filter((other, j) => j !== i && !near.includes(other));
          const neighbours = things.filter((thing) => !mine(thing.element)).map((thing) => thing.rect).concat(near);
          const floor = boxes[i].y >= barFoot ? barFoot + 2 : 2;
          const middle = (ring.top + ring.bottom) / 2 - badge / 2;
          const reach = 6;
          // [x, y, where: on the ring's own corner, beside its side, or above or below it]
          const spots: [number, number, "corner" | "side" | "end"][] = [
            [ring.left - badge + reach, ring.top - badge + reach, "corner"],
            [ring.right - reach, ring.top - badge + reach, "corner"],
            [ring.left - badge + reach, ring.bottom - reach, "corner"],
            [ring.right - reach, ring.bottom - reach, "corner"],
            [ring.left - badge - 2, middle, "side"],
            [ring.right + 2, middle, "side"],
            [ring.left, ring.top - badge - 2, "end"],
            [ring.right - badge, ring.top - badge - 2, "end"],
            [ring.left, ring.bottom + 2, "end"],
            [ring.right - badge, ring.bottom + 2, "end"],
          ];
          let best: { x: number; y: number; score: number } | null = null;
          spots.forEach(([along, y, where], order) => {
            // a place above or below a ring that runs to the window's side slides in along it (a strip as wide as the window)
            const x = where === "end" ? Math.min(Math.max(along, 2), width - badge - 2) : along;
            const spot: Rect = { left: x, top: y, right: x + badge, bottom: y + badge };
            if (spot.left < 2 || spot.right > width - 2 || spot.top < floor || spot.bottom > height - 2) return;
            let score = order * 10 + (where === "corner" ? 0 : 80);
            // touching counts: each thing a pixel larger
            for (const thing of things) {
              const covered = overlap(spot, grow(thing.rect, 1));
              if (covered <= 0) continue;
              if (thing.kind === "control" && mine(thing.element)) continue;
              // on its own field's edge a number hides nothing: only the value inside counts
              if (thing.element === own && overlap(spot, grow(boxRect(boxes[i]), -8)) <= 0) continue;
              score += thing.kind === "control" ? 150 + 2 * covered : 200 + 3 * covered;
            }
            for (const other of near) {
              const covered = overlap(spot, other);
              if (covered > 0) score += 300 + 4 * covered;
            }
            for (const other of around) {
              if (overlap(spot, other) > 0 && overlap(spot, grow(other, -3)) < badge * badge) score += 1_500;
            }
            for (const number of placed) if (overlap(grow(spot, 6), number) > 0) score += 100_000;
            // the nearest thing to the badge's centre must be its own control: otherwise which control it numbers is a guess
            const cx = x + badge / 2;
            const cy = y + badge / 2;
            const self = away(cx, cy, ring);
            const nearest = neighbours.reduce((least, rect) => Math.min(least, away(cx, cy, rect)), Infinity);
            if (nearest < self + 6) score += 5_000;
            // and of the rest, the one with the most room towards its nearest neighbour
            score -= 4 * Math.min(nearest - self, 30);
            if (!best || score < best.score) best = { x, y, score };
          });
          // no place inside the window (a control filling it): on the ring's corner, kept in the window
          const chosen: { x: number; y: number } = best ?? {
            x: Math.min(Math.max(ring.left - badge / 2, 2), width - badge - 2),
            y: Math.min(Math.max(ring.top - badge / 2, floor), height - badge - 2),
          };
          placed.push({ left: chosen.x, top: chosen.y, right: chosen.x + badge, bottom: chosen.y + badge });

          const outline = document.createElement("div");
          Object.assign(outline.style, {
            position: "absolute",
            left: `${ring.left}px`,
            top: `${ring.top}px`,
            width: `${ring.right - ring.left}px`,
            height: `${ring.bottom - ring.top}px`,
            border: `3px solid ${colour}`,
            borderRadius: "10px",
            boxSizing: "border-box",
            boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.85)",
            zIndex: "1",
          });
          const number = document.createElement("div");
          number.textContent = String(i + 1);
          Object.assign(number.style, {
            position: "absolute",
            left: `${chosen.x}px`,
            top: `${chosen.y}px`,
            width: `${badge}px`,
            height: `${badge}px`,
            borderRadius: "9999px",
            background: colour,
            color: "#ffffff",
            border: "2px solid #ffffff",
            boxSizing: "border-box",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            font: "700 14px/1 Inter, system-ui, sans-serif",
            // every number above every ring, so a ring drawn later never covers the number of a control beside it
            zIndex: "2",
          });
          layer.append(outline, number);
        });
        document.body.append(layer);
      },
      { elements: handles, boxes, colour: MARK_COLOUR, badge: BADGE, barFoot },
    );
  } finally {
    await Promise.all(handles.map((handle) => handle.dispose()));
  }
}

const moved = (a: Box, b: Box) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) > 1;

/**
 * Draws the numbered markers over `targets` (target i gets the number i + 1), once the screen has stopped moving and every target, and
 * every control `show` keeps, is whole in the window and clear of the bars pinned to its edges (`fit`: the screen from its top, the window
 * widened or made taller, the screen scrolled, as each picture needs); throws, naming the marker, when one cannot be. A marker's own card
 * (`cardsOf`) is kept whole too when the window has room for it. The marks are drawn, the screen looked at again, and drawn anew where a
 * control has moved since (a part that loaded late beside it).
 */
export async function mark(page: Page, targets: Locator[], options: ShotOptions & { label?: string } = {}): Promise<void> {
  await unmark(page);
  if (targets.length === 0) return;
  const markers = targets.length;
  const label = options.label ?? "guide picture";
  let all = [...targets, ...(options.show ?? [])];
  await steady(page, all, markers);
  let scene: Scene | null = null;
  const cards = await cardsOf(page, targets);
  if (cards.length > 0) {
    const size = page.viewportSize();
    try {
      scene = await fit(page, [...all, ...cards], markers, label);
      all = [...all, ...cards];
    } catch {
      if (size) await page.setViewportSize(size);
    }
  }
  scene ??= await fit(page, all, markers, label);
  for (let attempt = 0; attempt < 3; attempt++) {
    const drawn = scene.seen.slice(0, markers).map(({ box }) => box);
    await draw(page, targets, drawn, scene.top);
    const now = await survey(page, all);
    const left = trouble(now, markers);
    if (left.length > 0) {
      // something above the controls loaded meanwhile and pushed them away: framed again, and refused only when that keeps happening
      if (attempt === 2) throw new Error(`${label}: ${left.join("; ")} (once the markers were drawn)`);
      await unmark(page);
      await steady(page, all, markers);
      scene = await fit(page, all, markers, label);
      continue;
    }
    if (!now.seen.slice(0, markers).some(({ box }, i) => moved(box, drawn[i]))) return;
    scene = now;
    await unmark(page);
  }
}

/** Takes the markers away. */
export async function unmark(page: Page): Promise<void> {
  await page.evaluate(() => document.getElementById("guide-marks")?.remove());
}

/**
 * One picture of a guide: waits for each target (and each control `show` keeps) to show, for the fonts and for every animation to end,
 * draws the markers (`mark`), saves the viewport to test-results/screens/guide/<locale>/<guide>/<name>.png and takes the markers away. A
 * window `mark` widened or made taller for this picture is put back as it was.
 */
export async function shoot(page: Page, locale: GuideLocale, guide: string, name: string, targets: Locator[], options: ShotOptions = {}): Promise<void> {
  const label = `${guide}/${name} (${locale})`;
  const show = options.show ?? [];
  for (const [i, target] of targets.entries()) {
    await expect(target, `${label}: marker ${i + 1} shows`).toBeVisible({ timeout: 30_000 });
  }
  for (const [i, shown] of show.entries()) {
    await expect(shown, `${label}: shown ${i + 1} shows`).toBeVisible({ timeout: 30_000 });
  }
  await fontsReady(page);
  await settledAnimations(page);
  const size = page.viewportSize();
  try {
    await mark(page, targets, { show, label });
    const folder = path.join(SHOTS, locale, guide);
    mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: path.join(folder, `${name}.png`) });
    await unmark(page);
  } finally {
    const now = page.viewportSize();
    if (size && now && (now.width !== size.width || now.height !== size.height)) await page.setViewportSize(size);
  }
}
