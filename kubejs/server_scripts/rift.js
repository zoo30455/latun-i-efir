// ═══ Разломы: раны мира, которые открываются рядом с игроками, растут и портят землю ═══
// Предметы и блок — startup_scripts/rift_items.js. Сюжет — СЮЖЕТ.md («Разломы»), квесты — глава «Разломы».
//
// • Время от времени в 48–96 блоках от игрока (в обычном мире, не у деревни) открывается разлом:
//   светящееся Ядро разлома на плачущем обсидиане. Сервер сообщает, в какой стороне.
// • Уровень разлома (I–V) — по числу разных побеждённых боссов (тот же счёт, что у Ночей Разлома):
//   0 / 2 / 5 / 9 / 14. Чем сильнее игроки, тем сильнее раны.
// • Разлом растёт (3 блока радиуса в минуту, без предела, даже если рядом никого нет)
//   и превращает округу в мёртвую землю: трава → порча, камень → кора, песок → пепел,
//   деревья → мёртвые стволы, листва и цветы исчезают. Из него лезут твари.
// • Закрыть: ПКМ по ядру Печатью разлома его уровня (или несколькими слабее: L² стежков, печать N даёт N²). Земля отступает к жизни,
//   всем рядом — Осколки разлома и опыт. Брошенный разлом так и остаётся мёртвой землёй.
// • Стрелка разлома (ПКМ) показывает сторону, расстояние и уровень ближайшего разлома.
//
// Оператор: /rift list | open [уровень] | close | closeall

let RF = {
  QUIET: 36000,               // первые 30 минут ИГРЫ (кто-то в мире, не в творческом) разломов нет совсем
  SPAWN_EVERY: 1200,          // попытка открыть новый разлом (2 мин)
  GROW_EVERY: 400,           // рост на 1 блок радиуса (20 с, то есть 3 блока в минуту)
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
  // Старые разломы росли «лепестками». Радиус пересчитан, чтобы площадь осталась прежней;
  // hr — докуда могли дотянуться лепестки: при закрытии земля лечится начиная оттуда.
  RF_CACHE.forEach(r => { if (r.v == 2) return
    r.hr = Math.ceil(RF_SHAPE.reach(r.r * 1.31)); r.r = Math.round(r.r * 0.87); r.v = 2 })
  // Раньше уровень рос за минуты, и к 12-му дню все разломы стали V при нуле побеждённых боссов.
  // Один раз пересчитываем: уровень по силе игроков плюс рост по новым порогам, но не выше прежнего.
  let now = rfLevelNow(server)
  RF_CACHE.forEach(r => { if (r.lv2) return
    r.base = Math.min(r.base == null ? r.lvl : r.base, now)
    r.lvl = Math.min(r.lvl, rfLevelFor(r)); r.lv2 = true })
  return RF_CACHE
}
function rfSave(server) { server.persistentData.putString('rifts', JSON.stringify(RF_CACHE || [])) }

