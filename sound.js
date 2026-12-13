// All source material is synthesized locally. A fixed rate keeps the textures
// identical across headphones, desktop speakers and OfflineAudioContext renders.
const SR = 32000
const TAU = Math.PI * 2
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))

function randomStream(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296
}

function makeTextures(ctx) {
  const random = randomStream(57941)
  const bipolar = () => random() * 2 - 1
  const buffer = (seconds, channels = 2) => ctx.createBuffer(channels, Math.round(seconds * SR), SR)
  const hiss = buffer(4.183), wind = buffer(5.317), pressure = buffer(6.461)
  // Split turbulent air into bands. Crossfade the seams before looping so even
  // the lowest rumble stays continuous during the quiet underwater section.
  function write(data, index, sample) {
    if (index < data.length) data[index] = sample
    else if (index < data.length + 1024) {
      const i = index - data.length
      data[i] = sample + (data[i] - sample) * (i / 1024)
    }
  }
  for (let c = 0; c < 2; ++c) {
    const hi = hiss.getChannelData(c), mid = wind.getChannelData(c), lo = pressure.getChannelData(c)
    let a = 0, b = 0, d = 0, e = 0, f = 0
    for (let i = 0; i < lo.length + 1024; ++i) {
      const n = bipolar()
      a += .38 * (n - a)
      b += .094 * (a - b)
      d += .026 * (b - d)
      e += .018 * (d - e)
      f += .005 * (e - f)
      write(hi, i, .15 * (n - a + 1.6 * (a - b)))
      write(mid, i, .21 * a + .40 * b + .58 * d - f)
      write(lo, i, 3.3 * (e - f))
    }
  }
  // Keep the deepest energy closer to mono than the airborne spray.
  const loL = pressure.getChannelData(0), loR = pressure.getChannelData(1)
  for (let i = 0; i < loL.length; ++i) {
    const l = loL[i], r = loR[i]
    loL[i] = .95 * l + .31 * r
    loR[i] = .95 * r + .31 * l
  }

  // A trapped bubble rises in pitch as it shrinks. Rain on the cedar instead
  // excites a pair of short, nearly fixed resonances and a noisy contact sound.
  function drops(seconds, count, underwater) {
    const out = buffer(seconds), left = out.getChannelData(0), right = out.getChannelData(1)
    for (let i = 0; i < count; ++i) {
      const wood = !underwater && random() < .57
      const pos = Math.floor(random() * left.length)
      const pan = random(), l = Math.sqrt(pan), r = Math.sqrt(1 - pan)
      const hz = underwater ? 240 * Math.pow(6, random()) : (wood ? 440 : 1150) * Math.pow(3.8, random())
      const decay = (wood ? 6 : underwater ? 10 : 7) * SR / hz
      const step = TAU * hz / SR
      const level = (underwater ? .24 : .145) * (.18 + .82 * random() ** 3)
      const drift = wood ? .001 : .055 + .19 * random()
      const damp = Math.exp(-1 / decay)
      let envelope = level
      for (let j = 0; j < decay * 4.2; ++j) {
        const t = j / decay, phase = step * j * (1 + drift * t)
        const tone = Math.sin(phase) + (wood ? .65 * Math.sin(phase * 2.43) : 0)
        const impact = bipolar() * (wood ? 2.2 : underwater ? .26 : 1.3)
        const v = envelope * Math.min(1, j / 5) * (tone + impact)
        envelope *= damp
        const p = pos + j < left.length ? pos + j : pos + j - left.length
        left[p] += l * v
        right[p] += r * v
      }
    }
    return out
  }

  // Stick-slip friction of wet ribs against the hull. Each slip re-excites
  // several damped modes. Uneven slip intervals give the groan its changing pitch.
  const creaks = Array.from({ length: 4 }, () => {
    const out = buffer(.72, 1), data = out.getChannelData(0)
    const fundamental = 182 + random() * 123, length = (.25 + .32 * random()) * SR
    const bend = bipolar() * .6
    for (let p = 0; p < length;) {
      const f = p / length, grain = .7 + .55 * random()
      const amplitude = .16 * grain * Math.sin(Math.PI * f) ** .7
      for (let j = 0; j < .066 * SR; j++) {
        const phase = TAU * j / SR * fundamental
        data[p + j] += amplitude * Math.exp(-j / (.012 * SR)) *
          (Math.sin(phase) + .47 * Math.sin(2.13 * phase) + .19 * Math.sin(4.71 * phase) + .16 * bipolar())
      }
      p += Math.round(SR * (.0075 + .012 * (f - .5) ** 2 + bend * .009 * f) * grain)
    }
    return out
  })
  return { hiss, wind, pressure, creaks, rain: drops(8.87, 3660, false), bubbles: drops(6.67, 203, true) }
}

