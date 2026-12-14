// Original score. Chord voicings run from the bass up to the harp's top string.
const harmony = {
  d: [38, 57, 62, 65, 72], b: [34, 53, 58, 62, 69],
  f: [41, 53, 57, 60, 67], c: [36, 55, 60, 64, 67],
  g: [43, 55, 58, 62, 69], a: [33, 52, 57, 61, 67],
  s: [33, 52, 57, 62, 69], e: [40, 55, 58, 62, 67]
}
const scores = [
  { bpm: 71, key: 0, chords: 'dbfcgbscdbfcgbsa', strings: '12342132' },
  { bpm: 94, key: 2, chords: 'fbcdgbfcfbcdgbsa', strings: '12132432' },
  { bpm: 84, key: 5, chords: 'gbdcsdcbgbfcsdea', strings: '12432342' },
  { bpm: 114, key: -2, chords: 'ddgbddcsddgbecsa', strings: '12131214' },
  { bpm: 117, key: 2, chords:'ddabgbasddebdbsa', strings:'13242131' },
  { bpm: 76, key: 6, chords:'dcbsgbfdgecsdbfa', strings:'12434324' },
  { bpm: 82, key: 3, chords:'bfdsbcdggcfdggcs', strings:'14323213' },
  { bpm: 69, key: -3, chords:'ddbsbesseaaeddsa', strings:'13143231' },
  { bpm: 91, key: 5, chords:'fcdbgfbcfdbgcdsa', strings:'13423124' },
  { bpm: 125, key: -1, chords:'dddsddabggbsdesa', strings:'12121324' },
  { bpm: 96, key: 0, chords:'fbfcbgcfbbgdfcsa', strings:'12321423' },
  { bpm: 109, key: 4, chords:'dbedcdgaedcdgbsa', strings:'12413213' },
  { bpm: 129, key: 1, chords:'dgdadsdbdgdaecsa', strings:'12132421' }
]
// Melody in eighth notes. Zero sustains the preceding note, -1 is a rest.
const theme = [
  [69, 0, 72, 74, 0, 0, 0, -1], [72, 0, 69, 0, 65, 0, 0, 0],
  [-1, -1, 67, 69, 72, 0, 0, 69], [67, 0, 0, 0, -1, -1, 64, 65],
  [67, 0, 0, 69, 70, 0, 0, 0], [69, 0, 65, 0, 62, 0, 0, -1],
  [64, 0, 0, 0, 0, 0, -1, -1], [],
  [74, 0, 0, 72, 69, 0, 65, 0], [67, 0, 0, 69, 70, 0, 0, 0],
  [69, 0, 0, 72, 0, 77, 0, 0], [76, 0, 72, 0, 67, 0, 0, -1],
  [70, 0, 0, 0, 69, 0, 65, 0], [62, 0, 0, 0, -1, -1, 65, 67],
  [69, 0, 0, 0, 0, 0, 0, 0], [73, 0, 0, 0, -1, -1, -1, -1]
]
const note = n => 440 * 2 ** ((n - 69) / 12)
const clamp = x => Math.min(1, Math.max(0, Number(x) || 0))

let ctx, musicBus, fxBus, ensemble, noise, waves
let zone = -1, step = 0, next = 0, timer
let musicLevel = .55, fxLevel = .7
const last = new Map()

function gain(value, output) {
  const g = ctx.createGain()
  g.gain.value = value
  if (output) g.connect(output)
  return g
}

