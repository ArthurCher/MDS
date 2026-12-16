const LETTERS = [
  { id: "a", upper: "А", lower: "а", kind: "vowel", sound: "а" },
  { id: "b", upper: "Б", lower: "б", kind: "consonant", sound: "б" },
  { id: "v", upper: "В", lower: "в", kind: "consonant", sound: "в" },
  { id: "g", upper: "Г", lower: "г", kind: "consonant", sound: "г" },
  { id: "d", upper: "Д", lower: "д", kind: "consonant", sound: "д" },
  {
    id: "je",
    upper: "Е",
    lower: "е",
    kind: "vowel",
    sound: "йэ",
    hint: "В слоге смягчает согласную: ме, ле, не.",
  },
  {
    id: "jo",
    upper: "Ё",
    lower: "ё",
    kind: "vowel",
    sound: "йо",
    hint: "В слоге смягчает согласную: лё, нё, мёд.",
  },
  { id: "zh", upper: "Ж", lower: "ж", kind: "consonant", sound: "ж" },
  { id: "z", upper: "З", lower: "з", kind: "consonant", sound: "з" },
  { id: "i", upper: "И", lower: "и", kind: "vowel", sound: "и" },
  { id: "j", upper: "Й", lower: "й", kind: "consonant", sound: "й" },
  { id: "k", upper: "К", lower: "к", kind: "consonant", sound: "к" },
  { id: "l", upper: "Л", lower: "л", kind: "consonant", sound: "л" },
  { id: "m", upper: "М", lower: "м", kind: "consonant", sound: "м" },
  { id: "n", upper: "Н", lower: "н", kind: "consonant", sound: "н" },
  { id: "o", upper: "О", lower: "о", kind: "vowel", sound: "о" },
  { id: "p", upper: "П", lower: "п", kind: "consonant", sound: "п" },
  { id: "r", upper: "Р", lower: "р", kind: "consonant", sound: "р" },
  { id: "s", upper: "С", lower: "с", kind: "consonant", sound: "с" },
  { id: "t", upper: "Т", lower: "т", kind: "consonant", sound: "т" },
  { id: "u", upper: "У", lower: "у", kind: "vowel", sound: "у" },
  { id: "f", upper: "Ф", lower: "ф", kind: "consonant", sound: "ф" },
  { id: "h", upper: "Х", lower: "х", kind: "consonant", sound: "х" },
  { id: "ts", upper: "Ц", lower: "ц", kind: "consonant", sound: "ц" },
  { id: "ch", upper: "Ч", lower: "ч", kind: "consonant", sound: "ч" },
  { id: "sh", upper: "Ш", lower: "ш", kind: "consonant", sound: "ш" },
  { id: "sch", upper: "Щ", lower: "щ", kind: "consonant", sound: "щ" },
  {
    id: "hard",
    upper: "Ъ",
    lower: "ъ",
    kind: "sign",
    sound: "твёрдый знак",
    label: "звука нет",
    hint: "Сам не звучит. Разделяет: подъезд, съел.",
  },
  { id: "y", upper: "Ы", lower: "ы", kind: "vowel", sound: "ы" },
  {
    id: "soft",
    upper: "Ь",
    lower: "ь",
    kind: "sign",
    sound: "мягкий знак",
    label: "звука нет",
    hint: "Сам не звучит. Смягчает согласную: нь, ль, ть.",
  },
  { id: "e", upper: "Э", lower: "э", kind: "vowel", sound: "э" },
  {
    id: "ju",
    upper: "Ю",
    lower: "ю",
    kind: "vowel",
    sound: "йу",
    hint: "В слоге смягчает согласную: лю, ню, сю.",
  },
  {
    id: "ja",
    upper: "Я",
    lower: "я",
    kind: "vowel",
    sound: "йа",
    hint: "В слоге смягчает согласную: мя, ля, ня.",
  },
];

const board = document.querySelector("#board");
const stage = document.querySelector("#stage");
const prompt = document.querySelector("#prompt");
const chosen = document.querySelector("#chosen");
const bigUpper = document.querySelector("#big-upper");
const bigLower = document.querySelector("#big-lower");
const soundLabel = document.querySelector("#sound-label");
const sound = document.querySelector("#sound");
const hint = document.querySelector("#hint");
const again = document.querySelector("#again");

const player = new Audio();
player.preload = "auto";

let current = null;
let warmed = false;

function warmCache() {
  if (warmed) return;
  warmed = true;
  for (const letter of LETTERS) {
    const clip = new Audio(`audio/${letter.id}.mp3`);
    clip.preload = "auto";
  }
  if (navigator.wakeLock) {
    navigator.wakeLock.request("screen").catch(() => {});
  }
}

function show(letter) {
  current = letter;
  prompt.hidden = true;
  chosen.hidden = false;
  stage.classList.remove("vowel", "consonant", "sign");
  stage.classList.add(letter.kind);
  bigUpper.textContent = letter.upper;
  bigLower.textContent = letter.lower;
  soundLabel.textContent = letter.label || "звук";
  sound.textContent = letter.sound;
  hint.hidden = !letter.hint;
  hint.textContent = letter.hint || "";
  for (const button of board.querySelectorAll(".letter")) {
    button.setAttribute("aria-pressed", button.dataset.id === letter.id ? "true" : "false");
  }
}

function play(letter) {
  show(letter);
  const url = new URL(`audio/${letter.id}.mp3`, window.location.href).href;
  stage.classList.add("is-playing");
  if (player.src !== url) player.src = url;
  player.currentTime = 0;
  const pending = player.play();
  if (pending) {
    pending.catch(() => {
      stage.classList.remove("is-playing");
    });
  }
  warmCache();
}

player.addEventListener("ended", () => {
  stage.classList.remove("is-playing");
});

for (const letter of LETTERS) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `letter ${letter.kind}`;
  button.dataset.id = letter.id;
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", `Буква ${letter.upper}, звук ${letter.sound}`);
  button.innerHTML = `<span class="up">${letter.upper}</span><span class="lo">${letter.lower}</span>`;
  button.addEventListener("click", () => play(letter));
  board.append(button);
}

again.addEventListener("click", () => {
  if (current) play(current);
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
