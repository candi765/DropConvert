"use strict";

// Each converter declares its inputs, outputs and local processing function.
const imageConverter = {
  types: { "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WebP" },
  extensions: { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" },
  async convert(file, output, report) {
    report(10, "Чтение изображения");
    const bitmap = await createImageBitmap(file);
    try {
      if (!bitmap.width || !bitmap.height) throw new Error("Пустое изображение.");
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Браузер не смог создать холст.");
      if (output === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(bitmap, 0, 0);
      report(55, "Кодирование изображения");
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error("Не удалось создать изображение.")), output, 0.92);
      });
      if (blob.type !== output) throw new Error("Браузер не поддерживает запись выбранного формата.");
      report(100, "Готово");
      return blob;
    } finally {
      bitmap.close();
    }
  }
};
const converters = [imageConverter];
const $ = id => document.getElementById(id);
const input = $("file-input");
let current = null, previewUrl = null, resultUrl = null, generation = 0;
let history = [];
try {
  const saved = JSON.parse(localStorage.getItem("dropconvert-history") || "[]");
  if (Array.isArray(saved)) history = saved.filter(x => x && typeof x.name === "string" && typeof x.from === "string" && typeof x.to === "string" && typeof x.date === "string").slice(0, 20);
} catch (_) {}
function saveHistory() {
  try { localStorage.setItem("dropconvert-history", JSON.stringify(history)); } catch (_) {}
  renderHistory();
}
function renderHistory() {
  const list = $("history-list");
  list.replaceChildren();
  $("clear-history").disabled = !history.length;
  if (!history.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Пока нет конвертаций. Здесь появятся последние операции.";
    list.append(p);
  }
  for (const item of history) {
    const row = document.createElement("div");
    row.className = "history-item";
    const name = document.createElement("span");
    name.textContent = item.name + " · " + item.from + " → " + item.to;
    const date = document.createElement("small");
    date.textContent = item.date;
    row.append(name, date);
    list.append(row);
  }
}
function status(message = "", error = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", error);
}
function sizeLabel(n) {
  if (n < 1024) return n + " Б";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " КБ";
  return (n / (1024 * 1024)).toFixed(1) + " МБ";
}
function clearResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  $("download").hidden = true;
  $("download").removeAttribute("href");
  $("progress-wrap").hidden = true;
  $("progress").value = 0;
}
function removeFile() {
  generation++;
  current = null;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  $("preview").removeAttribute("src");
  $("file-panel").hidden = true;
  $("convert").disabled = false;
  $("format").disabled = false;
  input.value = "";
  clearResult();
  status();
}
async function detectType(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if ([137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)) return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP") return "image/webp";
  return null;
}
async function selectFile(file) {
  if (!file) return;
  removeFile();
  const token = generation;
  try {
    const type = await detectType(file);
    if (token !== generation) return;
    const converter = converters.find(c => c.types[type]);
    if (!converter) { status("Формат не поддерживается. Выберите PNG, JPG или WebP.", true); return; }
    const normalized = new File([file], file.name, { type });
    const bitmap = await createImageBitmap(normalized);
    bitmap.close();
    if (token !== generation) return;
    current = { file: normalized, type, converter };
    previewUrl = URL.createObjectURL(normalized);
    $("preview").src = previewUrl;
    $("file-name").textContent = file.name;
    $("file-meta").textContent = converter.types[type] + " · " + sizeLabel(file.size);
    $("format").replaceChildren();
    for (const [mime, label] of Object.entries(converter.types)) {
      if (mime === type) continue;
      const option = document.createElement("option");
      option.value = mime;
      option.textContent = label;
      $("format").append(option);
    }
    $("file-panel").hidden = false;
    status();
  } catch (_) {
    if (token === generation) status("Не удалось прочитать изображение. Проверьте файл.", true);
  }
}
$("choose").addEventListener("click", () => input.click());
input.addEventListener("change", () => { const file = input.files[0]; if (file) selectFile(file); });
$("remove").addEventListener("click", removeFile);
$("format").addEventListener("change", () => { clearResult(); status(); });
$("convert").addEventListener("click", async () => {
  if (!current) return;
  clearResult();
  const selected = current, output = $("format").value, token = generation;
  if (!selected.converter.types[output] || output === selected.type) return;
  $("convert").disabled = true;
  $("format").disabled = true;
  $("progress-wrap").hidden = false;
  status();
  const report = (value, label) => {
    if (token !== generation) return;
    $("progress").value = value;
    $("progress-text").textContent = label;
  };
  try {
    const blob = await selected.converter.convert(selected.file, output, report);
    if (token !== generation) return;
    resultUrl = URL.createObjectURL(blob);
    const base = selected.file.name.replace(/\.[^.]*$/, "") || "image";
    const name = base + "." + selected.converter.extensions[output];
    $("download").href = resultUrl;
    $("download").download = name;
    $("download").hidden = false;
    history.unshift({ name: selected.file.name, from: selected.converter.types[selected.type], to: selected.converter.types[output], date: new Date().toLocaleString("ru-RU") });
    history = history.slice(0, 20);
    saveHistory();
    status("Файл готов к скачиванию.");
  } catch (error) {
    if (token === generation) {
      $("progress-wrap").hidden = true;
      status(error.message || "Ошибка конвертации.", true);
    }
  } finally {
    if (token === generation) {
      $("convert").disabled = false;
      $("format").disabled = false;
    }
  }
});
const zone = $("dropzone");
let dragDepth = 0;
zone.addEventListener("dragenter", e => { e.preventDefault(); dragDepth++; zone.classList.add("dragging"); });
zone.addEventListener("dragover", e => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
zone.addEventListener("dragleave", e => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; zone.classList.remove("dragging"); } });
zone.addEventListener("drop", e => {
  e.preventDefault(); dragDepth = 0; zone.classList.remove("dragging");
  if (e.dataTransfer.files.length > 1) { status("Выберите одно изображение за раз.", true); return; }
  selectFile(e.dataTransfer.files[0]);
});
// Prevent the browser from navigating away when a file misses the drop area.
window.addEventListener("dragover", e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
window.addEventListener("drop", e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });

const categories = [
  { name: "Images", icon: "▧", color: "#a18cff", terms: "изображения картинки png jpg jpeg webp", ready: true },
  { name: "PDF", icon: "▤", color: "#f38b94", terms: "документы пдф" },
  { name: "Audio", icon: "♫", color: "#55c9cf", terms: "аудио звук музыка" },
  { name: "Video", icon: "▷", color: "#efa66e", terms: "видео фильм" },
  { name: "Archives", icon: "▣", color: "#80ca96", terms: "архивы zip rar" }
];
function renderCards() {
  const query = $("search").value.trim().toLowerCase();
  const matching = categories.filter(c => (c.name + " " + c.terms).toLowerCase().includes(query));
  $("cards").replaceChildren();
  for (const category of matching) {
    const card = document.createElement(category.ready ? "button" : "div");
    card.className = "card";
    card.style.setProperty("--card-color", category.color);
    const icon = document.createElement("span");
    icon.className = "card-icon";
    icon.textContent = category.icon;
    icon.setAttribute("aria-hidden", "true");
    const title = document.createElement("strong");
    title.textContent = category.name;
    const detail = document.createElement("small");
    detail.textContent = category.ready ? "PNG, JPG, WebP" : "Пока недоступно";
    card.append(icon, title, detail);
    if (category.ready) card.addEventListener("click", () => {
      zone.scrollIntoView({ behavior: "smooth", block: "center" });
      $("choose").focus({ preventScroll: true });
    });
    $("cards").append(card);
  }
  $("no-results").hidden = matching.length > 0;
}
$("search").addEventListener("input", renderCards);
$("clear-history").addEventListener("click", () => { history = []; saveHistory(); });
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("theme").textContent = theme === "dark" ? "☼" : "☾";
  $("theme").setAttribute("aria-label", theme === "dark" ? "Включить светлую тему" : "Включить тёмную тему");
}
try { setTheme(localStorage.getItem("dropconvert-theme") === "light" ? "light" : "dark"); } catch (_) { setTheme("dark"); }
$("theme").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(theme);
  try { localStorage.setItem("dropconvert-theme", theme); } catch (_) {}
});
function route() {
  const about = location.hash === "#about";
  $("home").hidden = about;
  $("about").hidden = !about;
  $("home-link").toggleAttribute("aria-current", !about);
  $("about-link").toggleAttribute("aria-current", about);
  if (!about) $("home-link").setAttribute("aria-current", "page");
  else $("about-link").setAttribute("aria-current", "page");
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
renderCards();
renderHistory();
route();