function setup() {
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -11
  compressor.ratio.value = 5
  compressor.knee.value = 12
  compressor.release.value = .18
  compressor.connect(ctx.destination)
  musicBus = gain(musicLevel, compressor)
  fxBus = gain(fxLevel, compressor)

  // A short stereo hall. One shared impulse, two independently mixed sends.
  const impulse = ctx.createBuffer(2, ctx.sampleRate * 1.5, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    let filtered = 0
    for (let i = 0; i < samples.length; i++) {
      filtered = .64 * filtered + .36 * (Math.random() * 2 - 1)
      samples[i] = filtered * (1 - i / samples.length) ** 4
    }
  }
  const hall = ctx.createConvolver()
  hall.buffer = impulse
  hall.connect(compressor)
  musicBus.connect(gain(.52, hall))
  fxBus.connect(gain(.23, hall))
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const wave = (...harmonics) => ctx.createPeriodicWave(
    new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics])
  )
  waves = {
    pluck: wave(1, .42, .21, .08, .09, .04, .025),
    strings: wave(1, .34, .17, .13, .06, .05, .024, .016, .008),
    flute: wave(1, .06, .09, .015, .025),
    glass: wave(1, .08, 0, .1, 0, 0, .045)
  }
  document.addEventListener('visibilitychange', sync)
}

// Every transient owns its envelope. All voices have a definite stop time.
function voice(source, output, t, length, peak, attack, pan, hold = 0, filter) {
  const amp = gain(0)
  const env = amp.gain
  env.setValueAtTime(0, t)
  env.linearRampToValueAtTime(peak, t + attack)
  env.linearRampToValueAtTime(peak * .85, t + attack + hold)
  env.exponentialRampToValueAtTime(.00005, t + length)
  if (filter) source.connect(filter).connect(amp)
  else source.connect(amp)
  if (pan) {
    const panner = ctx.createStereoPanner()
    panner.pan.value = pan
    amp.connect(panner).connect(output)
  } else amp.connect(output)
  source.start(t)
  source.stop(t + length + .01)
}

function tone(out, t, wave, freq, length, peak, attack = .004, pan = 0, end = freq, hold = 0) {
  const osc = ctx.createOscillator()
  if (waves[wave]) osc.setPeriodicWave(waves[wave])
  else osc.type = wave
  osc.frequency.setValueAtTime(freq, t)
  if (end !== freq) osc.frequency.exponentialRampToValueAtTime(end, t + length * .72)
  voice(osc, out, t, length, peak, attack, pan, hold)
}

function wind(out, t, from, to, length, peak, attack, pan = 0, q = 1) {
  const src = ctx.createBufferSource()
  src.buffer = noise
  src.loop = true
  src.playbackRate.value = .8 + Math.random() * .4
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = q
  f.frequency.setValueAtTime(from, t)
  f.frequency.exponentialRampToValueAtTime(to, t + length * .75)
  voice(src, out, t, length, peak, attack, pan, 0, f)
}

