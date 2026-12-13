import * as T from 'three'

// Each channel is a chain of finite line sources. Integrating the Gaussian
// along each segment keeps a constant exposure through corners and avoids
// a trail of bright dots where many short segments overlap.
const vertex = `
  uniform vec4 viewportSize;
  uniform float age, power;
  attribute vec4 tail, tip;
  attribute vec2 branch;
  varying vec3 segment;
  varying vec4 beam;

  void main(){
    vec4 a = projectionMatrix * modelViewMatrix * vec4(tail.xyz, 1.);
    vec4 b = projectionMatrix * modelViewMatrix * vec4(tip.xyz, 1.);
    if (min(a.w,b.w) < .01) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    vec2 res = viewportSize.zw;
    vec2 d = (b.xy/b.w - a.xy/a.w) * (.5 * res);
    float len = max(.0001, length(d));
    vec2 dir = d / len;
    float order = branch.x;
    float scale = max(.38, res.y/1080.);
    float pad = ceil(2. + scale * (order < .5 ? 19. : order < 1.5 ? 10. : 5.));
    vec2 offset = position.xy * pad;
    float edge = position.x*.5+.5;
    gl_Position = mix(a,b,edge);
    gl_Position.xy += (dir * offset.x + vec2(-dir.y,dir.x) * offset.y)
                       * 2. * gl_Position.w / res;
    segment = vec3(offset.x + edge * len, offset.y, len);
    // Subsequent return strokes follow the same channel. Smaller forks
    // cool faster and don't all re-ignite at the same intensity.
    float hot = exp2(-age * branch.y);
    float current = power * mix(.22,1.,hot);
    beam = vec4(tail.w*current, tip.w*current, order, scale);
  }
`

const fragment = `
  varying vec3 segment;
  varying vec4 beam;
  float profile(float sigma){
    vec2 p = vec2(segment.x,segment.z-segment.x)/sigma;
    vec2 cdf = tanh(.79788456 * p * (1. + .044715*p*p));
    float v = segment.y/sigma;
    return .5 * (cdf.x+cdf.y) * exp(-.5*v*v);
  }
  void main(){
    float w = mix(beam.x,beam.y,clamp(segment.x/segment.z,0.,1.));
    float scale = beam.w;
    float r = scale * (.49 / (1. + beam.z*.58));
    // Include the pixel footprint even for hairline leaders.
    float core = sqrt(.15 + r*r);
    float a = profile(core) * r/core;
    float b = profile(1.72*scale);
    float c = profile(6.1*scale / (1.+beam.z));
    vec3 color = a * vec3(20.,21.,26.) + b * vec3(.58,.83,1.64)
                 + c * vec3(.077,.105,.235);
    gl_FragColor = vec4(w*color,1.);
  }
`

