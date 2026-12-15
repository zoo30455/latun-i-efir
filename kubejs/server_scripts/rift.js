// ═══ Разломы: раны мира, которые открываются рядом с игроками, растут и портят землю ═══
// Предметы и блок — startup_scripts/rift_items.js. Сюжет — СЮЖЕТ.md («Разломы»), квесты — глава «Разломы».
//
// • Время от времени в 48–96 блоках от игрока (в обычном мире, не у деревни) открывается разлом:
//   светящееся Ядро разлома на плачущем обсидиане. Сервер сообщает, в какой стороне.
// • Уровень разлома (I–V) — по числу разных побеждённых боссов (тот же счёт, что у Ночей Разлома):
//   0 / 2 / 5 / 9 / 14. Чем сильнее игроки, тем сильнее раны.
// • Разлом медленно растёт (1 блок радиуса в минуту, пока рядом кто-то есть) до предела уровня
//   и превращает округу в мёртвую землю: трава → скалк, камень → чернокамень, песок → песок душ,
//   деревья → мёртвые стволы, листва и цветы исчезают. Из него лезут твари.
// • Закрыть: ПКМ по ядру Печатью разлома не ниже его уровня. Земля отступает к жизни,
//   всем рядом — Осколки разлома и опыт. Брошенный разлом так и остаётся мёртвой землёй.
// • Стрелка разлома (ПКМ) показывает сторону, расстояние и уровень ближайшего разлома.
//
// Оператор: /rift list | open [уровень] | close | closeall

let RF = {
  SPAWN_EVERY: 1200,          // попытка открыть новый разлом (2 мин)
  GROW_EVERY: 200,           // рост на 1 блок радиуса (1 мин)
  MOB_EVERY: 60,
  SLAIN_STEPS: [0, 2, 5, 9, 14],
  MAX_ACTIVE: [2, 3, 3, 4, 4],
  MAX_RADIUS: [9999, 9999, 9999, 9999, 9999],  // без предела: брошенный разлом расползается бесконечно
  ZONE: 16,                   // зона отчуждения — на столько блоков дальше края мёртвой земли
  ROMAN: ['I', 'II', 'III', 'IV', 'V'],
  MOBS: [
    ['minecraft:zombie', 'minecraft:skeleton', 'minecraft:spider', 'born_in_chaos_v1:decaying_zombie', 'born_in_chaos_v1:bone_imp'],
    ['born_in_chaos_v1:barrel_zombie', 'born_in_chaos_v1:dread_hound', 'born_in_chaos_v1:skeleton_thrasher',
     'block_factorys_bosses:frozen_skeleton', 'block_factorys_bosses:soul_skeleton'],
    ['born_in_chaos_v1:zombie_bruiser', 'born_in_chaos_v1:nightmare_stalker', 'cataclysm:draugr', 'cataclysm:royal_draugr',
     'block_factorys_bosses:flaming_skeleton_guard_sword'],
    ['cataclysm:elite_draugr', 'block_factorys_bosses:soul_knight_wither_skeleton', 'panascraftrpgmod:gargoyle',
     'panascraftrpgmod:speeder_mutant_zombie'],
    ['block_factorys_bosses:dragon_guard_sword', 'panascraftrpgmod:stronger_mutant_zombie', 'cataclysm:elite_draugr',
     'block_factorys_bosses:soul_knight_wither_skeleton'],
  ],
  // порча и исцеление земли
  ROT: {
    'minecraft:grass_block': 'kubejs:rift_blight', 'minecraft:dirt': 'kubejs:rift_blight', 'minecraft:podzol': 'kubejs:rift_blight',
    'minecraft:coarse_dirt': 'kubejs:rift_blight', 'minecraft:mycelium': 'kubejs:rift_blight', 'minecraft:moss_block': 'kubejs:rift_blight',
    'minecraft:rooted_dirt': 'kubejs:rift_blight', 'minecraft:mud': 'kubejs:rift_blight', 'minecraft:dirt_path': 'kubejs:rift_blight',
    'minecraft:stone': 'kubejs:rift_crust', 'minecraft:andesite': 'kubejs:rift_crust', 'minecraft:diorite': 'kubejs:rift_crust',
    'minecraft:granite': 'kubejs:rift_crust', 'minecraft:tuff': 'kubejs:rift_crust', 'minecraft:gravel': 'kubejs:rift_crust',
    'minecraft:sand': 'kubejs:rift_ash', 'minecraft:red_sand': 'kubejs:rift_ash',
    'minecraft:sandstone': 'kubejs:rift_crust', 'minecraft:red_sandstone': 'kubejs:rift_crust',
    'minecraft:snow_block': 'kubejs:rift_ash', 'minecraft:clay': 'kubejs:rift_ash', 'minecraft:terracotta': 'kubejs:rift_crust',
  },
  HEAL: { 'kubejs:rift_blight': 'minecraft:grass_block', 'kubejs:rift_crust': 'minecraft:stone', 'kubejs:rift_ash': 'minecraft:sand',
          // старые разломы прошлой версии
          'minecraft:sculk': 'minecraft:grass_block', 'minecraft:blackstone': 'minecraft:stone', 'minecraft:soul_sand': 'minecraft:sand',
          'minecraft:magma_block': 'minecraft:water', 'minecraft:cobbled_deepslate': 'minecraft:stone', 'minecraft:stripped_dark_oak_log': 'minecraft:oak_log' },
  DIRS: ['востоке', 'юго-востоке', 'юге', 'юго-западе', 'западе', 'северо-западе', 'севере', 'северо-востоке'],
}

let RF_BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
let RF_HM = null, RF_HM_TOP = null
try {
  let H = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
  RF_HM = H.MOTION_BLOCKING_NO_LEAVES
  RF_HM_TOP = H.MOTION_BLOCKING
} catch (e) { }

let rfSq = v => v * v
let rfPick = arr => arr[Math.floor(Math.random() * arr.length)]
let RF_CACHE = null

// ── хранилище ────────────────────────────────────────────────────────
function rfLoad(server) {
  if (RF_CACHE) return RF_CACHE
  let raw = String(server.persistentData.getString('rifts') || '')
  try { RF_CACHE = raw ? JSON.parse(raw) : [] } catch (e) { RF_CACHE = [] }
  return RF_CACHE
}
function rfSave(server) { server.persistentData.putString('rifts', JSON.stringify(RF_CACHE || [])) }