function rfLevelNow(server) {
  let raw = String(server.persistentData.getString('bn_slain') || '')
  let slain = raw ? raw.split(',').length : 0, lvl = 1
  RF.SLAIN_STEPS.forEach((s, i) => { if (slain >= s) lvl = i + 1 })
  // этап истории (квесты ставят /rift stage N): разломы не отстают от игроков, даже если боссов не бьют
  let st = server.persistentData.getInt('tm_stage')
  if (st > 1) lvl = Math.max(lvl, Math.min(5, st))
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

// Порча меняет блоки «тихо»: 2 — показать игрокам, 16 — не будить соседей. Обычная замена земли роняла
// с травы семена, с цветов цветы, листва осыпалась — на земле лежали тысячи предметов, и сервер вставал.
function rfPut(blk, id) { blk.set(id, {}, 18) }
// Трава, цветы, кувшинки над погибшей землёй исчезают, а не выпадают предметами.
function rfClearAbove(level, x, top, z) {
  for (let y = top + 1; y <= top + 6; y++) {
    let blk = level.getBlock(x, y, z), id = String(blk.id)
    if (id == 'minecraft:air' || id.indexOf('kubejs:') == 0 || blk.entity) return
    if (!rfIsPlant(blk) && blk.blockState.canSurvive(level, blk.pos)) return
    rfPut(blk, 'minecraft:air')
  }
}

// Верхний слой мёртвой земли — Порча разлома, иногда с останками мира поверх.
let RF_DECOR = [[1, 'GROWTH']]
// Чем был верх: земля → Порча (плоть), камень → Кора, песок/снег → Пепел; немного вперемешку, чтобы не было «заливки».
function rfBlightTop(level, x, y, z, was) {
  let top = was == 'kubejs:rift_crust' ? 'kubejs:rift_crust' : was == 'kubejs:rift_ash' ? 'kubejs:rift_ash' : 'kubejs:rift_blight'
  let r = Math.random()
  if (r < 0.12) top = 'kubejs:rift_crust'; else if (r < 0.2) top = 'kubejs:rift_ash'; 
  rfPut(level.getBlock(x, y, z), top)
  if (Math.random() > 0.05 || String(level.getBlock(x, y + 1, z).id) != 'minecraft:air') return
  let total = 0; RF_DECOR.forEach(d => total += d[0])
  let roll = Math.random() * total, pick = RF_DECOR[0][1]
  for (let d of RF_DECOR) { roll -= d[0]; if (roll <= 0) { pick = d[1]; break } }
  if (pick == 'GROWTH') {  // гроздь наростов-«потоков»
    for (let i = 0; i < 1 + Math.floor(Math.random() * 3); i++) {
      let gx = x + Math.floor(Math.random() * 3) - 1, gz = z + Math.floor(Math.random() * 3) - 1
      if (String(level.getBlock(gx, y + 1, gz).id) == 'minecraft:air' && String(level.getBlock(gx, y, gz).id).indexOf('kubejs:rift_') == 0)
        rfPut(level.getBlock(gx, y + 1, gz), 'kubejs:rift_growth')
    }
    return
  }
  if (pick == 'SPIRE') {  // осколок коры, вытолкнутый из земли, с наростом на вершине
    let h = 2 + Math.floor(Math.random() * 4)
    for (let i = 1; i <= h; i++) rfPut(level.getBlock(x, y + i, z), 'kubejs:rift_crust')
    rfPut(level.getBlock(x, y + h + 1, z), 'kubejs:rift_growth')
    return
  }
  if (pick == 'DEADTREE') {  // голый чёрный ствол с обломком ветки
    let h = 3 + Math.floor(Math.random() * 4)
    for (let i = 1; i <= h; i++) rfPut(level.getBlock(x, y + i, z), 'minecraft:stripped_dark_oak_log')
    if (Math.random() < 0.6) level.getBlock(x + (Math.random() < 0.5 ? 1 : -1), y + h - 1, z).set('minecraft:stripped_dark_oak_log')
    return
  }
  if (pick.indexOf('[') > 0) level.server.runCommandSilent(`execute in minecraft:overworld run setblock ${x} ${y + 1} ${z} ${pick}`)
  else rfPut(level.getBlock(x, y + 1, z), pick)
}
// Разлом крепнет с размером: брошенный надолго — опаснее и требует печать сильнее.
let RF_LVL_AT = [300, 700, 1300, 2200]  // радиусы повышения: примерно 1,5 / 4 / 7 / 12 часов роста
function rfLevelFor(rift) {
  let lv = rift.base
  RF_LVL_AT.forEach(a => { if (rift.r >= a) lv++ })
  return Math.min(5, lv)
}
// Стежки: разлом уровня L держат L² стежков, печать N даёт N². Сильная печать закрывает разом,
// слабыми можно зашить по частям — поэтому открытый разлом никогда не бывает тупиком.
function rfStitchNeed(rift) { return rift.lvl * rift.lvl }
function rfStitchLeft(rift, n) { return Math.ceil((rfStitchNeed(rift) - (rift.st || 0)) / (n * n)) }
function rfLevelUp(server, rift) {
  if (rift.base == null) rift.base = rift.lvl
  let lv = rfLevelFor(rift)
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
// Форма зоны — как береговая линия: заливы, мысы, рваная кромка. Считается в моде «Пульт» (RiftShape.java),
// там же быстрый перебор кольца: только загруженные чанки рядом с краем.
const RF_SHAPE = Java.loadClass('net.technomagic.pult.RiftShape')
function rfDist(rift, x, z) { return RF_SHAPE.dist(rift.id, rift.x, rift.z, x, z) }  // точка внутри зоны, если rfDist <= r

// Одна колонка: сверху вниз до земли (листва, растения, стволы — по пути), землю и слой под ней — в порчу.
function rfRotColumn(level, x, z) {
  if (!rfLoaded(level, x, z)) return
  let top = rfSurface(level, x, z, true) - 1
  rfRotDown(level, x, top, z)
  rfClearAbove(level, x, top, z)
}
function rfRotDown(level, x, top, z) {
  let ground = 0
  for (let y = top; y > top - 24; y--) {
    let blk = level.getBlock(x, y, z)
    let id = String(blk.id)
    if (id == 'minecraft:air' || id == 'kubejs:rift_core' || id == 'minecraft:crying_obsidian') { if (ground) return; continue }
    if (id == 'minecraft:lava') return
    if (id == 'minecraft:water') { rfPut(blk, Math.random() < 0.5 ? 'kubejs:rift_crust' : 'kubejs:rift_ash'); return }
    if (rfIsPlant(blk)) { rfPut(blk, 'minecraft:air'); continue }
    if (rfIsLog(id)) { rfPut(blk, 'minecraft:stripped_dark_oak_log'); continue }
    let to = RF.ROT[id]
    if (to && ground == 0) { rfBlightTop(level, x, y, z, to); ground++; continue }
    if (to) { rfPut(blk, to); ground++; if (ground >= 8) return; continue }
    if (id.indexOf('kubejs:rift_') == 0 || id == 'kubejs:rift_blight' || id == 'kubejs:rift_crust' || id == 'kubejs:rift_ash' || id == 'minecraft:magma_block' || id == 'kubejs:rift_crust') { ground++; if (ground >= 8) return; continue }
    // постройки тоже умирают: стекло бьётся, дерево чернеет, остальное — в скалк/чернокамень
    if (id.indexOf('glass') >= 0 || id.indexOf('torch') >= 0 || id.indexOf('lantern') >= 0 || id.endsWith('_bed') || id.indexOf('carpet') >= 0) { rfPut(blk, 'minecraft:air'); continue }
    if (id.indexOf('plank') >= 0 || id.indexOf('door') >= 0 || id.indexOf('fence') >= 0 || id.indexOf('stairs') >= 0 || id.indexOf('slab') >= 0) { rfPut(blk, Math.random() < 0.5 ? 'minecraft:stripped_dark_oak_log' : 'minecraft:air'); continue }
    if (id.indexOf('chest') >= 0 || id.indexOf('barrel') >= 0 || id.indexOf('kubejs') >= 0 || id.indexOf('bedrock') >= 0 || id.indexOf('spawner') >= 0) return
    let st = blk.blockState
    if (!st.blocksMotion() && !blk.entity) {  // цветы и трава из модов, водоросли, провода — не превращать в камень
      if (st.getFluidState().isEmpty()) { rfPut(blk, 'minecraft:air'); continue }
      rfPut(blk, 'kubejs:rift_crust'); return
    }
    rfPut(blk, Math.random() < 0.4 ? 'kubejs:rift_blight' : 'kubejs:rift_crust'); ground++; if (ground >= 8) return
  }
}
function rfHealColumn(level, x, z, only) {
  if (!rfLoaded(level, x, z)) return
  let top = rfSurface(level, x, z, true) - 1
  if (String(level.getBlock(x, top + 1, z).id) == 'kubejs:rift_growth') top++
  for (let y = top; y > top - 16; y--) {
    let blk = level.getBlock(x, y, z)
    let id = String(blk.id)
    let to = (only || RF.HEAL)[id]
    if (id == 'kubejs:rift_growth') { rfPut(blk, 'minecraft:air'); continue }
    if (to) {
      // под травой — земля, а не трава
      if (to == 'minecraft:grass_block' && y < top && String(level.getBlock(x, y + 1, z).id) != 'minecraft:air') to = 'minecraft:dirt'
      rfPut(blk, to)
    } else if (id != 'minecraft:air' && id != 'minecraft:stripped_dark_oak_log') {
      if (y < top - 3) return
    }
  }
}
// Кольцо (r-1, r] вокруг центра.
function rfRing(level, rift, r, fn) {
  let c = RF_SHAPE.ring(level, rift.id, rift.x, rift.z, r)
  for (let i = 0; i < c.length; i += 2) fn(level, c[i], c[i + 1])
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
  let rift = { id: seq, x: Math.floor(x), y: y + 1, z: Math.floor(z), lvl: lvl, r: 2, max: RF.MAX_RADIUS[lvl - 1], closing: false, v: 2 }
  level.getBlock(rift.x, y, rift.z).set('minecraft:air')
  level.getBlock(rift.x, rift.y, rift.z).set('kubejs:rift_core')
  rfVisSpawn(server, rift)
  for (let r = 1; r <= 2; r++) rfRing(level, rift, r, rfRotColumn)
  list.push(rift)
  rfSave(server)
  if (global.latun.riftOpened) server.scheduleInTicks(60, () => global.latun.riftOpened(server, rift))
  rfCmd(server, `playsound minecraft:block.portal.trigger hostile @a[x=${rift.x},y=${y},z=${rift.z},distance=..128] ${rift.x} ${y} ${rift.z} 3 0.6`)
  rfCmd(server, `particle minecraft:sonic_boom ${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5} 0 0 0 0 1 force`)
  rfCmd(server, `particle minecraft:flash ${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5} 0 0 0 0 1 force`)
  if (announce) {
    level.getPlayers().forEach(p => {
      let dist = Math.round(Math.sqrt(rfSq(p.x - rift.x) + rfSq(p.z - rift.z)))
      if (dist > 400) return
      server.runCommandSilent(`advancement grant ${p.username} only latun:rift/seen`)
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
  let house = server.persistentData.getIntArray('tm_ivar_house')  // стартовый дом: рядом с ним разломы не рождаются
  for (let attempt = 0; attempt < 12; attempt++) {
    let a = Math.random() * Math.PI * 2, d = 48 + Math.random() * 48
    let x = Math.floor(player.x + Math.cos(a) * d), z = Math.floor(player.z + Math.sin(a) * d)
    if (house.length == 3 && rfSq(house[0] + 4 - x) + rfSq(house[2] + 3 - z) < 96 * 96) continue
    if (!rfLoaded(level, x, z)) continue
    let y = rfSurface(level, x, z, false)
    if (y < level.getSeaLevel() - 2 || y > 200) continue
    let below = String(level.getBlock(x, y - 1, z).id)
    if (below.indexOf('water') >= 0 || below.indexOf('lava') >= 0 || below.indexOf('ice') >= 0) continue
    if (list.some(r => rfSq(r.x - x) + rfSq(r.z - z) < 64 * 64 || rfDist(r, x, z) <= r.r + RF.ZONE)) continue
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
  let played = pd.getInt('rift_played')
  if (played < RF.QUIET) { pd.putInt('rift_played', played + RF.SPAWN_EVERY); return }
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
      // сюжет: «закрыть разлом N» засчитывается и за любой разлом сильнее
      for (let k = 1; k <= rift.lvl; k++) server.runCommandSilent(`advancement grant ${p.username} only latun:rift/closed_${k}`)
      p.tell(Text.of(`§b  Осколки разлома ×${n} и опыт.`))
    })
    server.tell(Text.of(`§b§l✦ ${closer.username} закрывает разлом ${RF.ROMAN[rift.lvl - 1]}.§r§b Мёртвая земля отступает.`))
    server.persistentData.putInt('rift_closed', server.persistentData.getInt('rift_closed') + 1)
    if (global.latun.riftClosed) global.latun.riftClosed(server, rift, closer)  // svyazka.js: находки и благодарность деревни
  }
  rfSave(server)
}

// event.cancel() в KubeJS сразу выходит из обработчика — поэтому он только в самом конце.
BlockEvents.rightClicked('kubejs:rift_core', event => {
  if (String(event.hand).toUpperCase() == 'MAIN_HAND') rfCoreClick(event)
  event.cancel()
})
const RF_HELD = {}   // разломы, которые сейчас держат руками: не дышат и не плодят тварей
function rfSeamApi(server, rift, player) {
  return {
    close: () => rfClose(server, rift, player),
    hide: on => { RF_HELD[rift.id] = on; let s = on ? [0.01, 0.01] : rfVisScale(rift); rfCmd(server, `data merge entity @e[type=minecraft:item_display,tag=rift_vis_${rift.id},limit=1] {start_interpolation:0,interpolation_duration:6,${rfTransform(s[0], s[1])}}`) }
  }
}
// отладка: /lclass seam try — как Shift+ПКМ по ближайшему разлому
global.latun.seamTry = (server, player) => {
  let rift = rfLoad(server).find(r => !r.closing && rfSq(r.x + 0.5 - player.x) + rfSq(r.z + 0.5 - player.z) < 64)
  if (rift && global.latun.seamHand) global.latun.seamHand(server, player, rift, rfSeamApi(server, rift, player))
}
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
  // Зашиватель может свести края руками (classes.js, «Шов руками»): Shift+ПКМ по сердцу
  if (player.isShiftKeyDown() && global.latun.seamHand && global.latun.seamHand(server, player, rift, rfSeamApi(server, rift, player))) return
  let item = player.mainHandItem
  let id = String(item.id)
  let need = RF.ROMAN[rift.lvl - 1]
  if (id.indexOf('kubejs:rift_seal_') != 0) {
    player.tell(Text.of(`§5Разлом ${need}.§7 Рана мира: дотронуться — как сунуть руку в мороз. Закрыть её можно одной §dПечатью разлома ${need}§7 (ПКМ по сердцу разрыва) или несколькими слабее: Печатей I нужно §d${rfStitchLeft(rift, 1)}§7.`))
    return
  }
  let n = parseInt(id.substring('kubejs:rift_seal_'.length))
  // Стража ядра: сначала волна тварей, печать ляжет только на пустое сердце
  let guards = rfGuards(server, rift)
  if (!rift.wave) { rift.wave = true; rfSave(server); rfWave(server, rift); player.tell(Text.of(`§5Разлом почуял печать.§7 Из трещин лезет стража — перебей её, тогда шов ляжет.`)); return }
  if (guards > 0) { player.tell(Text.of(`§5Ядро держит стража:§7 ещё §d${guards}§7 тварей рядом. Печать соскальзывает.`)); return }
  let was = rift.st || 0
  rift.st = was + n * n
  if (rift.st < rfStitchNeed(rift)) {  // слабая печать: стежок лёг, но рана ещё открыта
    if (!player.isCreative()) item.shrink(1)
    rfSave(server)
    player.tell(Text.of(`§dСтежок лёг.§7 Шов разлома ${need}: §d${rift.st}§7 из §d${rfStitchNeed(rift)}§7. Ещё ${rfStitchLeft(rift, n)} таких печатей — и рана закроется.`))
    let c = `${rift.x + 0.5} ${rift.y + 0.5} ${rift.z + 0.5}`
    rfCmd(server, `particle minecraft:end_rod ${c} 0.3 1 0.3 0.08 40 force`)
    rfCmd(server, `playsound minecraft:block.amethyst_block.resonate block @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..32] ${c} 1.5 0.8`)
    return
  }
  if (!player.isCreative()) item.shrink(1)
  rfClose(server, rift, player)
}

function rfGuards(server, rift) {
  let n = 0
  server.overworld().getEntities().forEach(e => { if (e.tags.contains('rift_guard') && e.tags.contains('rift_' + rift.id) && e.isAlive() && rfSq(e.x - rift.x) + rfSq(e.z - rift.z) < 48 * 48) n++ })
  return n
}
// Волна стражи: 3 + 2·уровень тварей разом вокруг ядра
function rfWave(server, rift) {
  let level = server.overworld(), lv = Math.min(5, rift.lvl), pool = RF.MOBS[lv - 1].concat(lv > 1 ? RF.MOBS[lv - 2] : [])
  for (let i = 0; i < 3 + 2 * lv; i++) {
    let a = Math.random() * Math.PI * 2, d = 4 + Math.random() * 6
    let mx = rift.x + 0.5 + Math.cos(a) * d, mz = rift.z + 0.5 + Math.sin(a) * d, my = rfSurface(level, mx, mz, false)
    rfCmd(server, `summon ${rfPick(pool)} ${mx.toFixed(1)} ${my} ${mz.toFixed(1)} {Tags:["rift_mob","rift_${rift.id}","rlv_${lv}","rift_guard"],PersistenceRequired:1b}`)
    rfCmd(server, `particle minecraft:reverse_portal ${mx.toFixed(1)} ${my + 0.5} ${mz.toFixed(1)} 0.4 0.6 0.4 0.05 30`)
  }
  rfCmd(server, `playsound minecraft:entity.warden.emerge hostile @a[x=${rift.x},y=${rift.y},z=${rift.z},distance=..48] ${rift.x} ${rift.y} ${rift.z} 2 0.7`)
}
// Твари разлома крепче обычных: +35 % здоровья и +20 % урона за каждый уровень выше первого, стража ещё крепче
const RF_ATTR = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
const RF_MOD = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
const RF_OP = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
const RF_RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
EntityEvents.spawned(event => {
  let e = event.entity
  if (!e.tags || !e.tags.contains('rift_mob') || e.tags.contains('rift_buffed')) return
  let lv = 1; for (let i = 2; i <= 5; i++) if (e.tags.contains('rlv_' + i)) lv = i
  let k = lv - 1 + (e.tags.contains('rift_guard') ? 1 : 0)
  e.tags.add('rift_buffed')
  if (k <= 0) return
  try {
    let add = (attr, amt) => { let inst = e.getAttribute(attr); if (inst) inst.addPermanentModifier(new RF_MOD(RF_RL.parse('kubejs:rift_power'), amt, RF_OP.ADD_MULTIPLIED_BASE)) }
    add(RF_ATTR.MAX_HEALTH, 0.35 * k); add(RF_ATTR.ATTACK_DAMAGE, 0.2 * k); add(RF_ATTR.ARMOR, 0.5 * k)
    e.setHealth(e.getMaxHealth())
  } catch (x) { console.error('[rift] усиление твари: ' + x) }
})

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
// Перепись живых раз в 5 секунд: один проход по миру на все разломы сразу.
function rfCensus(level) {
  let c = { all: [], mobs: [], folk: [] }
  level.getEntities().forEach(e => {
    if (!e.isLiving() || e.isPlayer()) return
    let ty = String(e.type), o = { e: e, x: e.x, z: e.z, mob: e.tags.contains('rift_mob'), undead: false }
    o.villager = ty.indexOf('villager') >= 0
    o.folk = o.villager || ty.indexOf('golem') >= 0 || ty.indexOf('guard') >= 0
    try { o.undead = e.isInvertedHealAndHarm() } catch (x) { }
    c.all.push(o)
    if (o.mob) c.mobs.push(o); else if (o.villager) c.folk.push(o)
  })
  return c
}
function rfAggro(e, o, list, dist) {
  let best = null, bd = dist * dist
  for (let k of list) { let d = rfSq(k.x - o.x) + rfSq(k.z - o.z); if (d < bd && k.e.isAlive()) { bd = d; best = k.e } }
  if (best) try { e.setTarget(best) } catch (x) { }
}
// Земля закрытого разлома оживает и позже: когда к ней приходит игрок, рядом с ним раз в секунду лечится один чанк.
// Меняются только блоки самой порчи, поэтому новые постройки из чёрного камня и песка душ не страдают.
const RF_ONLY = { 'kubejs:rift_blight': 'minecraft:grass_block', 'kubejs:rift_crust': 'minecraft:stone', 'kubejs:rift_ash': 'minecraft:sand' }
let RF_SCARS = null, RF_SCAR_SEEN = {}
function rfScars(server) {
  if (RF_SCARS) return RF_SCARS
  let raw = String(server.persistentData.getString('rift_scars') || '')
  try { RF_SCARS = raw ? JSON.parse(raw) : [] } catch (e) { RF_SCARS = [] }
  return RF_SCARS
}
function rfScarAdd(server, rift) {
  rfScars(server).push({ id: rift.id, x: rift.x, z: rift.z, r: Math.max(rift.hr || 0, rift.top || 0) })
  server.persistentData.putString('rift_scars', JSON.stringify(RF_SCARS))
  RF_SCAR_SEEN = {}
}
function rfScarTick(server, level, p) {
  let scars = rfScars(server).filter(s => rfDist(s, p.x, p.z) <= s.r + 112)
  if (!scars.length) return
  let pcx = Math.floor(p.x) >> 4, pcz = Math.floor(p.z) >> 4
  for (let ring = 0; ring <= 7; ring++) for (let dx = -ring; dx <= ring; dx++) for (let dz = -ring; dz <= ring; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) != ring) continue
    let cx = pcx + dx, cz = pcz + dz, key = cx + ',' + cz
    if (RF_SCAR_SEEN[key]) continue
    let mx = cx * 16 + 8, mz = cz * 16 + 8
    if (!scars.some(s => rfDist(s, mx, mz) <= s.r + 24)) { RF_SCAR_SEEN[key] = true; continue }
    if (!rfLoaded(level, mx, mz)) continue
    RF_SCAR_SEEN[key] = true
    let open = rfLoad(server).filter(r => !r.closing && rfDist(r, mx, mz) <= r.r + 24)
    for (let x = cx * 16; x < cx * 16 + 16; x++) for (let z = cz * 16; z < cz * 16 + 16; z++) {
      if (!open.some(r => rfDist(r, x, z) <= r.r) && scars.some(s => rfDist(s, x, z) <= s.r)) rfHealColumn(level, x, z, RF_ONLY)
    }
    return
  }
}