export function makeLightning(scene) {
  const geometry = new T.InstancedBufferGeometry()
  geometry.instanceCount = 0
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -1,-1,0,  1,-1,0,  1,1,0,  -1,1,0
  ], 3))
  geometry.setIndex([0,1,2,0,2,3])
  const capacity = 8192
  function attribute(name, size) {
    const a = new T.InstancedBufferAttribute(new Float32Array(size * capacity), size)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  const tail = attribute('tail', 4), tip = attribute('tip', 4), branch = attribute('branch', 2)
  const uniforms = {
    viewportSize: {value: new T.Vector4()},
    age: {value: 0},
    power: {value: 0}
  }
  const material = new T.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment,
    blending: T.AdditiveBlending, transparent: true, depthTest: true, depthWrite: false
  })
  const bolt = new T.Mesh(geometry, material)
  bolt.name = 'Lightning'
  bolt.frustumCulled = false
  bolt.visible = false
  bolt.renderOrder = 2
  bolt.onBeforeRender = renderer => renderer.getCurrentViewport(uniforms.viewportSize.value)
  scene.add(bolt)

  function strike(seed, x, z, height) {
    let state = seed | 0, count = 0
    function random() {
      let n = state = (state + 0x6D2B79F5) | 0
      n = Math.imul(n ^ n >>> 15, n | 1)
      n ^= n + Math.imul(n ^ n >>> 7, n | 61)
      return ((n ^ n >>> 14) >>> 0) / 4294967296
    }
    const between = (a,b) => a + random() * (b-a)
    const sign = () => random() < .5 ? -1 : 1
    const point = (a,b,c) => new T.Vector3(a,b,c)
    // Generate in units of cloud height, with local +X crossing the sightline.
    bolt.position.set(x, 0, z)
    bolt.rotation.y = Math.atan2(-x, -z)
    bolt.scale.setScalar(height)

    function path(from, to, order, energy) {
      const size = from.distanceTo(to)
      const steps = 2 ** Math.ceil(Math.log2(Math.max(4, 290*size)))
      const p = new Array(steps+1)
      p[0] = from
      p[steps] = to
      // Perturb each midpoint in the plane perpendicular to the local
      // heading, so even an almost horizontal fork keeps fine structure.
      for (let s = steps/2; s >= 1; s /= 2) {
        for (let i = s; i < steps; i += s*2) {
          const a = p[i-s], b = p[i+s]
          const bend = (random()+random()-1) * (.29 + .04*order)
          const m = p[i] = a.clone().lerp(b, between(.36,.64))
          m.x += (a.y-b.y) * bend
          m.y += (b.x-a.x) * bend
          m.z += between(-.16,.16) * a.distanceTo(b)
        }
      }
      const cool = order ? between(3,10)*order : 0
      const phase = random()*6.28
      let prev = 0
      for (let i = 0; i <= steps && count < capacity; i++) {
        const u = i / steps, b = p[i]
        const plasma = .93 + .13*Math.sin(21*u+phase) + between(-.09,.09)
        const taper = order ? (1-u)**1.15 : Math.min(1, u*8) ** 2
        const power = energy * plasma * taper * (order ? T.MathUtils.smoothstep(b.y,.012,.085) : 1)
        if (i) {
          const a = p[i-1]
          tail.setXYZW(count, a.x,a.y,a.z,prev)
          tip.setXYZW(count, b.x,b.y,b.z,power)
          branch.setXY(count++,order,cool)
        }
        prev = power
      }
      return u => p[Math.round(u*steps)]
    }

    function fork(start, angle, length, energy, order) {
      const end = start.clone().addScaledVector(
        point(Math.sin(angle), -Math.cos(angle), between(-.42,.42)), length
      )
      end.y = Math.max(.012,end.y)
      const along = path(start,end,order,energy)
      if (order >= 3 || length < .055) return
      const children = Math.floor(between(1,3) + length*9)
      for (let i=0; i<children; i++) {
        const t = between(.13,.86)
        fork(along(t), .87*angle + sign()*between(.34,1.15),
          length*between(.11,.54)*(1-.45*t), energy*between(.19,.65)*(1-t), order+1)
      }
    }
    const main = path(point(sign()*between(.07,.28),1,between(-.1,.1)),point(0,-.01,0),0,1)
    // One or two long leaders spread laterally just below the cloud
    // shelf. Choose the junction by altitude, independent of how much
    // of the main channel happens to be spent zigzagging near the top.
    const major = 3 + Math.floor(random()*3)
    const side = sign()
    for (let i=0; i<major; i++) {
      const y = i<2 ? between(.30,.51) : between(.20,.80)
      let t = 0
      while (main(t).y > y) t += 1/512
      const root = main(t)
      const angle = i === 0 ? between(1.18,1.57) : between(.5,1.35)
      const len = i === 0 ? between(.52,.87) : Math.min(root.y*1.4, between(.28,.60))
      fork(root, (i < 2 ? (i ? -side : side) : sign()) * angle,
        len, between(.19,.375), 1)
    }
    for (let i=0; i<24; i++) {
      const root = main(between(.08,.955))
      const len = Math.min(root.y, between(.015, i<8 ? .26 : .09))
      fork(root, sign()*between(.38,1.65), len, between(.021,.12), 1)
    }
    geometry.instanceCount = count
    for (const a of [tail,tip,branch]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, count*a.itemSize)
      a.needsUpdate = true
    }
  }
  function update(ageSeconds, strength) {
    bolt.visible = strength > 0 && ageSeconds >= 0
    uniforms.age.value = ageSeconds
    uniforms.power.value = strength
  }
  return {strike, update}
}