function rfLevelNow(server) {
  let raw = String(server.persistentData.getString('bn_slain') || '')
  let slain = raw ? raw.split(',').length : 0, lvl = 1
  RF.SLAIN_STEPS.forEach((s, i) => { if (slain >= s) lvl = i + 1 })
  return lvl
}

// ── утилиты мира ─────────────────────────────────────────────────────
function rfLoaded(level, x, z) { try { return level.hasChunk(Math.floor(x) >> 4, Math.floor(z) >> 4) } catch (e) { return false } }
function rfSurface(level, x, z, top) {
  let hm = top ? RF_HM_TOP : RF_HM
  if (!hm) return 64
  return level.getHeight(hm, Math.floor(x), Math.floor(z))
}
function rfDir(fromX, fromZ, toX, toZ) {
  let a = Math.atan2(toZ - fromZ, toX - fromX)
  let i = Math.round(a / (Math.PI / 4))
  return RF.DIRS[((i % 8) + 8) % 8]
}
function rfCmd(server, cmd) { server.runCommandSilent('execute in minecraft:overworld run ' + cmd) }
function rfIsPlant(blk) {
  let id = String(blk.id)
  if (id.endsWith('_leaves') || id.indexOf('sapling') >= 0 || id.indexOf('mushroom') >= 0 && id.indexOf('block') < 0 ||
      id.endsWith('bush') || id.indexOf('grass') >= 0 && id != 'minecraft:grass_block' || id.indexOf('fern') >= 0 ||
      id == 'minecraft:snow' || id.indexOf('vine') >= 0 || id == 'minecraft:sugar_cane' || id == 'minecraft:pumpkin' ||
      id == 'minecraft:melon' || id.indexOf('azalea') >= 0 || id == 'minecraft:moss_carpet') return true
  try { if (blk.hasTag('minecraft:flowers')) return true } catch (e) { }
  return false
}
function rfIsLog(id) { return (id.endsWith('_log') || id.endsWith('_wood')) && id.indexOf('stripped_dark_oak') < 0 }