ServerEvents.tick(event => {
  let server = event.server
  let t = server.tickCount
  if (t % 20 != 0) return
  let level = server.overworld()
  if (t % RF.SPAWN_EVERY == 0) rfTrySpawn(server)
  if (rfScars(server).length) server.overworld().getPlayers().forEach(p => rfScarTick(server, level, p))
  let list = rfLoad(server)
  if (!list.length) return
  let changed = false
  let players = level.getPlayers()
  let mobCount = null, living = null
  list.forEach(rift => {
    if (!rfLoaded(level, rift.x, rift.z)) {  // закрыт, и все ушли: остаток заживёт, когда к нему подойдут
      if (rift.closing) { rift.top = Math.max(rift.top || 0, rift.r, rift.hr || 0); rift.done = true; rfScarAdd(server, rift); changed = true }
      return
    }
    let near = players.filter(p => rfSq(p.x - rift.x) + rfSq(p.z - rift.z) < rfSq(rift.r + 200))
    if (rift.closing) {  // земля оживает: кольцо за кольцом от края к центру
      if (t % 40 == 0) {
        if (!rift.healing) { rift.healing = true; rift.top = rift.r = Math.max(rift.r, rift.hr || 0) }
        let others = list.filter(o => !o.closing)
        let heal = (lv, x, z) => { if (!others.some(o => rfDist(o, x, z) <= o.r)) rfHealColumn(lv, x, z) }
        for (let k = 1 + Math.floor(rift.r / 120); k > 0 && rift.r >= 0; k--) { rfRing(level, rift, rift.r, heal); rift.r -= 1 }
        if (rift.r < 0) { rift.done = true; rfScarAdd(server, rift) }
        changed = true
      }
      return
    }
    // ядро сломано командой или чем-то ещё — разлом исчез
    if (String(level.getBlock(rift.x, rift.y, rift.z).id) != 'kubejs:rift_core') { rift.closing = true; changed = true; return }
    rift.max = 9999
    // зона отчуждения: мёртвая земля + ZONE блоков вокруг
    let zr = rift.r + RF.ZONE
    if (t % 100 == 0) {
      if (!living) living = rfCensus(level)
      living.all.forEach(o => {
        let e = o.e
        if (!e.isAlive() || rfDist(rift, o.x, o.z) > zr) return
        if (o.mob) { if (!e.target) rfAggro(e, o, living.folk, 20); return }  // твари идут на жителей
        if (o.folk && !e.target) rfAggro(e, o, living.mobs, 24)  // жители и стражи бьют тварей
        if (!o.undead && Math.random() < 0.3) server.runCommandSilent(`effect give ${e.uuid} minecraft:wither 4 0 true`)
      })
    }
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
        server.runCommandSilent(`advancement grant ${p.username} only latun:rift/seen`)
        server.runCommandSilent(`effect give ${p.username} minecraft:weakness 7 0 true`)
        if (rift.lvl >= 3) server.runCommandSilent(`effect give ${p.username} minecraft:hunger 7 0 true`)
        if (Math.random() < 0.25) server.runCommandSilent(`effect give ${p.username} minecraft:darkness 3 0 true`)
      }
    })
    if ((t + rift.id * 60) % RF.GROW_EVERY == 0 && !near.length) { if (rift.r <= 48) rfForce(server, rift, true); rift.r += 1; rfRing(level, rift, rift.r, rfRotColumn); rfLevelUp(server, rift); changed = true }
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
    if (RF_HELD[rift.id]) return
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
    if ((t + rift.id * 60) % RF.GROW_EVERY == 0 && rift.r < rift.max) {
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
      if (close.length && !RF_HELD[rift.id] && (mobCount[tag] || 0) < Math.min(24, 6 + 2 * rift.lvl + Math.floor(rift.r / 15))) {
        let lv = Math.min(5, rift.lvl), pool = RF.MOBS[lv - 1].concat(lv > 1 ? RF.MOBS[lv - 2] : [])
        let a = Math.random() * Math.PI * 2, d = 2 + Math.random() * Math.max(2, Math.min(rift.r, 48) - 2)
        let mx = rift.x + 0.5 + Math.cos(a) * d, mz = rift.z + 0.5 + Math.sin(a) * d
        // большая зона: твари вылезают из земли прямо рядом с игроком внутри неё
        let inZone = close.filter(p => rfDist(rift, p.x, p.z) < rift.r)
        if (rift.r > 30 && inZone.length && Math.random() < 0.6) {
          let q = rfPick(inZone), b = Math.random() * Math.PI * 2, e2 = 6 + Math.random() * 12
          mx = q.x + Math.cos(b) * e2; mz = q.z + Math.sin(b) * e2
        }
        let my = rfSurface(level, mx, mz, false)
        rfCmd(server, `summon ${rfPick(pool)} ${mx.toFixed(1)} ${my} ${mz.toFixed(1)} {Tags:["rift_mob","${tag}","rlv_${rift.lvl}"]${rift.lvl >= 3 ? ',active_effects:[{id:"minecraft:strength",amplifier:0b,duration:-1,show_particles:0b}]' : ''}}`)
        rfCmd(server, `particle minecraft:reverse_portal ${mx.toFixed(1)} ${my + 0.2} ${mz.toFixed(1)} 0.4 0.1 0.4 0.05 25`)
        rfCmd(server, `playsound minecraft:entity.enderman.teleport hostile @a[x=${Math.floor(mx)},y=${my},z=${Math.floor(mz)},distance=..24] ${mx.toFixed(1)} ${my} ${mz.toFixed(1)} 0.6 0.6`)
        mobCount[tag] = (mobCount[tag] || 0) + 1
      }
    }
  })
  if (list.some(r => r.done)) { RF_CACHE = list.filter(r => !r.done); changed = true }
  if (changed) rfSave(server)
})

