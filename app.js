/* ============================================================
 * VoiceCast — основная логика (Web Speech API / SpeechSynthesis)
 * ============================================================ */

const synth = window.speechSynthesis;
const isSupported = "speechSynthesis" in window;

let systemVoices = [];          // все голоса, которые дал браузер
let voiceAssignments = {};      // presetId -> SpeechSynthesisVoice | null
let activePresetId = null;      // какой голос сейчас говорит
let globalPitchSemitones = 0;   // общий сдвиг тона из настроек

/* ---------- DOM ---------- */
const $input      = document.getElementById("text-input");
const $count      = document.getElementById("char-count");
const $voicesEl   = document.getElementById("voices");
const $playAll    = document.getElementById("btn-play-all");
const $stop       = document.getElementById("btn-stop");
const $rate       = document.getElementById("rate");
const $rateVal    = document.getElementById("rate-value");
const $pitch      = document.getElementById("pitch-global");
const $pitchVal   = document.getElementById("pitch-value");
const $badge      = document.getElementById("support-badge");

/* ---------- Инициализация ---------- */
if (!isSupported) {
  $badge.textContent = "⚠ Браузер не поддерживает Web Speech API";
  $badge.classList.add("badge--warn");
  $playAll.disabled = true;
} else {
  $badge.textContent = "✓ Web Speech API поддерживается";
  $badge.classList.add("badge--ok");
}

renderCards();
updateCount();

if (isSupported) {
  loadVoices();
  // в некоторых браузерах список голосов приходит асинхронно
  synth.onvoiceschanged = () => {
    if (systemVoices.length === 0 || needsReassign()) loadVoices();
  };
}

/* ---------- Загрузка и подбор системных голосов ---------- */
function loadVoices() {
  systemVoices = synth.getVoices();
  if (systemVoices.length === 0) return;
  assignBaseVoices();
  refreshVoiceLabels();
}

function needsReassign() {
  return Object.keys(voiceAssignments).length === 0 && systemVoices.length > 0;
}

function nameHintsMatch(name, hints) {
  const n = name.toLowerCase();
  return hints.some((h) => n.includes(h));
}

function assignBaseVoices() {
  const ru = systemVoices.filter((v) => v.lang.toLowerCase().startsWith("ru"));
  const pool = ru.length ? ru : systemVoices;

  const females = pool.filter((v) => nameHintsMatch(v.name, FEMALE_HINTS));
  const males   = pool.filter((v) => nameHintsMatch(v.name, MALE_HINTS));
  const others  = pool.filter((v) => !females.includes(v) && !males.includes(v));

  // очереди «желательных» базовых голосов для каждого пресета
  const maleQueue   = [...males, ...others];
  const femaleQueue = [...females, ...others];
  let mi = 0, fi = 0;

  voiceAssignments = {};
  for (const p of VOICE_PRESETS) {
    let base = null;
    if (p.gender === "male") {
      while (mi < maleQueue.length && !base) base = maleQueue[mi++];
    } else {
      while (fi < femaleQueue.length && !base) base = femaleQueue[fi++];
    }
    voiceAssignments[p.id] = base ?? pool[Math.floor(Math.random() * pool.length)] ?? null;
  }
}