// Верхний слой мёртвой земли — Порча разлома, иногда с останками мира поверх.
let RF_DECOR = [[1, 'GROWTH']]
// Чем был верх: земля → Порча (плоть), камень → Кора, песок/снег → Пепел; немного вперемешку, чтобы не было «заливки».
function rfBlightTop(level, x, y, z, was) {
  let top = was == 'kubejs:rift_crust' ? 'kubejs:rift_crust' : was == 'kubejs:rift_ash' ? 'kubejs:rift_ash' : 'kubejs:rift_blight'
  let r = Math.random()
  if (r < 0.12) top = 'kubejs:rift_crust'; else if (r < 0.2) top = 'kubejs:rift_ash'; 
  level.getBlock(x, y, z).set(top)
  if (Math.random() > 0.05 || String(level.getBlock(x, y + 1, z).id) != 'minecraft:air') return
  let total = 0; RF_DECOR.forEach(d => total += d[0])
  let roll = Math.random() * total, pick = RF_DECOR[0][1]
  for (let d of RF_DECOR) { roll -= d[0]; if (roll <= 0) { pick = d[1]; break } }
  if (pick == 'GROWTH') {  // гроздь наростов-«потоков»
    for (let i = 0; i < 1 + Math.floor(Math.random() * 3); i++) {
      let gx = x + Math.floor(Math.random() * 3) - 1, gz = z + Math.floor(Math.random() * 3) - 1
      if (String(level.getBlock(gx, y + 1, gz).id) == 'minecraft:air' && String(level.getBlock(gx, y, gz).id).indexOf('kubejs:rift_') == 0)
        level.getBlock(gx, y + 1, gz).set('kubejs:rift_growth')
    }
    return
  }
  if (pick == 'SPIRE') {  // осколок коры, вытолкнутый из земли, с наростом на вершине
    let h = 2 + Math.floor(Math.random() * 4)
    for (let i = 1; i <= h; i++) level.getBlock(x, y + i, z).set('kubejs:rift_crust')
    level.getBlock(x, y + h + 1, z).set('kubejs:rift_growth')
    return
  }
  if (pick == 'DEADTREE') {  // голый чёрный ствол с обломком ветки
    let h = 3 + Math.floor(Math.random() * 4)
    for (let i = 1; i <= h; i++) level.getBlock(x, y + i, z).set('minecraft:stripped_dark_oak_log')
    if (Math.random() < 0.6) level.getBlock(x + (Math.random() < 0.5 ? 1 : -1), y + h - 1, z).set('minecraft:stripped_dark_oak_log')
    return
  }
  if (pick.indexOf('[') > 0) level.server.runCommandSilent(`execute in minecraft:overworld run setblock ${x} ${y + 1} ${z} ${pick}`)
  else level.getBlock(x, y + 1, z).set(pick)
}
// Разлом крепнет с размером: брошенный надолго — опаснее и требует печать сильнее.
let RF_LVL_AT = [80, 160, 260, 400]
function rfLevelUp(server, rift) {
  if (rift.base == null) rift.base = rift.lvl
  let lv = rift.base
  RF_LVL_AT.forEach(a => { if (rift.r >= a) lv++ })
  lv = Math.min(5, lv)
  if (lv <= rift.lvl) return
  rift.lvl = lv
  let c = `${rift.x} ${rift.y} ${rift.z}`
  rfCmd(server, `playsound minecraft:block.end_portal.spawn hostile @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..${rift.r + 48}] ${c} 4 0.5`)
  rfCmd(server, `particle minecraft:sonic_boom ${c} 0 0 0 0 1 force`)
  rfCmd(server, `particle minecraft:reverse_portal ${c} 2 4 2 0.3 400 force`)
}
// Потоки энергии: столбы света и дуги между точками мёртвой земли рядом с игроком.
function rfStreams(server, level, rift, p) {
  for (let i = 0; i < 2 + rift.lvl; i++) {
    let a = Math.random() * Math.PI * 2, d = 4 + Math.random() * 20
    let x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d
    if (rfDist(rift, x, z) > rift.r) continue
    let y = rfSurface(level, x, z, false)
    rfCmd(server, `particle minecraft:end_rod ${x.toFixed(1)} ${y + 1.5} ${z.toFixed(1)} 0.05 1.5 0.05 0.04 12 normal`)
    rfCmd(server, `particle minecraft:reverse_portal ${x.toFixed(1)} ${y + 0.5} ${z.toFixed(1)} 0.2 0.3 0.2 0.08 15 normal`)
  }
  if (Math.random() < 0.35) {  // дуга
    let a = Math.random() * Math.PI * 2, x1 = p.x + Math.cos(a) * 8, z1 = p.z + Math.sin(a) * 8
    let x2 = x1 + (Math.random() - 0.5) * 14, z2 = z1 + (Math.random() - 0.5) * 14
    let y1 = rfSurface(level, x1, z1, false) + 0.5, y2 = rfSurface(level, x2, z2, false) + 0.5
    for (let k = 0; k <= 12; k++) {
      let t = k / 12, h = Math.sin(t * Math.PI) * 3
      rfCmd(server, `particle minecraft:electric_spark ${(x1 + (x2 - x1) * t).toFixed(1)} ${(y1 + (y2 - y1) * t + h).toFixed(1)} ${(z1 + (z2 - z1) * t).toFixed(1)} 0 0 0 0 2 normal`)
    }
    rfCmd(server, `playsound minecraft:block.amethyst_block.resonate ambient @a[x=${Math.floor(x1)},y=${Math.floor(y1)},z=${Math.floor(z1)},distance=..20] ${x1.toFixed(1)} ${y1.toFixed(1)} ${z1.toFixed(1)} 0.5 0.5`)
  }
}
// Форма зоны: не круг, а рваное пятно с «языками» — своё у каждого разлома.
function rfShapeK(rift, ang) {
  let s = rift.id * 1.7
  return 0.85 + 0.22 * Math.sin(3 * ang + s) + 0.14 * Math.sin(5 * ang + s * 2.3) + 0.09 * Math.sin(11 * ang + s * 3.1)
}
function rfDist(rift, x, z) {  // «расстояние» с учётом формы: точка внутри зоны, если rfDist <= r
  let dx = x - rift.x, dz = z - rift.z
  return Math.sqrt(dx * dx + dz * dz) / rfShapeK(rift, Math.atan2(dz, dx))
}
// Одна колонка: сверху вниз до земли (листва, растения, стволы — по пути), землю и слой под ней — в порчу.
function rfRotColumn(level, x, z) {
  if (!rfLoaded(level, x, z)) return
  let top = rfSurface(level, x, z, true) - 1
  let ground = 0
  for (let y = top; y > top - 24; y--) {
    let blk = level.getBlock(x, y, z)
    let id = String(blk.id)
    if (id == 'minecraft:air' || id == 'kubejs:rift_core' || id == 'minecraft:crying_obsidian') { if (ground) return; continue }
    if (id == 'minecraft:lava') return
    if (id == 'minecraft:water') { blk.set(Math.random() < 0.5 ? 'kubejs:rift_crust' : 'kubejs:rift_ash'); return }
    if (rfIsPlant(blk)) { blk.set('minecraft:air'); continue }
    if (rfIsLog(id)) { blk.set('minecraft:stripped_dark_oak_log'); continue }
    let to = RF.ROT[id]
    if (to && ground == 0) { rfBlightTop(level, x, y, z, to); ground++; continue }
    if (to) { blk.set(to); ground++; if (ground >= 8) return; continue }
    if (id.indexOf('kubejs:rift_') == 0 || id == 'kubejs:rift_blight' || id == 'kubejs:rift_crust' || id == 'kubejs:rift_ash' || id == 'minecraft:magma_block' || id == 'kubejs:rift_crust') { ground++; if (ground >= 8) return; continue }
    // постройки тоже умирают: стекло бьётся, дерево чернеет, остальное — в скалк/чернокамень
    if (id.indexOf('glass') >= 0 || id.indexOf('torch') >= 0 || id.indexOf('lantern') >= 0 || id.indexOf('bed') >= 0 || id.indexOf('carpet') >= 0) { blk.set('minecraft:air'); continue }
    if (id.indexOf('plank') >= 0 || id.indexOf('door') >= 0 || id.indexOf('fence') >= 0 || id.indexOf('stairs') >= 0 || id.indexOf('slab') >= 0) { blk.set(Math.random() < 0.5 ? 'minecraft:stripped_dark_oak_log' : 'minecraft:air'); continue }
    if (id.indexOf('chest') >= 0 || id.indexOf('barrel') >= 0 || id.indexOf('kubejs') >= 0 || id.indexOf('bedrock') >= 0 || id.indexOf('spawner') >= 0) return
    blk.set(Math.random() < 0.4 ? 'kubejs:rift_blight' : 'kubejs:rift_crust'); ground++; if (ground >= 8) return
  }
}
function rfHealColumn(level, x, z) {
  if (!rfLoaded(level, x, z)) return
  let top = rfSurface(level, x, z, true) - 1
  for (let y = top; y > top - 16; y--) {
    let blk = level.getBlock(x, y, z)
    let id = String(blk.id)
    let to = RF.HEAL[id]
    if (id == 'kubejs:rift_growth') { blk.set('minecraft:air'); continue }
    if (to) {
      // под травой — земля, а не трава
      if (to == 'minecraft:grass_block' && y < top && String(level.getBlock(x, y + 1, z).id) != 'minecraft:air') to = 'minecraft:dirt'
      blk.set(to)
    } else if (id != 'minecraft:air' && id != 'minecraft:stripped_dark_oak_log') {
      if (y < top - 3) return
    }
  }
}
// Кольцо (r-1, r] вокруг центра.
// Разломы растут без предела, поэтому большой разлом нельзя перебирать квадратом (радиус 477 = 2 млн колонок,
// сервер вставал на 5 секунд). Идём по чанкам: далёкие от кольца и незагруженные пропускаем, в остальных
// отбрасываем клетки 4×4, которые кольцо не задевает.
function rfNearRing(rift, r, cx, cz, half) {  // может ли кольцо пройти через квадрат со стороной 2*half
  let dx = cx - rift.x, dz = cz - rift.z, e = Math.sqrt(dx * dx + dz * dz), reach = half * 1.42 + 1
  if (e - reach > r * 1.31 || e + reach < (r - 1) * 0.39) return false
  if (e < 40) return true
  let a = Math.atan2(dz, dx), s = rift.id * 1.7, k = rfShapeK(rift, a)
  let dk = 0.66 * Math.cos(3 * a + s) + 0.7 * Math.cos(5 * a + s * 2.3) + 0.99 * Math.cos(11 * a + s * 3.1)
  // наклон формы в этой точке + запас на её изгиб внутри квадрата
  let slope = (1 + (Math.abs(dk) + 14.4 * reach / e) / k) / k
  return Math.abs(e / k - r + 0.5) <= 0.5 + slope * reach * 1.15
}
function rfRing(level, rift, r, fn) {
  let R = Math.ceil(r * 1.5)
  if (r > 40) {
    let bx = Math.floor(rift.x), bz = Math.floor(rift.z)
    for (let cx = (bx - R) >> 4; cx <= (bx + R) >> 4; cx++) for (let cz = (bz - R) >> 4; cz <= (bz + R) >> 4; cz++) {
      let x0 = cx * 16, z0 = cz * 16
      if (!rfNearRing(rift, r, x0 + 7.5, z0 + 7.5, 7.5) || !rfLoaded(level, x0, z0)) continue
      for (let qx = x0; qx < x0 + 16; qx += 4) for (let qz = z0; qz < z0 + 16; qz += 4) {
        if (!rfNearRing(rift, r, qx + 1.5, qz + 1.5, 1.5)) continue
        for (let x = qx; x < qx + 4; x++) for (let z = qz; z < qz + 4; z++) {
          let d = rfDist(rift, x, z)
          if (d <= r && d > r - 1) fn(level, x, z)
        }
      }
    }
    return
  }
  for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
    let d = rfDist(rift, rift.x + dx, rift.z + dz)
    if (d <= r && d > r - 1) fn(level, rift.x + dx, rift.z + dz)
  }
}