// ── осколки с тварей: без них Печать II не собрать, пока не закрыт первый разлом ──
const RF_SHARD_CHANCE = [0.06, 0.08, 0.10, 0.12, 0.15]
EntityEvents.death(event => {
  let e = event.entity
  if (!e.tags.contains('rift_mob')) return
  let k = null; try { k = event.source.player || event.source.actual } catch (x) { }
  if (!k || !k.isPlayer()) return
  let lvl = 1; rfLoad(event.server).forEach(r => { if (e.tags.contains('rift_' + r.id)) lvl = r.lvl })
  if (Math.random() < RF_SHARD_CHANCE[lvl - 1]) event.level.getBlock(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)).popItem(Item.of('kubejs:rift_shard'))
})

// ── лут в мёртвой земле ──────────────────────────────────────────────
// Разлом забирает своё без остатка: кого убил он сам (иссушение, солнце, стражи), лута не оставляет.
// Убитые игроком, жители, питомцы и сами игроки — как обычно. Мусор, накопленный раньше, исчезает при загрузке чанка.
function rfInZone(x, z) {
  return !!RF_CACHE && RF_CACHE.some(r => rfDist(r, x, z) <= r.r + RF.ZONE)
}
global.latun.inRift = (x, z) => rfInZone(x, z)  // спрашивает svyazka.js: камни перемещения молчат у разлома
let RF_JUNK = {}
;['minecraft:wheat_seeds', 'minecraft:beetroot_seeds', 'minecraft:melon_seeds', 'minecraft:pumpkin_seeds', 'immersiveengineering:seed', 'occultism:datura_seeds',
  'minecraft:moss_carpet', 'minecraft:kelp', 'minecraft:lily_pad', 'minecraft:azalea', 'minecraft:flowering_azalea', 'minecraft:brown_mushroom', 'minecraft:red_mushroom',
  'minecraft:cod', 'minecraft:salmon', 'minecraft:tropical_fish', 'alexsmobs:flying_fish', 'minecraft:glow_ink_sac', 'minecraft:ink_sac', 'minecraft:stick', 'minecraft:snowball',
  'minecraft:bone', 'minecraft:rotten_flesh', 'minecraft:arrow', 'minecraft:string', 'minecraft:spider_eye', 'minecraft:feather', 'minecraft:leather', 'minecraft:vine', 'mysticalagriculture:inferium_essence'].forEach(i => RF_JUNK[i] = true)
