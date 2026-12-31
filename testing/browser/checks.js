/**
 * Checks for a card's test pages. A page runs its checks in an async
 * function passed to runChecks(); the results go into <pre id="report">,
 * whose data-result is "pass" or "fail" (read by run.py). Name every check
 * by its ID in the card's tests/SPEC.md: check("K-1 tile", ok, message).
 */

const problems = [];
const passed = [];
window.addEventListener("error", (ev) =>
  problems.push(`Page error: ${ev.message} (${ev.filename}:${ev.lineno})`),
);
window.addEventListener("unhandledrejection", (ev) =>
  problems.push(`Unhandled promise rejection: ${ev.reason}`),
);
const consoleError = console.error;
console.error = (...args) => {
  problems.push(`console.error: ${args.join(" ")}`);
  consoleError(...args);
};
// The card warns instead of failing when it cannot style a part; a test fails on it
const consoleWarn = console.warn;
console.warn = (...args) => {
  problems.push(
    `console.warn: ${args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : a)).join(" ")}`,
  );
  consoleWarn(...args);
};

window.check = (title, ok, message) =>
  ok ? passed.push(`${title}: ${message}`) : problems.push(`${title}: ${message}`);
window.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Elements matching a selector anywhere inside an element and its shadow roots. */
window.deep = (el, selector) => {
  const roots = [el, ...(el.shadowRoot ? [el.shadowRoot] : [])];
  const out = [];
  for (const root of roots) {
    out.push(...root.querySelectorAll(selector));
    for (const child of root.querySelectorAll("*")) if (child.shadowRoot) out.push(...deep(child, selector));
  }
  return [...new Set(out)];
};

window.textOf = (el) => el?.textContent.replace(/\s+/g, " ").trim();
window.shown = (el) =>
  !!el && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden";

/** The same values: an object's keys in any order, a list's in its own. */
window.same = (a, b) => {
  const sorted = (value) =>
    Array.isArray(value)
      ? value.map(sorted)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, sorted(value[key])]),
          )
        : value;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
};

/** Wait until test() is true (up to ms), and return whether it became true. */
window.until = async (test, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await test()) return true;
    } catch {
      // not there yet
    }
    await wait(20);
  }
  return false;
};

/** Put an element on the page, in a cell of a size (px, or a CSS height). */
window.place = (title, element, { width = 420, height } = {}) => {
  const figure = document.createElement("figure");
  figure.innerHTML = "<figcaption></figcaption>";
  figure.firstChild.textContent = title;
  const cell = document.createElement("div");
  cell.style.cssText = `width:${width}px${height ? `;height:${typeof height === "number" ? `${height}px` : height}` : ""}`;
  cell.append(element);
  figure.append(cell);
  document.getElementById("cards").append(figure);
  return element;
};

/** Add the card to the page. */
window.placeCard = (title, config, hass, size) => {
  const card = document.createElement(window.cardType);
  card.setConfig({ type: `custom:${window.cardType}`, ...config });
  card.hass = hass;
  return place(title, card, size);
};

/** Add one feature on its own (as in a plain tile card) to the page. */
window.placeFeature = (config, hass, entity_id) => {
  const element = document.createElement(config.type.replace("custom:", ""));
  element.setConfig(config);
  element.hass = hass;
  element.context = { entity_id };
  return place(config.type, element);
};

/**
 * Add an editor to the page. What it saves goes into sent, and is handed
 * back to it, as Home Assistant does.
 */
window.placeEditor = (element, config, hass) => {
  element.sent = [];
  element.addEventListener("config-changed", (ev) => {
    element.sent.push(ev.detail.config);
    element.setConfig(ev.detail.config);
  });
  element.hass = hass;
  element.setConfig(config);
  return place(element.localName, element, { width: 520 });
};

/** A grid cell's height for rows (Home Assistant's sections: 56 px rows, 8 px apart). */
window.rowsHeight = (rows) => rows * 56 + (rows - 1) * 8;

// Parts of a card
window.tileOf = (card) => deep(card, "hui-tile-card")[0];
/** The features the card shows now: its own, not Home Assistant's features inside one of them. */
window.featuresShown = (card) => {
  const all = deep(tileOf(card), "hui-card-feature");
  const inner = new Set(all.flatMap((el) => deep(el, "hui-card-feature").filter((other) => other !== el)));
  return all.filter((el) => !inner.has(el) && el.getClientRects().length);
};
window.tileEditorOf = (editor) => deep(editor, "*").find((el) => /tile(-card)?-editor$/.test(el.localName));

/** The calls made since a mark (hass.calls.length). */
window.callsSince = (hass, mark) => hass.calls.slice(mark);

/** A color as rgb(r, g, b), as computed styles show it. */
window.rgb = (color) => {
  const probe = document.createElement("span");
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
};

/** The WCAG contrast ratio of a text color (alpha blended) on a background color. */
window.contrast = (text, background) => {
  const parse = (c) => {
    const probe = document.createElement("canvas").getContext("2d");
    probe.fillStyle = rgb(c);
    const v = probe.fillStyle;
    const m = v.match(/-?[\d.]+(?:e-?\d+)?/g);
    // color(srgb r g b), as color-mix() gives it, has its parts from 0 to 1
    if (v.startsWith("color(srgb ")) return [...m.slice(0, 3).map((part) => part * 255), Number(m[3] ?? 1)];
    return v.startsWith("#") ? [...v.slice(1).match(/../g).map((h) => parseInt(h, 16)), 1] : [m[0], m[1], m[2], m[3] ?? 1].map(Number);
  };
  const lum = ([r, g, b]) => {
    const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const bg = parse(background), [r, g, b, a] = parse(text);
  const fg = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
  const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

window.runChecks = (checks) => {
  setTimeout(async () => {
    try {
      await Promise.race([customElements.whenDefined(window.cardType), wait(5000)]);
      if (!customElements.get(window.cardType)) throw new Error(`${window.cardType} did not load`);
      await checks();
    } catch (err) {
      problems.push(`Checks failed: ${err.message} ${err.stack}`);
    }
    if (!passed.length && !problems.length) problems.push("The page checked nothing");
    const report = document.getElementById("report");
    report.dataset.result = problems.length ? "fail" : "pass";
    report.textContent = [...problems.map((p) => `FAIL ${p}`), ...passed.map((p) => `ok   ${p}`)].join("\n");
  }, 300);
};