// ── сам разрыв: плоская трещина-картинка, всегда повёрнутая к смотрящему, дышит и ширится ──
function rfVisScale(rift) {
  let grow = 0.55 + 0.45 * Math.min(1, rift.r / rift.max)
  let w = (2.2 + 0.3 * rift.lvl) * grow, h = (3.0 + 0.35 * rift.lvl) * (0.75 + 0.25 * grow)
  w *= 0.85 + Math.random() * 0.3; h *= 0.94 + Math.random() * 0.12
  return [w, h]
}
function rfTransform(w, h) {
  return `transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0f,0f],scale:[${w.toFixed(2)}f,${h.toFixed(2)}f,0.05f]}`
}
function rfForce(server, rift, on) {
  let r = Math.min(64, rift.r + 16)
  rfCmd(server, `forceload ${on ? 'add' : 'remove'} ${rift.x - r} ${rift.z - r} ${rift.x + r} ${rift.z + r}`)
}
function rfVisSpawn(server, rift) {
  rfCmd(server, `kill @e[type=minecraft:item_display,tag=rift_vis_${rift.id}]`)
  let s = rfVisScale(rift)
  rfCmd(server, `summon minecraft:item_display ${rift.x + 0.5} ${rift.y + 0.6} ${rift.z + 0.5} {item:{id:"kubejs:rift_tear",count:1},item_display:"fixed",billboard:"vertical",brightness:{sky:15,block:15},view_range:4f,Tags:["rift_vis","rift_vis_${rift.id}"],${rfTransform(s[0], s[1])}}`)
  rift.vis = true
}
function rfVisPulse(server, rift) {
  let s = rfVisScale(rift)
  rfCmd(server, `data merge entity @e[type=minecraft:item_display,tag=rift_vis_${rift.id},limit=1] {start_interpolation:0,interpolation_duration:20,${rfTransform(s[0], s[1])}}`)
}

// ── открыть разлом ───────────────────────────────────────────────────
function rfOpen(server, x, z, lvl, announce) {
  let level = server.overworld()
  let y = rfSurface(level, x, z, false)
  let list = rfLoad(server)
  let seq = server.persistentData.getInt('rift_seq') + 1
  server.persistentData.putInt('rift_seq', seq)
  // ядро — невидимая точка внутри разрыва, на высоте груди (y+1); сам разрыв рисует item_display
  let rift = { id: seq, x: Math.floor(x), y: y + 1, z: Math.floor(z), lvl: lvl, r: 2, max: RF.MAX_RADIUS[lvl - 1], closing: false }
  level.getBlock(rift.x, y, rift.z).set('minecraft:air')
  level.getBlock(rift.x, rift.y, rift.z).set('kubejs:rift_core')
  rfVisSpawn(server, rift)
  for (let r = 1; r <= 2; r++) rfRing(level, rift, r, rfRotColumn)
  list.push(rift)
  rfSave(server)
  rfCmd(server, `playsound minecraft:block.portal.trigger hostile @a[x=${rift.x},y=${y},z=${rift.z},distance=..128] ${rift.x} ${y} ${rift.z} 3 0.6`)
  rfCmd(server, `particle minecraft:sonic_boom ${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5} 0 0 0 0 1 force`)
  rfCmd(server, `particle minecraft:flash ${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5} 0 0 0 0 1 force`)
  if (announce) {
    level.getPlayers().forEach(p => {
      let dist = Math.round(Math.sqrt(rfSq(p.x - rift.x) + rfSq(p.z - rift.z)))
      if (dist > 400) return
      p.tell(Text.of(`§5§l✦ Земля стонет.§r§d Где-то на ${rfDir(p.x, p.z, rift.x, rift.z)}, ≈${dist} бл., открылся §5разлом ${RF.ROMAN[lvl - 1]}§d.`))
      p.tell(Text.of('§7  Пока он открыт — растёт и губит землю. Закрыть его можно Печатью разлома.'))
    })
  }
  return rift
}

// Подходящее место рядом с игроком.
function rfFindSpot(server, player) {
  let level = server.overworld()
  let list = rfLoad(server)
  let villagers = []
  level.getEntities().forEach(e => {
    let t = String(e.type)
    if (t.indexOf('villager') >= 0) villagers.push(e)
  })
  for (let attempt = 0; attempt < 12; attempt++) {
    let a = Math.random() * Math.PI * 2, d = 48 + Math.random() * 48
    let x = Math.floor(player.x + Math.cos(a) * d), z = Math.floor(player.z + Math.sin(a) * d)
    if (!rfLoaded(level, x, z)) continue
    let y = rfSurface(level, x, z, false)
    if (y < level.getSeaLevel() - 2 || y > 200) continue
    let below = String(level.getBlock(x, y - 1, z).id)
    if (below.indexOf('water') >= 0 || below.indexOf('lava') >= 0 || below.indexOf('ice') >= 0) continue
    if (list.some(r => rfSq(r.x - x) + rfSq(r.z - z) < 64 * 64)) continue
    if (villagers.filter(v => rfSq(v.x - x) + rfSq(v.z - z) < 40 * 40).length >= 3) continue
    if (level.getPlayers().some(p => rfSq(p.x - x) + rfSq(p.z - z) < 32 * 32)) continue
    return [x, z]
  }
  return null
}

