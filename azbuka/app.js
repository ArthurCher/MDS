const LETTERS = [
  { id: "a", upper: "А", lower: "а", sound: "а" },
  { id: "b", upper: "Б", lower: "б", sound: "б" },
  { id: "v", upper: "В", lower: "в", sound: "в" },
  { id: "g", upper: "Г", lower: "г", sound: "г" },
  { id: "d", upper: "Д", lower: "д", sound: "д" },
  { id: "je", upper: "Е", lower: "е", sound: "йэ" },
  { id: "jo", upper: "Ё", lower: "ё", sound: "йо" },
  { id: "zh", upper: "Ж", lower: "ж", sound: "ж" },
  { id: "z", upper: "З", lower: "з", sound: "з" },
  { id: "i", upper: "И", lower: "и", sound: "и" },
  { id: "j", upper: "Й", lower: "й", sound: "й" },
  { id: "k", upper: "К", lower: "к", sound: "к" },
  { id: "l", upper: "Л", lower: "л", sound: "л" },
  { id: "m", upper: "М", lower: "м", sound: "м" },
  { id: "n", upper: "Н", lower: "н", sound: "н" },
  { id: "o", upper: "О", lower: "о", sound: "о" },
  { id: "p", upper: "П", lower: "п", sound: "п" },
  { id: "r", upper: "Р", lower: "р", sound: "р" },
  { id: "s", upper: "С", lower: "с", sound: "с" },
  { id: "t", upper: "Т", lower: "т", sound: "т" },
  { id: "u", upper: "У", lower: "у", sound: "у" },
  { id: "f", upper: "Ф", lower: "ф", sound: "ф" },
  { id: "h", upper: "Х", lower: "х", sound: "х" },
  { id: "ts", upper: "Ц", lower: "ц", sound: "ц" },
  { id: "ch", upper: "Ч", lower: "ч", sound: "ч" },
  { id: "sh", upper: "Ш", lower: "ш", sound: "ш" },
  { id: "sch", upper: "Щ", lower: "щ", sound: "щ" },
  { id: "hard", upper: "Ъ", lower: "ъ", sound: "твёрдый знак" },
  { id: "y", upper: "Ы", lower: "ы", sound: "ы" },
  { id: "soft", upper: "Ь", lower: "ь", sound: "мягкий знак" },
  { id: "e", upper: "Э", lower: "э", sound: "э" },
  { id: "ju", upper: "Ю", lower: "ю", sound: "йу" },
  { id: "ja", upper: "Я", lower: "я", sound: "йа" },
];

const board = document.querySelector("#board");
const player = new Audio();
player.preload = "auto";
player.playsInline = true;
player.setAttribute("playsinline", "");

let warmed = false;

function warmCache() {
  if (warmed) return;
  warmed = true;
  for (const letter of LETTERS) {
    const clip = new Audio(`audio/${letter.id}.mp3?v=3`);
    clip.preload = "auto";
  }
  if (navigator.wakeLock) {
    navigator.wakeLock.request("screen").catch(() => {});
  }
}

function play(letter, button) {
  const url = new URL(`audio/${letter.id}.mp3?v=3`, window.location.href).href;
  if (player.src !== url) player.src = url;
  player.currentTime = 0;
  const pending = player.play();
  for (const cell of board.querySelectorAll(".letter")) {
    cell.setAttribute("aria-pressed", "false");
  }
  button.setAttribute("aria-pressed", "true");
  if (pending) pending.catch(() => {});
  warmCache();
}

for (const letter of LETTERS) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "letter";
  button.dataset.id = letter.id;
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", letter.sound);
  button.innerHTML = `<span class="up">${letter.upper}</span><span class="lo">${letter.lower}</span>`;
  button.addEventListener("click", () => play(letter, button));
  board.append(button);
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
