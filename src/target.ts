const excluded = [
  "form",
  "input",
  "textarea",
  "select",
  "option",
  "[contenteditable]",
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="searchbox"]',
  "[data-review-private]",
  "[data-point-review]",
  "[hidden]",
  '[aria-hidden="true"]',
].join(",");

const controls = "button, a[href], [role=button], [role=link], summary";
const readable = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,img,figcaption,th,td";
const named = "[data-review-id], [data-testid], [id]";

function uniqueSelector(element: Element) {
  const doc = element.ownerDocument;
  for (const key of ["data-review-id", "id", "data-testid"]) {
    const value = element.getAttribute(key);
    if (!value || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value)) continue;
    const selector = key === "id" ? "#" + value : `[${key}="${value}"]`;
    if (doc.querySelectorAll(selector).length === 1) return selector;
  }
  return null;
}

// Anchor to a stable ID where possible. Never copy a class list, href or outerHTML.
function locator(element: Element) {
  const parts: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const anchor = uniqueSelector(node);
    if (anchor) {
      parts.unshift(anchor);
      break;
    }
    const tag = node.localName;
    if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;
    if (
      node.matches("main,nav,header,footer") &&
      node.ownerDocument.querySelectorAll(tag).length === 1
    ) {
      parts.unshift(tag);
      break;
    }
    const siblings = node.parentElement?.children ?? [];
    const peers = Array.from(siblings).filter((child) => child.localName === tag);
    parts.unshift(peers.length > 1 ? `${tag}:nth-of-type(${peers.indexOf(node) + 1})` : tag);
    if (node === element.ownerDocument.body) break;
  }
  const selector = parts.join(" > ");
  return selector.length <= 512 && element.ownerDocument.querySelector(selector) === element
    ? selector
    : null;
}

// Read a short label, skipping hidden icons and any nested private/editable content.
function labelText(element: Element) {
  let text = "";
  function visit(node: Node) {
    if (node.nodeType === 3) text += node.textContent?.slice(0, 120);
    if (node instanceof Element && node.matches(excluded + ",script,style")) return;
    for (const child of Array.from(node.childNodes)) {
      if (text.length >= 120) break;
      visit(child);
    }
  }
  visit(element);
  return text;
}

export function describeTarget(node: Element) {
  if (node.closest(excluded)) return null;
  const element = node.closest(controls) ?? node.closest(readable + "," + named);
  if (!element || element.matches("body, html") || element.closest(excluded)) return null;
  // A layout wrapper with only an id does not identify a spot inside it.
  if (
    element.matches("div,section,main,header,footer,nav,aside,canvas,svg") &&
    !element.matches("[role],[aria-label],[data-review-id],[data-testid]")
  )
    return null;
  const selector = locator(element);
  if (!selector) return null;
  const tag = element.localName;
  const role =
    element.getAttribute("role")?.match(/^[a-z]{1,24}$/)?.[0] ??
    (tag === "a" ? "link" : tag === "summary" ? "button" : /^h[1-6]$/.test(tag) ? "heading" : tag);
  const text = element.matches(controls + "," + readable) ? labelText(element) : "";
  const label =
    (element.getAttribute("aria-label") || element.getAttribute("alt") || text)
      .slice(0, 160)
      .replace(/\S*[?#]\S*/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72) || tag;
  return { role, label, locator: selector };
}

export type Mark = NonNullable<ReturnType<typeof describeTarget>> & {
  route: string;
  atMs: number;
};

// Keep the v1 envelope. A point is a snapshot in viewport CSS pixels, never a CSS selector.
export function isPoint(mark: Pick<Mark, "role" | "locator">) {
  return mark.role === "point" && mark.locator.startsWith("Point (");
}
export function describePoint(node: Element, x: number, y: number) {
  const { innerWidth: w, innerHeight: h, scrollX, scrollY } = window;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    x < 0 ||
    y < 0 ||
    x >= w ||
    y >= h ||
    node.closest(excluded + ",iframe,object,embed")
  )
    return null;
  const row = y < h / 3 ? "Top" : y < (2 * h) / 3 ? "Middle" : "Bottom";
  const col = x < w / 3 ? "left" : x < (2 * w) / 3 ? "center" : "right";
  return {
    role: "point",
    label: row === "Middle" && col === "center" ? "Page center" : row + " " + col,
    locator: `Point (${Math.round(x)}, ${Math.round(y)}) in ${w} × ${h} viewport, scroll (${Math.round(scrollX)}, ${Math.round(scrollY)}) CSS px`,
  };
}

// Keep the exact element while a Live note is pending. Nothing from the DOM is serialized.
export function anchorFor(mark: Mark, pointed?: Element) {
  const node = isPoint(mark) ? pointed : document.querySelector(mark.locator);
  return node ? new WeakRef(node) : undefined;
}

export function liveTarget(
  mark: Mark,
  anchor: WeakRef<Element> | undefined,
  route: string,
): Mark | null {
  // Navigation is part of a review. A different page cannot validate the previous page's DOM.
  if (route !== mark.route) return mark;
  const original = anchor?.deref();
  if (isPoint(mark)) return original?.closest(excluded) ? null : mark;
  const stable = /^(#|\[data-)/.test(mark.locator) && !mark.locator.includes(" > ");
  // An explicit unique ID may survive a rerender. A sibling index alone never proves identity.
  const element = original?.isConnected
    ? original
    : stable
      ? document.querySelector(mark.locator)
      : null;
  if (!element) return null;
  const fresh = describeTarget(element);
  if (!fresh || fresh.label !== mark.label || fresh.role !== mark.role) return null;
  if (stable && fresh.locator !== mark.locator) return null;
  const matches = document.querySelectorAll(fresh.locator);
  if (matches.length !== 1 || matches[0] !== element) return null;
  return { ...mark, locator: fresh.locator };
}