function rfTrySpawn(server) {
  let pd = server.persistentData
  if (pd.getBoolean('rift_off')) return
  let level = server.overworld()
  let players = level.getPlayers().filter(p => !p.isSpectator() && !p.isCreative())
  if (!players.length) return
  let lvl = rfLevelNow(server)
  let open = rfLoad(server).filter(r => !r.closing).length
  if (open >= RF.MAX_ACTIVE[lvl - 1]) return
  let first = !pd.getBoolean('rift_first')
  if (first) { if (level.getDayTime() < 24000) return }
  else if (Math.random() > 0.3 + 0.05 * lvl) return
  let spot = rfFindSpot(server, rfPick(players))
  if (!spot) return
  rfOpen(server, spot[0], spot[1], lvl, true)
  if (first) {
    pd.putBoolean('rift_first', true)
    server.tell(Text.of('§8§o  Ивар в тетради: «Это то, о чём я писал. Рана. Не подходите без Печати — а лучше вовсе без нужды.»'))
  }
}

// ── закрыть ──────────────────────────────────────────────────────────
function rfClose(server, rift, closer) {
  let level = server.overworld()
  rift.closing = true
  if (String(level.getBlock(rift.x, rift.y, rift.z).id) == 'kubejs:rift_core') level.getBlock(rift.x, rift.y, rift.z).set('minecraft:air')
  // разрыв схлопывается: сжать в нитку за полсекунды, потом убрать
  rfCmd(server, `data merge entity @e[type=minecraft:item_display,tag=rift_vis_${rift.id},limit=1] {start_interpolation:0,interpolation_duration:10,${rfTransform(0.02, 4.5)}}`)
  server.scheduleInTicks(12, () => {
    rfCmd(server, `kill @e[type=minecraft:item_display,tag=rift_vis_${rift.id}]`)
    rfCmd(server, `particle minecraft:flash ${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5} 0 0 0 0 1 force`)
  })
  rfForce(server, rift, false)
  rfCmd(server, `kill @e[tag=rift_${rift.id}]`)
  rfCmd(server, `playsound minecraft:block.beacon.deactivate block @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..64] ${rift.x} ${rift.y} ${rift.z} 2 0.7`)
  rfCmd(server, `playsound minecraft:block.amethyst_block.resonate block @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..64] ${rift.x} ${rift.y} ${rift.z} 2 1.2`)
  rfCmd(server, `particle minecraft:end_rod ${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5} 0.2 1.5 0.2 0.25 200 force`)
  if (closer) {
    level.getPlayers().forEach(p => {
      if (rfSq(p.x - rift.x) + rfSq(p.z - rift.z) > 48 * 48) return
      let n = rift.lvl * 2 + Math.floor(Math.random() * (rift.lvl + 1))
      p.give(Item.of('kubejs:rift_shard', n))
      p.giveExperiencePoints(150 * rift.lvl)
      p.tell(Text.of(`§b  Осколки разлома ×${n} и опыт.`))
    })
    server.tell(Text.of(`§b§l✦ ${closer.username} закрывает разлом ${RF.ROMAN[rift.lvl - 1]}.§r§b Мёртвая земля отступает.`))
    server.persistentData.putInt('rift_closed', server.persistentData.getInt('rift_closed') + 1)
  }
  rfSave(server)
}

// event.cancel() в KubeJS сразу выходит из обработчика — поэтому он только в самом конце.
BlockEvents.rightClicked('kubejs:rift_core', event => {
  if (String(event.hand).toUpperCase() == 'MAIN_HAND') rfCoreClick(event)
  event.cancel()
})
function rfCoreClick(event) {
  let player = event.player, server = event.server
  let b = event.block
  let rift = rfLoad(server).find(r => !r.closing && r.x == b.x && r.y == b.y && r.z == b.z)
  if (!rift) {  // ядро без записи (поставлено руками) — заводим запись
    rift = { id: server.persistentData.getInt('rift_seq') + 1, x: b.x, y: b.y, z: b.z, lvl: rfLevelNow(server), r: 2, closing: false }
    rift.max = RF.MAX_RADIUS[rift.lvl - 1]
    server.persistentData.putInt('rift_seq', rift.id)
    rfVisSpawn(server, rift)
    rfLoad(server).push(rift); rfSave(server)
  }
  let item = player.mainHandItem
  let id = String(item.id)
  let need = RF.ROMAN[rift.lvl - 1]
  if (id.indexOf('kubejs:rift_seal_') != 0) {
    player.tell(Text.of(`§5Разлом ${need}.§7 Рана мира: дотронуться — как сунуть руку в мороз. Закрыть её можно §dПечатью разлома ${need}§7 или сильнее (ПКМ по сердцу разрыва).`))
    return
  }
  let n = parseInt(id.substring('kubejs:rift_seal_'.length))
  if (n < rift.lvl) {
    player.tell(Text.of(`§cПечать ${RF.ROMAN[n - 1]} трескается и не держит — этот разлом уровня ${need}. Нужна Печать ${need} или сильнее.`))
    server.runCommandSilent(`execute at ${player.username} run playsound minecraft:block.glass.break player ${player.username}`)
    return
  }
  if (!player.isCreative()) item.shrink(1)
  rfClose(server, rift, player)
}

