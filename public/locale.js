// SlapLab copy by Hiep Pham.
import { vietnamese } from "./vi.js";

const storageKey = "slaplab-language";
const attributes = ["aria-label", "title", "placeholder", "alt"];
const normalize = (value) => value.trim().replace(/\s+/g, " ");
const exact = new Map(Object.entries(vietnamese).map(([key, value]) => [key.toLowerCase(), value]));
const originals = new WeakMap();
const patterns = [
  [/^([123456]\s+)(.+)$/, (_, prefix, label) => prefix + translate(label)],
  [/^(.+) \(([A-Z1-6]|Esc)\)$/, (_, label, key) => `${translate(label)} (${key})`],
  [/^(\d+×) combo$/i, (_, count) => `${count} LIÊN HOÀN`],
  [/^daily slap #(\d+)$/i, (_, day) => `Cú tát hằng ngày #${day}`],
  [/^delete (.+)$/i, (_, name) => `Xóa ${name}`],
  [/^favorite (.+)$/i, (_, name) => `Yêu thích ${name}`],
  [/^rendering (.+)$/i, (_, progress) => `Đang dựng ${progress}`],
  [/^recorded (.+)$/i, (_, time) => `Đã quay ${time}`],
  [/^“(.+)”$/u, (_, quote) => `“${translate(quote)}”`],
  [/^([\p{Extended_Pictographic}\uFE0F\u200D]+\s+)(.+)$/u, (_, icon, label) => icon + translate(label)],
];
let language = "vi";
try {
  if (localStorage.getItem(storageKey) === "en") language = "en";
} catch {}

function translate(value) {
  if (language === "en" || typeof value !== "string") return value;
  const key = normalize(value);
  if (!key) return value;
  let result = exact.get(key.toLowerCase());
  if (result && key === key.toUpperCase()) result = result.toLocaleUpperCase("vi");
  if (!result) {
    for (const [pattern, replacement] of patterns) {
      if (pattern.test(key)) {
        result = key.replace(pattern, replacement);
        break;
      }
    }
  }
  return result && result !== key ? value.replace(value.trim(), result) : value;
}

function localize(node, attribute = "text") {
  const current = attribute === "text" ? node.data : node.getAttribute(attribute);
  if (!current) return;
  let fields = originals.get(node);
  const last = fields?.get(attribute);
  const original = current === last?.rendered ? last.original : current;
  const rendered = translate(original);
  if (rendered !== original || last) {
    if (!fields) originals.set(node, fields = new Map());
    fields.set(attribute, { original, rendered });
  }
  if (rendered === current) return;
  if (attribute === "text") node.data = rendered;
  else node.setAttribute(attribute, rendered);
}

function visit(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.parentElement && !node.parentElement.matches("script,style,textarea,noscript")) localize(node);
  } else if (node.nodeType === Node.ELEMENT_NODE &&
      !node.matches("script,style,textarea,noscript,#slaplab-language")) {
    for (const attr of attributes) localize(node, attr);
    for (const child of node.childNodes) visit(child);
  }
}

const app = document.getElementById("app");
const title = document.querySelector("title");
const switcher = document.createElement("button");
const signature = document.createElement("span");
signature.id = "slaplab-signature";
switcher.id = "slaplab-language";
switcher.type = "button";
function renderLanguage() {
  document.documentElement.lang = language;
  switcher.textContent = language === "vi" ? "VI / EN" : "EN / VI";
  signature.textContent = translate("Copy by Hiep Pham");
  const label = language === "vi" ? "Chuyển sang tiếng Anh" : "Switch to Vietnamese";
  switcher.setAttribute("aria-label", label);
  switcher.title = label;
  visit(app);
  visit(title);
}
switcher.addEventListener("click", () => {
  switcher.blur();
  language = language === "vi" ? "en" : "vi";
  try { localStorage.setItem(storageKey, language); } catch {}
  renderLanguage();
});
if (new URLSearchParams(location.search).get("obs") !== "1") {
  document.body.append(switcher, signature);
}
renderLanguage();

for (const event of ["contextmenu", "dragstart"]) {
  app.addEventListener(event, (e) => {
    if (e.target.closest("img, canvas, video")) e.preventDefault();
  });
}

const observer = new MutationObserver((changes) => {
  for (const change of changes) {
    if (change.type === "attributes") localize(change.target, change.attributeName);
    else if (change.type === "characterData") visit(change.target);
    else for (const node of change.addedNodes) visit(node);
  }
});
observer.observe(app, { subtree: true, childList: true, characterData: true, attributeFilter: attributes });
observer.observe(title, { subtree: true, childList: true, characterData: true });

for (const name of ["fillText", "strokeText", "measureText"]) {
  const original = CanvasRenderingContext2D.prototype[name];
  CanvasRenderingContext2D.prototype[name] = function (value, ...args) {
    return original.call(this, this.canvas.translate ? translate(value) : value, ...args);
  };
}