/* ---------- Рендер карточек ---------- */
function renderCards() {
  $voicesEl.innerHTML = "";
  for (const p of VOICE_PRESETS) {
    const card = document.createElement("article");
    card.className = "voice-card";
    card.id = `card-${p.id}`;
    card.style.setProperty("--vc-color", p.color);
    card.innerHTML = `
      <div class="voice-card__head">
        <div class="voice-card__avatar">${p.emoji}</div>
        <div>
          <div class="voice-card__name">${p.name}</div>
          <div class="voice-card__tags">
            ${p.tags.map((t) => `<span class="tag">${t}</span>`).join("")}
            <span class="tag tag--muted">${semitoneLabel(p.semitoneOffset)}</span>
          </div>
        </div>
        <div class="eq"><span></span><span></span><span></span><span></span><span></span></div>
      </div>
      <div class="voice-card__voice" id="voice-name-${p.id}" title="Системный голос-база">🔊 —</div>
      <div class="voice-card__controls">
        <div class="mini-field">
          <label>Тон <b id="pt-val-${p.id}">${semitoneLabel(p.semitoneOffset)}</b></label>
          <input type="range" min="-8" max="8" step="1" value="${p.semitoneOffset}"
                 data-role="pitch" data-id="${p.id}" />
        </div>
        <div class="mini-field">
          <label>Скорость <b id="rt-val-${p.id}">${p.rate.toFixed(2)}×</b></label>
          <input type="range" min="0.5" max="1.6" step="0.05" value="${p.rate}"
                 data-role="rate" data-id="${p.id}" />
        </div>
      </div>
      <div class="voice-card__footer">
        <button class="btn btn--ghost btn--small" data-role="play-one" data-id="${p.id}">▶ Прослушать</button>
      </div>
    `;
    $voicesEl.appendChild(card);
  }

  // делегирование событий внутри карточек
  $voicesEl.addEventListener("input", onCardControlChange);
  $voicesEl.addEventListener("click", onCardClick);
}

function semitoneLabel(st) {
  return st > 0 ? `+${st} st` : `${st} st`;
}

function refreshVoiceLabels() {
  for (const p of VOICE_PRESETS) {
    const el = document.getElementById(`voice-name-${p.id}`);
    const v = voiceAssignments[p.id];
    if (el) el.textContent = v ? `🔊 ${v.name} (${v.lang})` : "🔊 голос не найден";
  }
}

/* ---------- Значения контролов ---------- */
function getPreset(id) { return VOICE_PRESETS.find((p) => p.id === id); }

function getCardPitch(id) {
  const el = document.querySelector(`#card-${id} input[data-role="pitch"]`);
  return el ? Number(el.value) : getPreset(id).semitoneOffset;
}
function getCardRate(id) {
  const el = document.querySelector(`#card-${id} input[data-role="rate"]`);
  return el ? Number(el.value) : getPreset(id).rate;
}

function onCardControlChange(e) {
  const t = e.target;
  if (!t.dataset.role) return;
  const id = t.dataset.id;
  if (t.dataset.role === "pitch") {
    document.getElementById(`pt-val-${id}`).textContent = semitoneLabel(Number(t.value));
  } else {
    document.getElementById(`rt-val-${id}`).textContent = Number(t.value).toFixed(2) + "×";
  }
}

function onCardClick(e) {
  const btn = e.target.closest("[data-role='play-one']");
  if (!btn) return;
  speakOne(btn.dataset.id);
}

/* ---------- Озвучка ---------- */
function buildUtterance(text, presetId) {
  const u = new SpeechSynthesisUtterance(text);
  const v = voiceAssignments[presetId];
  if (v) { u.voice = v; u.lang = v.lang; }
  const totalSemitones = getCardPitch(presetId) + globalPitchSemitones;
  u.pitch = semitonesToPitch(totalSemitones);
  u.rate = clamp(getCardRate(presetId) * Number($rate.value), 0.5, 2);
  u.volume = 1;
  return u;
}

function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }

function getText() {
  const t = $input.value.trim();
  if (!t) { flashInput(); return null; }
  return t;
}

function flashInput() {
  $input.style.borderColor = "var(--red)";
  setTimeout(() => ($input.style.borderColor = ""), 700);
}

function highlight(id, on) {
  const card = document.getElementById(`card-${id}`);
  if (card) card.classList.toggle("is-speaking", on);
}

function clearHighlights() {
  document.querySelectorAll(".voice-card.is-speaking").forEach((c) => c.classList.remove("is-speaking"));
  activePresetId = null;
}

function setBusy(busy) {
  $playAll.disabled = busy;
  $stop.disabled = !busy;
  $playAll.textContent = busy ? "…" : "▶ Озвучить все 5 голосов";
}