// ── Стрелка разлома ──────────────────────────────────────────────────
ItemEvents.rightClicked('kubejs:rift_compass', event => {
  let p = event.player, server = event.server
  if (String(p.level.dimension) != 'minecraft:overworld') { p.setStatusMessage(Text.of('§7Стрелка вертится без толку: разломы — раны нашего мира.')); return }
  let best = null, bd = 1e18
  rfLoad(server).forEach(r => {
    if (r.closing) return
    let d = rfSq(p.x - r.x) + rfSq(p.z - r.z)
    if (d < bd) { bd = d; best = r }
  })
  if (!best) { p.setStatusMessage(Text.of('§7Стрелка спокойна: открытых разломов нет.')); return }
  let dist = Math.round(Math.sqrt(bd))
  p.setStatusMessage(Text.of(`§dРазлом ${RF.ROMAN[best.lvl - 1]}§7 — на ${rfDir(p.x, p.z, best.x, best.z)}, ≈${dist} бл.` +
    (best.r >= best.max ? ' §8(земля вокруг уже мертва)' : '')))
  let dx = best.x - p.x, dz = best.z - p.z, len = Math.sqrt(dx * dx + dz * dz) || 1
  for (let i = 2; i <= 8; i++) {
    let px = p.x + dx / len * i, pz = p.z + dz / len * i
    server.runCommandSilent(`execute in minecraft:overworld run particle minecraft:witch ${px.toFixed(2)} ${(p.y + 1.2).toFixed(2)} ${pz.toFixed(2)} 0 0 0 0 2 normal ${p.username}`)
  }
  try { p.addItemCooldown(event.item.item, 20) } catch (e) { }
})