export class Soundscape {
  constructor(context) {
    this.ctx = context
    this.owned = !context
    this.muted = false
    this.sources = new Set()
  }

  start() {
    const c = this.ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    this.offline = typeof c.startRendering === 'function'
    const ready = this.offline ? Promise.resolve() : c.resume()
    this._clear()
    this.sounds ??= makeTextures(c)
    this.random = randomStream(18453)
    this.origin = c.currentTime
    this.last = -Infinity
    this.nextCreak = 1.1
    this.nextSlap = .42
    this.strokePhase = null
    this.paused = false

    // A gentle soft knee leaves space for thunder and catches overlapping strikes.
    this.master = c.createGain()
    this.master.gain.value = this.muted ? 0 : 1
    const limiter = c.createWaveShaper()
    limiter.curve = Float32Array.from({length: 4097}, (_, i) => {
      const x = i / 2048 - 1, a = Math.abs(x)
      return a < .51 ? x : Math.sign(x) * (.51 + .46 * Math.tanh((a - .51) / .46))
    })
    this.mix = this._gain(1)
    this.mix.connect(this._filter('highpass', 26, .7)).connect(limiter).connect(this.master).connect(c.destination)
    this.air = this._gain(0)
    this.above = this._filter('lowpass', 12800, .63)
    this.air.connect(this.above).connect(this.mix)
    this.below = this._gain(0)
    this.below.connect(this.mix)

    // Independent periods, speeds and offsets keep the beds from cycling in sync.
    this.rain = this._loop('hiss', this.air, .84, 'lowpass', 6300)
    this.drops = this._loop('rain', this.air, .94)
    this.gust = this._loop('wind', this.air, .76, 'lowpass', 570)
    this.whistle = this._loop('wind', this.air, 1.06, 'bandpass', 345, 8)
    this.surf = this._loop('wind', this.air, 1.27, 'bandpass', 430, .54)
    this.foam = this._loop('hiss', this.air, .61, 'bandpass', 1280, .67)
    this.depth = this._loop('pressure', this.below, .78, 'lowpass', 133)
    this.current = this._loop('wind', this.below, .72, 'bandpass', 256, 1.2)
    this.bubbles = this._loop('bubbles', this.below, .9, 'lowpass', 1350)
    this.started = true
    this.update(0, .65, 0, .1, 0)
    return ready
  }

  _gain(level) {
    const node = this.ctx.createGain()
    node.gain.value = level
    return node
  }

  _filter(type, hz, q) {
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    return filter
  }

  _source(texture, rate) {
    const s = this.ctx.createBufferSource()
    s.buffer = typeof texture === 'string' ? this.sounds[texture] : texture
    s.playbackRate.value = rate
    s.loop = typeof texture === 'string'
    this.sources.add(s)
    s.onended = () => this.sources.delete(s)
    return s
  }

  _loop(texture, out, rate, type, hz, q = .45) {
    const src = this._source(texture, rate), volume = this._gain(0)
    const filter = type ? this._filter(type, hz, q) : null
    const pan = this.ctx.createStereoPanner()
    const chain = filter ? src.connect(filter) : src
    chain.connect(pan).connect(volume).connect(out)
    src.start(this.origin, this.random() * src.buffer.duration)
    return { gain: volume.gain, pitch: filter?.frequency, pan: pan.pan, rate: src.playbackRate }
  }

