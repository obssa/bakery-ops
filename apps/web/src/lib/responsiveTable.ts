"use client";

import { useEffect, useState, type RefObject } from "react";

// The admin tables on a phone and a tablet (ADR 0033): every table of the kit (components/admin/kit.tsx TableCard and InnerTable) takes
// one of two shapes from the room its box really has, not from the window:
//
// - the table, when it fits or nearly does: a box that scrolls sideways for the rest, with the first column held in place (globals.css
//   `.rtable`), so the row's name never scrolls away;
// - cards ("stacked"), when the box is clearly narrower than the table needs (under 80 % of its minimum width, and always under 560 px):
//   each row is a card, its first cell the card's title, every other cell a line "<column>: <value>" (the column's name read from the
//   table's own header, so no screen has to repeat it), a cell of buttons the card's last line. A phone gets cards; a tablet held upright
//   gets cards for the wide tables of figures and the table for the narrow ones.
//
// In cards the table, its rows and its cells are drawn as blocks, which some browsers take as "not a table" for readers: the hook then
// gives each part its role explicitly (table, rowgroup, row, columnheader, rowheader, cell), so a reader still hears a table with its
// headers, and takes them away again when the table is drawn as a table.

/** The box is under this share of the table's minimum width: cards. */
const STACK_SHARE = 0.8;
/** Under this width a table is always cards. */
const STACK_FLOOR = 560;

/** Whether a table of `minWidth` px in a box of `boxWidth` px is drawn as cards. */
export function shouldStack(boxWidth: number, minWidth: number): boolean {
  if (boxWidth <= 0) return false;
  return boxWidth < STACK_FLOOR || boxWidth < minWidth * STACK_SHARE;
}

type CellKind = "title" | "actions" | "empty" | "value";

/** The visible name of a header cell: its text without what only readers hear, or "" for a column without a drawn name (the actions'). */
function headerName(th: Element): string {
  const clone = th.cloneNode(true) as Element;
  for (const hidden of Array.from(clone.querySelectorAll(".sr-only, [aria-hidden='true']"))) hidden.remove();
  return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** A cell that holds only buttons, links or a menu, and no words of its own (a row's actions). */
function onlyControls(cell: Element): boolean {
  if (!cell.querySelector("button, a[href], [role='button']")) return false;
  const clone = cell.cloneNode(true) as Element;
  for (const control of Array.from(clone.querySelectorAll("button, a[href], [role='button'], .sr-only"))) control.remove();
  return (clone.textContent ?? "").trim() === "";
}

/** Labels every body and footer cell with its column's name and its kind, and gives the parts their roles when `stacked`. */
export function labelTable(table: HTMLTableElement, stacked: boolean): void {
  const head = table.tHead?.rows[0];
  const names: string[] = [];
  if (head) {
    for (const th of Array.from(head.cells)) {
      const name = headerName(th);
      for (let i = 0; i < th.colSpan; i += 1) names.push(i === 0 ? name : "");
    }
  }
  const role = (el: Element, value: string) => {
    if (stacked) el.setAttribute("role", value);
    else if (el.getAttribute("data-rtable-role") === "1") el.removeAttribute("role");
    if (stacked) el.setAttribute("data-rtable-role", "1");
    else el.removeAttribute("data-rtable-role");
  };
  role(table, "table");
  for (const group of [table.tHead, ...Array.from(table.tBodies), table.tFoot]) {
    if (!group) continue;
    role(group, "rowgroup");
    for (const row of Array.from(group.rows)) {
      role(row, "row");
      let column = 0;
      let titled = false;
      for (const cell of Array.from(row.cells)) {
        const isHead = group === table.tHead;
        if (isHead) {
          role(cell, "columnheader");
          column += cell.colSpan;
          continue;
        }
        let kind: CellKind = "value";
        if (cell.colSpan >= Math.max(2, names.length)) kind = "empty";
        else if (!titled && (cell.tagName === "TH" || column === 0)) kind = "title";
        // a cell of buttons under a column with no drawn name is the row's actions; under a named column (a roster's day) it keeps its label
        else if (onlyControls(cell) && (names[column] ?? "") === "") kind = "actions";
        if (kind === "title") titled = true;
        cell.setAttribute("data-cell", kind);
        const label = kind === "value" ? (names[column] ?? "") : "";
        if (label) cell.setAttribute("data-label", label);
        else cell.removeAttribute("data-label");
        role(cell, cell.tagName === "TH" ? "rowheader" : "cell");
        column += cell.colSpan;
      }
    }
  }
}

/**
 * Watches a table's box: `stacked` when it is drawn as cards (above), `scrolls` when, drawn as a table, it is wider than its box (the box
 * then takes the keyboard focus, so the arrow keys reach the columns past the edge). Keeps the cells' labels up to date as rows come and go.
 */
export function useResponsiveTable(box: RefObject<HTMLElement | null>): { stacked: boolean; scrolls: boolean } {
  const [state, setState] = useState({ stacked: false, scrolls: false });
  useEffect(() => {
    const el = box.current;
    const tbl = el?.querySelector<HTMLTableElement>(":scope > table") ?? null;
    if (!el || !tbl || typeof ResizeObserver === "undefined") return;
    let stacked = false;
    // the table's own minimum width (its min-w class), read once from its style while it is drawn as a table: what it needs to be one
    const wasStacked = el.hasAttribute("data-stacked");
    if (wasStacked) el.removeAttribute("data-stacked");
    const minWidth = Number.parseInt(getComputedStyle(tbl).minWidth, 10) || 0;
    if (wasStacked) el.setAttribute("data-stacked", "");
    const measure = () => {
      stacked = shouldStack(el.clientWidth, minWidth);
      const scrolls = !stacked && el.scrollWidth > el.clientWidth + 1;
      labelTable(tbl, stacked);
      setState((now) => (now.stacked === stacked && now.scrolls === scrolls ? now : { stacked, scrolls }));
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    // rows arrive, change and go: label the new cells (only the cells; the observer ignores its own attribute changes)
    let frame = 0;
    const rows = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => labelTable(tbl, stacked));
    });
    rows.observe(tbl, { childList: true, subtree: true, characterData: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      rows.disconnect();
    };
  }, [box]);
  return state;
}