function musicStep(t, beat) {
  const { key, chords, strings } = scores[zone + 1]
  const bar = (step >> 3) % 16
  const pos = step % 8
  const chord = harmony[chords[bar]]
  const alternate = step % 256 >= 128
  const band = ensemble
  const dark = [2,6,8,10,11].includes(zone)
  const root = note(chord[0] + key)
  if (!pos) {
    // Soft attack and small pitch offsets keep the sustained voices airy.
    tone(band, t, 'flute', root, beat * 13, .137, .16, 0, root, beat * 5)
    for (let i = 1; i <= 3; i++) {
      const hz = note(chord[i] + key - 12)
      const pan = (i - 2) * .46
      tone(band, t, 'strings', hz, beat * 14, .052, beat * 2, pan, hz * 1.003, beat * 4)
      tone(band, t, 'flute', hz * .995, beat * 15, .04, beat * 2, -pan, hz, beat * 4)
    }
    if (bar % 2 === 0) wind(band, t, 290, dark ? 550 : 1060, beat * 20, .125, beat * 7, bar % 4 ? -.5 : .5)
  }
  if (((pos !== 7 && pos !== 3) || dark || alternate) && !(bar === 15 && pos > 3)) {
    const string = +strings[pos]
    const hz = note(chord[string] + key + (alternate && string === 1 ? 12 : 0))
    const pluck = pos % 4 ? .08 : .119
    tone(band, t, 'pluck', hz, beat * 5.4, pluck, .008, (string - 2) * .24)
    if (zone === 1 || (!pos && bar % 4 === 0))
      tone(band, t, 'glass', hz * 2.006, beat * 6, pluck * .24, .01, -.26)
  }
  const line = theme[bar]
  // Give the theme breathing room between variations.
  if (line[pos] > 0 && (!alternate || bar >= 8)) {
    let sustain = 1
    while (line[pos + sustain] === 0) sustain++
    const hz = note(line[pos] + key - (dark || zone === 1 ? 12 : 0))
    const len = sustain * beat
    tone(band, t, 'flute', hz * .99, len + .45, .073, .095, .1, hz * 1.004, len * .58)
    tone(band, t, 'glass', hz * 2, len + .3, .012, .11, -.1)
  }
  if (zone >= 0) {
    // Distant birds in the woodland, a pair of bells by the shrine.
    if (zone === 0 && bar % 4 === 2 && pos === 6) {
      const chirp = note(chord[3] + key + 36)
      tone(band, t, 'sine', chirp, .23, .014, .048, .66, chirp * 1.42)
      tone(band, t + .13, 'sine', chirp * 1.5, .33, .012, .041, .66, chirp)
    }
    if (zone === 1 && bar % 4 === 0 && !pos) {
      tone(band, t, 'glass', root * 8, 3, .068, .02, -.45)
      tone(band, t + beat * 2, 'glass', root * 12, 3.5, .046, .04, .41)
    }
    if (pos === 0 || pos === 5 || (dark && pos % 2 === 0)) {
      const freq = pos === 0 ? 127 : 177
      tone(band, t, 'flute', freq, .61, dark ? .22 : .137, .006, 0, 46)
      wind(band, t, 630, 135, .22, .18, .003)
    }
    if (pos % 2 || dark) wind(band, t, 6300, 3300, beat * .8, pos === 3 ? .039 : .02, .012, -.3)
  }
}

function schedule() {
  if (!ensemble || ctx.state !== 'running') return
  if (next < ctx.currentTime) next = ctx.currentTime + .02
  const beat = 30 / scores[zone + 1].bpm
  while (next < ctx.currentTime + .28) {
    musicStep(next, beat)
    next += beat
    step++
  }
}

function sync() {
  if (!ctx) return
  clearInterval(timer)
  if (document.hidden || !(musicLevel || fxLevel)) {
    ctx.suspend().catch(() => {})
    return
  }
  ctx.resume().then(schedule).catch(() => {})
  if (!musicLevel) return
  if (!ensemble) {
    ensemble = gain(0, musicBus)
    ensemble.gain.setTargetAtTime(.53, ctx.currentTime, .25)
    step = 0
    next = ctx.currentTime + .03
  }
  timer = setInterval(schedule, 110)
}

function start() {
  if (!ctx) {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    try { ctx = new Audio(); setup() } catch { ctx = null; return }
  }
  if (ctx.state !== 'running' || (!ensemble && musicLevel)) sync()
}

function volume(music, sfx) {
  const wasPlaying = !!musicLevel
  musicLevel = clamp(music)
  fxLevel = clamp(sfx)
  if (!ctx) return
  musicBus.gain.setTargetAtTime(musicLevel, ctx.currentTime, .028)
  fxBus.gain.setTargetAtTime(fxLevel, ctx.currentTime, .028)
  if (wasPlaying !== !!musicLevel || !(musicLevel || fxLevel) || ctx.state !== 'running') sync()
}

function scene(n) {
  if (zone === n || !Number.isInteger(n) || n < -1 || n > 11) return
  zone = n
  if (!ctx) return
  if (ensemble) {
    const old = ensemble
    old.gain.setTargetAtTime(0, ctx.currentTime, .18)
    setTimeout(() => old.disconnect(), 1400)
    ensemble = null
  }
  sync()
}

