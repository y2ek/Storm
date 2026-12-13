import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI, abs, sqrt } = Math
const v = (...p) => new T.Vector3(...p)
const up = v(0, 1, 0)
const down = v(0, -1, 0)
const group = (parent, ...xyz) => {
  const o = new T.Group()
  if (parent) parent.add(o)
  if (xyz.length) o.position.set(...xyz)
  return o
}

// Bake the rigid parts together, keeping the joints independently animatable.
function batch(parent) {
  const sets = new Map()
  for (const m of [...parent.children]) {
    if (!m.isMesh) continue
    m.updateMatrix()
    const g = m.geometry.applyMatrix4(m.matrix)
    const tint = new T.Color(m.userData.tint)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    if (!sets.has(m.material)) sets.set(m.material, [])
    sets.get(m.material).push(g)
    parent.remove(m)
  }
  for (const [mat, parts] of sets) {
    const m = new T.Mesh(mergeGeometries(parts), mat)
    m.castShadow = m.receiveShadow = true
    parent.add(m)
  }
}

function piece(parent, g, material, tint, xyz = [0, 0, 0]) {
  const m = new T.Mesh(g, material)
  m.userData.tint = tint
  m.position.set(...xyz)
  parent.add(m)
  return m
}

function box(parent, mat, col, xyz, w, h, d) {
  return piece(parent, new T.BoxGeometry(w, h, d), mat, col, xyz)
}
function oval(parent, mat, col, xyz, w, h, d) {
  const tiny = Math.max(w,h,d) < .045
  return piece(parent, new T.SphereGeometry(1, tiny?8:16, tiny?5:10).scale(w, h, d), mat, col, xyz)
}
function rod(parent, mat, col, a, b, r0, r1 = r0, sides = 10) {
  const start = v(...a), end = v(...b)
  const d = end.clone().sub(start)
  const g = new T.CylinderGeometry(r1, r0, d.length(), sides)
  const m = piece(parent, g, mat, col, start.lerp(end, .5).toArray())
  m.quaternion.setFromUnitVectors(up, d.normalize())
  return m
}
function tube(parent, mat, col, line, r, sides = 7) {
  const path = new T.CatmullRomCurve3(line.map(p => v(...p)))
  const g = new T.TubeGeometry(path, Math.max(11, line.length), r, r<.012 ? 5 : sides, false)
  return piece(parent, g, mat, col)
}