function speakOne(id) {
  if (!isSupported) return;
  const text = getText();
  if (!text) return;
  synth.cancel();
  clearHighlights();
  const u = buildUtterance(text, id);
  activePresetId = id;
  highlight(id, true);
  u.onend = u.onerror = () => { highlight(id, false); if (activePresetId === id) activePresetId = null; };
  synth.speak(u);
}

function speakAll() {
  if (!isSupported) return;
  const text = getText();
  if (!text) return;
  synth.cancel();
  clearHighlights();
  setBusy(true);

  let idx = 0;
  const queue = VOICE_PRESETS.map((p) => {
    const u = buildUtterance(text, p.id);
    u.onstart = () => { clearHighlightsSoft(); highlight(p.id, true); activePresetId = p.id; };
    u.onend = u.onerror = () => {
      highlight(p.id, false);
      idx++;
      if (idx >= queue.length) finishQueue();
    };
    return u;
  });
  queue.forEach((u) => synth.speak(u));
}

function clearHighlightsSoft() {
  document.querySelectorAll(".voice-card.is-speaking").forEach((c) => c.classList.remove("is-speaking"));
}

function finishQueue() {
  clearHighlights();
  setBusy(false);
}

function stopAll() {
  synth.cancel();
  clearHighlights();
  setBusy(false);
}

/* ---------- Глобальные контролы ---------- */
$playAll.addEventListener("click", speakAll);
$stop.addEventListener("click", stopAll);

$rate.addEventListener("input", () => ($rateVal.textContent = Number($rate.value).toFixed(2) + "×"));
$pitch.addEventListener("input", () => {
  globalPitchSemitones = Number($pitch.value);
  $pitchVal.textContent = semitoneLabel(globalPitchSemitones);
});

$input.addEventListener("input", updateCount);
function updateCount() { $count.textContent = `${$input.value.length} символов`; }

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); speakAll(); }
  if (e.key === "Escape") stopAll();
});

window.addEventListener("beforeunload", () => isSupported && synth.cancel());

/* ============================================================
 * ГЕНЕРАТИВНЫЙ ГОЛОС БАНДИТА (Web Audio API, bandit.js)
 * ============================================================ */
(() => {
  if (typeof BanditVoice === "undefined") return;

  const $bBtn     = document.getElementById("btn-bandit");
  const $bStop    = document.getElementById("btn-bandit-stop");
  const $f0       = document.getElementById("bandit-f0");
  const $att      = document.getElementById("bandit-attitude");
  const $grit     = document.getElementById("bandit-grit");
  const $f0Val    = document.getElementById("bandit-f0-value");
  const $attVal   = document.getElementById("bandit-attitude-value");
  const $gritVal  = document.getElementById("bandit-grit-value");
  if (!$bBtn) return;

  const bindLabel = ($el, $label, fmt) => {
    const upd = () => { $label.textContent = fmt($el.value); };
    $el.addEventListener("input", upd); upd();
  };
  bindLabel($f0,   $f0Val,   v => `${v} Гц`);
  bindLabel($att,  $attVal,  v => Number(v).toFixed(1));
  bindLabel($grit, $gritVal, v => Number(v).toFixed(1));

  let timer = null;
  function speakAsBandit(text) {
    const t = (text || "").trim();
    if (!t) return;
    clearTimeout(timer);
    $bBtn.disabled = true;
    const r = BanditVoice.speak(t, {
      f0: +$f0.value,
      attitude: +$att.value,
      grit: +$grit.value,
      speed: +$rate.value,
    });
    // сколько секунд ещё звучит речь
    const ms = Math.max(300, Math.min(90000, (r.endTime - r.startedAt) * 1000 + 250));
    timer = setTimeout(() => { $bBtn.disabled = false; }, ms);
  }

  $bBtn.addEventListener("click", () => speakAsBandit($input.value));
  $bStop.addEventListener("click", () => { BanditVoice.stop(); clearTimeout(timer); $bBtn.disabled = false; });

  document.querySelectorAll(".chip[data-phrase]").forEach(chip => {
    chip.addEventListener("click", () => {
      $input.value = chip.dataset.phrase;
      updateCount();
      speakAsBandit(chip.dataset.phrase);
    });
  });
})();