let RF_GEAR = /^minecraft:(bow|crossbow|(leather|chainmail|golden|stone|wooden)_(helmet|chestplate|leggings|boots|sword|axe|pickaxe|shovel|hoe))$/
function rfJunk(stack) {
  let id = String(stack.id)
  if (RF_JUNK[id]) return 1
  if (RF_GEAR.test(id)) return stack.isEnchanted() || stack.has('minecraft:custom_name') ? 0 : 2
  return stack.hasTag('minecraft:flowers') || stack.hasTag('minecraft:saplings') || stack.hasTag('minecraft:leaves') || stack.hasTag('c:seeds') ? 1 : 0
}
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingDropsEvent', e => {
  try {
    let m = e.entity
    if (m.isPlayer() || e.isRecentlyHit() || String(m.level.dimension) != 'minecraft:overworld') return
    let k = m.getKillCredit(); if (k && k.isPlayer()) return
    if (String(m.type).indexOf('villager') >= 0 || (m.getOwnerUUID && m.getOwnerUUID())) return
    if (m.tags.contains('rift_mob') || rfInZone(m.x, m.z)) e.setCanceled(true)
  } catch (x) { console.error('rift drops: ' + x) }
})
let RF_ITEM = Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent', e => {
  let it = e.entity
  if (!(it instanceof RF_ITEM) || e.level.isClientSide()) return
  try {
    if (String(e.level.dimension) != 'minecraft:overworld' || !rfInZone(it.x, it.z)) return
    let st = it.item; if (!st) return
    let j = rfJunk(st); if (!j) return
    if (e.loadedFromDisk()) { if (!it.nbt.contains('Thrower')) e.setCanceled(true) }  // выброшенное игроком не трогаем
    else if (j == 1) it.lifespan = 1200  // свежий мусор в мёртвой земле лежит минуту, а не пять
  } catch (x) { console.error('rift items: ' + x) }
})
ServerEvents.loaded(e => rfLoad(e.server))