// ── жизнь разломов ───────────────────────────────────────────────────
ServerEvents.tick(event => {
  let server = event.server
  let t = server.tickCount
  if (t % 20 != 0) return
  let level = server.overworld()
  if (t % RF.SPAWN_EVERY == 0) rfTrySpawn(server)
  let list = rfLoad(server)
  if (!list.length) return
  let changed = false
  let players = level.getPlayers()
  let mobCount = null
  list.forEach(rift => {
    if (!rfLoaded(level, rift.x, rift.z)) return
    let near = players.filter(p => rfSq(p.x - rift.x) + rfSq(p.z - rift.z) < rfSq(rift.r + 64))
    if (rift.closing) {  // земля оживает: кольцо за кольцом от края к центру
      if (t % 40 == 0) {
        if (rift.r >= 0) { rfRing(level, rift, rift.r, rfHealColumn); rfRing(level, rift, rift.r + 1, rfHealColumn) }
        rift.r -= 1
        if (rift.r < 0) rift.done = true
        changed = true
      }
      return
    }
    // ядро сломано командой или чем-то ещё — разлом исчез
    if (String(level.getBlock(rift.x, rift.y, rift.z).id) != 'kubejs:rift_core') { rift.closing = true; changed = true; return }
    rift.max = 9999
    // зона отчуждения: мёртвая земля + ZONE блоков вокруг
    let zr = rift.r + RF.ZONE
    if (t % 100 == 0) level.getEntities().forEach(e => {
      if (!e.isLiving() || e.isPlayer() || rfSq(e.x - rift.x) + rfSq(e.z - rift.z) > zr * zr) return
      let undead = false; try { undead = e.isInvertedHealAndHarm() } catch (x) { }
      let tags = e.tags
      if (tags.contains('rift_mob')) {  // твари идут на жителей
        try { if (!e.target) { let v = level.getEntities().find(o => o.isLiving() && String(o.type).indexOf('villager') >= 0 && rfSq(o.x - e.x) + rfSq(o.z - e.z) < 400); if (v) e.setTarget(v) } } catch (x) { }
        return
      }
      let ty = String(e.type)
      if ((ty.indexOf('golem') >= 0 || ty.indexOf('guard') >= 0 || ty.indexOf('villager') >= 0) && !e.target) {  // жители и стражи бьют тварей
        try { let m = level.getEntities().find(o => o.tags.contains('rift_mob') && rfSq(o.x - e.x) + rfSq(o.z - e.z) < 576); if (m) e.setTarget(m) } catch (x) { }
      }
      if (!undead && Math.random() < 0.3) server.runCommandSilent(`effect give ${e.uuid} minecraft:wither 4 0 true`)
    })
    players.forEach(p => {
      if (p.isCreative() || p.isSpectator()) return
      let inside = rfDist(rift, p.x, p.z) < zr
      let tag = 'rift_zone_' + rift.id, was = p.tags.contains(tag)
      // вход в зону — не сообщение, а удар по чувствам: тьма, гул, сердцебиение
      if (inside && !was) { p.addTag(tag); server.runCommandSilent(`effect give ${p.username} minecraft:darkness 4 0 true`)
        server.runCommandSilent(`execute at ${p.username} run playsound minecraft:block.portal.ambient ambient ${p.username} ~ ~ ~ 1 0.6`) }
      if (!inside && was) p.removeTag(tag)
      if (inside) {  // пепел в воздухе и шорохи — только для этого игрока
        server.runCommandSilent(`execute at ${p.username} run particle minecraft:portal ~ ~6 ~ 10 4 10 0 40 normal ${p.username}`)
        server.runCommandSilent(`execute at ${p.username} run particle minecraft:end_rod ~ ~3 ~ 8 3 8 0 4 normal ${p.username}`)
        if (Math.random() < 0.12) server.runCommandSilent(`execute at ${p.username} run playsound ${rfPick(['minecraft:block.portal.ambient', 'minecraft:block.amethyst_block.resonate', 'minecraft:block.beacon.ambient', 'minecraft:block.respawn_anchor.ambient', 'minecraft:entity.enderman.teleport'])} ambient ${p.username} ~${Math.floor(Math.random() * 16 - 8)} ~ ~${Math.floor(Math.random() * 16 - 8)} 0.7 ${(0.5 + Math.random() * 0.4).toFixed(2)}`)
      }
      let pd = p.persistentData, dose = pd.getInt('rift_dose')
      // Зашиватель (класс Древа): порча его не губит, а заряжает; у Искажённого доза сама не спадает
      let seamer = p.tags.contains('lcls_seamer'), distorted = p.tags.contains('lsub_distorted')
      if (t % 100 == 0) pd.putInt('rift_dose', inside ? Math.min(seamer ? 40 : 999, dose + 1) : (distorted ? dose : Math.max(0, dose - (seamer ? 1 : 2))))
      if (inside && t % 100 == 0 && !seamer) {
        if (dose >= 6) server.runCommandSilent(`effect give ${p.username} minecraft:slowness 7 ${dose >= 18 ? 1 : 0} true`)
        if (dose >= 12) server.runCommandSilent(`effect give ${p.username} minecraft:wither 6 ${dose >= 24 ? 1 : 0} true`)
        if (dose >= 6) server.runCommandSilent(`execute at ${p.username} run particle minecraft:reverse_portal ~ ~1 ~ 0.3 0.6 0.3 0.02 ${Math.min(12, dose)} normal ${p.username}`)  // душа уходит из тела
        server.runCommandSilent(`effect give ${p.username} minecraft:weakness 7 0 true`)
        if (rift.lvl >= 3) server.runCommandSilent(`effect give ${p.username} minecraft:hunger 7 0 true`)
        if (Math.random() < 0.25) server.runCommandSilent(`effect give ${p.username} minecraft:darkness 3 0 true`)
      }
    })
    if (t % RF.GROW_EVERY == 0 && !near.length) { if (rift.r <= 48) rfForce(server, rift, true); rift.r += 1; rfRing(level, rift, rift.r, rfRotColumn); rfLevelUp(server, rift); changed = true }
    // догнивание без нагрузки: там, где игрок внутри мёртвой зоны, но земля ещё жива (чанк был выгружен), —
    // по 150 случайных колонок вокруг него раз в 2 сек. Мир «умирает на глазах», сервер почти не напрягается.
    if (t % 40 == 0) near.forEach(p => {
      if (rfDist(rift, p.x, p.z) > rift.r + 8) return
      rfStreams(server, level, rift, p)
      for (let i = 0; i < 150; i++) {
        let cx = Math.floor(p.x + (Math.random() - 0.5) * 96), cz = Math.floor(p.z + (Math.random() - 0.5) * 96)
        if (rfDist(rift, cx, cz) <= rift.r) rfRotColumn(level, cx, cz)
      }
    })
    if (!near.length) return
    // частицы и звук
    if (!rift.vis) { rfVisSpawn(server, rift); changed = true }
    rfVisPulse(server, rift)
    let cx = rift.x + 0.5, cy = rift.y + 0.6, cz = rift.z + 0.5
    rfCmd(server, `particle minecraft:portal ${cx} ${cy} ${cz} 0.9 1.6 0.9 1.2 60 force`)          // пыль, которую тянет внутрь
    rfCmd(server, `particle minecraft:reverse_portal ${cx} ${cy} ${cz} 0.15 1.3 0.15 0.02 12 force`)
    rfCmd(server, `particle minecraft:dragon_breath ${cx} ${cy} ${cz} 0.25 1.4 0.25 0.01 6 force`)
    if (Math.random() < 0.35) rfCmd(server, `particle minecraft:electric_spark ${cx} ${cy} ${cz} 0.3 1.4 0.3 0.4 10 force`)
    if (t % 80 == 0) rfCmd(server, `playsound minecraft:block.portal.ambient ambient @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..24] ${cx} ${cy} ${cz} 0.6 0.5`)
    // кто суётся в разрыв — получает холод пустоты
    near.forEach(p => {
      if (rfSq(p.x - cx) + rfSq(p.z - cz) < 2.2 && Math.abs(p.y + 1 - cy) < 2.5 && !p.isCreative())
      { server.runCommandSilent(`effect give ${p.username} minecraft:darkness 4 0 true`)
        server.runCommandSilent(`effect give ${p.username} minecraft:slowness 3 2 true`) }
    })
    let ra = Math.random() * Math.PI * 2, rr = Math.random() * rift.r
    let sx = rift.x + Math.cos(ra) * rr, sz = rift.z + Math.sin(ra) * rr
    rfCmd(server, `particle minecraft:reverse_portal ${sx.toFixed(1)} ${rfSurface(level, sx, sz, false) + 0.3} ${sz.toFixed(1)} 0.3 0.2 0.3 0.02 3`)
    if (t % 100 == 0) rfCmd(server, `playsound minecraft:block.beacon.ambient hostile @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..${rift.r + 12}] ${rift.x} ${rift.y} ${rift.z} 1 0.7`)
    // рост
    if (t % RF.GROW_EVERY == 0 && rift.r < rift.max) {
      if (rift.r <= 48) rfForce(server, rift, true)
      rift.r += 1
      rfRing(level, rift, rift.r, rfRotColumn)
      rfLevelUp(server, rift)
      changed = true
      if (rift.r == rift.max) near.forEach(p => p.tell(Text.of('§8Земля вокруг разлома умерла до самого края. Дальше он не пойдёт — но и сам не уйдёт.')))
    }
    // твари
    if (t % RF.MOB_EVERY == 0) {
      if (!mobCount) {
        mobCount = {}
        level.getEntities().forEach(e => {
          let tags = e.tags
          if (!tags.contains('rift_mob')) return
          tags.forEach(tg => { tg = String(tg); if (tg.indexOf('rift_') == 0 && tg != 'rift_mob') mobCount[tg] = (mobCount[tg] || 0) + 1 })
        })
      }
      let tag = 'rift_' + rift.id
      let close = near.filter(p => rfSq(p.x - rift.x) + rfSq(p.z - rift.z) < rfSq(rift.r + 32))
      if (close.length && (mobCount[tag] || 0) < Math.min(24, 6 + 2 * rift.lvl + Math.floor(rift.r / 15))) {
        let lv = Math.min(5, rift.lvl), pool = RF.MOBS[lv - 1].concat(lv > 1 ? RF.MOBS[lv - 2] : [])
        let a = Math.random() * Math.PI * 2, d = 2 + Math.random() * Math.max(2, Math.min(rift.r, 48) - 2)
        let mx = rift.x + 0.5 + Math.cos(a) * d, mz = rift.z + 0.5 + Math.sin(a) * d
        // большая зона: твари вылезают из земли прямо рядом с игроком внутри неё
        let inZone = close.filter(p => rfSq(p.x - rift.x) + rfSq(p.z - rift.z) < rift.r * rift.r)
        if (rift.r > 30 && inZone.length && Math.random() < 0.6) {
          let q = rfPick(inZone), b = Math.random() * Math.PI * 2, e2 = 6 + Math.random() * 12
          mx = q.x + Math.cos(b) * e2; mz = q.z + Math.sin(b) * e2
        }
        let my = rfSurface(level, mx, mz, false)
        rfCmd(server, `summon ${rfPick(pool)} ${mx.toFixed(1)} ${my} ${mz.toFixed(1)} {PersistenceRequired:1b,Tags:["rift_mob","${tag}"]${rift.lvl >= 3 ? ',active_effects:[{id:"minecraft:strength",amplifier:0b,duration:-1,show_particles:0b}]' : ''}}`)
        rfCmd(server, `particle minecraft:reverse_portal ${mx.toFixed(1)} ${my + 0.2} ${mz.toFixed(1)} 0.4 0.1 0.4 0.05 25`)
        rfCmd(server, `playsound minecraft:entity.enderman.teleport hostile @a[x=${Math.floor(mx)},y=${my},z=${Math.floor(mz)},distance=..24] ${mx.toFixed(1)} ${my} ${mz.toFixed(1)} 0.6 0.6`)
        mobCount[tag] = (mobCount[tag] || 0) + 1
      }
    }
  })
  if (list.some(r => r.done)) { RF_CACHE = list.filter(r => !r.done); changed = true }
  if (changed) rfSave(server)
})

