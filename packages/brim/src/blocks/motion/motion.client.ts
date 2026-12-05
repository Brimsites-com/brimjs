/**
 * What makes `<Motion>` move: marks each `[data-brim-motion]` with `data-brim-motion-in` when it comes into view (its
 * CSS preset then plays), numbers the children of a staggered one, counts up a `count`, and drifts a `parallax` where
 * the browser cannot do it from the scroll itself. Nothing moves in the editor or for a visitor who asked for less
 * motion: everything is shown in its place at once.
 */

import { inEditor } from "../in-editor.client.ts";
import { readNumber } from "./count.ts";

const still = (): boolean => inEditor() || matchMedia("(prefers-reduced-motion: reduce)").matches;

function showAll(): void {
  for (const element of document.querySelectorAll<HTMLElement>("[data-brim-motion]")) {
    element.setAttribute("data-brim-motion-in", "");
  }
  document.documentElement.classList.remove("brim-motion");
}

/** The first number in the element's text counted up from 0, written as it was, in the text node that holds it. */
function countUp(element: HTMLElement): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    const match = /\d(?:[\d.,\u00a0 ]*\d)?/.exec(node.data);
    if (!match) continue;
    const { value, format } = readNumber(match[0]);
    if (!Number.isFinite(value)) return;
    const textNode = node;
    const before = node.data.slice(0, match.index);
    const after = node.data.slice(match.index + match[0].length);
    const duration = Number(element.dataset.duration) || 1600;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      textNode.data = before + format(value * (1 - Math.pow(1 - progress, 3))) + after;
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return;
  }
}

/** A CSS time (`700ms`, `.9s`) in milliseconds, or `fallback`. */
function milliseconds(value: string, fallback: number): number {
  const number = parseFloat(value);
  if (!Number.isFinite(number)) return fallback;
  return value.trim().endsWith("ms") ? number : number * 1000;
}

/**
 * Once it has moved in, the element (or the last of its staggered children) gives its transitions back to the site:
 * `data-brim-motion-done` drops the preset's transition and delay, so a hover the site animates reacts at once.
 */
function finish(element: HTMLElement): void {
  const style = getComputedStyle(element);
  const duration = milliseconds(style.getPropertyValue("--brim-motion-duration"), 700);
  const delay = milliseconds(style.getPropertyValue("--brim-motion-delay"), 0);
  const stagger = element.hasAttribute("data-stagger")
    ? milliseconds(style.getPropertyValue("--brim-motion-stagger"), 0) * Math.max(0, element.children.length - 1)
    : 0;
  setTimeout(() => element.setAttribute("data-brim-motion-done", ""), duration + delay + stagger + 100);
}

/** Parallax for browsers without scroll-driven animations: the same drift, from the element's place in the window. */
function driftWithScroll(elements: HTMLElement[]): void {
  if (elements.length === 0 || CSS.supports("animation-timeline: view()")) return;
  let queued = false;
  const update = () => {
    queued = false;
    for (const element of elements) {
      const box = element.getBoundingClientRect();
      // -1 as it enters at the bottom, 1 as it leaves at the top.
      const progress = Math.max(
        -1,
        Math.min(1, (innerHeight / 2 - (box.top + box.height / 2)) / (innerHeight / 2 + box.height / 2)),
      );
      element.style.translate = `0 calc(var(--brim-motion-distance, 4rem) * ${(-progress).toFixed(3)})`;
    }
  };
  addEventListener(
    "scroll",
    () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();
}

function start(): void {
  const elements = [...document.querySelectorAll<HTMLElement>("[data-brim-motion]:not([data-brim-motion-ready])")];
  if (elements.length === 0) return;
  if (still() || !("IntersectionObserver" in window)) return showAll();

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          if (element.hasAttribute("data-brim-motion-in")) continue;
          element.setAttribute("data-brim-motion-in", "");
          if (element.dataset.brimMotion === "count") countUp(element);
          if (!element.hasAttribute("data-repeat")) {
            observer.unobserve(element);
            if (element.dataset.brimMotion !== "count") finish(element);
          }
        } else if (element.hasAttribute("data-repeat") && entry.boundingClientRect.top > 0) {
          // Out of sight below the window: ready to move in again when scrolled back down to.
          element.removeAttribute("data-brim-motion-in");
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );

  const parallax: HTMLElement[] = [];
  for (const element of elements) {
    element.setAttribute("data-brim-motion-ready", "");
    if (element.hasAttribute("data-stagger")) {
      [...element.children].forEach((child, index) =>
        (child as HTMLElement).style.setProperty("--brim-motion-index", String(index)),
      );
    }
    if (element.dataset.brimMotion === "parallax") parallax.push(element);
    else observer.observe(element);
  }
  driftWithScroll(parallax);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
// Pages Astro swaps in without a reload (its client router) bring new elements.
document.addEventListener("astro:page-load", start);