  // Short sounds all use audio-clock envelopes, even when the render rate dips.
  _shot(texture, out, at, pan, level, attack, decay, hz, endHz, rate = 1) {
    const src = this._source(texture, rate), volume = this._gain(0), panner = this.ctx.createStereoPanner()
    panner.pan.value = clamp(pan, -1, 1)
    let node = src
    if (hz) {
      const filter = this._filter('lowpass', hz, .55)
      filter.frequency.setValueAtTime(hz, at)
      filter.frequency.exponentialRampToValueAtTime(endHz || hz, at + attack + decay)
      node = src.connect(filter)
    }
    node.connect(panner).connect(volume).connect(out)
    volume.gain.setValueAtTime(0, at)
    volume.gain.linearRampToValueAtTime(level, at + attack)
    volume.gain.exponentialRampToValueAtTime(.0001, at + attack + decay * 2.5)
    src.start(at, src.loop ? this.random() * src.buffer.duration : 0)
    src.stop(at + attack + decay * 2.5 + .01)
  }

  _at(time) {
    return Math.max(this.ctx.currentTime, this.origin + (time ?? this.ctx.currentTime - this.origin))
  }

  update(time, intensity = .75, immersion = 0, strain = .25, stroke = 0) {
    if (!this.started || this.paused) return
    if (!this.offline && Math.abs(time + this.origin - this.ctx.currentTime) > .1) {
      this.origin = this.ctx.currentTime - time
    }
    if (time > this.last && time - this.last < .024) return
    this.last = time
    const t = this._at(time), storm = clamp(intensity), wet = clamp(immersion), load = clamp(strain)
    const gust = .5 + .26 * Math.sin(time * 1.27) + .17 * Math.sin(time * .63 - .9) + .07 * Math.sin(time * 4.27)
    const breaker = .49 + .27 * Math.sin(time * 1.89 + .33) + .23 * Math.sin(time * 2.44 + .7)
    const swell = .36 * load + .64 * breaker
    const move = (param, value, lag = .075) => param.setTargetAtTime(value, t, lag)
    move(this.air.gain, 1 - .82 * wet, .035)
    move(this.above.frequency, 13600 * Math.pow(.012, wet), .035)
    move(this.below.gain, wet, .042)
    move(this.rain.gain, .105 + .19 * storm + .047 * gust)
    move(this.rain.pitch, 4300 + 3000 * storm + 790 * gust)
    move(this.drops.gain, .18 + .24 * storm)
    move(this.drops.rate, .83 + .14 * storm + .045 * gust, .48)
    move(this.gust.gain, .093 + (.24 + .17 * storm) * gust)
    move(this.gust.pitch, 240 + 550 * gust)
    move(this.gust.pan, .45 * Math.sin(.67 * time))
    move(this.whistle.gain, .91 * storm * gust ** 2)
    move(this.whistle.pitch, 219 + 224 * gust + 21 * Math.sin(4.1 * time), .23)
    move(this.whistle.pan, -.53 * Math.cos(.8 * time))
    move(this.surf.gain, .18 + (.29 + .37 * storm) * swell)
    move(this.surf.pitch, 224 + 363 * swell)
    move(this.surf.pan, .48 * Math.sin(1.62 * time + .55))
    move(this.foam.gain, .085 + .60 * swell ** 2)
    move(this.foam.pan, .36 * Math.cos(2.12 * time))
    move(this.depth.gain, .28 + .15 * gust)
    move(this.current.gain, .14 + .22 * breaker)
    move(this.current.pitch, 182 + 163 * breaker)
    move(this.bubbles.gain, .16 + .23 * swell)

    const rng = this.random
    if (time >= this.nextCreak && wet < .5) {
      const creak = this.sounds.creaks[Math.floor(4 * rng())]
      this._shot(creak, this.air, t, rng() - .5, .32 + .6 * load, .058, .83, 2600, 1500, .78 + .4 * rng())
      this.nextCreak = time + .96 + (2.95 - 1.88 * load) * rng()
    }
    if (time >= this.nextSlap && wet < .5) {
      const side = rng() * 1.56 - .78, level = .24 + .59 * swell
      this._shot('wind', this.air, t, side, level, .026, .40, 560, 113, .8)
      this._shot('bubbles', this.air, t + .04, side, .73 * level, .052, .61, 2450, 850, 1.45)
      this.nextSlap = time + .54 + 1.44 * rng()
    }
    // The blade enters and leaves the water at -π/2 and π/2 in the canoe rig.
    const phase = Math.floor(2.8 * time / Math.PI + .5)
    if (phase !== this.strokePhase && stroke > .05 && wet < .5) {
      const enter = phase % 2 === 0, level = clamp(stroke)
      this._shot('wind', this.air, t, .53, level * (enter ? .64 : .28), .037, .57, 2900, 550)
      this._shot('bubbles', this.air, t + .03, .58, .67 * level, .09, .8, 3600, 1550, 1.87)
    }
    this.strokePhase = phase
  }

