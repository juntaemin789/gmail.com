// 방마다 다른 배경 소리. 음원 파일 없이 브라우저에서 직접 만들어 냄 (Web Audio).
const rnd = (a, b) => a + Math.random() * (b - a);
// 잔잔한 음(5음 음계). 낮은 음역은 라운지·루프탑, 높은 음역은 카페
const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];

export function createAmbience() {
  let ctx = null, master = null, echo = null, enabled = true, current = null, tod = 'day';
  let live = [], timers = [];

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    // 울림: 짧게 되돌아오는 메아리
    echo = ctx.createDelay(1); echo.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1800;
    echo.connect(tone); tone.connect(fb); fb.connect(echo); tone.connect(master);
    return true;
  }

  function noiseBuffer(brown) {
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  let white = null, brown = null;

  // 계속 이어지는 잡음 한 겹: 종류, 필터, 크기, (선택) 크기가 천천히 출렁이는 정도
  function bed(kind, filterType, freq, q, gain, wobble, wobbleHz) {
    const src = ctx.createBufferSource();
    src.buffer = kind === 'brown' ? (brown = brown || noiseBuffer(true)) : (white = white || noiseBuffer(false));
    src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(0, Math.random() * 2);
    live.push(src, f, g);
    if (wobble) {
      const lfo = ctx.createOscillator(), amt = ctx.createGain();
      lfo.frequency.value = wobbleHz || 0.15; amt.gain.value = gain * wobble;
      lfo.connect(amt); amt.connect(g.gain); lfo.start();
      live.push(lfo, amt);
    }
    return f;
  }
  // 짧은 소리 한 번: 파형, 높이, 길이, 크기
  function blip(type, freq, dur, gain, toEcho, slideTo) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); if (toEcho) g.connect(echo);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // 짧은 잡음 한 번 (장작 타는 소리, 키보드 소리)
  function tick(freq, dur, gain, type) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    src.buffer = white = white || noiseBuffer(false);
    f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random() * 2, dur + 0.02);
  }
  // 불규칙한 간격으로 반복
  function every(minMs, maxMs, fn) {
    const loop = () => { timers[id] = setTimeout(() => { if (enabled && ctx.state === 'running') fn(); loop(); }, rnd(minMs, maxMs)); };
    const id = timers.length; timers.push(0); loop();
  }
  // 드문드문 울리는 잔잔한 음
  const chimes = (low, gain, minMs, maxMs) => every(minMs, maxMs, () => {
    const f = SCALE[Math.floor(Math.random() * SCALE.length)] * (low ? 0.5 : 1);
    blip('sine', f, rnd(2.2, 3.4), gain, true);
    if (Math.random() < 0.35) setTimeout(() => ctx && blip('sine', f * 1.5, 2.4, gain * 0.6, true), rnd(250, 700));
  });
  const murmur = (gain) => { bed('brown', 'bandpass', 420, 0.6, gain, 0.35, 0.11); bed('brown', 'bandpass', 900, 0.8, gain * 0.45, 0.5, 0.07); };
  const clinks = (minMs, maxMs) => every(minMs, maxMs, () => blip('sine', rnd(2200, 3400), 0.25, 0.012, true));

  const PRESETS = {
    plaza() {
      bed('white', 'bandpass', 1700, 0.5, 0.035);            // 분수 물소리
      bed('white', 'highpass', 5200, 0.4, 0.012, 0.6, 0.9);
      bed('brown', 'lowpass', 380, 0.5, 0.05, 0.6, 0.08);    // 바람
      if (tod === 'night') every(700, 1300, () => { blip('sine', 4300, 0.06, 0.006); setTimeout(() => ctx && blip('sine', 4300, 0.06, 0.006), 110); }); // 풀벌레
      else every(2200, 6500, () => { // 새소리
        const base = rnd(2600, 4200), n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) setTimeout(() => ctx && blip('sine', base * rnd(0.9, 1.15), 0.11, 0.016, true, base * rnd(1.1, 1.5)), i * rnd(110, 170));
      });
    },
    cafe() { murmur(0.07); clinks(4000, 11000); chimes(false, 0.022, 1800, 4200); bed('white', 'highpass', 6000, 0.5, 0.004, 0.9, 0.05); },
    lounge() {
      bed('brown', 'lowpass', 240, 0.5, 0.07, 0.3, 0.3);     // 벽난로
      every(70, 420, () => tick(rnd(1200, 3200), rnd(0.012, 0.04), rnd(0.008, 0.045), 'highpass'));
      chimes(true, 0.03, 2600, 6000);
    },
    pcroom() {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); // 컴퓨터 웅웅거림
      o.type = 'sawtooth'; o.frequency.value = 55; f.type = 'lowpass'; f.frequency.value = 170; g.gain.value = 0.03;
      o.connect(f); f.connect(g); g.connect(master); o.start(); live.push(o, f, g);
      bed('white', 'highpass', 3500, 0.4, 0.008);
      every(50, 260, () => tick(rnd(2400, 4200), 0.012, rnd(0.005, 0.02)));      // 키보드
      every(600, 2200, () => tick(1500, 0.02, 0.012));                           // 마우스
      every(6000, 15000, () => [0, 1, 2, 3].forEach((i) => setTimeout(() => ctx && blip('square', [523, 659, 784, 1047][i], 0.09, 0.007), i * 90))); // 오락기
    },
    pocha() {
      bed('white', 'highpass', 4200, 0.5, 0.022, 0.5, 2.3);  // 철판 지글지글
      murmur(0.085); clinks(2500, 7000);
      every(900, 2600, () => tick(rnd(3000, 6000), 0.05, 0.012, 'highpass'));
    },
    study() {
      bed('white', 'bandpass', 2600, 0.35, 0.03, 0.2, 0.2);  // 창밖 빗소리
      bed('brown', 'lowpass', 500, 0.5, 0.05);
      every(140, 600, () => tick(rnd(4000, 7000), 0.015, rnd(0.003, 0.012), 'highpass'));
      every(9000, 22000, () => tick(2200, 0.3, 0.012));      // 책장 넘기는 소리
      chimes(false, 0.012, 4500, 9000);
    },
    rooftop() {
      const wind = bed('brown', 'bandpass', 420, 0.9, 0.09, 0.55, 0.09); // 바람
      const lfo = ctx.createOscillator(), amt = ctx.createGain();
      lfo.frequency.value = 0.06; amt.gain.value = 220; lfo.connect(amt); amt.connect(wind.frequency); lfo.start(); live.push(lfo, amt);
      bed('brown', 'lowpass', 130, 0.5, 0.07);               // 멀리서 들리는 도시
      every(9000, 20000, () => blip('sine', rnd(380, 520), 1.6, 0.006, true, rnd(300, 360))); // 먼 경적
      chimes(true, 0.028, 2400, 5600);
    }
  };

  function stop() {
    timers.forEach(clearTimeout); timers = [];
    const old = live; live = [];
    setTimeout(() => old.forEach((n) => { try { if (n.stop) n.stop(); n.disconnect(); } catch { /* 이미 멈춤 */ } }), 700);
  }
  function fade(to) { if (ctx) master.gain.setTargetAtTime(to, ctx.currentTime, 0.25); }

  return {
    get enabled() { return enabled; },
    // 방에 들어갈 때 호출. 브라우저 정책상 사용자가 화면을 누른 뒤에만 소리가 남
    play(room, timeOfDay) {
      current = room; tod = timeOfDay || 'day';
      if (!enabled || !init()) return;
      if (ctx.state === 'suspended') ctx.resume();
      fade(0);
      stop();
      setTimeout(() => { if (current !== room || !enabled) return; (PRESETS[room] || PRESETS.plaza)(); fade(0.75); }, 350);
    },
    setEnabled(on) {
      enabled = on;
      if (!on) { fade(0); stop(); } else if (current) this.play(current, tod);
    }
  };
}