// ── команды оператора ────────────────────────────────────────────────
ServerEvents.commandRegistry(event => {
  let C = event.commands
  let IntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')
  let list = ctx => {
    let src = ctx.source, server = src.server
    let open = rfLoad(server).filter(r => !r.closing)
    src.sendSystemMessage(Text.of(`§5Разломы: §f${open.length}§7 открыто, уровень новых — §d${RF.ROMAN[rfLevelNow(server) - 1]}§7, закрыто всего: ${server.persistentData.getInt('rift_closed')}` +
      (server.persistentData.getBoolean('rift_off') ? ' §c(появление выключено)' : '')))
    open.forEach(r => src.sendSystemMessage(Text.of(`§7  #${r.id} ${RF.ROMAN[r.lvl - 1]} — ${r.x} ${r.y} ${r.z}, радиус ${r.r}/${r.max}`)))
    return 1
  }
  let openAt = (ctx, lvl) => {
    let src = ctx.source, pos = src.position
    let r = rfOpen(src.server, Math.floor(pos.x()) + 6, Math.floor(pos.z()), lvl || rfLevelNow(src.server), false)
    src.sendSystemMessage(Text.of(`§5Разлом ${RF.ROMAN[r.lvl - 1]} открыт: ${r.x} ${r.y} ${r.z}`))
    return 1
  }
  event.register(C.literal('rift').requires(s => s.hasPermission(2))
    .executes(list)
    .then(C.literal('list').executes(list))
    .then(C.literal('on').executes(ctx => { ctx.source.server.persistentData.putBoolean('rift_off', false); return list(ctx) }))
    .then(C.literal('off').executes(ctx => { ctx.source.server.persistentData.putBoolean('rift_off', true); return list(ctx) }))
    .then(C.literal('spawn').executes(ctx => {
      let server = ctx.source.server, p = ctx.source.player
      let spot = p ? rfFindSpot(server, p) : null
      if (!spot) { ctx.source.sendSystemMessage(Text.of('§cНе нашлось места (вода, деревня или чанки не загружены).')); return 0 }
      rfOpen(server, spot[0], spot[1], rfLevelNow(server), true); return 1
    }))
    .then(C.literal('open').executes(ctx => openAt(ctx, 0))
      .then(C.argument('level', IntArg.integer(1, 5)).executes(ctx => openAt(ctx, IntArg.getInteger(ctx, 'level')))))
    .then(C.literal('grow').executes(ctx => {
      let server = ctx.source.server, level = server.overworld()
      try { rfLoad(server).filter(r => !r.closing).forEach(r => { for (let k = 0; k < 30; k++) { r.r++; rfRing(level, r, r.r, rfRotColumn) } rfLevelUp(server, r) }) } catch (e) { console.error('rift grow: ' + e + ' ' + (e.stack || '')) }
      rfSave(server); return list(ctx)
    }))
    .then(C.literal('closeall').executes(ctx => {
      let server = ctx.source.server
      rfLoad(server).filter(r => !r.closing).forEach(r => rfClose(server, r, null))
      return list(ctx)
    })))
})

// ── рецепты: каждая Печать — сплав нескольких ветвей (см. СЮЖЕТ.md) ──
ServerEvents.recipes(event => {
  const seal = (n, pattern, keys) => event.shaped(Item.of('kubejs:rift_seal_' + n, n == 1 ? 2 : 1), pattern, keys).id('kubejs:rift/seal_' + n)
  // I: Create + первые заклинания + аметист
  seal(1, ['ABA', 'CDC', 'ABA'], { A: 'create:andesite_alloy', B: 'irons_spellbooks:arcane_essence', C: 'minecraft:amethyst_shard', D: 'create:brass_ingot' })
  // II: Mekanism + Ars Nouveau + Сумеречный лес
  seal(2, ['ABA', 'CSC', 'ABA'], { A: 'mekanism:alloy_infused', B: 'ars_nouveau:source_gem', C: 'twilightforest:naga_scale', S: 'kubejs:rift_shard' })
  // III: IE + Occultism + Malum + AE2 + рыцарский металл
  seal(3, ['ABA', 'CSC', 'DED'], { A: 'immersiveengineering:ingot_steel', B: 'occultism:spirit_attuned_gem', C: 'malum:soul_stained_steel_ingot',
                                   D: 'ae2:fluix_crystal', E: 'twilightforest:knightmetal_ingot', S: 'kubejs:rift_shard' })
  // IV: Draconic (виверна) + Cataclysm + Aether
  seal(4, ['ABA', 'CSC', 'ADA'], { A: 'aether:enchanted_gravitite', B: 'draconicevolution:wyvern_core', C: 'cataclysm:ignitium_ingot',
                                   D: 'twilightforest:fiery_ingot', S: 'kubejs:rift_shard' })
  // V: Draconic (хаос) + драконья сталь + высшая магия
  seal(5, ['ABA', 'CSC', 'ADA'], { A: 'iceandfire:dragonsteel_fire_ingot', B: 'draconicevolution:chaotic_core', C: 'irons_spellbooks:legendary_ink',
                                   D: 'minecraft:nether_star', S: 'kubejs:rift_shard' })
  event.shaped('kubejs:rift_compass', [' A ', 'BCB', ' D '], { A: 'minecraft:amethyst_shard', B: 'create:brass_ingot', C: 'minecraft:compass',
                                                                D: 'irons_spellbooks:arcane_essence' }).id('kubejs:rift/compass')
})