  thunder(distanceInMeters = 460, pan = 0, strength = 1, time) {
    if (!this.started || strength <= 0) return
    const d = Math.max(0, distanceInMeters), t = this._at(time) + d / 343
    const near = 1 / (1 + d / 310), rng = this.random
    const power = strength * (.16 + 1.32 * near ** .64)
    const cutoff = 430 + 10200 * near ** 1.55
    const strike = (texture, delay, direction, level, attack, decay, startHz, endHz, speed) =>
      this._shot(texture, this.air, t + delay, direction, level * power, attack, decay, startHz, endHz, speed)

    // The initial snap loses its treble with distance. Delayed sections of the
    // lightning channel arrive from different directions and merge into a roll.
    strike('hiss', 0, pan, 2.1 * near, .002, .115, cutoff, 490, .88)
    strike('wind', .004, pan, 1.68, .013, .57, cutoff, 190, 1.35)
    strike('pressure', .028, pan * .6, 1.95, .052, 1.36, 270, 75, 1.49)
    for (let i = 0; i < 5; i++) {
      const delay = .035 + .092 * i + .087 * rng()
      const dir = pan * .87 + .55 * (rng() - .5)
      strike('wind', delay, dir, (.46 + rng()) * (1 - delay), .004 + rng() * .028,
        .24 + .34 * rng(), cutoff * (.81 - .11 * i), 136, .93 + .69 * rng())
    }
    for (let i = 0; i < 7; i++) {
      const delay = .29 + .53 * i + .41 * rng(), dir = pan * .38 + (rng() - .5) * 1.22
      const weight = (.91 + .49 * rng()) * Math.exp(-.38 * delay)
      strike('pressure', delay, dir, weight, .09 + .41 * rng(), 1.82, 157, 60, .79 + .48 * rng())
      strike('wind', delay + .04, dir, weight * .64, .072 + .29 * rng(), 1.74, 440 - 39 * i, 108, .83)
    }
  }

  splash(time) {
    if (!this.started) return
    const t = this._at(time)
    // The impact straddles the surface. Foam and entrained air linger after
    // the above-water rain has been damped out.
    this._shot('pressure', this.mix, t, .13, 1.8, .018, .69, 260, 65, 1.55)
    this._shot('wind', this.mix, t, .32, 1.7, .022, .76, 3500, 109, 1.3)
    this._shot('hiss', this.air, t + .021, .21, 1.88, .031, .84, 8600, 830)
    this._shot('rain', this.air, t + .06, .5, 1.41, .18, 1.28, 4700, 1680, 1.2)
    this._shot('wind', this.below, t + .11, -.17, 1.38, .22, 2.36, 690, 188, .8)
    for (let i = 0; i < 6; ++i) {
      this._shot('bubbles', this.mix, t + .048 + i * .174, this.random() * 1.34 - .67,
        1.22 - .118 * i, .06 + .19 * this.random(), 1.31, 2400 - 233 * i, 560, 1.5 - i * .135)
    }
  }

  mute(value) {
    this.muted = !!value
    if (this.started) this.master.gain.setTargetAtTime(value ? 0 : 1, this.ctx.currentTime, .02)
  }

  pause(value) {
    this.paused = !!value
    if (this.started && !this.offline) return value ? this.ctx.suspend() : this.ctx.resume()
  }

  _clear() {
    this.started = false
    for (const source of this.sources) {
      source.stop()
      source.disconnect()
    }
    this.sources.clear()
    this.master?.disconnect()
  }

  dispose() {
    this._clear()
    this.sounds = null
    if (this.owned && this.ctx) {
      const context = this.ctx
      this.ctx = null
      return context.close()
    }
  }
}
