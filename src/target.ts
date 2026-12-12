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

// Only auto-send stable IDs and uniquely addressable semantic targets. A positional
// fallback can distinguish siblings now but cannot survive a list reorder.
export function confident(target: Mark) {
  const { locator, label, role } = target;
  if (/^(#|\[data-)/.test(locator) && !locator.includes(" > ")) return true;
  return (
    !locator.includes("nth-of-type") &&
    ["heading", "link", "button"].includes(role) &&
    label !== role &&
    label !== "a" &&
    !/^h[1-6]$/.test(label)
  );
}
