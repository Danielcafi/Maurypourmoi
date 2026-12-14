(() => {
  'use strict';

  const toggle = document.querySelector('#music-toggle');
  if (!toggle) return;

  const player = document.querySelector('.music-player');
  const action = document.querySelector('#music-action');
  const chapter = document.querySelector('#music-chapter');
  const icon = document.querySelector('.music-icon');
  const defaultChapter = document.querySelector('#music-chapter')?.textContent || '';

  // Notre histoire en musique — une boucle de piano tendre en quatre chapitres :
  //  1. Le début      : une présence discrète, une voix découverte (mesure 1)
  //  2. Les échanges  : le fil perdu, puis le souvenir qui ramène (mesure 5)
  //  3. Les conversations : le lien qui devient précieux (mesure 9)
  //  4. La suite      : l'aventure à écrire, découvrons-nous (mesure 13)
  const BPM = 66;
  const BEAT = 60 / BPM;
  const BAR = BEAT * 4;
  const LOOKAHEAD = 0.4;
  const TICK_MS = 120;

  const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const CHORDS = {
    G: { bass: 43, tones: [55, 59, 62, 67] },
    Em: { bass: 40, tones: [52, 55, 59, 64] },
    C: { bass: 48, tones: [55, 60, 64, 67] },
    D: { bass: 50, tones: [54, 57, 62, 66] },
    Am: { bass: 45, tones: [52, 57, 60, 64] },
  };

  // [temps dans la mesure, hauteur MIDI, durée en temps]
  const BARS = [
    { chord: 'G', melody: [[0, 74, 1.5], [1.5, 71, 0.5], [2, 67, 2]] },
    { chord: 'Em', melody: [[0, 71, 1], [1, 76, 1], [2, 74, 1], [3, 71, 1]] },
    { chord: 'C', melody: [[0, 72, 1.5], [2, 67, 1], [3, 69, 1]] },
    { chord: 'D', melody: [[0, 69, 1], [1, 74, 1], [2, 78, 2]] },
    { chord: 'G', melody: [[0, 79, 2], [2, 74, 1], [3, 71, 1]] },
    { chord: 'Em', melody: [[0, 76, 1.5], [2, 74, 0.5], [2.5, 71, 0.5], [3, 67, 1]] },
    { chord: 'C', melody: [[0, 72, 1], [1, 76, 1], [2, 79, 2]] },
    { chord: 'D', melody: [[0, 78, 1], [1, 74, 1], [2, 69, 2]] },
    { chord: 'C', melody: [[0, 72, 2], [2, 76, 1], [3, 79, 1]] },
    { chord: 'D', melody: [[0, 78, 1.5], [2, 74, 1], [3, 71, 1.5]] },
    { chord: 'Em', melody: [[0, 76, 2], [2, 79, 1], [3, 76, 1]] },
    { chord: 'Am', melody: [[0, 74, 1.5], [2, 72, 1], [3, 69, 1]] },
    { chord: 'C', melody: [[0, 76, 1], [1, 79, 1], [2, 81, 2]] },
    { chord: 'D', melody: [[0, 78, 1], [1, 74, 1], [2, 71, 2]] },
    { chord: 'G', melody: [[0, 74, 1.5], [2, 79, 1], [3, 74, 1.5]] },
    { chord: 'G', melody: [[0, 79, 4]] },
  ];

  const CHAPTERS = [
    { from: 0, text: 'Le début · ta présence discrète, ta voix découverte' },
    { from: 4, text: 'Nos échanges · le fil perdu… puis retrouvé' },
    { from: 8, text: 'Nos conversations · ce lien devenu précieux' },
    { from: 12, text: 'La suite · découvrons-nous, en douceur' },
  ];

  let context = null;
  let master = null;
  let echoSend = null;
  let playing = false;
  let schedulerTimer = null;
  let nextBarTime = 0;
  let barIndex = 0;
  const chapterTimers = new Set();

  function ensureContext() {
    if (!context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;

      context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0;

    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.ratio.value = 4;
    master.connect(compressor);
    compressor.connect(context.destination);

    // Un écho doux et feutré, comme un piano dans une pièce chaude.
    echoSend = context.createGain();
    const delay = context.createDelay(1);
    delay.delayTime.value = BEAT * 0.75;
    const feedback = context.createGain();
    feedback.gain.value = 0.26;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1600;
    const wet = context.createGain();
    wet.gain.value = 0.15;

    echoSend.connect(delay);
    delay.connect(filter);
    filter.connect(feedback);
    feedback.connect(delay);
    filter.connect(wet);
      wet.connect(master);
    }
    return true;
  }

  function tone({ midi, start, duration, volume, type = 'sine', attack = 0.015, echo = false }) {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = midiToFreq(midi);

    const gain = context.createGain();
    const end = start + duration;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain);
    gain.connect(master);
    if (echo) gain.connect(echoSend);
    oscillator.start(start);
    oscillator.stop(end + 0.05);
  }

  function pianoNote(midi, start, beats) {
    const duration = Math.max(beats * BEAT, 0.55);
    tone({ midi, start, duration, volume: 0.34, type: 'sine', echo: true });
    // Harmonique aiguë qui s'éteint vite : la chaleur d'un piano, sans dureté.
    tone({ midi: midi + 12, start, duration: Math.min(duration * 0.45, 0.9), volume: 0.07, type: 'triangle' });
  }

  function scheduleBar(index, start) {
    const bar = BARS[index % BARS.length];
    const chord = CHORDS[bar.chord];

    // Nappe d'accord très douce sous la mesure.
    chord.tones.slice(0, 3).forEach((midi) => {
      tone({ midi, start, duration: BAR, volume: 0.035, type: 'triangle', attack: 0.7 });
    });

    // Basse posée, racine puis quinte.
    tone({ midi: chord.bass, start, duration: BEAT * 1.8, volume: 0.2, attack: 0.03 });
    tone({ midi: chord.bass + 7, start: start + BEAT * 2, duration: BEAT * 1.8, volume: 0.13, attack: 0.03 });

    // Arpège léger en croches, comme des doigts qui effleurent les touches.
    const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
    pattern.forEach((toneIndex, step) => {
      tone({
        midi: chord.tones[toneIndex],
        start: start + step * (BEAT / 2),
        duration: BEAT * 1.1,
        volume: 0.075,
        type: 'triangle',
        echo: true,
      });
    });

    bar.melody.forEach(([beat, midi, beats]) => {
      pianoNote(midi, start + beat * BEAT, beats);
    });
  }

  function chapterForBar(index) {
    const position = index % BARS.length;
    let current = CHAPTERS[0];
    for (const item of CHAPTERS) {
      if (position >= item.from) current = item;
    }
    return current.text;
  }

  function showChapter(index, start) {
    const delayMs = Math.max(0, (start - context.currentTime) * 1000);
    const text = chapterForBar(index);
    const timer = setTimeout(() => {
      chapterTimers.delete(timer);
      if (playing) chapter.textContent = text;
    }, delayMs);
    chapterTimers.add(timer);
  }

  function scheduler() {
    while (nextBarTime < context.currentTime + LOOKAHEAD) {
      showChapter(barIndex, nextBarTime);
      scheduleBar(barIndex, nextBarTime);
      nextBarTime += BAR;
      barIndex += 1;
    }
  }

  function updateUi() {
    player.classList.toggle('is-playing', playing);
    toggle.setAttribute('aria-pressed', String(playing));
    toggle.setAttribute(
      'aria-label',
      playing ? 'Mettre la musique en pause' : 'Écouter la musique de notre histoire',
    );
    action.textContent = playing ? 'Pause' : 'Écouter';
    icon.textContent = playing ? '❚❚' : '♪';
  }

  async function start() {
    if (!ensureContext()) {
      chapter.textContent = 'Ton navigateur ne permet pas de jouer cette musique.';
      return;
    }
    try {
      await context.resume();
      // Certains navigateurs (notamment sur mobile) gardent le contexte
      // « suspended » malgré le clic : on le vérifie et on force la reprise.
      if (context.state !== 'running') await context.resume();
      if (context.state !== 'running') {
        player.classList.add('is-playing');
        chapter.textContent = 'Le son est bloqué par le navigateur : vérifie que l’onglet n’est pas en mode silencieux, puis touche à nouveau « Écouter ».';
        return;
      }
    } catch {
      player.classList.add('is-playing');
      chapter.textContent = 'La musique n’a pas pu démarrer. Réessaie en touchant à nouveau le bouton.';
      return;
    }

    playing = true;
    updateUi();

    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.9, now, 0.18);

    if (nextBarTime < now + 0.08) {
      nextBarTime = now + 0.08;
    }
    scheduler();
    schedulerTimer = window.setInterval(scheduler, TICK_MS);
  }

  function stop() {
    playing = false;
    player.classList.remove('is-playing');
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
    chapterTimers.forEach((timer) => window.clearTimeout(timer));
    chapterTimers.clear();

    if (context && master) {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.08);
    }
    chapter.textContent = defaultChapter;
    updateUi();
  }

  toggle.addEventListener('click', () => {
    if (playing) {
      stop();
    } else {
      void start();
    }
  });
})();