function play(key) {
  if (!ctx || !fxLevel || document.hidden) return
  const t = ctx.currentTime + .007
  const quiet = key === 'hover' || key === 'impact' || key === 'hurt'
  if (t - (last.get(key) ?? -1) < (quiet ? .115 : .05)) return
  last.set(key, t)
  const hit = (hz, end, length, level, delay = 0, wave = 'sine', pan = 0) =>
    tone(fxBus, t + delay, wave, hz, length, level, .004, pan, end)
  const rush = (a, b, len, level, atk = .01, delay = 0, pan = 0) =>
    wind(fxBus, t + delay, a, b, len, level, atk, pan)
  const bells = (notes, spacing, amp = .12, len = 1.1) =>
    notes.forEach((n, i) => {
      const hz = note(n)
      hit(hz, hz, len, amp, spacing * i, 'glass', i % 2 ? .21 : -.21)
      hit(hz * 2.01, hz * 2.01, len * .6, amp * .25, spacing * i, 'sine')
    })
  const thump = () => {
    hit(147, 43, .45, .32, .018, 'triangle')
    rush(1380, 180, .29, .48, .004)
  }
  switch (key) {
    case 'hover': hit(850, 1180, .09, .052); break
    case 'click': hit(1030, 600, .086, .12, 0, 'pluck'); rush(4600, 2200, .08, .135); break
    case 'select': bells([69, 76], .07, .105, .68); rush(270, 1750, .46, .115, .072); break
    case 'join': bells([50, 57, 62, 65, 69, 76, 81], .084, .136, 1.95); rush(280, 3000, 2, .36, .44); break
    case 'level': bells([62, 69, 74, 78, 81, 86], .092, .16, 1.55); hit(125, 72, .77, .24); break
    case 'loot': bells([83, 90], .062, .095, .54); break
    case 'death': hit(179, 42, 2.16, .32, 0, 'strings'); rush(530, 146, 1.9, .4, .09); break
    case 'potion': [350, 550, 670].forEach((n, i) => hit(n, n * 1.57, .205, .121, i * .073)); break
    case 'hurt': thump(); hit(245, 94, .25, .16, 0, 'strings'); break
    case 'impact': hit(192, 55, .26, .23); rush(1900, 370, .18, .37, .003); break
    case 'boss': thump(); rush(1370, 85, 1.2, .67, .095); hit(131, 48, 1.4, .24, 0, 'strings'); break
    default: {
      if (!/^cast[012][0-5]$/.test(key)) return
      const role = +key[4], skill = Math.min(4,+key[5])
      if(key[5]==='5')bells([70,74,77,82,89],.075,.1)
      const pitch = .95 + Math.random() * .1
      if (role === 0) {
        // Sword, wind rush, crimson siphon, blade storm.
        const count = [1, 2, 1, 1, 5][skill]
        for (let i = 0; i < count; i++) {
          const delay = i * .121
          const pan = i % 2 ? .28 : -.28
          rush(4900, 450, .34, .38, .047, delay, pan)
          hit(1750 * pitch, 1100, .31, .076, delay + .05, 'glass', -pan)
          hit(304, 80, .22, .17, delay, 'triangle')
        }
        if (skill === 2) rush(270, 4200, .6, .4, .15)
        if (skill === 3) hit(180, 712, .79, .19, .06, 'strings')
      } else if (role === 1) {
        const count = [1, 1, 3, 1, 7][skill]
        for (let i = 0; i < count; i++) {
          const delay = i * .084
          const pan = count > 1 ? i / count - .5 : 0
          hit(410 * pitch, 158, .195, .17, delay, 'pluck', pan)
          rush(5300, 1400, .27, .26, .013, delay + .018, -pan)
        }
        if (skill === 1) hit(1230, 427, .48, .093)
        if (skill === 3) rush(1300, 270, .63, .39, .06)
      } else {
        if (skill === 2) bells([86, 90, 93, 100], .045, .082)
        else if (skill === 3) bells([65, 72, 77, 81, 84], .1, .125, 1.45)
        else {
          hit(280 * pitch, 910, .38, .137, 0, 'glass')
          rush(360, 2100, .5, .44, .088)
          if (skill) {
            hit(210, 43, .8, .26, .195, 'strings')
            rush(1650, 190, skill === 4 ? 1.6 : .8, .49, .085, .19)
          }
          if (skill === 4) thump()
        }
      }
    }
  }
}

export const audio = { start, volume, scene, play }
