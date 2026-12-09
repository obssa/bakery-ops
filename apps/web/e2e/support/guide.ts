import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { fontsReady, settledAnimations } from "./a11y";

// The pictures of the in-app Help guides (ADR 0034, decision 4): a screen at 1180 x 820, in English and in Amharic, with numbered markers
// (1, 2, 3, ...) over the controls the guide's text names, in that order. CI makes them and uploads test-results/screens/ as the "screens"
// artifact; the owner reviews them and commits them. Every label a spec looks for comes from the message files by key (`msg`, `fmt`,
// `pattern`), so a guide's spec follows the screens' words in both languages.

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

async function boxesOf(targets: Locator[]): Promise<Box[]> {
  const boxes: Box[] = [];
  for (const [i, target] of targets.entries()) {
    const box = await target.boundingBox();
    if (!box) throw new Error(`marker ${i + 1} has no box on the page (${String(target)})`);
    boxes.push(box);
  }
  return boxes;
}

/** How far below the top edge the topmost marked control is scrolled: room for its label, little enough that a sticky footer covers nothing. */
const MARGIN = 32;

/**
 * Draws the numbered markers over `targets` (target i gets the number i + 1): a 3 px rounded ring in the brand red, 4 px around the control,
 * and a filled red badge with the white number at the ring's top-left corner, kept inside the viewport. One fixed overlay (#guide-marks) that
 * no pointer reaches. The first target is scrolled into view first; when the targets do not all fit in the viewport, or the topmost sits
 * against the top edge, the topmost is scrolled to 32 px below the top (its scrolling parents too, a drawer's included), so its label shows.
 */
export async function mark(page: Page, targets: Locator[]): Promise<void> {
  await unmark(page);
  if (targets.length === 0) return;
  await targets[0].scrollIntoViewIfNeeded();
  let boxes = await boxesOf(targets);
  const viewport = page.viewportSize() ?? { width: 1180, height: 820 };
  const top = boxes.reduce((best, b, i) => (b.y < boxes[best].y ? i : best), 0);
  const outside = boxes.some((b) => b.y < 0 || b.y + b.height > viewport.height);
  if (outside || boxes[top].y < MARGIN) {
    // scroll-margin-top holds in every scrolling parent (a dialog's, a drawer's, the page's), so the control's label and the heading above
    // it stay in the picture; window.scrollBy only moved the window
    await targets[top].evaluate((element, margin) => {
      const html = element as HTMLElement;
      const before = html.style.scrollMarginTop;
      html.style.scrollMarginTop = `${margin}px`;
      html.scrollIntoView({ block: "start" });
      html.style.scrollMarginTop = before;
    }, MARGIN);
    boxes = await boxesOf(targets);
  }
  await page.evaluate(
    ({ boxes, colour }) => {
      const layer = document.createElement("div");
      layer.id = "guide-marks";
      layer.setAttribute("aria-hidden", "true");
      Object.assign(layer.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "2147483647" });
      const width = window.innerWidth;
      const height = window.innerHeight;
      const badge = 26;
      boxes.forEach((box, i) => {
        const ring = document.createElement("div");
        const left = box.x - 4;
        const top = box.y - 4;
        Object.assign(ring.style, {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${box.width + 8}px`,
          height: `${box.height + 8}px`,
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
          left: `${Math.min(Math.max(left - badge / 2, 2), width - badge - 2)}px`,
          top: `${Math.min(Math.max(top - badge / 2, 2), height - badge - 2)}px`,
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
        layer.append(ring, number);
      });
      document.body.append(layer);
    },
    { boxes, colour: MARK_COLOUR },
  );
}

/** Takes the markers away. */
export async function unmark(page: Page): Promise<void> {
  await page.evaluate(() => document.getElementById("guide-marks")?.remove());
}

/**
 * One picture of a guide: waits for each target to show, for the fonts and for every animation to end, draws the markers, saves the
 * viewport to test-results/screens/guide/<locale>/<guide>/<name>.png and takes the markers away.
 */
export async function shoot(page: Page, locale: GuideLocale, guide: string, name: string, targets: Locator[]): Promise<void> {
  for (const [i, target] of targets.entries()) {
    await expect(target, `${guide}/${name} (${locale}): marker ${i + 1} shows`).toBeVisible({ timeout: 30_000 });
  }
  await fontsReady(page);
  await settledAnimations(page);
  await mark(page, targets);
  const folder = path.join(SHOTS, locale, guide);
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, `${name}.png`) });
  await unmark(page);
}