function grid(n, m, point) {
  const pos = [], uv = [], index = []
  for (let j = 0; j <= m; ++j) {
    for (let i = 0; i <= n; ++i) {
      const u = i / n, w = j / m
      const [x, y, z, s = u, t = w] = point(u, w)
      pos.push(x, y, z)
      uv.push(s, t)
      if (i && j) {
        const a = (n + 1) * (j - 1) + i - 1, b = a + n + 1
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// The last two profile entries are the fore/aft offset and the depth of fabric folds.
function shape(parent, mat, tint, profile, sides = 24, phase = 0) {
  const g = grid(sides, profile.length - 1, (u, w) => {
    const a = u * PI * 2, j = Math.round(w * (profile.length - 1))
    const [y, rx, rz = rx, z = 0, wrinkle = 0] = profile[j]
    const ripple = wrinkle * (.5 * sin(a*5 + w*4 + phase) + .24 * sin(9*a - 7*w) +
      .16 * cos(13*a + j) + .35 * cos(3*a + j*2.4))
    return [cos(a) * (rx + ripple), y + .58*wrinkle*sin(a*3 + j), z + sin(a)*(rz + ripple)]
  })
  // Average the two normals at the UV seam.
  const normal = g.attributes.normal
  for (let j = 0; j < profile.length; ++j) {
    const i = j * (sides + 1), k = i + sides
    const n = v().fromBufferAttribute(normal, i).add(v().fromBufferAttribute(normal, k)).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    normal.setXYZ(k, n.x, n.y, n.z)
  }
  return piece(parent, g, mat, tint)
}

function grainTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(1024, 256)
  let seed = 418
  for (let y = 0, i = 0; y < 256; ++y) {
    for (let x = 0; x < 1024; ++x) {
      const a = x * 2*PI / 1024
      const b = y * 2*PI / 256
      const w = b + .05*sin(2*a + 2*b) + .011*cos(5*a - 3*b) + .003*cos(8*a+7*b)
      seed = seed * 16807 % 2147483647
      const l = 208 + 13*sin(w*16) + 6*sin(w*59) - 45*(.5 + .5*cos(w*25))**10 +
        11*sin(w*107 + sin(a*8)) + 17*seed/2147483647
      img.data[i++] = l
      img.data[i++] = l
      img.data[i++] = l
      img.data[i++] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// Creased nylon and rain beads. Store the relief and roughness together.
function rainTexture() {
  const data = new Uint8Array(512*256*4)
  let seed = 78218
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (let y=0,i=0; y<256; y++) {
    for (let x=0; x<512; x++) {
      const a = x*PI/256, b = y*PI/128
      const q = cos(11*a+2*sin(3*b)) + .62*cos(16*a-5*b)
      const p = cos(6*b+q*2+1.2*cos(7*a))
      const ripple = .25*q+.14*p+.5*cos(19*b+q*3)+.15*sin(54*b-q)
      data[i++] = 88+rand()*23+36*ripple
      data[i++] = 180+rand()*18+20*ripple
      data[i++] = 255
      data[i++] = 255
    }
  }
  for (let i=0; i<900; i++) {
    const x = Math.floor(rand()*506+3), y = Math.floor(rand()*250+3)
    const size = rand()*1.3 + .54
    for (let m=-2; m<=2; m++) {
      for (let n=-2; n<=2; n++) {
        const k = ((y+n)*512+x+m)*4, bead = Math.max(0,1-(m*m+.84*n*n)/(size*size))
        data[k] = Math.min(255,data[k]+106*bead)
        data[k+1] *= 1-.76*bead
      }
    }
  }
  const map = new T.DataTexture(data,512,256)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

function hull(boat, wood, wet, metal) {
  // Loft from keel to gunwale, with rocker and swept ends.
  function section(t, w, side, inset = 0) {
    const f = abs(t), r = f**2
    const beam = .498 * (1 - f**1.83)
    const angle = w * 1.68
    const x = Math.max(.002, beam - inset) * sin(angle)
    const keel = -.196 + .135*r + .08*r*r + inset
    const top = .265 + .095*r + .17*r**3
    const y = keel + (top-keel) * (1-cos(angle)) / (1-cos(1.68))
    return [side*x, y, t*(2.1 + .2*w - .025*w*w - inset)]
  }
  const line = (w, side, inset, y = 0) => Array.from({length:41}, (_, i) => {
    const p = section(i/20 - 1, w, side, inset)
    p[1] += y
    return p
  })
  const colors = [0x44271d,0x542a1c,0x5a3223,0x6a3720,0x693422,0x733721,
    0x864327,0xa7532c,0xb96231,0x904122,0x74341f,0x50281c]
  for (const side of [-1, 1]) {
    for (const inset of [0,.018]) {
      for (let i=0; i<12; i++) {
        const skin = grid(48, 3, (u, w) => {
          const p = section(2*u-1, (i+w)/12, side, inset)
          if (w===0 || w===1) p[0] -= (inset ? -1 : 1)*.002*side
          return [...p, 1.6*u+i*.317, w*.14+i*.231]
        })
        piece(boat, skin, wood, inset ? [0xba703f,0xd68a4c,0xa95f33][i%3] : colors[i])
      }
    }
    for (const [w, inset, y, r, col] of [
      [1, .011, -.006, .030, 0x39251c], [1, .012, .012, .022, 0xb17443],
      [.96, -.005, 0, .008, 0x211914], [.93, -.003, 0, .005, 0xd6ab6b],
      [.80, -.003, 0, .004, 0x69331e], [.75, -.003, 0, .003, 0xcca16c]
    ]) tube(boat, wet, col, line(w, side, inset, y), r)
    for (let i = -9; i <= 9; ++i) {
      const t = i*.094
      const p = section(t, 1, side, .014)
      oval(boat, metal, 0xac875a, [p[0], p[1]+.034, p[2]], .009,.004,.009)
    }
  }
  tube(boat, wet, 0x271b15, line(0, 1, 0), .023)
  tube(boat, wet, 0x753a23, line(0, 1, .026), .023)
  for (let i = -9; i <= 9; ++i) {
    const rib = []
    for (let j=-12; j<=12; ++j) rib.push(section(.094*i, abs(j)/12, Math.sign(j), .031))
    tube(boat, wet, i%2 ? 0x6c3a21 : 0x8f562e, rib, .017)
  }
  for (const s of [-1,1]) {
    const deck = grid(10, 12, (u,w) => {
      const p = section((.792 + .208*w)*s, 1, 1)
      return [p[0]*(2*u-1), p[1] + .015 + .018*sin(u*PI), p[2], w, u]
    })
    piece(boat, deck, wood, 0xb15d2e)
    tube(boat, metal, 0x6b482f, Array.from({length:16}, (_, i) => section(s, i/15, 1)), .019)
    const z = 1.965*s
    rod(boat, metal, 0x61432d, [0,.42,z], [0,.484,z], .023, .016)
    rod(boat, metal, 0xb4915d, [-.068,.482,z], [.068,.482,z], .012)
    tube(boat, wet, 0xaa9067, [[-.05,.47,z],[.016,.465,z],[.04,.444,z],
      [.02,.431,1.88*s],[.096,.395,1.75*s],[.095,.315,1.69*s],[.085,.27,1.62*s]],.009)
  }
  for (const z of [-1.26, .235, .525, 1.4]) {
    const w = .49*(1 - (abs(z)/2.275)**1.83)
    const y = z>1 ? .269 : .197
    box(boat, wet, 0x924f2d, [0,y,z], 2*w,.044,z>1 ? .163 : .066)
    for (const s of [-1,1]) {
      box(boat, metal, 0x352d26, [s*(w-.029),y+.017,z], .043,.022,.067)
      const top = section(z/2.275,1,s,.025)
      rod(boat,metal,0x59442f,[s*(w-.029),y+.026,z],top,.006)
      for (let k=-1;k<=1;++k) {
        const x = s*(w-.058+.014*k)
        tube(boat, wet, 0xbc9e74, [[x,y-.018,z-.027],[x,y+.022,z-.03],
          [x,y+.026,z],[x,y+.021,z+.03],[x,y-.019,z+.03]],.006)
      }
    }
  }
  box(boat, wet, 0x4b3223, [0,.196,.38], .54,.034,.29)
  for (let i=-10;i<=10;i++) {
    box(boat, wet, i%2 ? 0x8f6c41 : 0x765432, [.022*i,.217,.38], .018,.009,.244)
  }
  const coil = []
  for (let k=0;k<=120;k++) {
    const a = k*.34, r = .078 + .034*sin(.17*a)
    coil.push([-.087 + r*cos(a), .299 + k*.00033 + .006*sin(3*a), 1.40 + .56*r*sin(a)])
  }
  tube(boat, wet, 0xb89a68, coil, .007)
  batch(boat)
}

function makeLantern(boat, metal) {
  const lantern = group(boat, .10,.414,1.40)
  const brass = 0x885a33, iron = 0x32261f
  shape(lantern, metal, brass, [
    [-.124,.069],[-.12,.078],[-.11,.076],[-.105,.069],[-.088,.067],
    [-.079,.073],[-.074,.07],[-.056,.042],[-.052,.01]
  ])
  shape(lantern, metal, iron, [
    [.056,.024],[.066,.068],[.074,.073],[.08,.072],[.086,.055],
    [.112,.04],[.12,.053],[.126,.052],[.135,.021],[.146,.009]
  ])
  for (const s of [-1,1]) {
    tube(lantern,metal,iron,[[s*.052,-.086,0],[s*.075,-.044,0],[s*.075,.076,0],
      [s*.058,.107,0],[s*.036,.11,0]],.009)
    tube(lantern,metal,brass,[[s*.062,.095,0],[s*.081,.155,-.02],[s*.06,.203,-.026],
      [0,.22,-.024]],.003)
    for (const z of [-1,1]) {
      tube(lantern,metal,iron,[[s*.005,-.062,z*.047],[s*.038,0,z*.043],
        [s*.048,.042,z*.028],[s*.048,.067,z*.025]],.0026)
    }
  }
  batch(lantern)
  const core = new T.MeshBasicMaterial({color:0xffd684, toneMapped:false})
  const glass = new T.Mesh(new T.SphereGeometry(1,20,14).scale(.053,.085,.053),core)
  lantern.add(glass)
  const light = new T.PointLight(0xff913b,2.35,3.7,1.8)
  light.position.set(0,.044,-.02)
  lantern.add(light)
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const grad = ctx.createRadialGradient(64,64,0,64,64,64)
  for (const [p,a] of [[0,1],[.09,.8],[.22,.32],[.42,.11],[.75,.022],[1,0]])
    grad.addColorStop(p,'rgba(255,147,47,'+a+')')
  ctx.fillStyle = grad
  ctx.fillRect(0,0,128,128)
  const glow = new T.Sprite(new T.SpriteMaterial({
    map:new T.CanvasTexture(c), depthWrite:false, blending:T.AdditiveBlending, transparent:true, toneMapped:false
  }))
  glow.scale.setScalar(.85)
  glow.position.set(.045, .02, .07)
  lantern.add(glow)
  return {lantern, light, glow}
}

const gold = 0xec9414, yoke = 0xf6a41c, dark = 0x1b2227, vest = 0x343c40
const tape = 0xc7bea1, trim = 0x8f4c11, glove = 0x282827

function raincoat(body, mat) {
  shape(body,mat,gold,[
    [-.085,.16,.107,.012],[-.067,.217,.15,.023,.008],[-.049,.231,.159,.018,.011],
    [-.012,.234,.162,.011,.018],[.008,.224,.155,.016,.013],
    [.038,.217,.143,.006,.012],[.055,.211,.143,0,.016],[.076,.207,.135,0,.01],
    [.097,.196,.13,0,.02],[.123,.206,.136,0,.013],[.16,.197,.126,0,.01],
    [.265,.202,.132,0,.004],[.432,.221,.148,0,.006],[.495,.232,.139,0,.009],
    [.538,.246,.129,0,.01],[.578,.194,.101,0,.006],[.595,.117,.09,0,.01]
  ],36)
  shape(body,mat,trim,[[-.064,.22,.152,.023],[-.054,.234,.161,.018]])
  // Padded buoyancy vest and its two compression bands.
  shape(body,mat,vest,[
    [.163,.19,.135],[.172,.22,.156],[.207,.226,.166],[.26,.219,.154],
    [.3,.227,.167],[.402,.235,.179],[.441,.236,.172],[.465,.225,.16],
    [.515,.188,.145],[.55,.149,.13],[.573,.124,.084]
  ],36)
  for (const y of [.195,.301]) {
    const x = y>.2 ? .234 : .232, z = y>.2 ? .173 : .17
    shape(body,mat,dark,[[y-.019,x,z],[y+.019,x,z]])
    for (const s of [-1,1])
      box(body,mat,0x51473c,[s*.148,y,.132],.065,.048,.019).rotation.y = s*.56
  }
  for (const s of [-1,1]) {
    tube(body,mat,dark,[[s*.034,.33,.173],[s*.039,.39,.178],[s*.047,.461,.163],[s*.065,.51,.138]],.004)
    const strap = shape(body,mat,dark,[
      [.351,.031,.012,.158],[.454,.035,.012,.145],[.502,.035,.015,.123],
      [.556,.034,.016,.102],[.58,.034,.014,.068],[.588,.03,.012,.01]
    ],12)
    strap.position.x=s*.125
    box(body,mat,tape,[s*.124,.412,.161],.036,.078,.006).rotation.x=-.145
    box(body,mat,0x797264,[s*.124,.355,.169],.063,.012,.014)
    box(body,mat,dark,[s*.124,.355,.178],.041,.018,.006)
  }
  shape(body,mat,trim,[
    [.481,.145,.152,.037],[.512,.17,.17,.047,.008],
    [.533,.165,.17,.046,.012],[.549,.17,.172,.044,.009],[.576,.165,.159,.04,.013]
  ],28)
  batch(body)
}

function hood(head, mat) {
  shape(head,mat,yoke,[
    [-.065,.135,.14,.036,.012],[-.043,.183,.193,.033,.008],
    [-.017,.167,.184,.028,.016],[.004,.177,.186,.037,.009],
    [.034,.153,.173,.023,.013],[.055,.148,.17,.022,.009],
    [.089,.143,.169,.016,.01],[.104,.138,.166,.015,.007],[.137,.139,.167,.01,.005],
    [.19,.136,.162,0,.003],[.234,.123,.144,-.004,.004],
    [.272,.1,.122,-.004,.003],[.296,.071,.081,-.008,.002],
    [.31,.043,.047,-.007],[.317,.001,.001,-.01]
  ],36,.41)
  // Hood crown seam and laminated brow.
  for (const s of [-1,1]) {
    tube(head,mat,0xbb6b12,[[s*.055,.016,.206],[s*.057,.066,.185],[s*.061,.139,.162],
      [s*.065,.208,.135],[s*.059,.26,.107],[s*.055,.291,.064],
      [s*.049,.307,0],[s*.052,.29,-.082],[s*.058,.243,-.13]],.003)
    tube(head,mat,trim,[[s*.097,.198,-.131],[s*.098,.135,-.126],[s*.099,.061,-.139],
      [s*.094,.011,-.16]],.005)
  }
  oval(head,mat,0x211d1b,[0,.112,-.119],.107,.136,.062)
  oval(head,mat,0x946042,[0,.114,-.145],.082,.087,.044)
  oval(head,mat,0x241f1c,[0,.053,-.147],.096,.062,.059)
  oval(head,mat,0x383436,[0,.151,-.17],.09,.031,.026)
  oval(head,mat,0xc5740b,[0,.208,-.132],.123,.019,.083).rotation.x = -.12
  batch(head)
}

function arm(man, mat, s) {
  const upper = group(man), lower = group(man), hand = group(man)
  shape(upper,mat,gold,[
    [-.23,.018],[-.17,.053],[-.075,.079],[0,.101,.103,0,.006],[.18,.104,.102,0,.01],
    [.33,.096,.097,0,.006],[.55,.089,.093,0,.012],[.61,.094,.097,0,.008],
    [.68,.078,.081,0,.013],[.73,.084,.089,0,.013],[.79,.079,.086,0,.012],
    [.84,.085,.087,0,.009],[.9,.072,.082,0,.007],[1,.073,.077,0,.01],
    [1.12,.054],[1.2,.003]
  ],22,s)
  shape(upper,mat,tape,[[.36,.1],[.433,.099]])
  shape(upper,mat,trim,[[.34,.099],[.357,.099]])
  shape(lower,mat,gold,[
    [-.15,.026],[-.07,.054],[0,.078],[.11,.084,.081,0,.006],[.26,.079,.079,0,.011],
    [.32,.083,.081,0,.009],[.39,.072,.069,0,.008],[.5,.071,.079,0,.008],
    [.56,.063,.067,0,.012],[.61,.075,.071,0,.006],[.67,.063,.068,0,.008],
    [.74,.068,.065,0,.009],[.81,.055,.062,0,.005],[.86,.055,.054,0,.006]
  ],22,-s)
  shape(lower,mat,dark,[[.79,.063],[.87,.062],[.89,.044],[1,.041]])
  oval(hand,mat,glove,[0,0,0],.053,.062,.053)
  oval(hand,mat,0x4c4237,[-s*.036,.028,-.017],.025,.046,.022)
  for (let i=0;i<4;++i)
    oval(hand,mat,0x373433,[.014*s,.034-.023*i,-.035],.037,.014,.022)
  batch(upper)
  batch(lower)
  batch(hand)
  return {s,upper,lower,hand}
}

function leg(man, mat, s) {
  const thigh = group(man, s*.105,0,0)
  const shin = group(thigh, s*.046,.046,-.397)
  const trousers = 0x293034
  rod(thigh,mat,trousers,[0,.008,-.071],[s*.046,.046,-.397],.097,.086)
  oval(thigh,mat,trousers,[-.02*s,.005,-.055],.091,.085,.104)
  box(thigh,mat,0x1f272a,[s*.109,.017,-.195],.033,.111,.144).rotation.x=.07
  oval(shin,mat,trousers,[0,0,0],.09,.089,.092)
  rod(shin,mat,trousers,[0,0,0],[0,-.329,-.168],.081,.063)
  rod(shin,mat,dark,[0,-.223,-.11],[0,-.356,-.168],.078,.066)
  oval(shin,mat,dark,[0,-.365,-.221],.079,.064,.142)
  batch(thigh)
  batch(shin)
  return {s,thigh,shin}
}

function makePaddle(man,wood,wet) {
  const p = group(man)
  rod(p,wet,0x9b6135,[0,0,0],[0,-1.08,0],.019,.023)
  rod(p,wet,0x472a18,[0,-.49,0],[0,-.663,0],.022,.023)
  oval(p,wet,0xab7443,[0,0,0],.07,.027,.036)
  const blade = shape(p,wood,0xbf7136,[
    [-1.561,.002,.003],[-1.556,.061,.006],[-1.531,.088,.008],
    [-1.458,.1,.012],[-1.24,.093,.016],[-1.151,.081,.019],
    [-1.067,.044,.021],[-1.012,.022,.021]
  ],18)
  // Grain runs parallel to the shaft.
  const uv = blade.geometry.attributes.uv
  for (let i=0; i<uv.count; ++i) uv.setXY(i,uv.getY(i),uv.getX(i))
  shape(p,wet,0x442918,[[-1.474,.101,.013],[-1.45,.101,.014]])
  rod(p,wet,0x87502b,[0,-1,0],[0,-1.445,0],.023,.011)
  batch(p)
  return p
}

function span(m, start, end) {
  const delta = end.clone().sub(start)
  m.position.copy(start)
  m.scale.y = delta.length()
  m.quaternion.setFromUnitVectors(up, delta.normalize())
}

// A two-bone reach keeps the gloves on the paddle as the paddler shifts weight.
function reach(arm, body, target, fall) {
  const {s,upper,lower,hand} = arm
  const shoulder = v(s*.217,.495,0).applyQuaternion(body.quaternion)
  const dir = target.clone().sub(shoulder)
  const distance = Math.max(.02, dir.length())
  dir.normalize()
  const bend = v(s*.56,-.74,.77+.3*fall)
  bend.addScaledVector(dir,-dir.dot(bend)).normalize()
  const along = distance*.5 + (.325**2 - .335**2)/(2*distance)
  const away = sqrt(Math.max(.0003,.325**2 - along*along))
  const elbow = shoulder.clone().addScaledVector(dir,along).addScaledVector(bend,away)
  span(upper, shoulder, elbow)
  span(lower, elbow, target)
  hand.position.copy(target)
}

export function makeCanoe() {
  const boat = group()
  boat.name = 'Cedar canoe'
  const mat = (roughness,metalness = 0,map = null) => new T.MeshStandardMaterial({
    roughness,metalness,map,vertexColors:true,side:T.DoubleSide
  })
  const wood = mat(.31,.05,grainTexture())
  const wet = mat(.32,.05)
  const metal = mat(.33,.61)
  const nylon = mat(.62)
  nylon.bumpMap = nylon.roughnessMap = rainTexture()
  nylon.bumpScale = .008
  hull(boat,wood,wet,metal)
  const {lantern,light,glow} = makeLantern(boat,metal)
  const man = group(boat,0,.285,.38)
  man.name = 'Paddler'
  const body = group(man)
  raincoat(body, nylon)
  const head = group(body,0,.578,-.035)
  hood(head, nylon)
  const left = arm(man,nylon,-1), right = arm(man,nylon,1)
  const legs = [-1,1].map(s => leg(man,nylon,s))
  const paddle = makePaddle(man,wood,wet)

  function pose(t, lean = 0, fall = 0, stroke = 1, depth = 0) {
    const phase = t * 2.8
    const strength = (.14 + .86*stroke) * (1-fall)
    const pull = sin(phase)*strength
    const lift = T.MathUtils.smoothstep(-cos(phase),-.32,.54) *
      T.MathUtils.smoothstep(stroke,.04,.56)*(1-fall)
    const shift = lean*(1-fall)
    body.rotation.set(
      -.17 + .083*pull + .016*cos(t*3.6) + .22*fall,
      -.245*pull + .06*cos(phase)*strength - .15*fall,
      -.10 - .29*shift - .28*fall + .028*cos(phase)*strength, 'YXZ'
    )
    head.rotation.set(.044-.042*pull+.22*fall, .155*pull-.14*sin(1.6*t)-.51*fall,
      .11*shift+.027*sin(3*t)+.16*fall)

    const start = v(.138+.092*shift, .663-.038*lift, -.376+.028*cos(phase)*strength)
    const z = .091 + .392*pull
    // Feather the blade clear of the surface even when the paddler is leaning.
    const x = T.MathUtils.lerp(.546-.067*shift,sqrt(.887**2-z*z),lift)
    const axis = v(x,-sqrt(Math.max(.01,1-x*x-z*z)),z)
    const grip = start.clone().addScaledVector(axis,.571)
    const release = T.MathUtils.smoothstep(fall,.02,.74)
    const free = v(-.304+.12*sin(t*7),.931+.065*cos(t*6),-.478)
    const frontHand = start.clone().lerp(free, release)
    grip.lerp(v(.824,.35+.11*sin(7*t),-.323), release)
    axis.lerp(v(.48,-.11,.86),release).normalize()
    paddle.position.copy(grip).addScaledVector(axis,-.571)
    paddle.quaternion.setFromUnitVectors(down,axis)
    paddle.rotateY(1.31*lift+.38*release)
    left.hand.quaternion.copy(paddle.quaternion)
    right.hand.quaternion.copy(paddle.quaternion)
    const swim = T.MathUtils.smoothstep(depth,.005,.36)
    if (swim>0) {
      // The wooden paddle rises back to the surface. Compute the offset in
      // boat space so scrubbing the film gives the same pose as playing it.
      const drift = T.MathUtils.smoothstep(depth,.003,.62)
      const inverse = man.quaternion.clone().invert()
      const afloat = v(1.6+1.34*depth,.026+.08*sin(2.8*t),1.18+depth+.26*sin(t))
      const floatingGrip = afloat.sub(man.position).applyQuaternion(inverse)
      const heading = .12 + 1.67*depth + .12*cos(1.8*t)
      const floatQ = new T.Quaternion().setFromEuler(new T.Euler(-PI/2,heading,.04*sin(t*3),'YXZ'))
      const orient = paddle.quaternion.slerp(inverse.multiply(floatQ),drift)
      paddle.position.copy(grip).lerp(floatingGrip,drift)
        .addScaledVector(down.clone().applyQuaternion(orient),-.571)
      // Alternate reaching and pulling around the shoulders under water.
      function scull(side,target,hand) {
        const a = 3.64*t+(side<0 ? PI : 0)
        const direction = v(side*(.32+.21*sin(a)),.29+.37*cos(a),-.32+.23*sin(a-.34))
        direction.setLength(.545+.076*cos(a-.82))
        const wrist = v(side*.217,.495,0).add(direction).applyQuaternion(body.quaternion)
        target.lerp(wrist,swim)
        const q = new T.Quaternion().setFromUnitVectors(up,direction.applyQuaternion(body.quaternion).normalize())
        hand.quaternion.slerp(q,swim)
      }
      scull(-1,frontHand,left.hand)
      scull(1,grip,right.hand)
    }
    reach(left,body,frontHand,fall)
    reach(right,body,grip,fall)
    for (const {s,thigh,shin} of legs) {
      const kick = 4.87*t+(s<0 ? PI : 0)
      const swing = T.MathUtils.lerp(.62+.35*s+.17*sin(t*5),.89+.42*cos(kick),swim)
      thigh.rotation.set(-fall*swing, -s*fall*(.14+.19*swim), 0)
      shin.rotation.x = fall*T.MathUtils.lerp(.48+.25*cos(4*t+s),.68+.44*sin(kick),swim)
    }
    const flicker = 1+.048*sin(17*t)+.027*cos(42*t)+.026*sin(7*t)
    light.intensity = 2.35*flicker
    glow.material.opacity = .86*flicker
  }
  pose(0)
  return {boat, man, lantern, pose, paddle}
}
