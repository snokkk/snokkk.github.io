import { FlashlightRenderer } from "./renderer.js";

const byId = (id) => document.getElementById(id);
const canvas = byId("model"),
  poster = byId("poster"),
  fileInput = byId("file"),
  drop = byId("drop");
const status = byId("status"),
  tip = byId("view-tip"),
  home = byId("home"),
  plus = byId("larger"),
  minus = byId("smaller");
const presets = [...document.querySelectorAll("[data-finish]")];
const names = { yellow: "Жёлтый", sweater: "Свитер" };
const bits = {};
let renderer = null,
  drawPending = false,
  revision = 0,
  drag = null,
  loading = null;
let selected = { key: "yellow", label: names.yellow, image: null };

function message(value, error = false) {
  status.textContent = value;
  status.toggleAttribute("data-error", error);
}
function controls(enabled) {
  for (const control of [fileInput, home, plus, minus, ...presets]) control.disabled = !enabled;
  canvas.hidden = !enabled;
  poster.hidden = enabled;
}
function drawSoon() {
  if (!renderer || drawPending) return;
  drawPending = true;
  requestAnimationFrame(() => {
    drawPending = false;
    if (renderer) renderer.draw();
  });
}
function applyChoice(choice) {
  renderer.setSkin(choice.image);
  selected = choice;
  for (const button of presets)
    button.setAttribute("aria-pressed", String(choice.key === button.dataset.finish));
  message(choice.label);
  drawSoon();
}
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(Error("image decode"));
    image.src = url;
  });
}
function asset(name) {
  if (!bits[name])
    bits[name] = loadImage("assets/" + name + (name === "normal" ? ".png" : ".webp")).catch(
      (err) => {
        delete bits[name];
        throw err;
      },
    );
  return bits[name];
}
async function initialize() {
  const token = {};
  loading = token;
  try {
    const [yellow, normal, lens] = await Promise.all(["yellow", "normal", "lens"].map(asset));
    if (loading !== token) return;
    renderer = new FlashlightRenderer(canvas, { yellow, normal, lens });
    controls(true);
    tip.textContent = "Потяните, чтобы повернуть";
    applyChoice(selected.image ? selected : { key: "yellow", label: names.yellow, image: yellow });
  } catch {
    if (loading !== token) return;
    renderer = null;
    controls(false);
    tip.textContent = "Статичный вид";
    message(
      "Не удалось открыть 3D. Проверьте поддержку WebGL или обновите страницу. Шаблоны доступны ниже.",
      true,
    );
  }
}
async function usePreset(key) {
  if (!renderer) return;
  const request = ++revision;
  try {
    const image = await asset(key);
    if (request === revision && renderer) applyChoice({ key, label: names[key], image });
  } catch {
    if (request === revision) message("Не удалось открыть образец. Попробуйте ещё раз.", true);
  }
}
async function useFile(file) {
  if (!file || !renderer) return;
  const request = ++revision;
  if (
    !(file.type
      ? /^(image\/png|image\/jpeg|image\/webp)$/i.test(file.type)
      : /\.(png|jpe?g|webp)$/i.test(file.name))
  ) {
    message("Подойдёт изображение PNG, JPG или WebP.", true);
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    if (request !== revision || !renderer) return;
    if (img.naturalWidth !== img.naturalHeight) {
      message("Для этого фонарика нужна квадратная текстура.", true);
      return;
    }
    const size = Math.min(renderer.maxResolution, 2 ** Math.ceil(Math.log2(img.naturalWidth)));
    const paint = document.createElement("canvas");
    paint.width = size;
    paint.height = size;
    const ctx = paint.getContext("2d", { alpha: false });
    ctx.drawImage(await asset("yellow"), 0, 0, size, size);
    if (request !== revision || !renderer) return;
    ctx.drawImage(img, 0, 0, size, size);
    applyChoice({
      key: "file",
      label: file.name + " · " + img.naturalWidth + " × " + img.naturalHeight,
      image: paint,
    });
  } catch {
    if (request === revision)
      message("Не удалось прочитать изображение. Попробуйте другой файл.", true);
  } finally {
    URL.revokeObjectURL(url);
  }
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  useFile(file);
});
for (const b of presets) b.addEventListener("click", () => usePreset(b.dataset.finish));
for (const event of ["dragenter", "dragover"])
  drop.addEventListener(event, (e) => {
    e.preventDefault();
    drop.classList.add("is-over");
  });
drop.addEventListener("dragleave", (e) => {
  if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over");
});
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("is-over");
  useFile(e.dataTransfer.files[0]);
});
canvas.addEventListener("pointerdown", (e) => {
  if (!renderer || !e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointermove", (e) => {
  if (!renderer || drag?.id !== e.pointerId) return;
  renderer.turn((drag.x - e.clientX) * 0.013, (e.clientY - drag.y) * 0.013);
  drag.x = e.clientX;
  drag.y = e.clientY;
  drawSoon();
});
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  canvas.addEventListener(event, (e) => {
    if (drag?.id === e.pointerId) drag = null;
  });
function zoom(factor) {
  if (renderer) {
    renderer.zoomBy(factor);
    drawSoon();
  }
}
minus.addEventListener("click", () => zoom(1 / 1.18));
plus.addEventListener("click", () => zoom(1.18));
home.addEventListener("click", () => {
  if (renderer) {
    renderer.home();
    drawSoon();
  }
});
canvas.addEventListener("keydown", (e) => {
  if (!renderer) return;
  switch (e.key) {
    case "ArrowLeft":
      renderer.turn(-0.15, 0);
      break;
    case "ArrowRight":
      renderer.turn(0.15, 0);
      break;
    case "ArrowUp":
      renderer.turn(0, 0.15);
      break;
    case "ArrowDown":
      renderer.turn(0, -0.15);
      break;
    case "+":
    case "=":
      renderer.zoomBy(1.18);
      break;
    case "-":
      renderer.zoomBy(1 / 1.18);
      break;
    case "Home":
      renderer.home();
      break;
    default:
      return;
  }
  e.preventDefault();
  drawSoon();
});
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  ++revision;
  loading = null;
  renderer = null;
  drag = null;
  controls(false);
  tip.textContent = "Статичный вид";
  message("Восстанавливаем 3D-примерку…");
});
canvas.addEventListener("webglcontextrestored", initialize);
new ResizeObserver(drawSoon).observe(canvas.parentElement);
initialize();