// ── команды оператора ────────────────────────────────────────────────
ServerEvents.commandRegistry(event => {
  let C = event.commands
  let IntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')
  let list = ctx => {
    let src = ctx.source, server = src.server
    let open = rfLoad(server).filter(r => !r.closing)
    src.sendSystemMessage(Text.of(`§5Разломы: §f${open.length}§7 открыто, уровень новых — §d${RF.ROMAN[rfLevelNow(server) - 1]}§7 (этап ${server.persistentData.getInt('tm_stage')}), закрыто всего: ${server.persistentData.getInt('rift_closed')}` +
      (server.persistentData.getBoolean('rift_off') ? ' §c(появление выключено)' : '') +
      (server.persistentData.getInt('rift_played') < RF.QUIET ? ` §a(тишина ещё ${Math.ceil((RF.QUIET - server.persistentData.getInt('rift_played')) / 1200)} мин игры)` : '')))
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
    // этап истории: ставят квесты (награда-команда), уровень новых разломов не ниже этапа; только растёт
    .then(C.literal('stage').then(C.argument('n', IntArg.integer(0, 9)).executes(ctx => {
      let pd = ctx.source.server.persistentData, n = IntArg.getInteger(ctx, 'n')
      if (n > pd.getInt('tm_stage')) pd.putInt('tm_stage', n)
      return list(ctx)
    })))
    .then(C.literal('closeall').executes(ctx => {
      let server = ctx.source.server
      rfLoad(server).filter(r => !r.closing).forEach(r => rfClose(server, r, null))
      return list(ctx)
    })))
})

