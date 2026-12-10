/* ============================================================
 * VoiceCast — конфигурация 5 голосов (3 мужских + 2 женских)
 *
 * Web Speech API не предоставляет прямой информации о поле голоса,
 * поэтому мы эмулируем разные голоса комбинацией:
 *   1) базового системного голоса (подбирается из доступных),
 *   2) semitoneOffset — сдвиг высоты тона в полутонах
 *      (переводится в pitch: 1 полутон ≈ 0.125 к pitch-единицам),
 *   3) rate — индивидуальная скорость речи.
 *
 * Мужские голоса: тон ниже базового (отрицательные полутона).
 * Женские голоса: тон выше базового (положительные полутона).
 * ============================================================ */

const VOICE_PRESETS = [
  {
    id: "deep-male",
    name: "Глубокий мужской",
    emoji: "🧔",
    gender: "male",
    color: "#6c8cff",
    tags: ["мужской", "низкий"],
    semitoneOffset: -4,
    rate: 0.92,
    // предпочтения при подборе системного голоса
    prefer: { maleHint: true },
  },
  {
    id: "narrator-male",
    name: "Диктор",
    emoji: "🎩",
    gender: "male",
    color: "#3ddc97",
    tags: ["мужской", "ровный"],
    semitoneOffset: -1,
    rate: 1.0,
    prefer: { maleHint: true },
  },
  {
    id: "young-male",
    name: "Юноша",
    emoji: "👦",
    gender: "male",
    color: "#ffd166",
    tags: ["мужской", "молодой"],
    semitoneOffset: 2,
    rate: 1.08,
    prefer: { maleHint: false },
  },
  {
    id: "soft-female",
    name: "Мягкая женская",
    emoji: "👩",
    gender: "female",
    color: "#ff6b81",
    tags: ["женский", "мягкий"],
    semitoneOffset: 4,
    rate: 1.0,
    prefer: { femaleHint: true },
  },
  {
    id: "bright-female",
    name: "Яркая женская",
    emoji: "👱‍♀️",
    gender: "female",
    color: "#b56cff",
    tags: ["женский", "высокий"],
    semitoneOffset: 7,
    rate: 1.12,
    prefer: { femaleHint: true },
  },
];

/* Имена/ключевые слова системных голосов, по которым можно
 * косвенно определить пол (зависит от ОС и браузера). */
const MALE_HINTS = ["male", "man", "david", "mark", "daniel", "alex", "fred",
  "george", "james", "oleg", "yuri", "pavel", "dmitri", "maxim", "artem",
  "andrey", "igor", "nick", "tom", "rishi"];
const FEMALE_HINTS = ["female", "woman", "zira", "susan", "samantha", "victoria",
  "karen", "moira", "tessa", "fiona", "viktoria", "milena", "katya", "alena",
  "irina", "svetlana", "martha", "aria", "jenny", "michele", "google русский"];

/* Перевод полутонов в значение pitch Web Speech API.
 * pitch=1 — «нормальный» тон данного голоса; диапазон 0..2.
 * Эмпирически шаг ~0.125 за полутон даёт естественный результат. */
function semitonesToPitch(semitones) {
  const base = 1.0;
  const p = base + semitones * 0.125;
  return Math.min(2, Math.max(0, p));
}
