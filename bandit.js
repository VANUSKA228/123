/* ============================================================
   BANDIT (S.T.A.L.K.E.R.) — генеративный голос через Web Audio API
   ------------------------------------------------------------
   Почему так: браузерные TTS-голоса синтезируются "на летягу" и
   звучат роботизированно, а голоса персонажей (бандит из Сталкера)
   защищены авторским правом — их нельзя вшить в код как файлы.
   Решение: мы СОБИРАЕМ голос из "кирпичиков" прямо в браузере:
     1. Базовый тон = сумма гармоник (фундамент + обертоны) — тёплый грудной тембр
     2. Форманты (фильтры 700/1200/2600 Гц) — делают звук "человеческим", гласные
     3. Шум взрывных согласных (б, п, д, т) и шипящих (ш, ж, с, з)
     4. Хаотичная интонация + хрипота — бандитская наглость и надрыв
   Всё это работает офлайн, без серверов и ключей.
   ============================================================ */

const BanditVoice = (() => {
  let ctx = null;
  const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());

  // ---------- маленький шумовой буфер (переиспользуем) ----------
  let noiseBuf = null;
  function getNoise() {
    if (noiseBuf) return noiseBuf;
    const c = ac();
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  // ---------- фонемы текста ----------
  // Разбиваем слово на последовательность "звуков" с временем и частотой.
  const VOWELS = {
    'а': [730, 1090], 'я': [730, 1090],
    'о': [570, 840],  'ё': [570, 840],
    'у': [300, 870],
    'э': [530, 1840], 'е': [530, 1840],
    'и': [390, 1990], 'й': [390, 1990],
    'ы': [350, 1200],
  };
  const VOICED_CONS = 'бвгдзжлмнрцьщ'.split('');      // звонкие — тянутся тоном
  const STOP_CONS   = { 'б':'b','п':'b','д':'d','т':'d','г':'g','к':'g' }; // взрывные — щелчок шума
  const HUSH        = 'шщжсзхцч';                     // шипящие/свистящие — полосовой шум

  function phonemes(word) {
    const out = [];
    const w = word.toLowerCase().replace(/[^а-яёa-z]/gi, '');
    for (const ch of w) {
      if (VOWELS[ch])       out.push({ t:'v', f:VOWELS[ch] });
      else if (STOP_CONS[ch]) out.push({ t:'s', kind:STOP_CONS[ch] });
      else if (HUSH.includes(ch)) out.push({ t:'h' });
      else if (VOICED_CONS.includes(ch)) out.push({ t:'c' });
      else out.push({ t:'c' });
    }
    return out;
  }

  // ---------- один "звук" ----------
  function vowel(t0, dur, formants, f0, gainNode, grit) {
    const c = ac();
    // основной тон + лёгкая вибрато-нестабильность
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.linearRampToValueAtTime(f0 * (1 + (Math.random()*0.12-0.04)), t0 + dur);

    // хрипота: медленный LFO на амплитуду (надорванный бас)
    const lfo = c.createOscillator(); lfo.frequency.value = 28 + Math.random()*14;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.18 * grit;
    lfo.connect(lfoGain);

    // формантный фильтр = узнаваемые гласные, НЕ робот
    
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.9, t0 + Math.min(0.04, dur*0.3));
    g.gain.setValueAtTime(0.9, t0 + dur*0.6);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    lfoGain.connect(g.gain); // модулируем громкость -> хрип

    osc.connect(g);          // генератор -> огибающая (сама цепочка формантов ниже)

    // три параллельных полосовых фильтра (форманты)
    const sum = c.createGain(); sum.gain.value = 1;
    formants.forEach((F, i) => {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = F; bp.Q.value = 6 - i;
      const fg = c.createGain(); fg.gain.value = i === 0 ? 1 : 0.55 / i;
      g.connect(bp).connect(fg).connect(sum);
    });
    // чуть низа для груди
    const lp = c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value = 3400;
    sum.connect(lp).connect(gainNode);

    osc.start(t0); osc.stop(t0 + dur + 0.02);
    lfo.start(t0); lfo.stop(t0 + dur + 0.02);
  }

  function burst(t0, kind, gainNode) {
    const c = ac();
    const src = c.createBufferSource(); src.buffer = getNoise();
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind==='b'?180:kind==='d'?260:340;
    bp.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.5, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07);
    src.connect(bp).connect(g).connect(gainNode);
    src.start(t0 + Math.random()*0.01); src.stop(t0 + 0.09);
  }

  function hush(t0, dur, bright, gainNode) {
    const c = ac();
    const src = c.createBufferSource(); src.buffer = getNoise(); src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = bright ? 4200 + Math.random()*1500 : 2400 + Math.random()*900;
    bp.Q.value = 1.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.35, t0 + 0.02);
    g.gain.setValueAtTime(0.35, t0 + dur*0.7);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(bp).connect(g).connect(gainNode);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  function consHum(t0, dur, f0, gainNode) { // л, м, н, р — глухое мычание
    const c = ac();
    const osc = c.createOscillator(); osc.type = 'triangle';
    osc.frequency.value = f0 * 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.35, t0+0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0+dur);
    const lp = c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value = 900;
    osc.connect(g).connect(lp).connect(gainNode);
    osc.start(t0); osc.stop(t0+dur+0.02);
  }

  // ---------- речь целиком ----------
  function speak(text, opts = {}) {
    stop();
    const c = ac(); if (c.state === 'suspended') c.resume();
    const master = c.createGain();
    master.gain.value = opts.volume ?? 0.9;
    // компрессор чтобы было плотно, как в игре
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master.connect(comp).connect(c.destination);

    const speed = opts.speed ?? 1;          // 0.7..1.6
    const attitude = opts.attitude ?? 1;    // 0..2 наглость (интонационные скачки)
    const words = text.trim().split(/\s+/).filter(Boolean);
    const startTime = c.currentTime;
    let t = startTime + 0.06;

    words.forEach((word, wi) => {
      const ph = phonemes(word);
      // базовая частота бандита: низкий бас ~95 Гц, плюс дрейф по фразе
      const baseF0 = (opts.f0 ?? 95) * (0.92 + Math.random()*0.16);
      // интонация: к концу слова тон падает (басит), между словами скачет
      ph.forEach((p, pi) => {
        const posInWord = pi / Math.max(1, ph.length - 1);
        const contour = 1 + attitude * (Math.sin(wi * 2.1 + pi * 0.9) * 0.10)
                          - posInWord * 0.10;
        const f0 = baseF0 * contour;
        if (p.t === 'v') {
          const dur = (0.13 + Math.random()*0.09) / speed * (pi === ph.length-1 ? 1.35 : 1);
          vowel(t, dur, p.f, f0, master, opts.grit ?? 1);
          t += dur * 0.92;
        } else if (p.t === 's') {
          burst(t, STOP_CONS[word[pi]?.toLowerCase()] || 't', master);
          t += 0.055 / speed;
        } else if (p.t === 'h') {
          const dur = (0.09 + Math.random()*0.05) / speed;
          hush(t, dur, !'жз'.includes(word[pi]?.toLowerCase()), master);
          t += dur * 0.9;
        } else {
          const dur = 0.06 / speed;
          consHum(t, dur, f0, master);
          t += dur;
        }
      });
      t += (/[.!?]$/.test(word) ? 0.28 : 0.09) / speed; // пауза между словами
    });

    // финальный выдох
    return { endTime: t, startedAt: startTime, master };
  }

  function stop() {
    if (ctx) { ctx.close().catch(()=>{}); ctx = null; noiseBuf = null; }
  }

  return { speak, stop };
})();