// ── рецепты: каждая Печать — сплав нескольких ветвей (см. СЮЖЕТ.md) ──
ServerEvents.recipes(event => {
  const seal = (n, pattern, keys) => event.shaped(Item.of('kubejs:rift_seal_' + n, n == 1 ? 2 : 1), pattern, keys).id('kubejs:rift/seal_' + n)
  // Каждая Печать собирается из того, что даёт её этап сюжета (quests-src/stages.py) — и ни из чего позднее.
  // I, этап «Трещина»: андезит + первые заклинания + аметист
  seal(1, ['ABA', 'CDC', 'ABA'], { A: 'create:andesite_alloy', B: 'irons_spellbooks:arcane_essence', C: 'minecraft:amethyst_shard', D: 'create:iron_sheet' })
  // II, «Сталь и сумерки»: Mekanism + Malum + Сумеречный лес
  seal(2, ['ABA', 'CSC', 'ABA'], { A: 'mekanism:alloy_infused', B: 'malum:refined_soulstone', C: 'twilightforest:naga_scale', S: 'kubejs:rift_shard' })
  // III, «Механизм и Дух»: IE + Occultism + Malum + точная механика Create
  seal(3, ['ABA', 'CSC', 'ADA'], { A: 'immersiveengineering:ingot_steel', B: 'occultism:spirit_attuned_gem', C: 'malum:soul_stained_steel_ingot',
                                   D: 'create:precision_mechanism', S: 'kubejs:rift_shard' })
  // IV, «Сердце Стихии»: Ars Nouveau + Cataclysm (Игнис) + огненный слиток
  seal(4, ['ABA', 'CSC', 'ADA'], { A: 'ars_nouveau:source_gem_block', B: 'mekanism:alloy_reinforced', C: 'cataclysm:ignitium_ingot',
                                   D: 'twilightforest:fiery_ingot', S: 'kubejs:rift_shard' })
  // V, «Сердце Раскола»: виверна + драконья сталь + высшая магия. Хаос не нужен: он — для концовки
  seal(5, ['ABA', 'CSC', 'ADA'], { A: 'iceandfire:dragonsteel_fire_ingot', B: 'draconicevolution:wyvern_core', C: 'irons_spellbooks:legendary_ink',
                                   D: 'minecraft:nether_star', S: 'kubejs:rift_shard' })
  event.shaped('kubejs:rift_compass', [' A ', 'BCB', ' D '], { A: 'minecraft:amethyst_shard', B: 'create:andesite_alloy', C: 'minecraft:compass',
                                                                D: 'irons_spellbooks:arcane_essence' }).id('kubejs:rift/compass')
})
