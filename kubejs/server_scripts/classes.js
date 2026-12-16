// ═══════════════════════════════════════════════════════════════════════════════════════════════
//  Классы Древа «Латунь и Эфир». Описание — modpack/ДРЕВО_КЛАССЫ.md, древо — tools/drevo.py.
//  Древо (Pufferfish) выдаёт игроку метки:
//    lcls_<класс>          — выбран класс (сердце класса работает);
//    lsub_<подкласс>       — выбран подкласс (его фирменная механика и клятва работают);
//    lab_<подкласс>_1/2/k  — открыты 1-е, 2-е умение и ключевая вершина подкласса.
//  Способности включает «Фокус пути» (kubejs:class_focus): ПКМ — первое, Shift+ПКМ — второе.
//  Всё держится на командах и событиях KubeJS: каждый вызов в try, одна поломка не роняет остальное.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

const LC = { subs: {}, hearts: {}, st: {}, zones: [], tick: 0, inner: false }
const LC_AABB = Java.loadClass('net.minecraft.world.phys.AABB')
const LC_BPOS = Java.loadClass('net.minecraft.core.BlockPos')
let LC_MAGIC = null
try { LC_MAGIC = Java.loadClass('io.redspace.ironsspellbooks.api.magic.MagicData') } catch (e) { }
let LC_ENERGY = null
try { LC_ENERGY = Java.loadClass('net.neoforged.neoforge.capabilities.Capabilities$EnergyStorage').ITEM } catch (e) { }

// Отложенный повтор. В Rhino переменная цикла for одна на все замыкания: к моменту запуска она уже равна концу цикла.
// Поэтому «каждые N тиков с номером шага» — только через lcSteps: fn(i) получает свой номер.
function lcSteps(p, from, to, gap, fn) { for (let i = from; i <= to; i++) lcStep1(p, i, i * gap, fn) }
function lcStep1(p, i, ticks, fn) { p.server.scheduleInTicks(Math.max(1, ticks), () => lcCall(fn, [i])) }

// ── базовые помощники ─────────────────────────────────────────────────────────────────────────
function lcCmd(server, c) { try { server.runCommandSilent(c) } catch (e) { } }
function lcAt(p, c) { lcCmd(p.server, `execute in ${p.level.dimension} positioned ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} run ${c}`) }
function lcS(p) { let u = String(p.uuid); if (!LC.st[u]) LC.st[u] = { r: 0, z: 0, cd: {}, hist: [], mode: 0, list: [], combat: -999 }; return LC.st[u] }
function lcTags(p) { let out = []; p.tags.forEach(t => out.push(String(t))); return out }
function lcSubKey(p) { let s = lcS(p); if (s.subAt != LC.tick || s.subAt == null) { s.subAt = LC.tick; s.sub = null; s.cls = null
    lcTags(p).forEach(t => { if (t.indexOf('lsub_') == 0) s.sub = t.substring(5); if (t.indexOf('lcls_') == 0) s.cls = t.substring(5) }) }
  return s.sub }
function lcCls(p) { lcSubKey(p); return lcS(p).cls }
function lcHas(p, n) { let k = lcSubKey(p); return k != null && p.tags.contains(`lab_${k}_${n}`) }
function lcCd(p, name, ticks) { let s = lcS(p); let t = s.cd[name] || 0; if (LC.tick < t) { lcMsg(p, `§7Ещё ${Math.ceil((t - LC.tick) / 20)} с.`); return false } s.cd[name] = LC.tick + Math.max(1, Math.round(ticks * lcCdMul(p))); return true }
// «Перезарядка» из древа и снаряжения действует и на умения, но не больше чем вдвое.
function lcCdMul(p) { return lcClamp(2 - lcAttr(p, 'cooldown_reduction'), 0.5, 1.5) }
function lcMsg(p, txt) { try { p.setStatusMessage(Text.of(txt)) } catch (e) { } }
function lcClamp(v, a, b) { return v < a ? a : v > b ? b : v }
function lcFx(p, target, id, sec, amp) { lcCmd(p.server, `effect give ${target.uuid} ${id} ${Math.max(1, Math.round(sec))} ${amp || 0} true`) }
function lcSnd(p, id, vol, pitch) { lcAt(p, `playsound ${id} player @a[distance=..32] ~ ~ ~ ${vol || 1} ${pitch || 1}`) }
function lcPart(p, id, x, y, z, dx, dy, dz, sp, n) { lcCmd(p.server, `execute in ${p.level.dimension} run particle ${id} ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} ${dx} ${dy} ${dz} ${sp} ${n} force`) }
function lcHp(e) { try { return e.health } catch (x) { return 0 } }
function lcMaxHp(e) { try { return e.maxHealth } catch (x) { return 20 } }
function lcDist(a, b) { let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return Math.sqrt(dx * dx + dy * dy + dz * dz) }
function lcItem(p) { return String(p.mainHandItem.id) }
function lcHeld(p, words) { let id = lcItem(p); for (let w of words) if (id.indexOf(w) >= 0) return true; return false }
function lcEmptyHand(p) { return p.mainHandItem.empty }
function lcInCombat(p) { return LC.tick - lcS(p).combat < 100 }

function lcBox(level, x, y, z, r) {
  try { return level.getEntitiesWithin(new LC_AABB(x - r, y - r, z - r, x + r, y + r, z + r)) } catch (e) { return [] }
}
function lcLiving(level, x, y, z, r) {
  let out = []
  lcBox(level, x, y, z, r).forEach(e => { try { if (e.isLiving() && e.isAlive() && Math.hypot(e.x - x, e.z - z, Math.max(0, Math.abs(e.y + e.bbHeight / 2 - y) - e.bbHeight / 2)) <= r) out.push(e) } catch (x2) { } })
  return out
}
function lcIsFriend(p, e) {
  if (e == p) return true
  try {
    if (e.isPlayer()) return true
    let ty = String(e.type)
    if (ty.indexOf('villager') >= 0 || ty.indexOf('golem') >= 0 || ty.indexOf('guard') >= 0 || ty.indexOf('mca:') == 0) return true
    if (e.tags.contains('lc_min_' + lcShort(p))) return true
    if (e.tags.contains('rift_mob')) return false
    let o = null; try { o = e.owner } catch (x) { }
    if (o) return true
    if (e.isMonster()) return false
    let tg = null; try { tg = e.target } catch (x) { }
    if (tg && tg.isPlayer()) return false
    return true
  } catch (x) { return true }
}
function lcEnemies(p, x, y, z, r) { return lcLiving(p.level, x, y, z, r).filter(e => !lcIsFriend(p, e)) }
function lcAllies(p, r, self) { return lcLiving(p.level, p.x, p.y, p.z, r).filter(e => (e != p || self) && (e.isPlayer() || e.tags.contains('lc_min_' + lcShort(p)))) }
function lcShort(p) { return String(p.uuid).substring(0, 8) }

// Бонусы древа и снаряжения к умениям. Обычные удары усиливает сам Puffish («урон в ближнем бою»),
// а магию, взрывы и призванных считаем здесь: иначе «сила заклинаний» умениям мага ничего не даёт.
let LC_PATTR = null, LC_DYN = null
try { LC_PATTR = Java.loadClass('net.puffish.attributesmod.api.PuffishAttributes'); LC_DYN = Java.loadClass('net.puffish.attributesmod.api.DynamicModification') } catch (e) { }
const LC_SUMMONERS = ['turreteer', 'legion', 'necromancer', 'hacker', 'pack_leader', 'warlord']
function lcAttr(p, name) { try { let v = Number(p.getAttributeTotalValue('irons_spellbooks:' + name)); return v > 0 ? lcClamp(v, 0.5, 3) : 1 } catch (e) { return 1 } }
function lcPower(p, type) {
  if (!type || type == 'minecraft:player_attack' || type == 'minecraft:generic' || type == 'minecraft:arrow') return 1  // удар и бросок усиливает сам Puffish
  let sub = lcSubKey(p)
  if (LC_SUMMONERS.indexOf(sub) >= 0) return lcAttr(p, 'summon_damage')
  if (type == 'minecraft:explosion') { if (sub != 'demolisher') return 1
    try { return lcClamp(Number(LC_DYN.create().withPositive(LC_PATTR.RANGED_DAMAGE, p)['applyTo(double)'](1)), 0.5, 3) } catch (e) { return 1 } }
  return lcAttr(p, 'spell_power')
}

// Урон от имени игрока. LC.inner не даёт механикам срабатывать на собственный урон по кругу.
// raw — урон уже посчитан от чужого удара или заклинания, второй раз бонусы не нужны.
function lcHurt(p, t, amt, type, raw) {
  if (!t || amt <= 0) return
  if (!raw) { amt *= lcPower(p, type); if (lcCls(p) == 'cook') amt *= 1 + lcS(p).z * 0.0025 }  // жар кухни: до +25%
  try { if (!t.isAlive()) return } catch (e) { return }
  LC.inner = true
  try { p.server.runCommandSilent(`damage ${t.uuid} ${amt.toFixed(1)} ${type || 'minecraft:player_attack'} by ${p.uuid}`) } catch (e) { }
  LC.inner = false
}
function lcPush(e, vx, vy, vz) { try { e.setMotion(vx, vy, vz); e.hurtMarked = true } catch (x) { } }
function lcAway(from, e, power, up) {
  let dx = e.x - from.x, dz = e.z - from.z, d = Math.max(0.3, Math.hypot(dx, dz))
  lcPush(e, dx / d * power, up, dz / d * power)
}
// безопасная высота для перемещения: ноги и голова в воздухе, ищем на 3 блока вверх/вниз
function lcSafeY(p, x, y, z) {
  let by = Math.floor(y)
  for (let d of [0, 1, -1, 2, 3]) { let yy = by + d; if (lcFree(p, x, yy, z) && lcFree(p, x, yy + 1, z) && !lcFree(p, x, yy - 1, z)) return yy }
  for (let d of [0, 1, 2]) { let yy = by + d; if (lcFree(p, x, yy, z) && lcFree(p, x, yy + 1, z)) return yy }
  return null
}
function lcFree(p, x, y, z) { let a = String(p.level.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)).id); return a.endsWith('air') || a.indexOf('grass') >= 0 && a.indexOf('block') < 0 || a.indexOf('flower') >= 0 || a == 'minecraft:water' || a.indexOf('rift_growth') >= 0 }
function lcTp(p, x, y, z) { lcCmd(p.server, `execute in ${p.level.dimension} run tp ${p.uuid} ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`) }

// Взгляд: существо в конусе перед игроком (или null).
function lcLook(p, range, cone) {
  let L = p.lookAngle, ex = p.x, ey = p.eyeY, ez = p.z, best = null, bd = 1e9
  lcLiving(p.level, ex, ey, ez, range).forEach(e => {
    if (e == p) return
    let dx = e.x - ex, dy = e.y + e.bbHeight / 2 - ey, dz = e.z - ez
    let d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 0.1) return
    let dot = (dx * L.x() + dy * L.y() + dz * L.z()) / d
    if (dot > (cone || 0.95) && d < bd) { bd = d; best = e }
  })
  return best
}
// Взгляд: первая твёрдая точка (до range блоков).
function lcLookPos(p, range) {
  let L = p.lookAngle, x = p.x, y = p.eyeY, z = p.z
  for (let i = 0; i < range * 2; i++) {
    let nx = x + L.x() * 0.5, ny = y + L.y() * 0.5, nz = z + L.z() * 0.5
    let b = p.level.getBlock(Math.floor(nx), Math.floor(ny), Math.floor(nz))
    if (String(b.id) != 'minecraft:air' && !String(b.id).endsWith('_air') && String(b.id) != 'minecraft:water') return { x: x, y: y, z: z, hit: true }
    x = nx; y = ny; z = nz
  }
  return { x: x, y: y, z: z, hit: false }
}
function lcLine(p, id, a, b, n) {
  for (let i = 0; i <= n; i++) { let t = i / n; lcPart(p, id, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, 0, 0, 0, 0, 1) }
}
function lcRing(p, id, x, y, z, r, n) {
  for (let i = 0; i < n; i++) { let a = i / n * Math.PI * 2; lcPart(p, id, x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 0, 0, 0, 1) }
}
function lcEye(p) { return { x: p.x, y: p.eyeY - 0.2, z: p.z } }
function lcMid(e) { return { x: e.x, y: e.y + e.bbHeight / 2, z: e.z } }

// Мана Iron's
function lcMana(p) { try { return LC_MAGIC.getPlayerMagicData(p).getMana() } catch (e) { return 0 } }
function lcSetMana(p, v) { try { LC_MAGIC.getPlayerMagicData(p).setMana(Math.max(0, v)) } catch (e) { } }
// Энергия в инвентаре (FE): сколько есть и списать
function lcEnergy(p, take) {
  let have = 0
  if (!LC_ENERGY) return 0
  try {
    let inv = p.inventory
    for (let i = 0; i < inv.containerSize; i++) {
      let st = inv.getItem(i); if (st.empty) continue
      let es = null; try { es = st.getCapability(LC_ENERGY) } catch (x) { }
      if (!es) continue
      if (take > 0) { let got = es.extractEnergy(take, false); take -= got; have += got }
      else have += es.getEnergyStored()
    }
  } catch (e) { }
  return have
}
// Расходник из инвентаря (по подстроке id или списку)
function lcTake(p, ids, n) {
  let inv = p.inventory, need = n || 1
  for (let i = 0; i < inv.containerSize && need > 0; i++) {
    let st = inv.getItem(i); if (st.empty) continue
    let id = String(st.id)
    if (ids.some(x => id == x || (x.charAt(0) == '~' && id.indexOf(x.substring(1)) >= 0))) { let k = Math.min(need, st.count); st.shrink(k); need -= k }
  }
  return need <= 0
}
function lcCount(p, ids) {
  let inv = p.inventory, c = 0
  for (let i = 0; i < inv.containerSize; i++) {
    let st = inv.getItem(i); if (st.empty) continue
    let id = String(st.id)
    if (ids.some(x => id == x || (x.charAt(0) == '~' && id.indexOf(x.substring(1)) >= 0))) c += st.count
  }
  return c
}
function lcArmor(p) { try { return p.armorValue } catch (e) { return 0 } }
function lcTeam(p) {  // свои призванные не бьют хозяина и друг друга
  let t = 'lc' + lcShort(p)
  lcCmd(p.server, `team add ${t}`); lcCmd(p.server, `team modify ${t} friendlyFire false`); lcCmd(p.server, `team join ${t} ${p.username}`)
  return t
}
function lcSummon(p, type, x, y, z, life, nbt) {
  let tag = 'lc_min_' + lcShort(p), team = lcTeam(p)
  let extra = nbt ? ',' + nbt : ''
  lcCmd(p.server, `execute in ${p.level.dimension} run summon ${type} ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)} {Tags:["lc_min","${tag}"],PersistenceRequired:0b${extra}}`)
  lcCmd(p.server, `team join ${team} @e[tag=${tag},tag=!lc_teamed]`)
  let sm = lcAttr(p, 'summon_damage') - 1  // «урон призванных» из древа
  if (sm > 0.005) lcCmd(p.server, `execute as @e[tag=${tag},tag=!lc_teamed] run attribute @s minecraft:generic.attack_damage modifier add latun:summon ${sm.toFixed(3)} add_multiplied_base`)
  lcCmd(p.server, `tag @e[tag=${tag},tag=!lc_teamed] add lc_teamed`)
  LC.zones.push({ type: 'minion_life', owner: String(p.uuid), until: LC.tick + life, tag: tag, mtype: type })
}
function lcMinions(p) { let tag = 'lc_min_' + lcShort(p); return lcLiving(p.level, p.x, p.y, p.z, 48).filter(e => e.tags.contains(tag)) }
function lcZone(p, type, x, y, z, ticks, data) {
  let zn = { type: type, owner: String(p.uuid), x: x, y: y, z: z, until: LC.tick + ticks, born: LC.tick, d: data || {} }
  LC.zones.push(zn); return zn
}
function lcPlayers(server) { let a = []; try { server.players.forEach(q => a.push(q)) } catch (e) { } return a }
function lcOwner(server, zn) { return lcPlayers(server).find(q => String(q.uuid) == zn.owner) || null }
function lcFire(e, sec) { try { e.igniteForSeconds(sec) } catch (x) { try { e.setSecondsOnFire(sec) } catch (y) { } } }
function lcFood(p) { try { return p.foodData.foodLevel } catch (e) { try { return p.foodLevel } catch (x) { return 20 } } }


// ── 3D: display-сущности с плавной интерполяцией (летящие ножи, бомбы, купола, лучи) ──────────
LC.disp = 0
function lcTf(t) {  // {tr:[x,y,z], sc:[x,y,z]|число, a: угол (рад) вокруг оси ax}
  let tr = t.tr || [0, 0, 0], sc = typeof t.sc == 'number' ? [t.sc, t.sc, t.sc] : (t.sc || [1, 1, 1]), a = t.a || 0, ax = t.ax || [0, 1, 0], al = Math.sqrt(ax[0] * ax[0] + ax[1] * ax[1] + ax[2] * ax[2]) || 1
  ax = ax.map(v => v / al)
  let f = v => Number(v).toFixed(3) + 'f'
  return `transformation:{left_rotation:{angle:${f(a)},axis:[${ax.map(f).join(',')}]},right_rotation:[0f,0f,0f,1f],translation:[${tr.map(f).join(',')}],scale:[${sc.map(f).join(',')}]}`
}
// kind: 'item' | 'block'; t0 → t1 за dur тиков; живёт life тиков; yaw/pitch — поворот всей фигуры
function lcDisp(p, kind, id, x, y, z, t0, t1, dur, life, yaw, pitch, extra) {
  let tag = 'lcfx' + (++LC.disp), what = kind == 'item' ? `item:{id:"${id}",count:1}` : `block_state:{Name:"${id}"}`
  let rot = `Rotation:[${(yaw || 0).toFixed(1)}f,${(pitch || 0).toFixed(1)}f]`
  lcCmd(p.server, `execute in ${p.level.dimension} run summon ${kind}_display ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} {Tags:["lcfx","${tag}"],${what},${rot},brightness:{sky:15,block:15},${lcTf(t0)}${extra ? ',' + extra : ''}}`)
  if (t1) p.server.scheduleInTicks(2, () => lcCmd(p.server, `data merge entity @e[tag=${tag},limit=1] {start_interpolation:0,interpolation_duration:${dur},${lcTf(t1)}}`))
  p.server.scheduleInTicks(life, () => lcCmd(p.server, `kill @e[tag=${tag}]`))
  return tag
}
// предмет летит из a в b (крутясь)
function lcAhead(a, b, d) { let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; d = Math.min(d, l / 2); return { x: a.x + dx / l * d, y: a.y + dy / l * d, z: a.z + dz / l * d } }
function lcFly(p, item, a, b, ticks, sc, spin) {
  a = lcAhead(a, b, 1.2)
  let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
  lcDisp(p, 'item', item, a.x, a.y, a.z, { sc: sc || 0.8, a: 0, ax: [1, 0, 0] }, { tr: [dx, dy, dz], sc: sc || 0.8, a: spin == null ? 3.0 : spin, ax: [1, 0, 0] }, ticks, ticks + 3, 0, 0, 'billboard:"fixed"')
}
// по дуге: два отрезка (вверх, затем вниз)
function lcArc(p, kind, id, a, b, ticks, sc) {
  a = lcAhead(a, b, 1.2)
  let mid = { x: (b.x - a.x) / 2, y: (b.y - a.y) / 2 + 2.5 + lcDist(a, b) / 6, z: (b.z - a.z) / 2 }, h = Math.floor(ticks / 2), c = kind == 'block' ? -sc / 2 : 0
  let tag = lcDisp(p, kind, id, a.x, a.y, a.z, { tr: [c, c, c], sc: sc }, { tr: [mid.x + c, mid.y + c, mid.z + c], sc: sc, a: 1.5, ax: [1, 0, 1] }, h, ticks + 2)
  p.server.scheduleInTicks(h + 2, () => lcCmd(p.server, `data merge entity @e[tag=${tag},limit=1] {start_interpolation:0,interpolation_duration:${ticks - h},${lcTf({ tr: [b.x - a.x + c, b.y - a.y + c, b.z - a.z + c], sc: sc, a: 3.0, ax: [1, 0, 1] })}}`))
}
// вспышка-сфера: куб растёт от 0.3 до size и исчезает
function lcBurst(p, block, x, y, z, size, ticks) {
  lcDisp(p, 'block', block, x, y, z, { tr: [-0.15, -0.15, -0.15], sc: 0.3 }, { tr: [-size / 2, -size / 2, -size / 2], sc: size }, ticks, ticks + 4)
}
// кольцо из n стенок, вырастающих из земли (купол, круг дуэли, святой круг)
function lcRing3D(p, block, x, y, z, r, n, h, life) {
  let w = 2 * Math.PI * r / n + 0.05
  for (let i = 0; i < n; i++) { let a = i / n * Math.PI * 2, yaw = -a * 180 / Math.PI + 90
    lcDisp(p, 'block', block, x + Math.cos(a) * r, y, z + Math.sin(a) * r, { tr: [-w / 2, 0, -0.03], sc: [w, 0.05, 0.06] }, { tr: [-w / 2, 0, -0.03], sc: [w, h, 0.06] }, 6, life, yaw, 0) }
}
// луч: вытянутый блок от a к b
function lcBeam(p, block, a, b, thick, life) {
  let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.sqrt(dx * dx + dy * dy + dz * dz), yaw = Math.atan2(-dx, dz) * 180 / Math.PI, pitch = -Math.asin(dy / (len || 1)) * 180 / Math.PI
  lcDisp(p, 'block', block, a.x, a.y, a.z, { tr: [-thick / 2, -thick / 2, 0], sc: [thick, thick, 0.1] }, { tr: [-thick / 2, -thick / 2, 0], sc: [thick, thick, len] }, 3, life, yaw, pitch)
}
// предмет над головой существа (едет на нём)
function lcCrown(p, t, item, life, sc) {
  let tag = lcDisp(p, 'item', item, t.x, t.y, t.z, { tr: [0, 0.6, 0], sc: sc || 0.7 }, null, 0, life, 0, 0, 'billboard:"vertical"')
  p.server.scheduleInTicks(1, () => lcCmd(p.server, `ride @e[tag=${tag},limit=1] mount ${t.uuid}`))
}
// ── регистрация ──────────────────────────────────────────────────────────────────────────────
function lcSub(key, def) { def.key = key; LC.subs[key] = def }
function lcHeart(key, def) { LC.hearts[key] = def }

// ═══════════════════════════════ СЕРДЦА КЛАССОВ ═══════════════════════════════════════════════
// Завод: копится у крутящихся механизмов Create, тратится на умения Латунщика.
function lcNearRotation(p) {
  let lv = p.level, bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z)
  for (let dx = -3; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -3; dz <= 3; dz++) {
    try { let be = lv.getBlockEntity(new LC_BPOS(bx + dx, by + dy, bz + dz)); if (be && be.getSpeed && Math.abs(be.getSpeed()) > 0) return true } catch (e) { }
  }
  return false
}
lcHeart('brass', { name: 'Завод',
  tick: (p, s, t) => { if (t % 20 == 0) { let near = lcNearRotation(p); s.z = lcClamp(s.z + (near ? 8 : (p.isSprinting() ? 0 : 1)), 0, 100) } },
  a2: (p, s) => { if (lcCd(p, 'wind', 100)) { s.z = lcClamp(s.z + 25, 0, 100); lcSnd(p, 'create:wrench_rotate', 1, 0.8); lcMsg(p, '§6Ты заводишь пружину: +25 завода') } } })
// Резонанс: колдовство у машин возвращает ману и ускоряет машины (время мира вокруг них).
lcHeart('aether', { name: 'Резонанс', cast: (p, s, e) => {
    if (lcNearRotation(p)) { lcSetMana(p, lcMana(p) + e.manaCost * 0.35); s.z = lcClamp(s.z + 15, 0, 100); lcSpinUp(p, 'create:precision_mechanism', p.x, p.y + 2.3, p.z, 0.9, 20, 2); lcPart(p, 'minecraft:electric_spark', p.x, p.y + 1, p.z, 1, 1, 1, 0.1, 25) }
  }, tick: (p, s, t) => { if (t % 20 == 0) s.z = Math.max(0, s.z - 2) } })
// Палуба: высоко над землёй (или верхом) — защита и мягкое падение.
function lcDeck(p) {
  try { if (p.vehicle) return true } catch (e) { }
  let y = Math.floor(p.y), x = Math.floor(p.x), z = Math.floor(p.z)
  for (let i = 1; i <= 14; i++) if (String(p.level.getBlock(x, y - i, z).id) != 'minecraft:air') return false
  return true
}
lcHeart('captain', { name: 'Палуба', tick: (p, s, t) => { if (t % 20 == 0) { s.deck = lcDeck(p) || p.y > 140; if (s.deck) { lcFx(p, p, 'minecraft:resistance', 2, 0); if (p.fallDistance > 4) lcFx(p, p, 'minecraft:slow_falling', 2, 0) } } } })
// Метка: Shift+ПКМ — пометить цель; по метке +20% урона от канонира.
lcHeart('gunner', { name: 'Метка',
  a2: (p, s) => { let t = lcLook(p, 64, 0.97); if (!t) return lcMsg(p, '§7Нет цели'); s.mark = String(t.uuid); lcFx(p, t, 'minecraft:glowing', 15, 0); lcSnd(p, 'minecraft:item.spyglass.use', 1, 1.4); lcMsg(p, '§cЦель помечена') },
  hit: (c) => { if (c.s.mark == String(c.t.uuid)) { c.e.setDamage(c.e.damage * 1.2) } } })
// Доза наоборот: порча разлома заряжает зашивателя (rift.js его не губит).
lcHeart('seamer', { name: 'Доза', tick: (p, s, t) => { if (t % 20 == 0) { let d = p.persistentData.getInt('rift_dose'); s.z = d
      if (d >= 18) lcFx(p, p, 'minecraft:strength', 2, 1); else if (d >= 6) lcFx(p, p, 'minecraft:strength', 2, 0)
      if (d == 0) lcFx(p, p, 'minecraft:weakness', 2, 0) } } })
// Жатва: души с убитых; удар по врагу ниже 15% здоровья добивает его за одну душу.
lcHeart('reaper', { name: 'Души',
  kill: (p, s, v) => { s.z = lcClamp(s.z + 1, 0, 30); lcPart(p, 'minecraft:soul', v.x, v.y + 1, v.z, 0.3, 0.5, 0.3, 0.02, 8) },
  hit: (c) => { if (c.s.z >= 1 && lcHp(c.t) - c.e.damage < lcMaxHp(c.t) * 0.15 && lcMaxHp(c.t) < 400) { c.s.z -= 1; c.e.setDamage(lcHp(c.t) + 50); lcDisp(c.p, 'item', 'malum:soul_stained_steel_scythe', c.t.x, c.t.y + c.t.bbHeight + 3, c.t.z, { sc: 3, a: 1.5, ax: [0, 0, 1] }, { tr: [0, -2.5, 0], sc: 3, a: -1.0, ax: [0, 0, 1] }, 4, 12, c.p.yaw + 90, 0); lcSnd(c.p, 'minecraft:entity.wither.shoot', 0.5, 1.6) } } })
// Договор: каждый дух снижает максимум здоровья (модификатор пересчитывается по живым слугам).
lcHeart('spirit', { name: 'Договор', tick: (p, s, t) => { if (t % 40 == 0) { let n = lcMinions(p).length; if (n != s.pact) { s.pact = n
      lcCmd(p.server, `attribute ${p.uuid} minecraft:generic.max_health modifier remove latun:pact`)
      if (n > 0) lcCmd(p.server, `attribute ${p.uuid} minecraft:generic.max_health modifier add latun:pact ${-2 * n} add_value`) } } } })
// Долг крови: колдует здоровьем, урон растёт, чем меньше здоровья осталось.
lcHeart('blood', { name: 'Кровь',
  cast: (p, s, e) => { let cost = e.manaCost; e.setManaCost(0); LC.inner = true; lcCmd(p.server, `damage ${p.uuid} ${Math.max(1, cost / 12).toFixed(1)} minecraft:magic`); LC.inner = false },
  hit: (c) => { let k = 1 + (1 - lcHp(c.p) / lcMaxHp(c.p)) * 0.6; c.e.setDamage(c.e.damage * k) } })
// Три начала: Shift+ПКМ — стойка Сера/Соль/Ртуть.
const LC_STANCE = ['§cСера', '§fСоль', '§bРтуть']
lcHeart('alchemist', { name: 'Начало',
  a2: (p, s) => { s.mode = (s.mode + 1) % 3; lcMsg(p, 'Стойка: ' + LC_STANCE[s.mode]); lcSnd(p, 'minecraft:block.brewing_stand.brew', 1, 1.2) },
  tick: (p, s, t) => { if (t % 20 == 0) lcFx(p, p, ['minecraft:strength', 'minecraft:resistance', 'minecraft:speed'][s.mode], 2, 0) } })
// Триггеры и откат: Shift+ПКМ — вернуться туда и с тем здоровьем, что были 3 секунды назад.
lcHeart('coder', { name: 'Откат',
  a2: (p, s) => { let h = s.hist[0]; if (!h || !lcCd(p, 'rollback', 1800)) return; lcTp(p, h.x, h.y, h.z); p.setHealth(Math.max(lcHp(p), h.hp)); lcSnd(p, 'minecraft:block.beacon.deactivate', 1, 2); lcPart(p, 'minecraft:reverse_portal', h.x, h.y + 1, h.z, 0.3, 0.8, 0.3, 0.05, 60) },
  tick: (p, s, t) => { if (p.fallDistance > 6 && lcCd(p, 'trig_fall', 200)) { lcFx(p, p, 'minecraft:slow_falling', 4, 0); lcMsg(p, '§bТриггер: «когда падаю»') }
    if (lcHp(p) < lcMaxHp(p) / 2 && lcCd(p, 'trig_low', 600)) { lcFx(p, p, 'minecraft:absorption', 10, 1); lcMsg(p, '§bТриггер: «здоровье ниже половины»') } } })
// Плодородие: посевы вокруг растут быстрее.
lcHeart('druid', { name: 'Плодородие', tick: (p, s, t) => { if (t % 40 != 0) return
    for (let i = 0; i < 6; i++) { let x = Math.floor(p.x + Math.random() * 12 - 6), z = Math.floor(p.z + Math.random() * 12 - 6)
      for (let dy = -2; dy <= 2; dy++) { let b = p.level.getBlock(x, Math.floor(p.y) + dy, z); let pr = b.properties, ag = pr ? pr.get('age') : null
        if (ag != null) { let a = parseInt(ag), mx = String(b.id).indexOf('beetroot') >= 0 || String(b.id).indexOf('sweet') >= 0 ? 3 : 7
          if (a < mx) { let np = {}; pr.forEach((k, v) => np[k] = v); np.age = String(a + 1); b.set(b.id, np); lcPart(p, 'minecraft:happy_villager', x + 0.5, Math.floor(p.y) + dy + 0.5, z + 0.5, 0.2, 0.2, 0.2, 0, 3) } } } } } })
// Узы: главный зверь берёт на себя половину урона и растёт от общих побед.
function lcPet(p) { let best = null, bd = 99
  lcLiving(p.level, p.x, p.y, p.z, 24).forEach(e => { try { let o = e.owner; if (o && String(o.uuid) == String(p.uuid)) { let d = lcDist(p, e); if (d < bd) { bd = d; best = e } } } catch (x) { } })
  return best }
lcHeart('tamer', { name: 'Узы',
  hurt: (c) => { let pet = lcPet(c.p); if (pet && !LC.inner) { let half = c.e.damage / 2; c.e.setDamage(half); LC.inner = true; lcCmd(c.p.server, `damage ${pet.uuid} ${half.toFixed(1)} minecraft:generic`); LC.inner = false } },
  kill: (p, s, v) => { let pet = lcPet(p); if (!pet) return; let k = (pet.persistentData.getInt('lc_bond') || 0) + 1; pet.persistentData.putInt('lc_bond', k)
    if (k % 10 == 0) { lcCmd(p.server, `attribute ${pet.uuid} minecraft:generic.max_health base set ${Math.min(200, lcMaxHp(pet) + 4)}`); lcCmd(p.server, `attribute ${pet.uuid} minecraft:generic.attack_damage modifier add latun:bond${k} 1 add_value`); lcMsg(p, `§aУзы крепнут: уровень ${k / 10}`) } } })
// Тропа: прыгучесть и планирование; каждый новый биом — постоянный бонус к здоровью.
lcHeart('wanderer', { name: 'Тропа', tick: (p, s, t) => {
    if (t % 20 == 0) { lcFx(p, p, 'minecraft:jump_boost', 2, 0); if (p.fallDistance > 5) lcFx(p, p, 'minecraft:slow_falling', 2, 0) }
    if (t % 100 == 0) { try { let b = String(p.level.getBiome(p.blockPosition()).unwrapKey().get().location()); let pd = p.persistentData, seen = String(pd.getString('lc_biomes'))
      if (seen.indexOf('|' + b + '|') < 0) { pd.putString('lc_biomes', (seen || '|') + b + '|'); let n = pd.getString('lc_biomes').split('|').length - 2
        lcCmd(p.server, `attribute ${p.uuid} minecraft:generic.max_health modifier remove latun:trail`); lcCmd(p.server, `attribute ${p.uuid} minecraft:generic.max_health modifier add latun:trail ${Math.min(20, Math.floor(n / 3))} add_value`)
        lcMsg(p, `§aНовое место на тропе: ${n} биомов`) } } catch (e) { } } } })
// Слово старосты: жители, стражи и големы рядом крепче, пока рядом враги.
lcHeart('elder', { name: 'Слово', tick: (p, s, t) => { if (t % 40 != 0) return; if (!lcEnemies(p, p.x, p.y, p.z, 16).length) return
    lcLiving(p.level, p.x, p.y, p.z, 16).forEach(e => { let ty = String(e.type); if (ty.indexOf('villager') >= 0 || ty.indexOf('golem') >= 0 || ty.indexOf('guard') >= 0 || ty.indexOf('mca:') == 0) { lcFx(p, e, 'minecraft:strength', 3, 0); lcFx(p, e, 'minecraft:resistance', 3, 0) } }) } })
// Бестиарий: каждый новый вид убитого босса — свой трофей-навык.
const LC_TROPHY = { 'cataclysm:ignis': ['minecraft:fire_resistance', 'Игнис: огонь не жжёт'], 'cataclysm:the_leviathan': ['minecraft:water_breathing', 'Левиафан: дыхание под водой'],
  'minecraft:ender_dragon': ['minecraft:slow_falling', 'Дракон: мягкое падение'], 'minecraft:wither': ['minecraft:resistance', 'Иссушитель: стойкость'],
  'minecraft:warden': ['minecraft:night_vision', 'Хранитель: зрение во тьме'], 'cataclysm:netherite_monstrosity': ['minecraft:strength', 'Чудовище: сила'],
  'cataclysm:ender_guardian': ['minecraft:speed', 'Страж Края: быстрота'], 'twilightforest:hydra': ['minecraft:regeneration', 'Гидра: заживление'],
  'cataclysm:the_harbinger': ['minecraft:haste', 'Предвестник: проворство'], 'cataclysm:maledictus': ['minecraft:luck', 'Маледиктус: удача'] }
function lcIsBoss(v) { try { return lcMaxHp(v) >= 150 || String(v.type).indexOf('boss') >= 0 } catch (e) { return false } }
lcHeart('hunter', { name: 'Бестиарий',
  kill: (p, s, v) => { if (!lcIsBoss(v)) return; let ty = String(v.type), pd = p.persistentData, have = String(pd.getString('lc_trophies'))
    if (have.indexOf('|' + ty + '|') >= 0) return; pd.putString('lc_trophies', (have || '|') + ty + '|')
    let tr = LC_TROPHY[ty]; p.tell(Text.of('§6Бестиарий пополнен: ' + (tr ? tr[1] : ty + ' (+2 к здоровью)'))) ; lcSnd(p, 'minecraft:ui.toast.challenge_complete', 1, 1) },
  tick: (p, s, t) => { if (t % 100 != 0) return; let have = String(p.persistentData.getString('lc_trophies')); let extra = 0
    have.split('|').forEach(ty => { if (!ty) return; let tr = LC_TROPHY[ty]; if (tr) lcFx(p, p, tr[0], 7, 0); else extra += 2 })
    lcCmd(p.server, `attribute ${p.uuid} minecraft:generic.max_health modifier remove latun:bestiary`); if (extra) lcCmd(p.server, `attribute ${p.uuid} minecraft:generic.max_health modifier add latun:bestiary ${Math.min(30, extra)} add_value`) } })
// Заряд: энергия в инвентаре. Радиация не страшна (Mekanism: снимаем дозу командой, если есть).
lcHeart('atom', { name: 'Заряд', tick: (p, s, t) => { if (t % 20 == 0) { s.z = Math.floor(lcEnergy(p, 0) / 10000); if (t % 200 == 0) lcCmd(p.server, `mekanism radiation removeAll ${p.username}`) } } })
// Своя рука: Shift+ПКМ — подлатать вещь в руке за слиток.
lcHeart('smith', { name: 'Ремесло',
  a2: (p, s) => { let it = p.mainHandItem; if (it.empty || !it.isDamaged()) return lcMsg(p, '§7Нечего чинить'); if (!lcCd(p, 'repair', 100)) return
    if (!lcTake(p, ['minecraft:iron_ingot', '~ingot'], 1)) return lcMsg(p, '§7Нужен любой слиток')
    it.setDamageValue(Math.max(0, it.damageValue - Math.ceil(it.maxDamage * 0.25))); lcSnd(p, 'minecraft:block.anvil.use', 0.7, 1.2) },
  hit: (c) => { c.e.setDamage(c.e.damage * 1.08) } })
// Жар кухни: копится у горячей плиты, котла, костра или горелки Create и от съеденных блюд; усиливает все умения повара.
const LC_HOT = /campfire|stove|cooking_pot|skillet|furnace|smoker|blaze_burner|oven|grill/
function lcNearKitchen(p) {
  let bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z)
  for (let dy = -1; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    try { let b = p.level.getBlock(bx + dx, by + dy, bz + dz); if (!LC_HOT.test(String(b.id))) continue
      let pr = b.properties, lit = pr ? pr.get('lit') : null, bl = pr ? pr.get('blaze') : null
      if (String(lit) != 'false' && String(bl) != 'none' && String(bl) != 'smouldering') return true } catch (e) { }
  }
  return false
}
function lcHeat(p, n) { let s = lcS(p); s.z = lcClamp(s.z + n, 0, 100) }
// {n: сытность, st: стак, ns: мод} для первой подходящей еды: сначала левая рука, потом самое простое из сумки
function lcNutr(st) { try { let f = st.getFoodProperties(null); return f ? Number(f.nutrition()) : 0 } catch (e) { return lcIsFood(st) ? 4 : 0 } }
function lcFindFood(p) {
  let off = p.offhandItem
  if (!off.empty && String(off.id) == 'kubejs:casino_chip') return { n: 8, st: off, id: 'kubejs:casino_chip', ns: 'chip' }
  let o = off.empty ? 0 : lcNutr(off); if (o > 0) return { n: o, st: off, id: String(off.id), ns: String(off.id).split(':')[0] }
  let inv = p.inventory, best = null
  for (let i = 0; i < inv.containerSize; i++) { let st = inv.getItem(i); if (st.empty) continue; let id = String(st.id)
    if (/golden_apple|golden_carrot|chorus|dragon|hydra|spider_eye|pufferfish|rotten/.test(id)) continue  // редкое и ядовитое сами не ставим: положи в левую руку
    let n = lcNutr(st); if (n > 0 && (!best || n < best.n)) best = { n: n, st: st, id: id, ns: id.split(':')[0] } }
  return best
}
lcHeart('cook', { name: 'Жар кухни',
  tick: (p, s, t) => { if (t % 20 == 0) { s.hot = lcNearKitchen(p); if (s.hot) lcHeat(p, 5); else if (t % 100 == 0) lcHeat(p, -1) } },
  hit: (c) => { if (lcHeld(c.p, ['knife', 'skillet', 'cleaver', 'rolling_pin'])) { c.e.setDamage(c.e.damage * 1.15); lcHeat(c.p, 1) } },
  // Походная кухня: котёл на костре — еда, лечение и жар всем поварам рядом.
  a2: (p, s) => { if ((s.cd.camp || 0) > LC.tick) return lcCd(p, 'camp', 900)
    let f = lcFindFood(p); if (!f) return lcMsg(p, '§7Нужна любая еда в сумке: будет что варить'); if (!lcCd(p, 'camp', 900)) return
    let dish = f.id; f.st.shrink(1); let L = p.lookAngle, d = Math.hypot(L.x(), L.z()) || 1, x = p.x + L.x() / d * 1.8, z = p.z + L.z() / d * 1.8, y = p.y
    lcZone(p, 'camp', x, y, z, 300, {})
    lcDisp(p, 'block', 'minecraft:campfire', x, y, z, { tr: [-0.5, 0, -0.5], sc: [1, 0.1, 1] }, { tr: [-0.5, 0, -0.5], sc: 1 }, 5, 300)
    lcDisp(p, 'block', 'farmersdelight:cooking_pot', x, y, z, { tr: [-0.5, 3, -0.5], sc: 1 }, { tr: [-0.5, 0.45, -0.5], sc: 1 }, 7, 300)
    lcDisp(p, 'item', dish == 'kubejs:casino_chip' ? 'farmersdelight:beef_stew' : dish, x, y + 1.5, z, { sc: 0.1 }, { sc: 0.6 }, 10, 300, 0, 0, 'billboard:"vertical"')
    lcSnd(p, 'minecraft:block.lantern.place', 1, 0.7); lcMsg(p, '§6Походная кухня: стой рядом, чтобы поесть и согреться') },
  eat: (p, s, it) => { let big = /stew|soup|pie|feast|meal|roast|platter|pasta|salad|ham|curry|burger|pizza/.test(String(it.id)); lcHeat(p, big ? 15 : 5)
    let d = lcDef(p); if (d && d.eat) lcCall(d.eat, [p, s, it, big])
    lcAllies(p, 6, true).forEach(a => { lcFx(p, a, 'minecraft:regeneration', big ? 8 : 4, big ? 1 : 0); if (big) lcFx(p, a, 'minecraft:saturation', 1, 0) })
    for (let i = 0; i < 5; i++) { let a = i / 5 * Math.PI * 2; lcDisp(p, 'item', String(it.id), p.x + Math.cos(a) * 1.2, p.y + 0.5, p.z + Math.sin(a) * 1.2, { sc: 0.3 }, { tr: [0, 1.5, 0], sc: 0.6, a: 3, ax: [0, 1, 0] }, 14, 18, 0, 0) } lcPart(p, 'minecraft:happy_villager', p.x, p.y + 1, p.z, 1.5, 0.5, 1.5, 0, 20) } })

// ═══════════════════════════════ ПОДКЛАССЫ ════════════════════════════════════════════════════
// ── 1. Латунщик ──
lcSub('steam_golem', { cls: 'brass', res: 'Котёл',
  hurt: (c) => { c.e.setDamage(c.e.damage * (lcHas(c.p, 1) ? 0.75 : 0.85)); c.s.r = lcClamp(c.s.r + c.e.damage * 5, 0, 100)
    if (c.s.r >= 100 && lcHas(c.p, 'k')) LC.subs.steam_golem.a1(c.p, c.s) },
  a1: (p, s) => { if (s.r < 40) return lcMsg(p, '§7Котёл ещё холодный'); if (s.z < 15) return lcMsg(p, '§7Нужно 15 завода'); s.z -= 15
    let dmg = s.r / 6 * (lcHas(p, 2) ? 1.5 : 1)
    lcEnemies(p, p.x, p.y, p.z, 5).forEach(e => { lcHurt(p, e, dmg); lcAway(p, e, 1.4, 0.5) })
    lcBurst(p, 'minecraft:white_stained_glass', p.x, p.y + 1, p.z, 9, 6); lcPart(p, 'minecraft:cloud', p.x, p.y + 1, p.z, 2, 0.6, 2, 0.15, 120); lcSnd(p, 'create:steam', 1.5, 0.7); lcSnd(p, 'minecraft:block.fire.extinguish', 1, 0.6); s.r = 0 },
  oath: (p, s) => { if (p.isSprinting()) { p.setSprinting(false); lcFx(p, p, 'minecraft:slowness', 1, 0) } } })
lcSub('piston_fist', { cls: 'brass', res: 'Импульс',
  hud: (p, s) => { let ph = LC.tick % 20; return (ph >= 16 || ph <= 3) ? '§e§l◆ ТАКТ ◆' : '§8◇ такт ◇' },
  hit: (c) => { if (LC.inner) return; let ph = LC.tick % 20, inBeat = ph >= 16 || ph <= 3
    if (!lcEmptyHand(c.p) && !lcHeld(c.p, ['knuckle', 'gauntlet', 'fist'])) { c.e.setDamage(c.e.damage * 0.4); return }
    if (inBeat) { c.e.setDamage(c.e.damage * (lcHas(c.p, 'k') ? 4 : 3) + 2); lcAway(c.p, c.t, 1.2, 0.35); lcBeam(c.p, 'minecraft:piston_head', lcEye(c.p), lcMid(c.t), 0.5, 4); lcSnd(c.p, 'minecraft:block.piston.extend', 1, 0.8); c.s.r = lcClamp(c.s.r + 20, 0, 100)
      if (lcHas(c.p, 2) && c.s.r >= 100) { c.s.r = 0; lcEnemies(c.p, c.t.x, c.t.y, c.t.z, 3).forEach(e => { lcHurt(c.p, e, 6); lcAway(c.t, e, 1, 0.4) }); lcDisc(c.p, 'minecraft:smooth_stone', c.t.x, c.t.y, c.t.z, 3, 5); lcPart(c.p, 'minecraft:explosion', c.t.x, c.t.y + 1, c.t.z, 0, 0, 0, 0, 1) } }
    else { c.s.z = Math.max(0, c.s.z - 5); c.s.r = Math.max(0, c.s.r - 10) } },
  a1: (p, s) => { if (s.z < 15) return lcMsg(p, '§7Нужно 15 завода'); s.z -= 15; let L = p.lookAngle; lcPush(p, L.x() * 2.2, 0.25, L.z() * 2.2); lcSnd(p, 'minecraft:block.piston.extend', 1, 1.3)
    if (lcHas(p, 1)) lcFx(p, p, 'minecraft:resistance', 2, 1) } })
lcSub('clockmaker', { cls: 'brass', res: 'Стрелки',
  a1: (p, s) => { if (s.z < 30) return lcMsg(p, '§7Нужно 30 завода'); if (!lcCd(p, 'dial', 300)) return; s.z -= 30
    let dr = lcHas(p, 1) ? 8 : 6, dl = lcHas(p, 'k') ? 240 : 160; lcZone(p, 'dial', p.x, p.y, p.z, dl, { r: dr }); lcDisp(p, 'item', 'minecraft:clock', p.x, p.y + 0.15, p.z, { sc: 0.2, a: 1.5708, ax: [1, 0, 0] }, { sc: dr * 2, a: 1.5708, ax: [1, 0, 0] }, 10, dl, 0, 0); lcSnd(p, 'minecraft:block.bell.use', 1, 1.6) },
  a2: (p, s) => { if (s.z < 25) return lcMsg(p, '§7Нужно 25 завода'); let t = lcLook(p, 16, 0.97); if (!t || !t.isPlayer()) t = p
    let hs = LC.st[String(t.uuid)]; let h = hs && hs.hist[hs.hist.length - 10 >= 0 ? hs.hist.length - 10 : 0]; if (!h) return
    if (!lcCd(p, 'hands', lcHas(p, 2) ? 300 : 600)) return; s.z -= 25; t.setHealth(Math.max(lcHp(t), h.hp)); lcSnd(p, 'minecraft:block.beacon.activate', 1, 1.8)
    lcPart(p, 'minecraft:enchant', t.x, t.y + 1, t.z, 0.4, 0.8, 0.4, 0.5, 60); lcMsg(p, '§eСтрелки переведены') },
  oath: (p, s) => { if (lcArmor(p) > 12) lcFx(p, p, 'minecraft:weakness', 2, 1) } })

// ── 2. Эфирный инженер ──
function lcConductor(e) { try { if (e.isInWaterOrRain()) return true } catch (x) { } return lcArmor(e) >= 6 }
lcSub('thunder_tech', { cls: 'aether', res: 'Цепь',
  hit: (c) => { if (LC.inner) return; let src = String(c.e.source.type().msgId()); if (src.indexOf('lightning') < 0 && !lcHeld(c.p, ['staff', 'wand'])) return
    let jumps = lcHas(c.p, 'k') ? 7 : 4, hit = [String(c.t.uuid)], from = c.t, dmg = c.e.damage * 0.5
    let rods = LC.zones.filter(z => z.type == 'rod' && z.owner == String(c.p.uuid))
    for (let i = 0; i < jumps; i++) {
      let nxt = null
      lcEnemies(c.p, from.x, from.y, from.z, lcHas(c.p, 1) ? 9 : 6).forEach(e => { if (!nxt && hit.indexOf(String(e.uuid)) < 0 && (lcConductor(e) || rods.some(r => Math.hypot(r.x - e.x, r.z - e.z) < 8))) nxt = e })
      if (!nxt) break; lcLine(c.p, 'minecraft:electric_spark', lcMid(from), lcMid(nxt), 10); lcHurt(c.p, nxt, dmg, 'minecraft:lightning_bolt', true); lcBeam(c.p, 'minecraft:yellow_stained_glass', lcMid(from), lcMid(nxt), 0.07, 5); hit.push(String(nxt.uuid)); from = nxt
    }
    rods.forEach(r => { if (Math.hypot(r.x - c.t.x, r.z - c.t.z) < 10) lcLine(c.p, 'minecraft:electric_spark', { x: r.x, y: r.y + 1, z: r.z }, lcMid(c.t), 10) }) },
  a1: (p, s) => { let pos = lcLookPos(p, 24); if (!pos.hit) return lcMsg(p, '§7Некуда воткнуть'); if (!lcCd(p, 'rod', 40)) return
    let mine = LC.zones.filter(z => z.type == 'rod' && z.owner == String(p.uuid)); if (mine.length >= (lcHas(p, 2) ? 5 : 3)) mine[0].until = 0
    lcZone(p, 'rod', pos.x, pos.y, pos.z, 1200, {}); lcDisp(p, 'block', 'minecraft:lightning_rod', pos.x, pos.y, pos.z, { tr: [-0.5, 3, -0.5], sc: 1 }, { tr: [-0.5, -0.2, -0.5], sc: 1 }, 4, 1200); lcSnd(p, 'minecraft:block.copper.place', 1, 0.8) },
  school: ['lightning'] })
lcSub('turreteer', { cls: 'aether', res: 'Турели',
  hit: (c) => { if (!LC.inner) c.e.setDamage(c.e.damage * 0.5) },
  a1: (p, s) => { let pos = lcLookPos(p, 12); if (!lcCd(p, 'turret', 80)) return
    let mine = LC.zones.filter(z => z.type == 'turret' && z.owner == String(p.uuid)); let cap = lcHas(p, 'k') ? 4 : lcHas(p, 1) ? 3 : 2; if (mine.length >= cap) mine[0].until = 0
    let zn = lcZone(p, 'turret', pos.x, pos.y + 0.2, pos.z, 1200, {}); lcSnd(p, 'create:mechanical_press_activation', 1, 1)
    lcCmd(p.server, `execute in ${p.level.dimension} run summon minecraft:block_display ${(pos.x - 0.4).toFixed(2)} ${(pos.y).toFixed(2)} ${(pos.z - 0.4).toFixed(2)} {Tags:["lc_turret_vis","lct${zn.born}"],block_state:{Name:"minecraft:dispenser",Properties:{facing:"up"}},transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0f,0f],scale:[0.8f,0.8f,0.8f]}}`) } })
lcSub('aether_knight', { cls: 'aether', res: 'Клинок',
  hurt: (c) => { let m = lcMana(c.p), absorb = Math.min(c.e.damage * (lcHas(c.p, 1) ? 0.6 : 0.45), m / 4); if (absorb > 0) { lcSetMana(c.p, m - absorb * 4); c.e.setDamage(c.e.damage - absorb) } },
  hit: (c) => { if (LC.inner) return; if (c.s.r >= 100) { c.s.r = 0; let dmg = 8 + (lcHas(c.p, 'k') ? 8 : 0)
      lcEnemies(c.p, c.t.x, c.t.y, c.t.z, 3).forEach(e => lcHurt(c.p, e, dmg, 'minecraft:magic')); lcDisp(c.p, 'item', String(c.p.mainHandItem.id) == 'minecraft:air' ? 'minecraft:diamond_sword' : String(c.p.mainHandItem.id), c.t.x, c.t.y + 5, c.t.z, { sc: 3, a: 0.8, ax: [0, 0, 1] }, { tr: [0, -4, 0], sc: 3, a: 0.8, ax: [0, 0, 1] }, 4, 12, c.p.yaw, 0); lcPart(c.p, 'minecraft:enchanted_hit', c.t.x, c.t.y + 1, c.t.z, 1, 1, 1, 0.3, 60); lcSnd(c.p, 'minecraft:entity.evoker.cast_spell', 1, 1.2) }
    else c.s.r = lcClamp(c.s.r + (lcHas(c.p, 2) ? 34 : 25), 0, 100) },
  mana: (p, s, e) => { if (lcInCombat(p) && e.newMana > e.oldMana) e.setNewMana(e.oldMana) } })

// ── 3. Капитан неба ──
lcSub('boarder', { cls: 'captain', res: 'Крюк',
  a1: (p, s) => { if (!lcCd(p, 'hook', lcHas(p, 1) ? 40 : 70)) return; let t = lcLook(p, 28, 0.97), to = t ? lcMid(t) : lcLookPos(p, 28)
    if (!t && !to.hit) return lcMsg(p, '§7Некуда зацепиться'); lcFly(p, 'minecraft:tripwire_hook', lcEye(p), to, 3, 0.9, 0); lcBeam(p, 'minecraft:chain', lcEye(p), to, 0.08, 8)
    if (t && p.isCrouching() && lcHas(p, 2)) { let dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || 1; lcPush(t, dx / d * 1.8, 0.4, dz / d * 1.8) }
    else { let dx = to.x - p.x, dy = to.y - p.y, dz = to.z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; lcPush(p, dx / d * Math.min(3, d / 4 + 0.8), dy / d * 1.2 + 0.4, dz / d * Math.min(3, d / 4 + 0.8)) }
    s.hookUntil = LC.tick + 60; lcSnd(p, 'minecraft:entity.fishing_bobber.throw', 1, 0.6) },
  hit: (c) => { if (c.s.hookUntil > LC.tick) { c.s.hookUntil = 0; c.e.setDamage(c.e.damage * (lcHas(c.p, 'k') ? 2.4 : 1.8)); lcPart(c.p, 'minecraft:crit', c.t.x, c.t.y + 1, c.t.z, 0.5, 0.5, 0.5, 0.4, 30) } },
  oath: (p, s) => { if (lcArmor(p) > 10) lcFx(p, p, 'minecraft:slowness', 2, 1) } })
const LC_WEATHER = ['§eГроза', '§fШквал', '§7Штиль']
lcSub('storm_pilot', { cls: 'captain', res: 'Погода',
  hud: (p, s) => 'Погода: ' + LC_WEATHER[s.mode % 3],
  a1: (p, s) => { s.mode = (s.mode + 1) % 3; lcMsg(p, 'Погода: ' + LC_WEATHER[s.mode]); lcSnd(p, 'minecraft:weather.rain', 1, 1.4) },
  a2: (p, s) => { let m = s.mode % 3, big = lcHas(p, 'k') ? 1.5 : 1
    if (m == 0) { if (!lcCd(p, 'w0', 60)) return; let t = lcLook(p, 32, 0.96); if (!t) return lcMsg(p, '§7Нет цели'); lcCmd(p.server, `execute in ${p.level.dimension} run summon minecraft:lightning_bolt ${t.x.toFixed(1)} ${t.y.toFixed(1)} ${t.z.toFixed(1)}`); lcHurt(p, t, 6 * big, 'minecraft:lightning_bolt') }
    if (m == 1) { if (!lcCd(p, 'w1', 100)) return; lcEnemies(p, p.x, p.y, p.z, lcHas(p, 1) ? 9 : 6).forEach(e => { lcAway(p, e, 1.6 * big, 1.1); lcHurt(p, e, 3 * big) }); lcRing3D(p, 'minecraft:white_stained_glass', p.x, p.y, p.z, 3, 10, 4, 12); lcPart(p, 'minecraft:cloud', p.x, p.y + 1, p.z, 3, 1.5, 3, 0.4, 150); lcSnd(p, 'minecraft:entity.breeze.wind_burst', 1.5, 0.8) }
    if (m == 2) { if (!lcCd(p, 'w2', 160)) return; let en = lcEnemies(p, p.x, p.y, p.z, 8); en.forEach(e => { lcFx(p, e, 'minecraft:slowness', 5, 2); lcFx(p, e, 'minecraft:weakness', 5, 1) })
      for (let i = 1; i <= 4; i++) p.server.scheduleInTicks(20 * i, () => en.forEach(e => lcHurt(p, e, 2 * big, 'minecraft:magic'))); lcSnd(p, 'minecraft:ambient.underwater.enter', 1, 0.6) } },
  school: ['lightning', 'wind', 'air'] })
const LC_WHISTLE = ['§aНа абордаж', '§9Держать строй', '§fВсе за борт']
lcSub('boatswain', { cls: 'captain', res: 'Команда',
  hud: (p, s) => 'Команда: ' + LC_WHISTLE[s.mode % 3],
  a1: (p, s) => { if (!lcCd(p, 'whistle', 40)) return; s.mode = (s.mode + 1) % 3; let m = s.mode, k = (s.deck ? 1 : 0.5) * (lcHas(p, 1) ? 1.5 : 1), sec = Math.round(15 * k)
    lcAllies(p, 16, true).forEach(a => { if (m == 0) { lcFx(p, a, 'minecraft:speed', sec, 1); lcFx(p, a, 'minecraft:strength', sec, 0) } if (m == 1) lcFx(p, a, 'minecraft:resistance', sec, lcHas(p, 'k') ? 1 : 0); if (m == 2) lcFx(p, a, 'minecraft:slow_falling', sec * 2, 0) })
    lcSnd(p, 'minecraft:entity.villager.celebrate', 1, 1.8); lcMsg(p, '§eСвисток: ' + LC_WHISTLE[m]) },
  a2: (p, s) => { if (!lcCd(p, 'mend', lcHas(p, 2) ? 200 : 400)) return; lcAllies(p, 10, true).forEach(a => { a.heal(s.deck ? 8 : 4); lcPart(p, 'minecraft:heart', a.x, a.y + 2, a.z, 0.3, 0.2, 0.3, 0, 4) }) } })

// ── 4. Канонир ──
function lcBomb(p, pos, fuse, power, kind) {
  let zn = lcZone(p, 'bomb', pos.x, pos.y, pos.z, fuse, { power: power, kind: kind })
  lcPart(p, 'minecraft:smoke', pos.x, pos.y + 0.5, pos.z, 0.2, 0.2, 0.2, 0, 10); return zn
}
function lcBoom(p, zn) {
  let pw = zn.d.power, r = 3 + pw / 4
  lcBurst(p, 'minecraft:orange_stained_glass', zn.x, zn.y + 0.5, zn.z, r * 1.6, 5); lcPart(p, 'minecraft:explosion_emitter', zn.x, zn.y + 0.5, zn.z, 0, 0, 0, 0, 1); lcAt(p, `playsound minecraft:entity.generic.explode player @a[distance=..48] ${zn.x.toFixed(1)} ${zn.y.toFixed(1)} ${zn.z.toFixed(1)} 2 1`)
  lcEnemies(p, zn.x, zn.y, zn.z, r).forEach(e => { lcHurt(p, e, pw, 'minecraft:explosion'); lcAway(zn, e, 1.2, 0.6) })
  LC.zones.forEach(o => { if (o.type == 'bomb' && o != zn && o.owner == zn.owner && o.until > LC.tick && Math.hypot(o.x - zn.x, o.z - zn.z) < r + 2) { o.until = LC.tick + 4; o.d.power *= 1.25 } })
}
lcSub('demolisher', { cls: 'gunner', res: 'Фитиль',
  a1: (p, s) => { let live = LC.zones.filter(z => z.type == 'bomb' && z.owner == String(p.uuid) && z.until > LC.tick)
    if (live.length && p.isCrouching()) { live.forEach(z => { let age = LC.tick - z.born, perfect = age >= 22; if (perfect) z.d.power *= 1.6; z.until = LC.tick }); lcMsg(p, '§6Подрыв!'); return }
    if (!lcCd(p, 'bomb', lcHas(p, 1) ? 15 : 25)) return
    if (!lcTake(p, ['minecraft:gunpowder', '~tnt', '~gunpowder'], 1)) return lcMsg(p, '§7Нужен порох')
    let pos = lcLookPos(p, 24); lcArc(p, 'block', 'minecraft:tnt', lcEye(p), pos, 10, 0.5); lcBomb(p, pos, 30, lcHas(p, 'k') ? 14 : 10, 0); lcSnd(p, 'minecraft:entity.tnt.primed', 1, 1.2) },
  hud: (p, s) => { let b = LC.zones.find(z => z.type == 'bomb' && z.owner == String(p.uuid) && z.until > LC.tick); if (!b) return 'Фитиль: —'
    let age = LC.tick - b.born; return age >= 22 ? '§a§lФИТИЛЬ: СЕЙЧАС (Shift+ПКМ)' : '§eФитиль: ' + '▮'.repeat(Math.floor(age / 3)) },
  hurt: (c) => { if (String(c.e.source.type().msgId()).indexOf('explosion') >= 0) c.e.setDamage(c.e.damage * 0.1) } })
lcSub('sniper', { cls: 'gunner', res: 'Дыхание',
  a1: (p, s) => { if (!lcCd(p, 'breath', lcHas(p, 1) ? 300 : 500)) return; s.breath = LC.tick + (lcHas(p, 'k') ? 120 : 80)
    lcEnemies(p, p.x, p.y, p.z, 48).forEach(e => { lcFx(p, e, 'minecraft:slowness', 4, 3); lcFx(p, e, 'minecraft:glowing', 4, 0) }); lcFx(p, p, 'minecraft:night_vision', 4, 0); lcSnd(p, 'minecraft:entity.player.breath', 1, 0.5) },
  hit: (c) => { let d = lcDist(c.p, c.t), ranged = String(c.e.source.type().msgId()).indexOf('arrow') >= 0 || d > 6
    if (d < 6) c.e.setDamage(c.e.damage * 0.5)
    else if (c.s.breath > LC.tick && ranged) { c.e.setDamage(c.e.damage * 2.5); lcBeam(c.p, 'minecraft:white_stained_glass', lcEye(c.p), lcMid(c.t), 0.05, 6); if (lcHas(c.p, 2)) lcEnemies(c.p, c.t.x, c.t.y, c.t.z, 2.5).forEach(e => { if (e != c.t) lcHurt(c.p, e, c.e.damage * 0.5) }) }
    else if (ranged) c.e.setDamage(c.e.damage * (1 + Math.min(0.6, d / 80))) } })
lcSub('bastion', { cls: 'gunner', res: 'Окоп',
  tick: (p, s, t) => { let still = p.isCrouching() && Math.abs(p.motionX) + Math.abs(p.motionZ) < 0.02
    s.dug = still ? (s.dug || 0) + 1 : 0; s.r = Math.min(100, s.dug * 10)
    if (s.dug >= 4 && t % 10 == 0) { lcFx(p, p, 'minecraft:resistance', 1, lcHas(p, 'k') ? 3 : 2); lcFx(p, p, 'minecraft:slowness', 1, 5)
      if (t % 20 == 0) { if (!s.bags) { s.bags = true; lcRing3D(p, 'minecraft:mud_bricks', p.x, p.y, p.z, 1.3, 8, 0.8, 60); p.server.scheduleInTicks(60, () => s.bags = false) }
      let e = lcEnemies(p, p.x, p.y, p.z, lcHas(p, 1) ? 20 : 14)[0]; if (e) { lcFly(p, 'minecraft:fire_charge', lcEye(p), lcMid(e), 5, 0.6, 4); lcHurt(p, e, lcHas(p, 2) ? 7 : 5, 'minecraft:explosion'); lcSnd(p, 'minecraft:entity.firework_rocket.blast', 0.8, 0.6) } } } },
  hurt: (c) => { if (!(c.s.dug >= 4)) c.e.setDamage(c.e.damage * 1.15) } })

// ── 5. Зашиватель ──
lcSub('void_blade', { cls: 'seamer', res: 'Стежки',
  hit: (c) => { if (LC.inner) return; let n = (c.t.persistentData.getInt('lc_st') || 0) + 1; c.t.persistentData.putInt('lc_st', n); c.t.persistentData.putString('lc_st_o', String(c.p.uuid))
    if (!c.s.list.includes(String(c.t.uuid))) c.s.list.push(String(c.t.uuid)); lcPart(c.p, 'minecraft:reverse_portal', c.t.x, c.t.y + 1, c.t.z, 0.2, 0.4, 0.2, 0.02, 6) },
  a1: (p, s) => { let ts = lcLiving(p.level, p.x, p.y, p.z, 32).filter(e => s.list.includes(String(e.uuid))); if (!ts.length) return lcMsg(p, '§7Никто не прошит')
    if (!lcCd(p, 'pull', lcHas(p, 1) ? 60 : 100)) return
    ts.sort((a, b) => b.persistentData.getInt('lc_st') - a.persistentData.getInt('lc_st')); let top = ts[0], L = top.lookAngle
    let vx = top.x - L.x() * 1.5, vz = top.z - L.z() * 1.5, vy = lcSafeY(p, vx, top.y, vz); if (vy == null) { vx = top.x; vz = top.z; vy = top.y } lcTp(p, vx, vy, vz); lcSnd(p, 'minecraft:entity.enderman.teleport', 1, 0.7)
    ts.forEach(e => { let n = e.persistentData.getInt('lc_st'); lcFly(p, 'minecraft:amethyst_shard', lcMid(e), lcMid(p), 4, 0.7, 6); lcBeam(p, 'minecraft:purple_stained_glass', lcMid(p), lcMid(e), 0.06, 6); lcHurt(p, e, n * (lcHas(p, 'k') ? 4.5 : 3), 'minecraft:magic'); e.persistentData.putInt('lc_st', 0) }); s.list = []
    p.persistentData.putInt('rift_dose', p.persistentData.getInt('rift_dose') + (lcHas(p, 2) ? 0 : 1)) } })
lcSub('seal_warden', { cls: 'seamer', res: 'Печати',
  a1: (p, s) => { let t = lcLook(p, 24, 0.96); if (!t) return lcMsg(p, '§7Нет цели'); if (!lcCd(p, 'seal', lcHas(p, 1) ? 160 : 240)) return
    let sec = lcHas(p, 'k') ? 5 : 3; lcFx(p, t, 'minecraft:slowness', sec, 255); lcFx(p, t, 'minecraft:weakness', sec, 4); lcFx(p, t, 'minecraft:levitation', 1, 0); lcDisp(p, 'block', 'minecraft:purple_stained_glass', t.x, t.y, t.z, { tr: [-0.2, 0, -0.2], sc: 0.4 }, { tr: [-(t.bbWidth + 0.8) / 2, -0.2, -(t.bbWidth + 0.8) / 2], sc: [t.bbWidth + 0.8, t.bbHeight + 0.6, t.bbWidth + 0.8] }, 4, sec * 20)
    for (let i = 0; i < sec * 2; i++) p.server.scheduleInTicks(10 * i, () => { try { lcRing(p, 'minecraft:end_rod', t.x, t.y + t.bbHeight / 2, t.z, 1.2, 14) } catch (x) { } }); lcSnd(p, 'minecraft:block.respawn_anchor.charge', 1, 1.4) },
  a2: (p, s) => { if (!lcCd(p, 'dome', lcHas(p, 2) ? 300 : 500)) return; lcZone(p, 'dome', p.x, p.y, p.z, 200, { r: 4.5 }); lcRing3D(p, 'minecraft:light_blue_stained_glass', p.x, p.y, p.z, 4.5, 16, 3.5, 200); lcSnd(p, 'minecraft:block.beacon.power_select', 1, 1.2) },
  hit: (c) => { let inDome = LC.zones.some(z => z.type == 'dome' && z.owner == String(c.p.uuid) && z.until > LC.tick && Math.hypot(z.x - c.p.x, z.z - c.p.z) < z.d.r); if (inDome) c.e.setDamage(0) } })
lcSub('distorted', { cls: 'seamer', res: 'Двойник',
  hit: (c) => { if (LC.inner) return; let src = String(c.e.source.type().msgId()); if (src.indexOf('magic') < 0 && src.indexOf('irons') < 0 && src.indexOf('spell') < 0 && src.indexOf('indirect') < 0) return
    let dose = c.p.persistentData.getInt('rift_dose'); c.e.setDamage(c.e.damage * (1 + Math.min(0.6, dose * 0.02)))
    let echo = c.e.damage * (lcHas(c.p, 'k') ? 0.8 : 0.6), t = c.t, p = c.p
    p.server.scheduleInTicks(20, () => { try { let L0 = p.lookAngle; lcDisp(p, 'block', 'minecraft:purple_stained_glass', p.x - L0.z() * 1.5, p.y, p.z + L0.x() * 1.5, { tr: [-0.3, 0, -0.15], sc: [0.6, 0.2, 0.3] }, { tr: [-0.3, 0, -0.15], sc: [0.6, 1.8, 0.3] }, 3, 14, p.yaw, 0); lcFly(p, 'minecraft:echo_shard', { x: p.x - L0.z() * 1.5, y: p.y + 1.4, z: p.z + L0.x() * 1.5 }, lcMid(t), 5, 0.6, 4); let L = p.lookAngle; lcPart(p, 'minecraft:reverse_portal', p.x - L.z() * 1.5, p.y + 1, p.z + L.x() * 1.5, 0.3, 0.8, 0.3, 0.02, 30); lcLine(p, 'minecraft:witch', { x: p.x - L.z() * 1.5, y: p.y + 1.5, z: p.z + L.x() * 1.5 }, lcMid(t), 10); lcHurt(p, t, echo, 'minecraft:magic', true) } catch (x) { } }) },
  cast: (p, s, e) => { let d = p.persistentData.getInt('rift_dose'); if (d > 0) p.persistentData.putInt('rift_dose', d - 1); if (lcHas(p, 1)) lcSetMana(p, lcMana(p) + e.manaCost * 0.2) } })

// ── 6. Жнец ──
lcSub('scyther', { cls: 'reaper', res: 'Серп',
  hit: (c) => { if (LC.inner) return; if (!lcHeld(c.p, ['scythe', 'sickle'])) { c.e.setDamage(c.e.damage * 0.5); return }
    c.s.r = lcClamp(c.s.r + (lcHas(c.p, 1) ? 25 : 18), 0, 100)
    if (c.s.r >= 100) { c.s.r = 0; let dmg = c.e.damage, cut = lcHas(c.p, 'k') ? 0.35 : 0.25
      lcEnemies(c.p, c.p.x, c.p.y, c.p.z, 4.5).forEach(e => { if (lcHp(e) < lcMaxHp(e) * cut && lcMaxHp(e) < 400) lcHurt(c.p, e, lcHp(e) + 50); else lcHurt(c.p, e, dmg) })
      for (let q = 0; q < 3; q++) lcDisp(c.p, 'item', String(c.p.mainHandItem.id), c.p.x, c.p.y + 1, c.p.z, { tr: [3, 0, 0], sc: 2, a: q * 2.09, ax: [0, 1, 0] }, { tr: [3, 0, 0], sc: 2, a: q * 2.09 + 2.0, ax: [0, 1, 0] }, 5, 8, 0, 0); lcRing(c.p, 'minecraft:sweep_attack', c.p.x, c.p.y + 1, c.p.z, 3, 16); lcSnd(c.p, 'minecraft:entity.player.attack.sweep', 1.5, 0.5) } } })
lcSub('dark_shepherd', { cls: 'reaper', res: 'Стадо',
  tick: (p, s, t) => { if (t % 10 == 0 && s.z > 0) for (let i = 0; i < Math.min(8, s.z); i++) { let a = (t / 10 + i) * 0.8; lcPart(p, 'minecraft:soul', p.x + Math.cos(a) * 1.5, p.y + 1 + Math.sin(t / 7 + i) * 0.3, p.z + Math.sin(a) * 1.5, 0, 0, 0, 0, 1) } },
  a1: (p, s) => { if (s.z < 1) return lcMsg(p, '§7Стадо пусто'); let t = lcLook(p, 20, 0.95); if (!t || t == p || !t.isPlayer()) t = lcAllies(p, 16, false)[0]; if (!t) return lcMsg(p, '§7Некому отдать душу')
    if (!lcCd(p, 'herd', lcHas(p, 1) ? 20 : 40)) return; s.z -= 1; lcFly(p, 'minecraft:soul_lantern', lcMid(p), lcMid(t), 8, 0.6, 0)
    lcFx(p, t, 'minecraft:absorption', 15, lcHas(p, 'k') ? 2 : 1); lcFx(p, t, 'minecraft:regeneration', 5, lcHas(p, 2) ? 1 : 0); lcSnd(p, 'minecraft:particle.soul_escape', 1.5, 1) } })
const LC_SOULKIND = ['злых', 'диких', 'тёмных', 'водных']
function lcSoulKind(v) { let ty = String(v.type); try { if (v.isUndead && v.isUndead()) return 0 } catch (e) { }
  if (/zombie|skeleton|wither|phantom|drown|husk|stray|lich|ghost|wraith/.test(ty)) return 0
  if (/squid|fish|guardian|turtle|dolphin|axolotl|frog|leviathan|kraken/.test(ty)) return 3
  try { if (!v.isMonster()) return 1 } catch (e) { } return 2 }
lcSub('void_witch', { cls: 'reaper', res: 'Варево',
  hud: (p, s) => { let k = s.kinds || [0, 0, 0, 0]; return `§5Души: §cзлые ${k[0]} §aдикие ${k[1]} §8тёмные ${k[2]} §bводные ${k[3]}` },
  kill: (p, s, v) => { s.kinds = s.kinds || [0, 0, 0, 0]; let k = lcSoulKind(v); s.kinds[k] = Math.min(20, s.kinds[k] + 1) },
  a1: (p, s) => { let k = s.kinds || [0, 0, 0, 0], tot = k[0] + k[1] + k[2] + k[3]; if (tot < 3) return lcMsg(p, '§7Нужно 3 души в котле')
    if (!lcCd(p, 'brew', lcHas(p, 1) ? 60 : 100)) return
    let order = [0, 1, 2, 3].sort((a, b) => k[b] - k[a]), main = order[0], second = k[order[1]] > 0 ? order[1] : -1, pow = lcHas(p, 'k') ? 1.5 : 1
    let used = 0; for (let i of order) { let take = Math.min(k[i], 3 - used); k[i] -= take; used += take; if (used >= 3) break }
    let t = lcLook(p, 24, 0.94), cx = t ? t.x : p.x, cy = t ? t.y : p.y, cz = t ? t.z : p.z
    let en = lcEnemies(p, cx, cy, cz, second >= 0 ? 5 : 3.5)
    en.forEach(e => {
      if (main == 0) { lcFx(p, e, 'minecraft:wither', 6, 1); lcHurt(p, e, 4 * pow, 'minecraft:magic') }
      if (main == 1) { lcPush(e, (cx - e.x) * 0.4, 0.2, (cz - e.z) * 0.4); lcHurt(p, e, 3 * pow, 'minecraft:magic') }
      if (main == 2) { lcFx(p, e, 'minecraft:blindness', 4, 0); lcHurt(p, e, 7 * pow, 'minecraft:magic') }
      if (main == 3) { lcFx(p, e, 'minecraft:slowness', 6, 2); lcHurt(p, e, 5 * pow, 'minecraft:drown') }
      if (second == 0 && lcHas(p, 2)) lcFx(p, e, 'minecraft:wither', 4, 0)
      if (second == 3 && lcHas(p, 2)) lcFx(p, e, 'minecraft:slowness', 4, 1)
    })
    lcDisp(p, 'block', 'minecraft:cauldron', cx, cy, cz, { tr: [-0.5, 3, -0.5], sc: 1 }, { tr: [-0.5, 0, -0.5], sc: 1 }, 5, 30); lcBurst(p, ['minecraft:green_stained_glass', 'minecraft:lime_stained_glass', 'minecraft:black_stained_glass', 'minecraft:blue_stained_glass'][main], cx, cy + 1, cz, 6, 8); lcPart(p, ['minecraft:soul_fire_flame', 'minecraft:spore_blossom_air', 'minecraft:squid_ink', 'minecraft:bubble_pop'][main], cx, cy + 1, cz, 2, 1, 2, 0.05, 80); lcSnd(p, 'minecraft:entity.witch.celebrate', 1, 0.7)
    lcMsg(p, `§5Варево из ${LC_SOULKIND[main]} душ`) },
  pre: (p, s, e) => { let k = s.kinds || [0, 0, 0, 0]; if (k[0] + k[1] + k[2] + k[3] < 1) { lcMsg(p, '§5Без душ ведьма не колдует'); return true } } })

// ── 7. Заклинатель духов ──
lcSub('possessed', { cls: 'spirit', res: 'Голод духа',
  a1: (p, s) => { if (s.form > LC.tick) return; if (!lcCd(p, 'possess', 600)) return; let sec = lcHas(p, 'k') ? 30 : 20; s.form = LC.tick + sec * 20; s.r = 0
    lcFx(p, p, 'minecraft:strength', sec, lcHas(p, 1) ? 2 : 1); lcFx(p, p, 'minecraft:speed', sec, 1); lcFx(p, p, 'minecraft:resistance', sec, 0)
    lcPart(p, 'minecraft:soul_fire_flame', p.x, p.y + 1, p.z, 0.5, 1, 0.5, 0.05, 80); lcSnd(p, 'minecraft:entity.wither.spawn', 0.6, 1.6) },
  tick: (p, s, t) => { if (!(s.form > LC.tick)) { s.r = 0; return } if (t % 20 == 0) { s.r = lcClamp(s.r + (lcHas(p, 2) ? 4 : 6), 0, 100); lcPart(p, 'minecraft:soul_fire_flame', p.x, p.y + 1.2, p.z, 0.3, 0.6, 0.3, 0.01, 6)
      if (s.r >= 100) { LC.inner = true; lcCmd(p.server, `damage ${p.uuid} 2 minecraft:magic`); LC.inner = false; lcMsg(p, '§4Дух голоден и грызёт тебя') } } },
  kill: (p, s, v) => { if (s.form > LC.tick) s.r = Math.max(0, s.r - 35) },
  use: (p, s, item) => { if (s.form > LC.tick) { let id = String(item.id); if (id.indexOf('potion') >= 0 || lcIsFood(item)) { lcMsg(p, '§4Дух не даёт есть и пить'); return true } } } })
lcSub('legion', { cls: 'spirit', res: 'Легион',
  a1: (p, s) => { let n = lcMinions(p).length, cap = lcHas(p, 'k') ? 5 : lcHas(p, 1) ? 4 : 3; if (n >= cap) return lcMsg(p, '§7Легион полон'); if (!lcCd(p, 'summon', 100)) return
    let pos = lcLookPos(p, 6); lcSummon(p, 'minecraft:vex', pos.x, pos.y + 1, pos.z, 2400, 'LifeTicks:2400'); lcSnd(p, 'minecraft:entity.evoker.prepare_summon', 1, 1.3) },
  tick: (p, s, t) => { if (t % 40 != 0) return; let ms = lcMinions(p); if (!ms.length) return
    let top = 0; ms.forEach(m => top = Math.max(top, m.persistentData.getInt('lc_rank') || 0))
    ms.forEach(m => { let rk = m.persistentData.getInt('lc_rank') || 0; lcFx(p, m, 'minecraft:strength', 3, Math.min(3, Math.floor(top / 2) + (lcHas(p, 2) ? 1 : 0))); if (rk > 0) lcFx(p, m, 'minecraft:resistance', 3, Math.min(2, rk - 1)) }) } })
lcSub('exorcist', { cls: 'spirit', res: 'Имена',
  hud: (p, s) => `§fИзвестных имён: ${String(p.persistentData.getString('lc_names')).split('|').filter(x => x).length}`,
  kill: (p, s, v) => { let ty = String(v.type), pd = p.persistentData, key = 'lc_nm_' + ty; let n = pd.getInt(key) + 1; pd.putInt(key, n)
    let need = lcHas(p, 1) ? 3 : 5, names = String(pd.getString('lc_names')); if (n >= need && names.indexOf('|' + ty + '|') < 0) { pd.putString('lc_names', (names || '|') + ty + '|'); p.tell(Text.of('§fТы узнал истинное имя: §e' + ty)) } },
  hit: (c) => { if (String(c.p.persistentData.getString('lc_names')).indexOf('|' + String(c.t.type) + '|') >= 0) { c.e.setDamage(c.e.damage * (lcHas(c.p, 'k') ? 2.5 : 2)); lcPart(c.p, 'minecraft:end_rod', c.t.x, c.t.y + 1, c.t.z, 0.3, 0.5, 0.3, 0.05, 8) } },
  tick: (p, s, t) => { if (t % 20 != 0) return; let names = String(p.persistentData.getString('lc_names')); if (names.length < 3) return
    lcEnemies(p, p.x, p.y, p.z, 7).forEach(e => { if (names.indexOf('|' + String(e.type) + '|') >= 0) { lcAway(p, e, 0.8, 0.1); lcFx(p, e, 'minecraft:weakness', 2, 1) } }) },
  a1: (p, s) => { if (!lcCd(p, 'circle', lcHas(p, 2) ? 300 : 450)) return; lcZone(p, 'holy', p.x, p.y, p.z, 160, { r: 6 }); lcRing3D(p, 'minecraft:yellow_stained_glass', p.x, p.y, p.z, 6, 20, 0.6, 160); lcDisp(p, 'item', 'minecraft:totem_of_undying', p.x, p.y + 3, p.z, { sc: 0.3 }, { sc: 2 }, 10, 160, 0, 0, 'billboard:"vertical"'); lcSnd(p, 'minecraft:block.beacon.activate', 1, 1.4) },
  pre: (p, s, e) => { if (String(e.spellId).indexOf('summon') >= 0 || String(e.spellId).indexOf('raise') >= 0) { lcMsg(p, '§fИзгоняющий не призывает'); return true } } })

// ── 8. Кровавый маг ──
lcSub('vampire_duelist', { cls: 'blood', res: 'Дуэль',
  a1: (p, s) => { let t = lcLook(p, 16, 0.96); if (!t) return lcMsg(p, '§7Нет соперника'); if (!lcCd(p, 'duel', lcHas(p, 1) ? 400 : 600)) return
    let dl = lcHas(p, 'k') ? 600 : 400; lcZone(p, 'duel', (p.x + t.x) / 2, p.y, (p.z + t.z) / 2, dl, { r: 7, foe: String(t.uuid) }); lcRing3D(p, 'minecraft:red_stained_glass', (p.x + t.x) / 2, p.y, (p.z + t.z) / 2, 7, 22, 3, dl); lcSnd(p, 'minecraft:entity.warden.sonic_charge', 0.6, 1.8); lcMsg(p, '§4Дуэль!') },
  hit: (c) => { let duel = LC.zones.find(z => z.type == 'duel' && z.owner == String(c.p.uuid) && z.until > LC.tick); let ls = duel && duel.d.foe == String(c.t.uuid) ? 0.3 : 0.08
    c.p.heal(c.e.damage * ls); if (lcHas(c.p, 2)) lcFx(c.p, c.t, 'minecraft:wither', 3, 0) },
  oath: (p, s) => { try { if (p.level.isDay() && p.level.canSeeSky(p.blockPosition())) lcFx(p, p, 'minecraft:weakness', 2, 0) } catch (e) { } } })
lcSub('blood_priest', { cls: 'blood', res: 'Нить',
  a1: (p, s) => { if (!lcCd(p, 'link', lcHas(p, 1) ? 400 : 600)) return; let ms = lcAllies(p, 12, true).filter(a => a.isPlayer()); s.link = ms.map(a => String(a.uuid)); s.linkUntil = LC.tick + 400
    ms.forEach(a => lcLine(p, 'minecraft:dust{color:[0.7,0,0],scale:1}', lcMid(p), lcMid(a), 10)); lcMsg(p, `§4Кровная нить: ${ms.length}`) },
  a2: (p, s) => { let t = lcLook(p, 16, 0.96); if (!t || !t.isPlayer()) return lcMsg(p, '§7Посмотри на союзника'); if (lcHp(p) <= 7) return lcMsg(p, '§7Слишком мало крови'); if (!lcCd(p, 'trans', 100)) return
    let give = lcHas(p, 'k') ? 8 : 6; LC.inner = true; lcCmd(p.server, `damage ${p.uuid} ${give} minecraft:magic`); LC.inner = false; t.heal(give * (lcHas(p, 2) ? 1.5 : 1.2)); lcBeam(p, 'minecraft:red_stained_glass', lcMid(p), lcMid(t), 0.15, 20) },
  heal: (p, s, e) => { e.amount = e.amount / 2 } })
function lcLinkedHurt(c) {  // урон по связанному нитью делится на всех
  for (let u in LC.st) { let s = LC.st[u]; if (!s.link || !(s.linkUntil > LC.tick) || s.link.indexOf(String(c.p.uuid)) < 0) continue
    let ms = lcPlayers(c.p.server).filter(q => s.link.indexOf(String(q.uuid)) >= 0 && q.isAlive()); if (ms.length < 2) return
    let part = c.e.damage / ms.length; c.e.setDamage(part); LC.inner = true; ms.forEach(q => { if (q != c.p) lcCmd(c.p.server, `damage ${q.uuid} ${part.toFixed(1)} minecraft:magic`) }); LC.inner = false; return }
}
lcSub('necromancer', { cls: 'blood', res: 'Слуги',
  a1: (p, s) => { let t = lcLook(p, 20, 0.95); if (!t) return lcMsg(p, '§7Нет цели'); if (!lcCd(p, 'curse', 60)) return
    t.persistentData.putString('lc_curse', String(p.uuid)); t.persistentData.putLong('lc_curse_t', LC.tick + 300); lcFx(p, t, 'minecraft:glowing', 15, 0); lcCrown(p, t, 'minecraft:skeleton_skull', 300, 0.6); lcPart(p, 'minecraft:soul', t.x, t.y + 1, t.z, 0.3, 0.6, 0.3, 0.02, 15); lcSnd(p, 'minecraft:entity.zombie_villager.cure', 0.6, 0.5) },
  kill: (p, s, v) => { if (String(v.persistentData.getString('lc_curse')) != String(p.uuid) || v.persistentData.getLong('lc_curse_t') < LC.tick) return
    if (lcMinions(p).length >= (lcHas(p, 'k') ? 6 : lcHas(p, 1) ? 5 : 4)) return; if (lcIsBoss(v)) return
    lcDisc(p, 'minecraft:soul_soil', v.x, v.y, v.z, 1.2, 6, 30); lcPillar(p, 'minecraft:green_stained_glass', v.x, v.y, v.z, 0.9, 2.2, 8, 14); lcSummon(p, String(v.type), v.x, v.y, v.z, lcHas(p, 2) ? 1200 : 600, 'Health:' + Math.max(6, lcMaxHp(v) / 2).toFixed(0) + 'f'); lcPart(p, 'minecraft:soul', v.x, v.y + 1, v.z, 0.3, 0.6, 0.3, 0.05, 30) },
  tick: (p, s, t) => { if (t % 100 == 0) { let n = lcMinions(p).length; if (n) { LC.inner = true; lcCmd(p.server, `damage ${p.uuid} ${(n * 0.5).toFixed(1)} minecraft:magic`); LC.inner = false } } } })

// ── 9. Алхимик ──
function lcReact(p, a, b) {
  let kinds = [a.d.kind, b.d.kind].sort().join(''), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2, pow = lcHas(p, 'k') ? 1.5 : 1
  if (kinds == '01') { lcBurst(p, 'minecraft:amethyst_block', x, y + 1, z, 5, 5); lcEnemies(p, x, y, z, 4).forEach(e => { lcHurt(p, e, 9 * pow, 'minecraft:magic'); lcFx(p, e, 'minecraft:slowness', 4, 2) }); lcPart(p, 'minecraft:end_rod', x, y + 1, z, 2, 1, 2, 0.2, 80); lcMsg(p, '§dРеакция: кристальный взрыв') }
  if (kinds == '02') { lcDisc(p, 'minecraft:lime_stained_glass', x, y, z, 4, 10, 160); lcZone(p, 'acid', x, y, z, 160, { r: 4 }); lcMsg(p, '§aРеакция: кислотное облако') }
  if (kinds == '12') { lcBurst(p, 'minecraft:packed_ice', x, y + 1, z, 5, 6); lcEnemies(p, x, y, z, 4.5).forEach(e => { lcFx(p, e, 'minecraft:slowness', 6, 4); lcFx(p, e, 'minecraft:mining_fatigue', 6, 2); lcHurt(p, e, 4 * pow, 'minecraft:freeze') }); lcPart(p, 'minecraft:snowflake', x, y + 1, z, 2, 1, 2, 0.05, 100); lcMsg(p, '§bРеакция: стылая ртуть') }
  lcAt(p, `playsound minecraft:block.amethyst_block.break player @a[distance=..32] ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)} 2 0.6`)
}
lcSub('grenadier', { cls: 'alchemist', res: 'Бомбы',
  a1: (p, s) => { if (!lcCd(p, 'gbomb', lcHas(p, 1) ? 15 : 25)) return; if (!lcTake(p, ['minecraft:gunpowder', 'minecraft:glass_bottle', 'minecraft:redstone', '~salt', '~sulfur', '~mercury'], 1)) return lcMsg(p, '§7Нужен порох, бутылка или алхимия')
    let pos = lcLookPos(p, 22), kind = s.mode % 3, zn = lcZone(p, 'abomb', pos.x, pos.y, pos.z, 20, { kind: kind }); lcArc(p, 'item', ['minecraft:splash_potion', 'minecraft:lingering_potion', 'minecraft:experience_bottle'][kind], lcEye(p), pos, 12, 0.6)
    lcPart(p, ['minecraft:flame', 'minecraft:white_ash', 'minecraft:falling_water'][kind], pos.x, pos.y + 0.5, pos.z, 0.3, 0.3, 0.3, 0.02, 15); lcSnd(p, 'minecraft:entity.splash_potion.throw', 1, 0.8) } })
lcSub('mutagen', { cls: 'alchemist', res: 'Мутации',
  hud: (p, s) => '§2Мутации: ' + (s.muts || []).filter(m => m.until > LC.tick).map(m => ['§cкогти', '§fпанцирь', '§bжабры'][m.k]).join(' ') ,
  a1: (p, s) => { if (!lcCd(p, 'mut', lcHas(p, 1) ? 300 : 500)) return; s.muts = (s.muts || []).filter(m => m.until > LC.tick); let cap = lcHas(p, 'k') ? 4 : 3
    if (s.muts.length >= cap) s.muts.shift(); s.muts.push({ k: s.mode % 3, until: LC.tick + 1200 }); lcSnd(p, 'minecraft:entity.generic.drink', 1, 0.6); lcPart(p, 'minecraft:item_slime', p.x, p.y + 1, p.z, 0.4, 0.6, 0.4, 0.1, 30) },
  tick: (p, s, t) => { if (t % 20 != 0) return; (s.muts || []).forEach(m => { if (m.until <= LC.tick) return; let amp = lcHas(p, 2) ? 2 : 1
      if (m.k == 0) lcFx(p, p, 'minecraft:strength', 2, amp); if (m.k == 1) lcFx(p, p, 'minecraft:resistance', 2, amp); if (m.k == 2) { lcFx(p, p, 'minecraft:speed', 2, amp); lcFx(p, p, 'minecraft:water_breathing', 2, 0) } }) },
  use: (p, s, item) => { if (String(item.id) == 'minecraft:milk_bucket' && (s.muts || []).some(m => m.until > LC.tick)) { lcMsg(p, '§2Мутацию не смыть молоком'); return true } } })
const LC_BAD = ['poison', 'wither', 'weakness', 'slowness', 'blindness', 'hunger', 'nausea', 'mining_fatigue', 'darkness']
lcSub('apothecary', { cls: 'alchemist', res: 'Рецепт',
  a1: (p, s) => { if (!lcCd(p, 'cloud', lcHas(p, 1) ? 200 : 300)) return; let pos = lcLookPos(p, 16)
    let bonus = []; if (lcCount(p, ['minecraft:glistering_melon_slice']) > 0) bonus.push('heal'); if (lcCount(p, ['minecraft:golden_carrot']) > 0) bonus.push('abs'); if (lcCount(p, ['minecraft:sugar']) > 0) bonus.push('speed')
    let hl = lcHas(p, 'k') ? 200 : 120; lcZone(p, 'healcloud', pos.x, pos.y, pos.z, hl, { r: 4, bonus: bonus }); lcArc(p, 'item', 'minecraft:lingering_potion', lcEye(p), pos, 10, 0.6); lcDisp(p, 'block', 'minecraft:lime_stained_glass', pos.x, pos.y, pos.z, { tr: [-0.5, 0, -0.5], sc: [1, 0.05, 1] }, { tr: [-4, 0, -4], sc: [8, 0.05, 8] }, 10, hl); lcSnd(p, 'minecraft:block.brewing_stand.brew', 1, 1.5)
    if (bonus.length) lcMsg(p, '§aВ облаке: ' + bonus.map(b => ({ heal: 'лечение', abs: 'щит', speed: 'скорость' })[b]).join(', ')) },
  hit: (c) => { if (!LC.inner) c.e.setDamage(c.e.damage * 0.6) } })

// ── 10. Программист реальности ──
function lcHasCad(p) { return lcCount(p, ['~psi:cad']) > 0 }
lcSub('battle_coder', { cls: 'coder', res: 'Перегрев',
  a1: (p, s) => { if (!lcHasCad(p)) return lcMsg(p, '§7Нужен CAD'); s.loop = !s.loop; lcMsg(p, s.loop ? '§bЦикл запущен' : '§7Цикл остановлен'); lcSnd(p, 'minecraft:block.note_block.bit', 1, s.loop ? 2 : 0.5) },
  tick: (p, s, t) => { if (t % 20 != 0) return; if (!s.loop) { s.r = Math.max(0, s.r - 10); return } if (!lcHasCad(p)) { s.loop = false; return }
    let e = lcEnemies(p, p.x, p.y, p.z, lcHas(p, 1) ? 20 : 14)[0]; if (!e) { s.r = Math.max(0, s.r - 4); return }
    lcFly(p, 'minecraft:amethyst_shard', lcEye(p), lcMid(e), 4, 0.5, 6); lcHurt(p, e, lcHas(p, 'k') ? 7 : 4.5, 'minecraft:magic'); s.r += lcHas(p, 2) ? 8 : 12
    if (s.r >= 100) { s.loop = false; s.r = 60; LC.inner = true; lcCmd(p.server, `damage ${p.uuid} 4 minecraft:magic`); LC.inner = false; lcMsg(p, '§cПерегрев: цикл сорван') } } })
lcSub('firewall', { cls: 'coder', res: 'Правило',
  hud: (p, s) => 'Правило: ' + (s.mode % 2 ? '§cврагов не выпускать' : '§bснаряды отражать'),
  a1: (p, s) => { if (!lcHasCad(p)) return lcMsg(p, '§7Нужен CAD'); if (!lcCd(p, 'wall', lcHas(p, 1) ? 160 : 260)) return; let L = p.lookAngle, d = Math.hypot(L.x(), L.z()) || 1
    let wl = lcHas(p, 'k') ? 300 : 200, ww = lcHas(p, 2) ? 5 : 3.5; lcZone(p, 'wall', p.x + L.x() / d * 3, p.y, p.z + L.z() / d * 3, wl, { nx: L.x() / d, nz: L.z() / d, w: ww, rule: s.mode % 2 }); lcDisp(p, 'block', s.mode % 2 ? 'minecraft:red_stained_glass' : 'minecraft:light_blue_stained_glass', p.x + L.x() / d * 3, p.y, p.z + L.z() / d * 3, { tr: [-ww, 0, -0.05], sc: [ww * 2, 0.1, 0.1] }, { tr: [-ww, 0, -0.05], sc: [ww * 2, 3, 0.1] }, 5, wl, p.yaw, 0); lcSnd(p, 'minecraft:block.beacon.power_select', 1, 2) },
  a2: (p, s) => { s.mode = (s.mode + 1) % 2; lcMsg(p, 'Правило: ' + (s.mode ? '§cврагов не выпускать' : '§bснаряды отражать')) },
  hit: (c) => { if (!LC.inner) c.e.setDamage(c.e.damage * 0.1) } })
lcSub('hacker', { cls: 'coder', res: 'Нагрев',
  a1: (p, s) => { if (!lcHasCad(p)) return lcMsg(p, '§7Нужен CAD'); if (s.r >= 100) return lcMsg(p, '§cПерегрев'); let t = lcLook(p, 24, 0.96); if (!t) return lcMsg(p, '§7Нет цели')
    s.r += lcHas(p, 1) ? 20 : 30; lcCrown(p, t, 'minecraft:command_block', 40, 0.5); let roll = Math.floor(Math.random() * 3); lcLine(p, 'minecraft:enchant', lcEye(p), lcMid(t), 10)
    if (roll == 0) { let a = Math.random() * Math.PI * 2; lcCmd(p.server, `tp ${t.uuid} ${(t.x + Math.cos(a) * 7).toFixed(1)} ${t.y.toFixed(1)} ${(t.z + Math.sin(a) * 7).toFixed(1)}`); lcMsg(p, '§bЭксплойт: телепорт не туда') }
    if (roll == 1) { let o = lcEnemies(p, t.x, t.y, t.z, 12).find(e => e != t); if (o) { try { t.setTarget(o); o.setTarget(t) } catch (x) { } lcMsg(p, '§bЭксплойт: свой против своего') } else { lcFx(p, t, 'minecraft:levitation', 2, 2); lcMsg(p, '§bЭксплойт: гравитация') } }
    if (roll == 2) { lcFx(p, t, 'minecraft:slowness', lcHas(p, 'k') ? 5 : 3, 255); lcMsg(p, '§bЭксплойт: зависание') } },
  tick: (p, s, t) => { if (t % 20 == 0) s.r = Math.max(0, s.r - (lcHas(p, 2) ? 8 : 5)) } })

// ── 11. Друид ──
lcSub('grove_warden', { cls: 'druid', res: 'Корни',
  tick: (p, s, t) => { if (t % 10 != 0) return; let still = Math.abs(p.motionX) + Math.abs(p.motionZ) < 0.01; s.r = still ? lcClamp(s.r + (lcHas(p, 1) ? 8 : 5), 0, 100) : Math.max(0, s.r - 20)
    if (s.r >= 30) lcFx(p, p, 'minecraft:resistance', 1, s.r >= 70 ? (lcHas(p, 'k') ? 2 : 1) : 0); if (s.r >= 50) lcFx(p, p, 'minecraft:regeneration', 1, 0)
    if (s.r >= 60 && t % 20 == 0) lcEnemies(p, p.x, p.y, p.z, lcHas(p, 2) ? 5 : 3.5).forEach(e => { if (!e.persistentData.getBoolean('lc_rooted')) { e.persistentData.putBoolean('lc_rooted', true); lcPillar(p, 'minecraft:mangrove_roots', e.x, e.y - 0.2, e.z, e.bbWidth + 0.4, 1.1, 6, 40); p.server.scheduleInTicks(40, () => e.persistentData.putBoolean('lc_rooted', false)) } lcFx(p, e, 'minecraft:slowness', 2, 3); lcPart(p, 'minecraft:composter', e.x, e.y + 0.3, e.z, 0.3, 0.1, 0.3, 0, 6) }) },
  oath: (p, s) => { lcFx(p, p, 'minecraft:slowness', 2, 0) } })
const LC_FLOWERS = [['minecraft:poppy', 'minecraft:regeneration', 'лечение'], ['minecraft:dandelion', 'minecraft:absorption', 'щит'], ['minecraft:blue_orchid', 'minecraft:speed', 'скорость'], ['minecraft:cornflower', 'minecraft:resistance', 'стойкость']]
lcSub('nature_healer', { cls: 'druid', res: 'Сад',
  hud: (p, s) => 'Цветок: §d' + LC_FLOWERS[s.mode % 4][2],
  a2: (p, s) => { s.mode = (s.mode + 1) % 4; lcMsg(p, 'Цветок: §d' + LC_FLOWERS[s.mode][2]) },
  a1: (p, s) => { let pos = lcLookPos(p, 10); if (!pos.hit) return; if (!lcCd(p, 'flower', lcHas(p, 1) ? 60 : 120)) return
    let x = Math.floor(pos.x), y = Math.floor(pos.y), z = Math.floor(pos.z); let up = p.level.getBlock(x, y + 1, z); if (String(up.id) != 'minecraft:air') return lcMsg(p, '§7Тут не вырастет')
    up.set(LC_FLOWERS[s.mode % 4][0]); lcZone(p, 'flower', x + 0.5, y + 1, z + 0.5, lcHas(p, 'k') ? 1200 : 600, { f: s.mode % 4, bx: x, by: y + 1, bz: z }); lcSnd(p, 'minecraft:block.grass.place', 1, 1.2) } })
lcSub('nature_storm', { cls: 'druid', res: 'Споры',
  hit: (c) => { if (lcFood(c.p) < 6) return; c.t.persistentData.putString('lc_spore', String(c.p.uuid)); lcFx(c.p, c.t, 'minecraft:poison', lcHas(c.p, 1) ? 8 : 5, lcHas(c.p, 'k') ? 1 : 0); lcPart(c.p, 'minecraft:spore_blossom_air', c.t.x, c.t.y + 1, c.t.z, 0.3, 0.5, 0.3, 0, 8) },
  pre: (p, s, e) => { if (lcFood(p) < 6) { lcMsg(p, '§2Голодный друид не колдует'); return true } } })
function lcSporeBurst(server, v) {
  let o = String(v.persistentData.getString('lc_spore')); if (!o) return; let p = lcPlayers(server).find(q => String(q.uuid) == o); if (!p) return
  lcPart(p, 'minecraft:spore_blossom_air', v.x, v.y + 1, v.z, 1.5, 1, 1.5, 0, 60); lcAt(p, `playsound minecraft:block.big_dripleaf.tilt_down player @a[distance=..24] ${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.z.toFixed(1)} 1 0.5`)
  lcBurst(p, 'minecraft:moss_block', v.x, v.y + 1, v.z, 2.5, 5); lcEnemies(p, v.x, v.y, v.z, lcHas(p, 2) ? 5 : 4).forEach(e => { if (e == v) return; lcFly(p, 'minecraft:spore_blossom', lcMid(v), lcMid(e), 6, 0.6, 3); e.persistentData.putString('lc_spore', o); lcFx(p, e, 'minecraft:poison', 6, lcHas(p, 'k') ? 1 : 0); lcHurt(p, e, 4, 'minecraft:magic') })
}

// ── 12. Укротитель ──
lcSub('dragon_rider', { cls: 'tamer', res: 'Седло',
  hit: (c) => { let riding = false; try { riding = !!c.p.vehicle } catch (x) { } c.e.setDamage(c.e.damage * (riding ? (lcHas(c.p, 'k') ? 1.8 : 1.5) : 0.5)) },
  a1: (p, s) => { let mount = null; try { mount = p.vehicle } catch (x) { } if (!mount) return lcMsg(p, '§7Сначала оседлай зверя'); if (!lcCd(p, 'breath', lcHas(p, 1) ? 100 : 160)) return
    let L = p.lookAngle; lcSteps(p, 0, 2, 3, f => lcFly(p, 'minecraft:fire_charge', { x: mount.x, y: mount.y + 1.5, z: mount.z }, { x: mount.x + L.x() * 8, y: mount.y + 1.5 + L.y() * 8, z: mount.z + L.z() * 8 }, 6, 1.2, 2)); for (let i = 1; i <= 7; i++) { let x = mount.x + L.x() * i, y = mount.y + 1 + L.y() * i, z = mount.z + L.z() * i; lcPart(p, 'minecraft:flame', x, y, z, 0.4 + i * 0.1, 0.3, 0.4 + i * 0.1, 0.02, 12)
      lcEnemies(p, x, y, z, 1.6 + i * 0.15).forEach(e => { lcHurt(p, e, lcHas(p, 2) ? 6 : 4, 'minecraft:on_fire'); lcFire(e, 4) }) }
    lcSnd(p, 'minecraft:entity.ender_dragon.shoot', 1, 1) } })
const LC_HOWL = ['§cОкружить', '§aОтступить', '§eЗагнать']
lcSub('pack_leader', { cls: 'tamer', res: 'Вой',
  hud: (p, s) => 'Вой: ' + LC_HOWL[s.mode % 3],
  a2: (p, s) => { s.mode = (s.mode + 1) % 3; lcMsg(p, 'Вой: ' + LC_HOWL[s.mode]) },
  a1: (p, s) => { if (!lcCd(p, 'howl', lcHas(p, 1) ? 60 : 100)) return; let pack = lcLiving(p.level, p.x, p.y, p.z, 32).filter(e => { try { return e.owner && String(e.owner.uuid) == String(p.uuid) } catch (x) { return false } })
    let m = s.mode % 3, t = lcLook(p, 32, 0.95); lcSnd(p, 'minecraft:entity.wolf.howl', 1.5, 1)
    pack.forEach(w => { if (m == 0 && t) { try { w.setTarget(t) } catch (x) { } } if (m == 1) { lcCmd(p.server, `tp ${w.uuid} ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`); lcFx(p, w, 'minecraft:regeneration', 6, 1) }
      if (m == 2) { lcFx(p, w, 'minecraft:speed', 10, 1); lcFx(p, w, 'minecraft:strength', 10, lcHas(p, 'k') ? 2 : 1) } })
    lcMsg(p, `${LC_HOWL[m]}§r: стая ${pack.length}`) },
  tick: (p, s, t) => { if (t % 100 == 0 && !lcHas(p, 2)) lcLiving(p.level, p.x, p.y, p.z, 24).forEach(e => { try { if (e.owner && String(e.owner.uuid) == String(p.uuid)) lcFx(p, e, 'minecraft:weakness', 6, 0) } catch (x) { } }) } })
lcSub('werebeast', { cls: 'tamer', res: 'Луна',
  hud: (p, s) => { let ph = 0; try { ph = p.level.getMoonPhase() } catch (e) { } return (s.form > LC.tick ? '§c§lЗВЕРЬ ' : '') + '§7Луна: ' + ['полная', 'убывает', 'убывает', 'убывает', 'новая', 'растёт', 'растёт', 'растёт'][ph] },
  a1: (p, s) => { let ph = 0; try { ph = p.level.getMoonPhase() } catch (e) { } if (ph == 4 && !lcHas(p, 'k')) return lcMsg(p, '§7В новолуние зверь спит'); if (!lcCd(p, 'were', lcHas(p, 1) ? 500 : 800)) return
    let power = ph == 0 ? 2 : (ph == 4 ? 0 : 1); s.form = LC.tick + 600; lcFx(p, p, 'minecraft:strength', 30, power); lcFx(p, p, 'minecraft:speed', 30, 1); lcFx(p, p, 'minecraft:jump_boost', 30, 1); if (lcHas(p, 2)) lcFx(p, p, 'minecraft:resistance', 30, 0)
    lcSnd(p, 'minecraft:entity.wolf.growl', 1.5, 0.5); lcPart(p, 'minecraft:large_smoke', p.x, p.y + 1, p.z, 0.5, 1, 0.5, 0.02, 40) },
  hit: (c) => { if (c.s.form > LC.tick) { if (lcEmptyHand(c.p)) c.e.setDamage(c.e.damage + 6); else c.e.setDamage(c.e.damage * 0.3) } },
  use: (p, s, item) => { if (s.form > LC.tick) { lcMsg(p, '§cЗверь не умеет пользоваться вещами'); return true } } })

// ── 13. Скиталец ──
lcSub('pathfinder', { cls: 'wanderer', res: 'След',
  a1: (p, s) => { if (!lcCd(p, 'tracks', lcHas(p, 1) ? 200 : 300)) return; let t = lcLook(p, 64, 0.94); if (t) { s.quarry = String(t.uuid); lcMsg(p, '§aДобыча выбрана: стрелы найдут её') }
    lcLiving(p.level, p.x, p.y, p.z, lcHas(p, 'k') ? 80 : 48).forEach(e => { if (e != p) lcFx(p, e, 'minecraft:glowing', 8, 0) }); lcSnd(p, 'minecraft:item.spyglass.use', 1, 0.8) },
  oath: (p, s) => { if (lcArmor(p) > 10) lcFx(p, p, 'minecraft:slowness', 2, 1) },
  hit: (c) => { if (String(c.e.source.type().msgId()).indexOf('arrow') >= 0 && lcHas(c.p, 2)) c.e.setDamage(c.e.damage * 1.3) } })
lcSub('sky_knight', { cls: 'wanderer', res: 'Высота',
  hud: (p, s) => `§fВысота падения: ${Math.floor(p.fallDistance)}`,
  hit: (c) => { let f = c.p.fallDistance; if (f > 2) { c.e.setDamage(c.e.damage + f * (lcHas(c.p, 'k') ? 2 : 1.4)); lcPart(c.p, 'minecraft:crit', c.t.x, c.t.y + 1, c.t.z, 0.5, 0.5, 0.5, 0.3, 30) } else if (c.p.onGround()) c.e.setDamage(c.e.damage * 0.8) },
  hurt: (c) => { if (String(c.e.source.type().msgId()) == 'fall') { c.s.slam = c.p.fallDistance || c.e.damage + 3; c.e.setDamage(0)
      let f = c.s.slam; if (f > 4) { lcEnemies(c.p, c.p.x, c.p.y, c.p.z, Math.min(8, 2 + f / 4)).forEach(e => { lcHurt(c.p, e, f * (lcHas(c.p, 1) ? 1.2 : 0.8)); lcAway(c.p, e, 1, 0.5) }); lcRing3D(c.p, 'minecraft:cobblestone', c.p.x, c.p.y - 0.3, c.p.z, Math.min(6, 1.5 + f / 5), 12, 1.2, 12); lcPart(c.p, 'minecraft:explosion', c.p.x, c.p.y, c.p.z, 1, 0, 1, 0, 5); lcSnd(c.p, 'minecraft:entity.generic.explode', 1, 1.4) } } },
  a1: (p, s) => { if (!lcCd(p, 'leap', lcHas(p, 2) ? 100 : 160)) return; lcPush(p, p.lookAngle.x() * 0.6, 1.6, p.lookAngle.z() * 0.6); lcSnd(p, 'minecraft:entity.breeze.jump', 1, 1) } })
lcSub('shade', { cls: 'wanderer', res: 'Тень',
  a1: (p, s) => { if (!lcCd(p, 'shade', lcHas(p, 1) ? 240 : 400)) return
    lcCmd(p.server, `execute in ${p.level.dimension} run summon minecraft:armor_stand ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} {Tags:["lc_decoy","lcd${lcShort(p)}"],ShowArms:1b,NoBasePlate:1b,Invulnerable:1b,Rotation:[${p.yaw.toFixed(0)}f,0f],ArmorItems:[{},{},{id:"minecraft:leather_chestplate",count:1},{id:"minecraft:player_head",count:1,components:{"minecraft:profile":"${p.username}"}}]}`)
    s.decoy = { x: p.x, y: p.y, z: p.z, until: LC.tick + 400 }; lcFx(p, p, 'minecraft:invisibility', lcHas(p, 'k') ? 12 : 8, 0)
    lcLiving(p.level, p.x, p.y, p.z, 20).forEach(e => { try { if (e.target == p) e.setTarget(null) } catch (x) { } }); lcPart(p, 'minecraft:large_smoke', p.x, p.y + 1, p.z, 0.4, 0.8, 0.4, 0.02, 40)
    p.server.scheduleInTicks(400, () => lcCmd(p.server, `kill @e[tag=lcd${lcShort(p)}]`)) },
  a2: (p, s) => { let d = s.decoy; if (!d || d.until < LC.tick) return lcMsg(p, '§7Тени нет'); if (!lcCd(p, 'swap', 60)) return; let x = p.x, y = p.y, z = p.z; lcTp(p, d.x, d.y, d.z)
    lcCmd(p.server, `tp @e[tag=lcd${lcShort(p)}] ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`); s.decoy = { x: x, y: y, z: z, until: d.until }; lcSnd(p, 'minecraft:entity.illusioner.mirror_move', 1, 1) },
  hit: (c) => { if (c.p.isInvisible()) { c.e.setDamage(c.e.damage * (lcHas(c.p, 2) ? 3 : 2.5)); lcCmd(c.p.server, `effect clear ${c.p.uuid} minecraft:invisibility`); lcPart(c.p, 'minecraft:crit', c.t.x, c.t.y + 1, c.t.z, 0.3, 0.3, 0.3, 0.5, 30) } } })

// ── 14. Староста ──
function lcVillagers(p, r) { return lcLiving(p.level, p.x, p.y, p.z, r).filter(e => { let ty = String(e.type); return ty.indexOf('villager') >= 0 || ty.indexOf('mca:') == 0 }) }
function lcGuards(p, r) { return lcLiving(p.level, p.x, p.y, p.z, r).filter(e => { let ty = String(e.type); return ty.indexOf('golem') >= 0 || ty.indexOf('guard') >= 0 }) }
lcSub('guard_captain', { cls: 'elder', res: 'Строй',
  tick: (p, s, t) => { if (t % 20 != 0) return; let g = lcGuards(p, lcHas(p, 1) ? 8 : 6); s.r = Math.min(100, g.length * 25); if (!g.length) return
    let amp = Math.min(lcHas(p, 'k') ? 3 : 2, Math.floor(g.length / 2)); lcFx(p, p, 'minecraft:resistance', 2, amp); g.forEach(e => lcFx(p, e, 'minecraft:resistance', 2, amp)) },
  a1: (p, s) => { if (!lcCd(p, 'taunt', lcHas(p, 2) ? 160 : 260)) return; lcEnemies(p, p.x, p.y, p.z, 14).forEach(e => { try { e.setTarget(p) } catch (x) { } }); lcFx(p, p, 'minecraft:absorption', 8, 1); lcCrown(p, p, 'minecraft:shield', 60, 1); lcSnd(p, 'minecraft:event.raid.horn', 1, 1.4) } })
function lcGuardShare(server, v, dmg) {  // клятва Капитана стражи: урон по жителю задевает и его
  server.players.forEach(p => { if (lcSubKey(p) == 'guard_captain' && lcDist(p, v) < 16) { LC.inner = true; lcCmd(server, `damage ${p.uuid} ${(dmg / 3).toFixed(1)} minecraft:generic`); LC.inner = false } })
}
lcSub('blessed', { cls: 'elder', res: 'Молитва',
  hud: (p, s) => `§eМолятся за тебя: ${lcVillagers(p, 48).length}`,
  a1: (p, s) => { if (!lcCd(p, 'pray', lcHas(p, 1) ? 200 : 300)) return; let v = lcVillagers(p, 48).length, amt = Math.min(lcHas(p, 'k') ? 14 : 10, 2 + v / 3)
    lcLiving(p.level, p.x, p.y, p.z, 10).forEach(e => { if (lcIsFriend(p, e)) { e.heal(amt); lcPart(p, 'minecraft:end_rod', e.x, e.y + 1, e.z, 0.3, 0.6, 0.3, 0.02, 8) } else { let und = false; try { und = e.isInvertedHealAndHarm() } catch (x) { } lcHurt(p, e, amt * (und ? 1.5 : 0.7), 'minecraft:magic') } })
    lcDisp(p, 'block', 'minecraft:bell', p.x, p.y + 3, p.z, { tr: [-0.5, 0, -0.5], sc: 1 }, { tr: [-0.5, 0, -0.5], sc: 1, a: 0.5, ax: [1, 0, 0] }, 10, 30); lcSnd(p, 'minecraft:block.bell.resonate', 1, 1.2) },
  hit: (c) => { let ty = String(c.t.type); if (lcIsFriend(c.p, c.t) && !c.t.isPlayer()) { c.e.setDamage(0); lcFx(c.p, c.p, 'minecraft:weakness', 10, 1); lcMsg(c.p, '§eБлагословлённый не бьёт мирных') } } })
lcSub('warlord', { cls: 'elder', res: 'Набат',
  a1: (p, s) => { let vs = lcVillagers(p, 32); if (!vs.length) return lcMsg(p, '§7Без деревни набат молчит'); if (!lcCd(p, 'alarm', lcHas(p, 1) ? 900 : 1500)) return
    lcSnd(p, 'minecraft:block.bell.use', 2, 0.7); vs.slice(0, lcHas(p, 'k') ? 12 : 8).forEach(v => { lcCmd(p.server, `item replace entity ${v.uuid} weapon.mainhand with minecraft:iron_sword`); lcFx(p, v, 'minecraft:strength', 40, 1); lcFx(p, v, 'minecraft:resistance', 40, 1) })
    let n = lcHas(p, 2) ? 3 : 2; for (let i = 0; i < n; i++) lcSummon(p, 'minecraft:iron_golem', p.x + Math.random() * 4 - 2, p.y, p.z + Math.random() * 4 - 2, 800, 'PlayerCreated:1b')
    lcMsg(p, `§6Набат: деревня (${vs.length}) берётся за оружие`) } })

// ── 15. Охотник на чудовищ ──
lcSub('slayer', { cls: 'hunter', res: 'Изучение',
  hit: (c) => { if (LC.inner) return; if (lcMaxHp(c.t) < 40) { c.e.setDamage(c.e.damage * 0.7); return } if (lcMaxHp(c.t) < 60) return
    let n = (c.t.persistentData.getInt('lc_study') || 0) + 1; c.t.persistentData.putInt('lc_study', n); let every = lcHas(c.p, 1) ? 3 : 4
    if (n % every == 0) { c.e.setDamage(c.e.damage * (lcHas(c.p, 'k') ? 3.2 : 2.5)); lcDisp(c.p, 'item', 'minecraft:netherite_axe', c.t.x, c.t.y + c.t.bbHeight + 1.5, c.t.z, { sc: 2.2, a: 1.2, ax: [0, 0, 1] }, { tr: [0, -1.5, 0], sc: 2.2, a: -1.2, ax: [0, 0, 1] }, 3, 10, c.p.yaw + 90, 0); lcPart(c.p, 'minecraft:flash', c.t.x, c.t.y + c.t.bbHeight * 0.7, c.t.z, 0, 0, 0, 0, 1); lcSnd(c.p, 'minecraft:entity.player.attack.crit', 1.5, 0.6) }
    else if (n % every == every - 1) lcPart(c.p, 'minecraft:glow', c.t.x, c.t.y + c.t.bbHeight * 0.7, c.t.z, 0.3, 0.3, 0.3, 0, 12) } })
lcSub('trapper', { cls: 'hunter', res: 'Капканы',
  hud: (p, s) => `§6Капканов: ${LC.zones.filter(z => z.type == 'trap' && z.owner == String(p.uuid) && z.until > LC.tick).length}`,
  a1: (p, s) => { if (!lcCd(p, 'trap', 40)) return; let mine = LC.zones.filter(z => z.type == 'trap' && z.owner == String(p.uuid) && z.until > LC.tick); if (mine.length >= (lcHas(p, 1) ? 5 : 3)) mine[0].until = 0
    let trz = lcZone(p, 'trap', p.x, p.y, p.z, 6000, {}); trz.d.vis = lcDisp(p, 'block', 'minecraft:iron_trapdoor', p.x, p.y, p.z, { tr: [-0.5, 0, -0.5], sc: [1, 0.3, 1] }, null, 0, 6000); lcSnd(p, 'minecraft:block.tripwire.attach', 1, 0.8); lcMsg(p, '§6Капкан поставлен') },
  hit: (c) => { if (c.t.persistentData.getLong('lc_trapped') > LC.tick) c.e.setDamage(c.e.damage * (lcHas(c.p, 'k') ? 1.8 : 1.5))
    else if (!LC.zones.some(z => z.type == 'trap' && z.owner == String(c.p.uuid) && z.until > LC.tick)) c.e.setDamage(c.e.damage * 0.8) } })
lcSub('trophy_bearer', { cls: 'hunter', res: 'Маска',
  hud: (p, s) => { let tr = String(p.persistentData.getString('lc_trophies')).split('|').filter(x => x); return tr.length ? '§6Маска: ' + tr[s.mode % tr.length].split(':')[1] : '§7Трофеев нет' },
  a2: (p, s) => { s.mode = s.mode + 1 },
  a1: (p, s) => { let tr = String(p.persistentData.getString('lc_trophies')).split('|').filter(x => x); if (!tr.length) return lcMsg(p, '§7Сначала убей босса'); if (!lcCd(p, 'mask', lcHas(p, 1) ? 140 : 220)) return
    let ty = tr[s.mode % tr.length], kind = /ignis|blaze|dragon|fire|lava|ash/.test(ty) ? 0 : /leviathan|kraken|frost|ice|yeti|snow/.test(ty) ? 2 : /harbinger|lightning|storm|guardian/.test(ty) ? 3 : 1, pow = (lcHas(p, 'k') ? 1.5 : 1) * (1 + tr.length * 0.1)
    let en = lcEnemies(p, p.x, p.y, p.z, 7)
    lcDisp(p, 'item', 'minecraft:wither_skeleton_skull', p.x + p.lookAngle.x() * 1.5, p.eyeY, p.z + p.lookAngle.z() * 1.5, { sc: 0.5 }, { sc: 3.5 }, 6, 16, p.yaw + 180, 0)
    if (kind == 0) { en.forEach(e => { lcHurt(p, e, 7 * pow, 'minecraft:on_fire'); lcFire(e, 5) }); lcPart(p, 'minecraft:flame', p.x, p.y + 1, p.z, 3, 1, 3, 0.05, 120) }
    if (kind == 1) { en.forEach(e => { lcAway(p, e, 1.8, 0.6); lcHurt(p, e, 5 * pow) }); lcSnd(p, 'minecraft:entity.ravager.roar', 1.5, 0.8) }
    if (kind == 2) { en.forEach(e => { lcHurt(p, e, 5 * pow, 'minecraft:freeze'); lcFx(p, e, 'minecraft:slowness', 5, 3) }); lcPart(p, 'minecraft:snowflake', p.x, p.y + 1, p.z, 3, 1, 3, 0.05, 120) }
    if (kind == 3) { en.slice(0, 4).forEach(e => { lcCmd(p.server, `execute in ${p.level.dimension} run summon minecraft:lightning_bolt ${e.x.toFixed(1)} ${e.y.toFixed(1)} ${e.z.toFixed(1)}`); lcHurt(p, e, 5 * pow, 'minecraft:lightning_bolt') }) }
    lcMsg(p, '§6Маска: ' + ty.split(':')[1]) },
  hit: (c) => { if (!String(c.p.persistentData.getString('lc_trophies')).length) c.e.setDamage(c.e.damage * 0.8) } })

// ── 16. Атомщик ──
lcSub('reactor_tank', { cls: 'atom', res: 'Перегрев',
  hurt: (c) => { let need = Math.ceil(c.e.damage * (lcHas(c.p, 1) ? 1200 : 2000)); let got = lcEnergy(c.p, need); let absorbed = got / (lcHas(c.p, 1) ? 1200 : 2000) * 0.7
    c.e.setDamage(Math.max(0, c.e.damage - absorbed)); c.s.r = lcClamp(c.s.r + c.e.damage * 3 + absorbed * 2, 0, 100); if (absorbed > 0) lcPart(c.p, 'minecraft:electric_spark', c.p.x, c.p.y + 1, c.p.z, 0.5, 0.8, 0.5, 0.1, 10)
    if (c.s.r >= 100) LC.subs.reactor_tank.a1(c.p, c.s) },
  a1: (p, s) => { if (s.r < 60) return lcMsg(p, '§7Мало перегрева'); let dmg = (lcHas(p, 'k') ? 22 : 15) * s.r / 100; s.r = 0
    lcEnemies(p, p.x, p.y, p.z, 6).forEach(e => { lcHurt(p, e, dmg, 'minecraft:explosion'); lcAway(p, e, 2, 0.8) }); lcBurst(p, 'minecraft:lime_stained_glass', p.x, p.y + 1, p.z, 12, 6); lcPart(p, 'minecraft:flash', p.x, p.y + 1, p.z, 0, 0, 0, 0, 1); lcPart(p, 'minecraft:explosion_emitter', p.x, p.y, p.z, 0, 0, 0, 0, 1)
    lcSnd(p, 'minecraft:entity.generic.explode', 2, 0.5); if (!lcHas(p, 2)) p.setHealth(Math.min(lcHp(p), 4)) } })
lcSub('irradiator', { cls: 'atom', res: 'Облучение',
  a1: (p, s) => { if (!lcCd(p, 'beam', lcHas(p, 1) ? 60 : 100)) return; if (lcEnergy(p, 20000) < 20000 && !lcHas(p, 2)) return lcMsg(p, '§7Нужно 20 kFE'); let L = p.lookAngle, e0 = lcEye(p)
    lcBeam(p, 'minecraft:lime_stained_glass', e0, { x: e0.x + L.x() * 18, y: e0.y + L.y() * 18, z: e0.z + L.z() * 18 }, 0.35, 10)
    for (let i = 1; i <= 18; i++) { let x = e0.x + L.x() * i, y = e0.y + L.y() * i, z = e0.z + L.z() * i; lcPart(p, 'minecraft:dust{color:[0.4,1,0.2],scale:1.2}', x, y, z, 0.05, 0.05, 0.05, 0, 2)
      lcEnemies(p, x, y, z, 1.4).forEach(e => { if (!e.persistentData.getLong('lc_irr')) lcHurt(p, e, lcHas(p, 'k') ? 9 : 6, 'minecraft:magic'); e.persistentData.putLong('lc_irr', LC.tick + 200); e.persistentData.putString('lc_irr_o', String(p.uuid)) }) }
    lcSnd(p, 'minecraft:block.beacon.ambient', 2, 2); let haz = String(p.getItemBySlot('chest').id).indexOf('hazmat') >= 0 || String(p.getItemBySlot('chest').id).indexOf('meka') >= 0; if (!haz) lcFx(p, p, 'minecraft:poison', 3, 0) } })
lcSub('plasma', { cls: 'atom', res: 'Батареи',
  hit: (c) => { if (LC.inner) return; let got = lcEnergy(c.p, lcHas(c.p, 1) ? 3000 : 5000); if (got > 0) { c.e.setDamage(c.e.damage + (lcHas(c.p, 'k') ? 9 : 6)); lcShell(c.p, 'minecraft:light_blue_stained_glass', c.t, true, 5); lcPart(c.p, 'minecraft:electric_spark', c.t.x, c.t.y + 1, c.t.z, 0.4, 0.6, 0.4, 0.2, 20) } else c.e.setDamage(c.e.damage * 0.6) },
  a1: (p, s) => { if (!lcCd(p, 'overload', lcHas(p, 2) ? 200 : 300)) return; let got = lcEnergy(p, 100000); if (got < 50000) return lcMsg(p, '§7Батареи пусты (нужно 100 kFE)')
    lcBurst(p, 'minecraft:light_blue_stained_glass', p.x, p.y + 1, p.z, 10, 5); lcEnemies(p, p.x, p.y, p.z, 5).forEach(e => { lcHurt(p, e, 12 * got / 100000, 'minecraft:lightning_bolt'); lcLine(p, 'minecraft:electric_spark', lcMid(p), lcMid(e), 8) }); lcSnd(p, 'minecraft:entity.lightning_bolt.thunder', 1, 1.6) } })

// ── 17. Кузнец ──
lcSub('fire_smith', { cls: 'smith', res: 'Накал',
  a1: (p, s) => { if (!lcCd(p, 'temper', lcHas(p, 1) ? 400 : 600)) return; let until = LC.tick + 600; lcAllies(p, 6, true).forEach(a => { let as = lcS(a); as.fireEdge = until; lcPart(p, 'minecraft:flame', a.x, a.y + 1, a.z, 0.3, 0.5, 0.3, 0.02, 20) })
    lcAllies(p, 6, true).forEach(a => lcCrown(p, a, 'minecraft:blaze_powder', 600, 0.4)); lcSnd(p, 'minecraft:item.firecharge.use', 1, 0.8); lcMsg(p, '§6Огненная заточка: 30 с') },
  hit: (c) => { if (LC.inner) return; c.s.r = lcClamp(c.s.r + (lcHas(c.p, 2) ? 12 : 8), 0, 100)
    if (c.s.r >= 100) { c.s.r = 0; c.e.setDamage(c.e.damage * (lcHas(c.p, 'k') ? 4 : 3)); lcShell(c.p, 'minecraft:magma_block', c.t, true, 6); lcPart(c.p, 'minecraft:cloud', c.t.x, c.t.y + 1, c.t.z, 0.6, 0.6, 0.6, 0.15, 60); lcSnd(c.p, 'minecraft:block.fire.extinguish', 1.5, 0.8); lcMsg(c.p, '§6Закалка!') } },
  pre: (p, s, e) => { if (String(e.schoolType).indexOf('ice') >= 0) { lcMsg(p, '§6Лёд не даётся огненному ковалю'); return true } } })
lcSub('armorer', { cls: 'smith', res: 'Наковальня',
  a1: (p, s) => { if (!lcCd(p, 'fix', lcHas(p, 1) ? 200 : 300)) return; if (!lcTake(p, ['minecraft:iron_ingot', '~ingot'], 1)) return lcMsg(p, '§7Нужен слиток')
    lcCrown(p, p, 'minecraft:anvil', 30, 0.8); lcAllies(p, 6, true).forEach(a => { ['head', 'chest', 'legs', 'feet', 'offhand'].forEach(sl => { try { let it = a.getItemBySlot(sl); if (!it.empty && it.isDamaged()) it.setDamageValue(Math.max(0, it.damageValue - Math.ceil(it.maxDamage * (lcHas(p, 'k') ? 0.2 : 0.12)))) } catch (x) { } }) })
    lcSnd(p, 'minecraft:block.anvil.use', 1, 1) },
  hurt: (c) => { try { if (c.p.isBlocking()) { let src = c.e.source.actual; if (src && src.isLiving()) { LC.inner = true; lcCmd(c.p.server, `damage ${src.uuid} ${(c.e.damage * (lcHas(c.p, 2) ? 0.5 : 0.3)).toFixed(1)} minecraft:thorns by ${c.p.uuid}`); lcFly(c.p, 'minecraft:shield', lcMid(c.p), lcMid(src), 4, 0.8, 0); LC.inner = false } } } catch (x) { } },
  oath: (p, s) => { lcFx(p, p, 'minecraft:slowness', 2, 0) } })
const LC_RUNES = ['§cогонь', '§bлёд', '§eмолния', '§5пустота']
lcSub('rune_smith', { cls: 'smith', res: 'Руна',
  hud: (p, s) => 'Руна: ' + LC_RUNES[s.mode % 4],
  a1: (p, s) => { s.mode = (s.mode + 1) % 4; lcMsg(p, 'Вписана руна: ' + LC_RUNES[s.mode]); lcSnd(p, 'minecraft:block.enchantment_table.use', 1, 1.2) },
  hit: (c) => { if (LC.inner) return; c.s.r = lcClamp(c.s.r + (lcHas(c.p, 1) ? 34 : 25), 0, 100); if (c.s.r < 100) return; c.s.r = 0; let m = c.s.mode % 4, t = c.t, pow = lcHas(c.p, 'k') ? 1.6 : 1
    if (m == 0) lcEnemies(c.p, t.x, t.y, t.z, 3).forEach(e => { lcHurt(c.p, e, 6 * pow, 'minecraft:on_fire'); lcFire(e, 4) })
    if (m == 1) lcEnemies(c.p, t.x, t.y, t.z, 3).forEach(e => { lcHurt(c.p, e, 5 * pow, 'minecraft:freeze'); lcFx(c.p, e, 'minecraft:slowness', 4, 3) })
    if (m == 2) { lcCmd(c.p.server, `execute in ${c.p.level.dimension} run summon minecraft:lightning_bolt ${t.x.toFixed(1)} ${t.y.toFixed(1)} ${t.z.toFixed(1)}`); lcHurt(c.p, t, 6 * pow, 'minecraft:lightning_bolt') }
    if (m == 3) { lcCmd(c.p.server, `tp ${t.uuid} ${t.x.toFixed(1)} ${(t.y + 5).toFixed(1)} ${t.z.toFixed(1)}`); lcFx(c.p, t, 'minecraft:levitation', 2, 1); lcHurt(c.p, t, 4 * pow, 'minecraft:magic') }
    lcDisp(c.p, 'item', ['minecraft:fire_charge', 'minecraft:blue_ice', 'minecraft:lightning_rod', 'minecraft:ender_eye'][m], t.x, t.y + t.bbHeight + 0.5, t.z, { sc: 0.3 }, { sc: 1.6, a: 3, ax: [0, 1, 0] }, 6, 14, 0, 0); lcPart(c.p, 'minecraft:enchant', t.x, t.y + 1, t.z, 0.5, 0.8, 0.5, 1, 60) },
  pre: (p, s, e) => { if (!lcHas(p, 2)) { lcMsg(p, '§7Рунный оружейник колдует только через оружие'); return true } } })

// ── 18. Повар (кухонная магия) ──
function lcIsFood(item) { try { return item.getFoodProperties(null) != null } catch (e) { try { return !!item.item.foodProperties } catch (x) { return /bread|stew|soup|pie|apple|meat|beef|pork|chicken|mutton|cookie|cake|carrot|potato|fish|salmon|cod/.test(String(item.id)) } } }
// ЛУДОМАН. Казино на кухне: блэкджек картами (даль + удар сковородой), барабаны, рулетка и «взлёт». Ставки — еда.
// s.hand/s.aces — рука в блэкджеке; s.r — банк джекпота 0–100: растёт от проигрышей и съеденного.
const LC_REEL = [  // символ, подпись, пара, тройка
  ['create:blaze_cake', '§6Огненный торт', (p, k) => lcgFront(p, 7).forEach(e => { lcgHit(p, e, 6 * k, 'minecraft:on_fire'); lcFire(e, 4) }), 'fireball'],
  ['ars_nouveau:source_berry_pie', '§dМагоягодный пирог', (p, k) => { lcSetMana(p, lcMana(p) + 60 * k); lcFx(p, p, 'minecraft:speed', 8, 1) }, 'starfall'],
  ['twilightforest:hydra_chop', '§aОтбивная гидры', (p, k) => lcAllies(p, 6, true).forEach(a => a.heal(5 * k)), 'healing_circle'],
  ['iceandfire:fire_stew', '§cДраконье рагу', (p, k) => lcFx(p, p, 'minecraft:strength', 8 * k, 0), 'dragon_breath'],
  ['farmersdelight:honey_glazed_ham', '§eМедовый окорок', (p, k) => lcFx(p, p, 'minecraft:absorption', 15, k > 1 ? 2 : 1), 'fortify'] ]
const LC_SEVEN = 'kubejs:casino_seven'
const LC_PRIZE = ['farmersdelight:honey_glazed_ham', 'farmersdelight:shepherds_pie', 'farmersdelight:pasta_with_meatballs', 'twilightforest:hydra_chop', 'iceandfire:fire_stew', 'ars_nouveau:source_berry_pie']
function lcgHit(p, e, amt, type) { try { e.invulnerableTime = 0 } catch (x) { } lcHurt(p, e, amt, type) }
function lcgFront(p, r) { let L = p.lookAngle, d = Math.hypot(L.x(), L.z()) || 1; return lcEnemies(p, p.x + L.x() / d * r * 0.6, p.y + 1, p.z + L.z() / d * r * 0.6, r * 0.65) }
function lcgBank(p, n) { let s = lcS(p); s.r = lcClamp(s.r + n * (n > 0 && lcHas(p, 2) ? 1.5 : 1), 0, 100) }
function lcgLuck(p) { try { return lcClamp(Number(p.getAttributeTotalValue('minecraft:generic.luck')) * 0.03, -0.1, 0.15) } catch (e) { return 0 } }
// ставка: съедает еду (левая рука важнее) и даёт «чаевые» от мода, из которого блюдо
function lcgBet(p) {
  let f = lcFindFood(p); if (!f) { lcMsg(p, '§7Ставить нечего: нужна еда или фишка'); return null }
  f.st.shrink(1)
  if (f.ns == 'create' || f.ns == 'createaddition') f.perk = 'fire'
  else if (/^(ars|farmers_spell|irons)/.test(f.ns)) { f.perk = 'mana'; lcSetMana(p, lcMana(p) + 25) }
  else if (/^(twilightforest|iceandfire|cataclysm|aether)/.test(f.ns)) { f.perk = 'beast'; lcFx(p, p, 'minecraft:strength', 6, 0) }
  else if (f.ns != 'chip') { f.perk = 'home'; p.heal(2) }
  return f
}
function lcgFace(p, up, dist) { let L = p.lookAngle, d = Math.hypot(L.x(), L.z()) || 1, fx = L.x() / d, fz = L.z() / d; return { x: p.x + fx * dist, y: p.eyeY + up, z: p.z + fz * dist, rx: -fz, rz: fx } }
function lcgSet(p, tag, item) { lcCmd(p.server, `data merge entity @e[tag=${tag},limit=1] {item:{id:"${item}",count:1}}`) }
function lcgJackpot(p) {
  let s = lcS(p), pay = 12 + s.r * 0.2; s.r = 0
  lcEnemies(p, p.x, p.y + 1, p.z, 9).forEach(e => { lcgHit(p, e, pay, 'minecraft:player_attack'); lcFx(p, e, 'minecraft:glowing', 4, 0); lcAway(p, e, 0.8, 0.4) })
  lcAllies(p, 10, true).forEach(a => { a.heal(8); lcFx(p, a, 'minecraft:absorption', 20, 1); lcFx(p, a, 'minecraft:strength', 12, 1); lcFx(p, a, 'minecraft:haste', 12, 1) })
  for (let i = 0; i < 16; i++) { let a = i / 16 * Math.PI * 2, r = 2 + Math.random() * 4; lcArc(p, 'item', i % 4 ? 'createdeco:gold_coin' : 'kubejs:casino_chip', { x: p.x, y: p.y + 1.5, z: p.z }, { x: p.x + Math.cos(a) * r, y: p.y + 0.2, z: p.z + Math.sin(a) * r }, 16 + Math.floor(Math.random() * 8), 0.7) }
  lcPart(p, 'minecraft:totem_of_undying', p.x, p.y + 1.5, p.z, 1, 1, 1, 0.5, 90); lcSnd(p, 'minecraft:ui.toast.challenge_complete', 1, 1); lcSnd(p, 'minecraft:block.bell.use', 2, 1.6)
  p.give(Item.of('kubejs:casino_chip', 6)); p.give(Item.of(LC_PRIZE[Math.floor(Math.random() * LC_PRIZE.length)]))
  lcPlayers(p.server).forEach(q => q.tell(Text.of(`§6§lДЖЕКПОТ! §r§e${p.username}§7 сорвал банк и накрывает на всех.`)))
}
// барабаны: сначала решает удача, потом ленты докручиваются до ответа
function lcgSpin(p, f) {
  let s = lcS(p), rich = f.n >= 8 ? 0.08 : 0, luck = lcgLuck(p) + rich + s.z * 0.0005, roll = Math.random(), res, n = LC_REEL.length
  let pj = s.r >= 100 ? 1 : 0.02 + s.r * 0.0012, rnd = () => Math.floor(Math.random() * n), a = rnd(), b = (a + 1 + Math.floor(Math.random() * (n - 1))) % n, c = b
  while (c == a || c == b) c = rnd()
  if (roll < pj) res = [-1, -1, -1]
  else if (Math.random() < 0.15 + luck) res = [a, a, a]
  else if (Math.random() < 0.55 + luck) { res = [a, a, b]; if (Math.random() < 0.5) res = [a, b, a] }
  else res = [a, b, c]
  s.busy = LC.tick + 34
  let o = lcgFace(p, 1.1, 3.2), yaw = p.yaw, tags = [], sym = i => i < 0 ? LC_SEVEN : LC_REEL[i][0]
  lcDisp(p, 'block', 'create:brass_casing', o.x, o.y, o.z, { tr: [-1.3, -0.1, 0.1], sc: [2.6, 0.1, 0.25] }, { tr: [-1.3, -0.6, 0.1], sc: [2.6, 1.2, 0.25] }, 4, 46, yaw, 0)
  lcDisp(p, 'item', 'create:hand_crank', o.x + o.rx * 1.6, o.y, o.z + o.rz * 1.6, { sc: 0.9 }, { sc: 0.9, a: 2.4, ax: [1, 0, 0] }, 6, 46, yaw, 0)
  for (let i = 0; i < 3; i++) { let k = (i - 1) * 0.8; tags.push(lcDisp(p, 'item', sym(rnd()), o.x + o.rx * k, o.y, o.z + o.rz * k, { sc: 0.7 }, null, 0, 46, yaw, 0)) }
  lcSteps(p, 1, 13, 2, j => { let t = j * 2; for (let i = 0; i < 3; i++) { let stop = 12 + i * 7; if (t < stop) lcgSet(p, tags[i], sym(rnd())); else if (t < stop + 2) { lcgSet(p, tags[i], sym(res[i])); lcSnd(p, 'minecraft:block.note_block.bit', 0.8, 0.8 + i * 0.25) } } lcSnd(p, 'minecraft:ui.button.click', 0.25, 1.8) })
  p.server.scheduleInTicks(30, () => lcCall(lcgPay, [p, res, f]))
}
function lcgPay(p, res, f) {
  if (!p.isAlive()) return
  let s = lcS(p), hot = f.n >= 8 ? 1.3 : 1
  if (res[0] < 0) return lcgJackpot(p)
  let same = res[0] == res[1] && res[1] == res[2], w = res[0]
  if (f.perk == 'fire') { let t = lcLook(p, 20, 0.9); if (t && !lcIsFriend(p, t)) { lcgHit(p, t, 4, 'minecraft:on_fire'); lcFire(t, 4) } }
  if (same) { lcMsg(p, LC_REEL[w][1] + ' ×3! Крупный выигрыш'); LC_REEL[w][2](p, 2 * hot); lcSnd(p, 'minecraft:entity.player.levelup', 1, 1.2); lcCmd(p.server, `execute in ${p.level.dimension} run cast ${p.username} irons_spellbooks:${LC_REEL[w][3]} 3`); lcgBank(p, 5); return }
  if (res[0] == res[1] || res[0] == res[2]) { lcMsg(p, LC_REEL[w][1] + ' ×2: выигрыш'); LC_REEL[w][2](p, hot); lcSnd(p, 'minecraft:block.note_block.bell', 1, 1.4); lcgBank(p, 5); return }
  if (lcHas(p, 2) && !f.again && Math.random() < 0.5) { lcMsg(p, '§eЕщё разок! Бесплатное вращение'); f.again = true; return lcgSpin(p, f) }
  lcgBank(p, 18); lcMsg(p, `§7Подгорело. Банк джекпота: §6${Math.round(s.r)}%`); lcSnd(p, 'minecraft:block.fire.extinguish', 0.8, 0.8); lcPart(p, 'minecraft:large_smoke', p.x, p.y + 1.5, p.z, 0.4, 0.3, 0.4, 0.02, 12)
}
// блэкджек: значение карты, туз = 11 или 1
function lcgDraw() { let r = 1 + Math.floor(Math.random() * 13); return r == 1 ? 11 : Math.min(10, r) }
function lcgDeal() { let h = 0, a = 0; while (h < 17) { let v = lcgDraw(); if (v == 11) a++; h += v; while (h > 21 && a > 0) { h -= 10; a-- } } return h }
function lcgFold(s) { s.hand = 0; s.aces = 0; s.handT = 0 }
function lcgCrash(p, win) {
  let s = lcS(p), m = s.crash; s.crash = 0; if (!m) return
  lcCmd(p.server, `kill @e[tag=lccr${lcShort(p)}]`); s.slotCd = s.slotCd || {}; s.cdMax = s.cdMax || {}
  lcCd(p, 'allin', 700); s.slotCd.a5 = 'allin'; s.cdMax.allin = s.cd.allin - LC.tick
  if (!win) { lcMsg(p, '§cКРАХ! Ставка сгорела на ×' + m.toFixed(1)); LC.inner = true; lcCmd(p.server, `damage ${p.uuid} 4 minecraft:generic`); LC.inner = false; lcgBank(p, 25); lcSnd(p, 'minecraft:entity.generic.explode', 0.7, 1.5); lcPart(p, 'minecraft:large_smoke', p.x, p.y + 2.5, p.z, 0.4, 0.4, 0.4, 0.05, 30); return }
  let dmg = s.stake * m, o = lcgFace(p, 0, 4)
  lcDisp(p, 'item', 'farmersdelight:skillet', o.x, p.y + 6, o.z, { sc: 2.4, a: 1.5, ax: [1, 0, 0] }, { tr: [0, -5.7, 0], sc: 2.4, a: 1.5, ax: [1, 0, 0] }, 4, 12, p.yaw, 0)
  p.server.scheduleInTicks(5, () => { lcEnemies(p, o.x, p.y + 0.5, o.z, 4.5).forEach(e => { lcgHit(p, e, dmg, 'minecraft:player_attack'); lcPush(e, 0, 0.5, 0) }); lcDisc(p, 'minecraft:gold_block', o.x, p.y, o.z, 4.5, 4, 10); lcPart(p, 'minecraft:explosion', o.x, p.y + 0.5, o.z, 1.5, 0.2, 1.5, 0, 6); lcSnd(p, 'minecraft:block.anvil.land', 1.2, 0.6) })
  lcMsg(p, `§6Забрал на ×${m.toFixed(1)}: удар ${Math.round(dmg)}`)
}
lcSub('gambler', { cls: 'cook', res: 'Банк', need: { a2: null, a3: null, a4: 1, a5: 'k' },
  hud: (p, s) => (s.crash ? `§6ВЗЛЁТ ×${s.crash.toFixed(1)} §7жми 5!` : `Рука: ${s.hand ? '§e' + s.hand : '§8—'}`) + ` §r§8|§r Банк: §6${Math.round(s.r)}%`,
  // 1. Ещё карту: карта летит в цель; ровно 21 — очко, больше — перебор
  a1: (p, s) => { if ((s.cd.card || 0) > LC.tick) return; s.cd.card = LC.tick + Math.round(14 * lcCdMul(p))
    let v = lcgDraw(), L = p.lookAngle, e0 = lcEye(p), hit = null, end = null
    for (let i = 1; i <= 22 && !hit; i++) { let x = e0.x + L.x() * i, y = e0.y + L.y() * i, z = e0.z + L.z() * i; end = { x: x, y: y, z: z }; if (!lcFree(p, x, y, z)) break; hit = lcEnemies(p, x, y, z, 1.2)[0] || null }
    lcFly(p, 'kubejs:casino_card', e0, hit ? lcMid(hit) : end, 5, 0.6, 6.2); lcSnd(p, 'minecraft:item.book.page_turn', 1, 1.6)
    s.hand = (s.hand || 0) + v; if (v == 11) s.aces = (s.aces || 0) + 1; while (s.hand > 21 && s.aces > 0) { s.hand -= 10; s.aces-- } s.handT = LC.tick + 240
    let h = s.hand; if (hit) { let t = hit; p.server.scheduleInTicks(4, () => lcgHit(p, t, h == 21 ? 14 : 1.8 + v * 0.4, 'minecraft:arrow')) }
    if (h == 21) { lcgFold(s); lcgBank(p, 10); p.heal(4); lcMsg(p, '§6§lОчко! 21'); lcSnd(p, 'minecraft:block.note_block.bell', 1, 2); if (hit) { let t = hit; p.server.scheduleInTicks(5, () => { lcEnemies(p, t.x, t.y + 1, t.z, 3).forEach(e => { if (e != t) lcgHit(p, e, 7, 'minecraft:arrow') }); lcPart(p, 'minecraft:firework', t.x, t.y + 1, t.z, 0.5, 0.5, 0.5, 0.15, 40) }) } }
    else if (h > 21) { lcgFold(s); lcgBank(p, 8); s.cd.card = LC.tick + 50; LC.inner = true; lcCmd(p.server, `damage ${p.uuid} 2 minecraft:generic`); LC.inner = false; lcMsg(p, `§cПеребор: ${h}. Карты сгорели`); lcSnd(p, 'minecraft:block.note_block.bass', 1, 0.6) }
    else lcMsg(p, `§fКарта ${v == 11 ? 'туз' : v} §7→ на руках §e${h}`) },
  // 2. Вскрыться: рывок и удар сковородой; сила — рука против крупье
  a2: (p, s) => { if (!s.hand) return lcMsg(p, '§7Сначала возьми карту'); if (!lcCd(p, 'show', 70)) return
    let h = s.hand, d = lcgDeal(), win = d > 21 || h > d, tie = h == d, dmg = h * (win ? 0.9 : tie ? 0.55 : 0.3) + (lcHeld(p, ['skillet', 'knife', 'cleaver']) ? 3 : 0); lcgFold(s)
    let L = p.lookAngle, n = Math.hypot(L.x(), L.z()) || 1; lcPush(p, L.x() / n * 1.3, 0.2, L.z() / n * 1.3)
    p.server.scheduleInTicks(6, () => { let o = lcgFace(p, 0, 1.6); lcDisp(p, 'item', 'farmersdelight:skillet', o.x, o.y, o.z, { sc: 1.8, a: -1.4, ax: [0, 1, 0] }, { sc: 1.8, a: 1.4, ax: [0, 1, 0] }, 4, 9, p.yaw, 0)
      lcEnemies(p, o.x, p.y + 1, o.z, 3).forEach(e => { lcgHit(p, e, dmg, 'minecraft:player_attack'); lcAway(p, e, win ? 1.1 : 0.4, 0.3) }); lcSnd(p, win ? 'minecraft:block.anvil.land' : 'minecraft:block.wood.hit', 0.8, 1.4) })
    if (!win && !tie) lcgBank(p, 12); lcMsg(p, `§e${h}§7 против §f${d > 21 ? d + ' (перебор)' : d}§7 у крупье: ${win ? '§aпобеда!' : tie ? '§eничья' : '§cпроигрыш'}`) },
  // 3. Однорукий бандит: ставка едой
  a3: (p, s) => { if ((s.busy || 0) > LC.tick) return lcMsg(p, '§7Барабаны ещё крутятся…'); if ((s.cd.slot || 0) > LC.tick) return lcCd(p, 'slot', 180); let f = lcgBet(p); if (!f) return; lcCd(p, 'slot', 180); lcgSpin(p, f) },
  // 4. Рулетка: стоишь — красное, присел — чёрное
  a4: (p, s) => { if ((s.cd.wheel || 0) > LC.tick) return lcCd(p, 'wheel', 320); let f = lcgBet(p); if (!f) return; lcCd(p, 'wheel', 320)
    let t = lcLook(p, 18, 0.93), pos = t && !lcIsFriend(p, t) ? { x: t.x, y: t.y, z: t.z } : lcLookPos(p, 10), black = p.isCrouching(), r = 3.8, N = 15, w = 2 * Math.PI * r / N
    let sy = pos.y; for (let i = 0; i < 6 && lcFree(p, pos.x, sy - 0.1, pos.z); i++) sy -= 0.5; sy = Math.floor(sy + 0.6)
    for (let i = 0; i < N; i++) { let a = i / N * Math.PI * 2; lcDisp(p, 'block', i == 0 ? 'minecraft:lime_concrete' : i % 2 ? 'minecraft:red_concrete' : 'minecraft:black_concrete', pos.x + Math.cos(a) * r, sy, pos.z + Math.sin(a) * r, { tr: [-w / 2, 0.03, -0.1], sc: [w, 0.05, 0.1] }, { tr: [-w / 2, 0.03, -0.6], sc: [w, 0.12, 1.2] }, 5, 62, -a * 180 / Math.PI + 90, 0) }
    lcDisp(p, 'item', 'create:flywheel', pos.x, sy + 0.2, pos.z, { sc: [0.5, 0.2, 0.5], a: 0 }, { sc: [1.5, 0.25, 1.5], a: 3.1, ax: [0, 1, 0] }, 40, 62, 0, 0)
    let slot = Math.random() < 0.09 ? 0 : 1 + Math.floor(Math.random() * 14); if (slot && (slot % 2 == 0) != black && Math.random() < 0.12 + lcgLuck(p) + (f.n >= 8 ? 0.08 : 0)) slot = slot == 14 ? 13 : slot + 1
    let ball = 'lcball' + (++LC.disp); lcCmd(p.server, `execute in ${p.level.dimension} run summon item_display ${(pos.x + r).toFixed(2)} ${(sy + 0.45).toFixed(2)} ${pos.z.toFixed(2)} {Tags:["lcfx","${ball}"],item:{id:"minecraft:ender_pearl",count:1},teleport_duration:2,billboard:"center",brightness:{sky:15,block:15},${lcTf({ sc: 0.7 })}}`)
    let total = Math.PI * 2 * (3 + slot / N), steps = 20; lcSteps(p, 1, steps, 2, i => { let q = i / steps, a = total * (1 - (1 - q) * (1 - q)); lcCmd(p.server, `execute in ${p.level.dimension} run tp @e[tag=${ball},limit=1] ${(pos.x + Math.cos(a) * r).toFixed(2)} ${(sy + 0.45).toFixed(2)} ${(pos.z + Math.sin(a) * r).toFixed(2)}`); if (i % 2) lcCmd(p.server, `execute in ${p.level.dimension} run playsound minecraft:block.note_block.hat player @a[distance=..32] ${pos.x.toFixed(1)} ${sy} ${pos.z.toFixed(1)} 1 ${(1.8 - q).toFixed(2)}`) })
    p.server.scheduleInTicks(62, () => lcCmd(p.server, `kill @e[tag=${ball}]`))
    lcZone(p, 'wheel', pos.x, sy, pos.z, 45, { r: r, slot: slot, black: black, n: f.n, perk: f.perk }); lcMsg(p, 'Ставка на ' + (black ? '§8ЧЁРНОЕ' : '§cКРАСНОЕ')) },
  // 5. Ва-банк («взлёт»): множитель растёт, пока не заберёшь — или пока не рухнет
  a5: (p, s) => { if (s.crash) return lcgCrash(p, true); if ((s.cd.allin || 0) > LC.tick) return lcCd(p, 'allin', 700)
    if (lcFood(p) < 7) return lcMsg(p, '§7Ва-банк играют на сытость: нужно хотя бы 4 окорочка'); let fd = p.foodData; fd.setFoodLevel(fd.getFoodLevel() - 6)
    s.stake = 7 + s.r * 0.08; s.r = 0; s.crash = 1; s.crashT = LC.tick; lcMsg(p, '§6ВЗЛЁТ! Нажми ещё раз, чтобы забрать')
    lcCmd(p.server, `execute in ${p.level.dimension} run summon item_display ${p.x} ${p.y} ${p.z} {Tags:["lcfx","lccr${lcShort(p)}"],item:{id:"farmersdelight:skillet",count:1},billboard:"vertical",brightness:{sky:15,block:15},${lcTf({ tr: [0, 0.8, 0], sc: 0.6 })}}`); lcCmd(p.server, `ride @e[tag=lccr${lcShort(p)},limit=1] mount ${p.uuid}`); lcSnd(p, 'minecraft:entity.firework_rocket.launch', 1, 0.7) },
  eat: (p, s, it, big) => { lcgBank(p, big ? 12 : 5); lcMsg(p, `§7Вклад в банк: §6${Math.round(s.r)}%`) },
  // каждый седьмой свой удар — двойной
  hit: (c) => { if (LC.inner) return; let s = c.s; s.seven = (s.seven || 0) + 1; if (s.seven < 7) return; s.seven = 0; c.e.setDamage(c.e.damage * 2); lcgBank(c.p, 3); lcDisp(c.p, 'item', LC_SEVEN, c.t.x, c.t.y + c.t.bbHeight + 0.4, c.t.z, { sc: 0.3 }, { tr: [0, 0.8, 0], sc: 1 }, 6, 14, 0, 0, 'billboard:"center"'); lcSnd(c.p, 'minecraft:block.note_block.bell', 0.8, 1.8) },
  tick: (p, s, t) => { if (s.hand && s.handT < LC.tick) { lcgFold(s); lcMsg(p, '§7Карты сброшены') }
    if (s.crash && t % 10 == 0 && LC.tick - s.crashT >= 10) { if (Math.random() < 0.1 - lcgLuck(p) * 0.2) return lcgCrash(p, false); s.crash *= 1.2
      lcCmd(p.server, `data merge entity @e[tag=lccr${lcShort(p)},limit=1] {start_interpolation:0,interpolation_duration:8,${lcTf({ tr: [0, 0.8 + s.crash * 0.2, 0], sc: 0.5 + s.crash * 0.3 })}}`); lcPart(p, 'minecraft:flame', p.x, p.y + 2.4, p.z, 0.2, 0.1, 0.2, 0.03, 6)
      lcSnd(p, 'minecraft:block.note_block.pling', 0.8, Math.min(2, 0.5 + s.crash * 0.3)); lcMsg(p, `§6§l×${s.crash.toFixed(1)} §r§7— забрать: §f5`); if (s.crash >= 5.5) lcgCrash(p, true) } } })
const LC_BASE = ['§cогонь', '§bлёд', '§9вода']
lcSub('spice_master', { cls: 'cook', res: 'Рецепт',
  hud: (p, s) => { let off = String(p.offhandItem.id); let sp = off.indexOf('pepper') >= 0 ? '§cперец' : off.indexOf('salt') >= 0 ? '§fсоль' : off == 'minecraft:sugar' ? '§dсахар' : off.indexOf('peppermint') >= 0 || off.indexOf('mint') >= 0 ? '§aмята' : '§8без специй'; return 'Основа: ' + LC_BASE[s.mode % 3] + ' §r+ ' + sp },
  a2: (p, s) => { s.mode = (s.mode + 1) % 3; lcMsg(p, 'Основа: ' + LC_BASE[s.mode]) },
  a1: (p, s) => { if (!lcCd(p, 'spell', lcHas(p, 1) ? 14 : 22)) return; let off = p.offhandItem, sid = String(off.id), base = s.mode % 3, pow = lcHas(p, 'k') ? 1.5 : 1
    let spice = sid.indexOf('pepper') >= 0 && sid.indexOf('peppermint') < 0 ? 'pepper' : sid.indexOf('salt') >= 0 ? 'salt' : sid == 'minecraft:sugar' ? 'sugar' : sid.indexOf('mint') >= 0 ? 'mint' : null
    if (spice && !(lcHas(p, 2) && Math.random() < 0.5)) off.shrink(1)
    let partId = ['minecraft:flame', 'minecraft:snowflake', 'minecraft:splash'][base], dmgType = ['minecraft:on_fire', 'minecraft:freeze', 'minecraft:drown'][base], dmg = 6 * pow
    let apply = (e, k) => { lcHurt(p, e, dmg * (k || 1), dmgType); if (base == 0) lcFire(e, 3); if (base == 1 || spice == 'mint') lcFx(p, e, 'minecraft:slowness', 3, spice == 'mint' ? 4 : 1); if (base == 2) lcAway(p, e, 0.8, 0.2) }
    if (spice == 'salt') { lcZone(p, 'saltwall', p.x + p.lookAngle.x() * 2.5, p.y, p.z + p.lookAngle.z() * 2.5, 160, { base: base }); lcRing3D(p, 'minecraft:quartz_block', p.x, p.y, p.z, 2.5, 12, 1.6, 160); lcMsg(p, '§fСоль: барьер'); return }
    let t = spice == 'sugar' ? (lcLook(p, 32, 0.6) || lcEnemies(p, p.x, p.y, p.z, 20)[0]) : null
    let L = p.lookAngle, e0 = lcEye(p), hitE = t
    if (!hitE) for (let i = 1; i <= 22 && !hitE; i++) { let x = e0.x + L.x() * i, y = e0.y + L.y() * i, z = e0.z + L.z() * i; lcPart(p, partId, x, y, z, 0.1, 0.1, 0.1, 0, 2); hitE = lcEnemies(p, x, y, z, 1.3)[0] || null }
    else lcLine(p, partId, e0, lcMid(t), 14)
    lcFly(p, ['minecraft:fire_charge', 'minecraft:snowball', 'minecraft:heart_of_the_sea'][base], e0, hitE ? lcMid(hitE) : { x: e0.x + L.x() * 20, y: e0.y + L.y() * 20, z: e0.z + L.z() * 20 }, 5, 0.7, 4)
    if (!hitE) return
    if (spice == 'pepper') { lcEnemies(p, hitE.x, hitE.y, hitE.z, 3.5).forEach(e => apply(e, 0.8)); lcPart(p, 'minecraft:explosion', hitE.x, hitE.y + 1, hitE.z, 0, 0, 0, 0, 1); lcSnd(p, 'minecraft:entity.generic.explode', 0.8, 1.6) }
    else apply(hitE, spice ? 1.2 : 1)
    lcSnd(p, base == 0 ? 'minecraft:item.firecharge.use' : base == 1 ? 'minecraft:block.glass.break' : 'minecraft:entity.generic.splash', 1, 1.3) },
  oath: (p, s) => { if (lcArmor(p) > 6) lcFx(p, p, 'minecraft:weakness', 2, 1) } })
const LC_KNIVES = [['§cфилейный', 'кровотечение'], ['§7тесак', 'оглушение'], ['§eмасляный', 'скольжение'], ['§bвилка', 'притягивает']]
lcSub('knife_master', { cls: 'cook', res: 'Ножи',
  hud: (p, s) => `Нож: ${LC_KNIVES[s.mode % 4][0]} §8(${LC_KNIVES[s.mode % 4][1]}) §7заряды: ${3 - Math.min(3, Math.max(0, Math.ceil(((s.cd.knife || 0) - LC.tick) / 30)))}`,
  a2: (p, s) => { s.mode = (s.mode + 1) % 4; lcMsg(p, 'Нож: ' + LC_KNIVES[s.mode][0]); lcSnd(p, 'minecraft:item.armor.equip_iron', 1, 1.8) },
  a1: (p, s) => { let free = (s.cd.knife || 0) - LC.tick; if (free > 60 - (lcHas(p, 1) ? 20 : 30)) return lcMsg(p, '§7Ножи летят…'); s.cd.knife = Math.max(LC.tick, s.cd.knife || 0) + (lcHas(p, 1) ? 20 : 30)
    let L = p.lookAngle, e0 = lcEye(p), hit = null, land = null, k = s.mode % 4
    for (let i = 1; i <= 18; i++) { let x = e0.x + L.x() * i, y = e0.y + L.y() * i, z = e0.z + L.z() * i; lcPart(p, 'minecraft:crit', x, y, z, 0, 0, 0, 0, 1)
      if (String(p.level.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)).id) != 'minecraft:air') { land = { x: e0.x + L.x() * (i - 1), y: e0.y + L.y() * (i - 1), z: e0.z + L.z() * (i - 1) }; break }
      hit = lcEnemies(p, x, y, z, 1.2)[0]; if (hit) { land = { x: x - L.x(), y: hit.y, z: z - L.z() }; break } land = { x: x, y: y, z: z } }
    let dmg = lcHas(p, 'k') ? 8 : 5.5; if (lcHeld(p, ['knife'])) dmg += 2
    if (hit) { lcHurt(p, hit, dmg)
      if (k == 0) { lcFx(p, hit, 'minecraft:wither', 4, 0); lcFx(p, hit, 'minecraft:poison', 4, 0) }
      if (k == 1) lcFx(p, hit, 'minecraft:slowness', 2, 255)
      if (k == 2) { lcFx(p, hit, 'minecraft:slowness', 4, 2); lcFx(p, p, 'minecraft:speed', 3, 2) }
      if (k == 3) { let dx = p.x - hit.x, dz = p.z - hit.z, d = Math.hypot(dx, dz) || 1; lcPush(hit, dx / d * 1.6, 0.3, dz / d * 1.6) } }
    lcFly(p, ['farmersdelight:iron_knife', 'farmersdelight:netherite_knife', 'farmersdelight:golden_knife', 'minecraft:trident'][k], e0, hit ? lcMid(hit) : land, 4, 0.9, 6.2)
    if (k != 3 && land) { let fy = hit ? hit.y : land.y - 1.6; fy = lcSafeY(p, land.x, fy, land.z); if (fy != null) p.server.scheduleInTicks(4, () => lcTp(p, land.x, fy, land.z)) }
    lcSnd(p, 'minecraft:item.trident.throw', 1, 1.6); if (lcHas(p, 2)) lcFx(p, p, 'minecraft:speed', 2, 1) },
  hit: (c) => { if (!LC.inner && !lcHeld(c.p, ['knife', 'cleaver']) && !lcEmptyHand(c.p)) c.e.setDamage(c.e.damage * 0.5) },
  oath: (p, s) => { if (lcArmor(p) > 8) lcFx(p, p, 'minecraft:slowness', 2, 1) } })


// ═══════════════════════════════ ВИЗУАЛ УМЕНИЙ ════════════════════════════════════════════════
// Своя 3D-анимация у каждого умения. Срабатывает, только если умение действительно применилось
// (изменились перезарядка, ресурс или режим) — см. lcFire ниже.
function lcSpinUp(p, item, x, y, z, sc, life, turns) {  // предмет вырастает и крутится вокруг вертикали
  let tag = lcDisp(p, 'item', item, x, y, z, { sc: 0.1 }, { sc: sc, a: 3.0, ax: [0, 1, 0] }, 8, life, 0, 0)
  lcSteps(p, 1, (turns || 2) - 1, 8, i => lcCmd(p.server, `data merge entity @e[tag=${tag},limit=1] {start_interpolation:0,interpolation_duration:8,${lcTf({ sc: sc, a: (i % 2 ? 6.2 : 3.0), ax: [0, 1, 0] })}}`))
  return tag
}
function lcDisc(p, block, x, y, z, r, ticks, life) {     // плоский диск растёт по земле
  lcDisp(p, 'block', block, x, y + 0.02, z, { tr: [-0.2, 0, -0.2], sc: [0.4, 0.06, 0.4] }, { tr: [-r, 0, -r], sc: [r * 2, 0.06, r * 2] }, ticks, life || ticks + 6)
}
function lcPillar(p, block, x, y, z, w, h, ticks, life) { // столб вырастает из земли
  lcDisp(p, 'block', block, x, y, z, { tr: [-w / 2, 0, -w / 2], sc: [w, 0.05, w] }, { tr: [-w / 2, 0, -w / 2], sc: [w, h, w] }, ticks, life)
}
function lcShell(p, block, e, grow, life) {               // оболочка вокруг тела: сжимается внутрь (grow=false) или раздувается
  let w = e.bbWidth + 0.6, h = e.bbHeight + 0.4, a = grow ? 0.4 : 2.2, b = grow ? 2.2 : 1
  lcDisp(p, 'block', block, e.x, e.y, e.z, { tr: [-w * a / 2, -0.2, -w * a / 2], sc: [w * a, h * (grow ? 0.5 : 1.3), w * a] }, { tr: [-w * b / 2, -0.2, -w * b / 2], sc: [w * b, h, w * b] }, 6, life)
}
const LC_VFX = {
  // сердца классов (Shift+ПКМ)
  'brass:a2': p => lcSpinUp(p, 'create:cogwheel', p.x, p.y + 2.3, p.z, 1.2, 30, 3),
  'gunner:a2': p => { let t = lcLook(p, 64, 0.97); if (t) lcCrown(p, t, 'minecraft:target', 300, 0.6) },
  'alchemist:a2': (p, s) => lcSpinUp(p, ['minecraft:blaze_powder', 'minecraft:sugar', 'minecraft:quartz'][s.mode % 3], p.x, p.y + 2.3, p.z, 0.8, 30, 2),
  'coder:a2': (p, s) => { let h = s.hist[0]; if (h) { lcPillar(p, 'minecraft:cyan_stained_glass', h.x, h.y, h.z, 0.8, 2, 6, 14); lcBeam(p, 'minecraft:cyan_stained_glass', lcMid(p), { x: h.x, y: h.y + 1, z: h.z }, 0.1, 10) } },
  'smith:a2': p => lcDisp(p, 'block', 'minecraft:smithing_table', p.x + p.lookAngle.x(), p.y + 1.2, p.z + p.lookAngle.z(), { tr: [-0.3, 0.6, -0.3], sc: 0.6 }, { tr: [-0.3, 0, -0.3], sc: 0.6, a: 0.4, ax: [1, 0, 0] }, 3, 16),
  // 1 Латунщик
  'steam_golem:a1': p => { lcDisp(p, 'item', 'create:steam_engine', p.x, p.y + 2.4, p.z, { sc: 0.5 }, { sc: 1.6, a: 3.0, ax: [0, 1, 0] }, 6, 16, 0, 0); lcRing3D(p, 'minecraft:white_stained_glass', p.x, p.y, p.z, 4.5, 14, 2.5, 10) },
  'piston_fist:a1': p => { let L = p.lookAngle; lcBeam(p, 'minecraft:piston', { x: p.x - L.x() * 2, y: p.y + 0.8, z: p.z - L.z() * 2 }, { x: p.x, y: p.y + 0.8, z: p.z }, 0.7, 6) },
  'clockmaker:a1': p => lcRing3D(p, 'minecraft:yellow_stained_glass', p.x, p.y, p.z, 6, 12, 0.3, 160),
  'clockmaker:a2': p => { let t = lcLook(p, 16, 0.97) || p; lcDisp(p, 'item', 'minecraft:clock', t.x, t.y + t.bbHeight + 0.8, t.z, { sc: 1.2, a: 0, ax: [0, 0, 1] }, { sc: 1.2, a: -3.0, ax: [0, 0, 1] }, 10, 20, p.yaw + 180, 0); lcShell(p, 'minecraft:lime_stained_glass', t, false, 12) },
  // 2 Эфирный инженер — громоотвод и турель уже со своими моделями
  // 3 Капитан неба
  'boarder:a2': p => { },
  'storm_pilot:a1': (p, s) => lcSpinUp(p, ['minecraft:lightning_rod', 'minecraft:feather', 'minecraft:blue_ice'][s.mode % 3], p.x, p.y + 2.4, p.z, 1, 30, 2),
  'storm_pilot:a2': (p, s) => { let m = s.mode % 3; if (m == 0) { let t = lcLook(p, 32, 0.96); if (t) lcPillar(p, 'minecraft:yellow_stained_glass', t.x, t.y, t.z, 0.4, 12, 3, 8) }
    if (m == 1) lcSteps(p, 0, 3, 3, i => lcRing3D(p, 'minecraft:white_stained_glass', p.x, p.y + i * 1.2, p.z, 2 + i, 8, 0.8, 8))
    if (m == 2) lcDisc(p, 'minecraft:blue_ice', p.x, p.y, p.z, 8, 10, 80) },
  'boatswain:a1': p => lcAllies(p, 16, true).forEach(a => lcCrown(p, a, 'minecraft:goat_horn', 40, 0.6)),
  'boatswain:a2': p => lcAllies(p, 10, true).forEach(a => lcCrown(p, a, 'minecraft:golden_apple', 30, 0.5)),
  // 4 Канонир
  'sniper:a1': p => { lcShell(p, 'minecraft:tinted_glass', p, true, 20); lcDisp(p, 'item', 'minecraft:spyglass', p.x, p.eyeY + 0.6, p.z, { sc: 0.3 }, { sc: 1.2, a: 1.5, ax: [0, 0, 1] }, 6, 20, p.yaw + 180, 0) },
  // 5 Зашиватель — стежки/печать/купол со своими моделями
  // 6 Жнец — серп, фонари, котёл уже свои
  // 7 Заклинатель духов
  'possessed:a1': p => { lcShell(p, 'minecraft:red_stained_glass', p, false, 10); lcCrown(p, p, 'minecraft:wither_rose', 400, 0.7) },
  'legion:a1': p => { let pos = lcLookPos(p, 6); lcPillar(p, 'minecraft:light_blue_stained_glass', pos.x, pos.y, pos.z, 1.2, 3, 6, 14); lcDisc(p, 'minecraft:soul_soil', pos.x, pos.y, pos.z, 1.5, 8, 30) },
  // 8 Кровавый маг
  'blood_priest:a1': (p, s) => lcPlayers(p.server).filter(q => (s.link || []).indexOf(String(q.uuid)) >= 0 && q != p).forEach(q => lcBeam(p, 'minecraft:redstone_block', lcMid(p), lcMid(q), 0.06, 30)),
  // 9 Алхимик
  'mutagen:a1': (p, s) => { let it = ['minecraft:rabbit_foot', 'minecraft:turtle_helmet', 'minecraft:prismarine_shard'][s.mode % 3]; lcDisp(p, 'item', it, p.x, p.y + 3, p.z, { sc: 1.5 }, { tr: [0, -2, 0], sc: 0.1, a: 6.2, ax: [0, 1, 0] }, 12, 15, 0, 0); lcShell(p, 'minecraft:green_stained_glass', p, false, 14) },
  // 10 Программист
  'battle_coder:a1': (p, s) => lcSpinUp(p, s.loop ? 'minecraft:repeater' : 'minecraft:comparator', p.x, p.y + 2.3, p.z, 0.8, 24, 2),
  'firewall:a2': (p, s) => lcSpinUp(p, s.mode ? 'minecraft:red_banner' : 'minecraft:light_blue_banner', p.x, p.y + 2.3, p.z, 0.8, 24, 1),
  // 11 Друид
  'nature_healer:a1': (p, s) => { let pos = lcLookPos(p, 10); lcDisp(p, 'item', LC_FLOWERS[(s.mode + 3) % 4][0], pos.x, pos.y + 1, pos.z, { sc: 0.2 }, { tr: [0, 1.5, 0], sc: 1.8, a: 3, ax: [0, 1, 0] }, 10, 20, 0, 0) },
  'nature_healer:a2': (p, s) => lcSpinUp(p, LC_FLOWERS[s.mode % 4][0], p.x, p.y + 2.3, p.z, 0.8, 24, 1),
  // 12 Укротитель
  'pack_leader:a1': p => lcLiving(p.level, p.x, p.y, p.z, 32).forEach(e => { try { if (e.owner && String(e.owner.uuid) == String(p.uuid)) lcCrown(p, e, 'minecraft:bone', 60, 0.5) } catch (x) { } }),
  'pack_leader:a2': (p, s) => lcSpinUp(p, ['minecraft:iron_sword', 'minecraft:white_banner', 'minecraft:bow'][s.mode % 3], p.x, p.y + 2.3, p.z, 0.8, 24, 1),
  'werebeast:a1': p => { lcShell(p, 'minecraft:black_stained_glass', p, false, 12); lcDisp(p, 'item', 'minecraft:rabbit_foot', p.x, p.y + 4, p.z, { sc: 3 }, { tr: [0, -3, 0], sc: 0.2 }, 10, 14, 0, 0, 'billboard:"center"') },
  // 13 Скиталец
  'pathfinder:a1': p => { lcSpinUp(p, 'minecraft:compass', p.x, p.y + 2.5, p.z, 1.5, 40, 3); let t = lcLook(p, 64, 0.94); if (t) lcCrown(p, t, 'minecraft:target', 200, 0.6) },
  'sky_knight:a1': p => { lcDisc(p, 'minecraft:white_wool', p.x, p.y, p.z, 2.5, 6, 10); for (let i = 0; i < 6; i++) { let a = i / 6 * Math.PI * 2; lcFly(p, 'minecraft:feather', { x: p.x, y: p.y + 0.5, z: p.z }, { x: p.x + Math.cos(a) * 3, y: p.y + 0.2, z: p.z + Math.sin(a) * 3 }, 8, 0.6, 2) } },
  'shade:a2': (p, s) => { let d = s.decoy; if (!d) return; lcShell(p, 'minecraft:black_stained_glass', p, true, 8); lcPillar(p, 'minecraft:black_stained_glass', d.x, d.y, d.z, 1, 2.2, 4, 10) },
  // 14 Староста
  'blessed:a1': p => lcAllies(p, 10, true).forEach(a => lcPillar(p, 'minecraft:yellow_stained_glass', a.x, a.y, a.z, 0.9, 6, 6, 20)),
  'warlord:a1': p => lcVillagers(p, 32).slice(0, 12).forEach(v => lcCrown(p, v, 'minecraft:iron_sword', 200, 0.6)),
  // 15 Охотник
  'trophy_bearer:a2': (p, s) => { let tr = String(p.persistentData.getString('lc_trophies')).split('|').filter(x => x); if (tr.length) lcSpinUp(p, 'minecraft:wither_skeleton_skull', p.x, p.y + 2.4, p.z, 0.8, 24, 1) },
  // 16 Атомщик — свои купола/лучи уже есть
  // 17 Кузнец
  'rune_smith:a1': (p, s) => lcSpinUp(p, ['minecraft:fire_charge', 'minecraft:blue_ice', 'minecraft:lightning_rod', 'minecraft:ender_eye'][s.mode % 4], p.x, p.y + 2.3, p.z, 0.9, 30, 2),
  // 18 Повар
  'spice_master:a2': (p, s) => lcSpinUp(p, ['minecraft:fire_charge', 'minecraft:snowball', 'minecraft:heart_of_the_sea'][s.mode % 3], p.x, p.y + 2.3, p.z, 0.8, 24, 1),
  'knife_master:a2': (p, s) => lcSpinUp(p, ['farmersdelight:iron_knife', 'farmersdelight:netherite_knife', 'farmersdelight:golden_knife', 'minecraft:trident'][s.mode % 4], p.x, p.y + 2.3, p.z, 0.8, 24, 1),
}
function lcSnap(s) { return JSON.stringify([s.cd, s.mode, Math.round(s.z), Math.round(s.r), s.loop, s.link, s.decoy, (s.muts || []).length]) }
function lcUse(p, s, key, fn) {   // вызвать умение и, если оно сработало, сыграть его анимацию
  let before = lcSnap(s), zl = LC.zones.length
  lcCall(fn, [p, s])
  if (lcSnap(s) != before || LC.zones.length != zl) { let v = LC_VFX[key]; if (v) lcCall(v, [p, s]) }
}


// ═══════════════════════════════ СТОЙКА УМЕНИЙ (мод «Пульт», клавиша J) ═══════════════════════════
// В стойке хотбар заменяется полоской умений; цифра N → «/lclass cast N». Сервер шлёт состав полоски,
// перезарядки и строку ресурса: sendData('latun_abil') → client_scripts/abilities.js → AbilityBar.update.
const LC_ABN = {"steam_golem": ["Сброс пара", "Умение II"], "piston_fist": ["Поршневой рывок", "Умение II"], "clockmaker": ["Поставить циферблат", "Перевести стрелки"], "thunder_tech": ["Воткнуть громоотвод", "Умение II"], "turreteer": ["Поставить турель", "Умение II"], "aether_knight": ["Умение I", "Умение II"], "boarder": ["Крюк-кошка", "Притянуть врага"], "storm_pilot": ["Сменить погоду", "Заклинание погоды"], "boatswain": ["Свисток: команда", "Подлатать экипаж"], "demolisher": ["Бросить бомбу / подрыв", "Подорвать раньше"], "sniper": ["Задержать дыхание", "Умение II"], "bastion": ["Умение I", "Умение II"], "void_blade": ["Дёрнуть нитку", "Умение II"], "seal_warden": ["Запечатать цель", "Купол"], "distorted": ["Умение I", "Умение II"], "scyther": ["Умение I", "Умение II"], "dark_shepherd": ["Отдать душу", "Умение II"], "void_witch": ["Сварить заклинание", "Умение II"], "possessed": ["Одержимость", "Умение II"], "legion": ["Призвать духа", "Умение II"], "exorcist": ["Святой круг", "Умение II"], "vampire_duelist": ["Вызвать на дуэль", "Умение II"], "blood_priest": ["Кровная нить", "Переливание"], "necromancer": ["Проклясть", "Умение II"], "grenadier": ["Бросить бомбу", "Умение II"], "mutagen": ["Мутировать", "Умение II"], "apothecary": ["Лечебное облако", "Умение II"], "battle_coder": ["Цикл: запуск/стоп", "Умение II"], "firewall": ["Поставить стену", "Сменить правило"], "hacker": ["Взлом", "Умение II"], "grove_warden": ["Умение I", "Умение II"], "nature_healer": ["Посадить цветок", "Сменить цветок"], "nature_storm": ["Умение I", "Умение II"], "dragon_rider": ["Огненное дыхание", "Умение II"], "pack_leader": ["Вой", "Сменить команду"], "werebeast": ["Обернуться", "Умение II"], "pathfinder": ["Показать следы", "Умение II"], "sky_knight": ["Прыжок ввысь", "Умение II"], "shade": ["Тень и невидимость", "Поменяться с тенью"], "guard_captain": ["Вызов на себя", "Умение II"], "blessed": ["Молитва", "Умение II"], "warlord": ["Набат", "Умение II"], "slayer": ["Умение I", "Умение II"], "trapper": ["Поставить капкан", "Умение II"], "trophy_bearer": ["Приём маски", "Сменить маску"], "reactor_tank": ["Сбросить перегрев", "Умение II"], "irradiator": ["Луч облучения", "Умение II"], "plasma": ["Разряд", "Умение II"], "fire_smith": ["Огненная заточка", "Умение II"], "armorer": ["Починить броню", "Умение II"], "rune_smith": ["Вписать руну", "Умение II"], "gambler": ["Ещё карту", "Вскрыться", "Однорукий бандит", "Рулетка", "Ва-банк"], "spice_master": ["Заклинание", "Сменить основу"], "knife_master": ["Бросить нож", "Сменить нож"]}
const LC_HEARTN = { brass: 'Завести пружину', gunner: 'Пометить цель', alchemist: 'Сменить начало', coder: 'Откат во времени', smith: 'Подлатать вещь', cook: 'Походная кухня' }
function lcOpen(p, d, a) { let n = d.need ? d.need[a] : (a == 'a2' ? 1 : null); return n == null || lcHas(p, n) }
function lcSlots(p) {
  let k = lcSubKey(p), c = lcCls(p), d = k ? LC.subs[k] : null, h = c ? LC.hearts[c] : null, out = []
  if (d && d.a1) out.push({ id: 'a1', name: LC_ABN[k] ? LC_ABN[k][0] : 'Умение I', icon: `latun:textures/gui/drevo/${k}_1.png`, fn: d.a1, key: k + ':a1' })
  if (d && d.a2) out.push({ id: 'a2', name: LC_ABN[k] ? LC_ABN[k][1] : 'Умение II', icon: `latun:textures/gui/drevo/${k}_2.png`, fn: d.a2, key: k + ':a2', locked: !lcOpen(p, d, 'a2') })
  // у некоторых подклассов ячеек больше двух (Лудоман): def.need говорит, какой узел древа открывает ячейку
  ;['a3', 'a4', 'a5'].forEach((a, i) => { if (d && d[a]) out.push({ id: a, name: LC_ABN[k][i + 2], icon: `latun:textures/gui/drevo/${k}_${i + 3}.png`, fn: d[a], key: k + ':' + a, locked: !lcOpen(p, d, a) }) })
  if (h && h.a2) out.push({ id: 'h2', name: LC_HEARTN[c] || h.name, icon: `latun:textures/gui/drevo/${c}.png`, fn: h.a2, key: c + ':a2' })
  return out
}
function lcHudText(p, s) {
  let h = LC.hearts[lcCls(p)], d = lcDef(p), parts = []
  if (h) parts.push(`§6${h.name}: ${Math.round(s.z)}`)
  if (d) parts.push(d.hud ? lcCall(d.hud, [p, s]) : `§b${d.res}: ${Math.round(s.r)}`)
  return parts.join('  §8|  ')
}
function lcSendBar(p) {
  let s = lcS(p), sl = lcSlots(p); s.slotCd = s.slotCd || {}
  let data = { title: lcSubKey(p) ? '' : (lcCls(p) ? 'Выбери подкласс в Древе' : ''), hud: lcHudText(p, s) || '', slots: sl.map(x => {
    let ck = s.slotCd[x.id], left = ck ? Math.max(0, (s.cd[ck] || 0) - LC.tick) : 0, max = ck ? (s.cdMax || {})[ck] || left : 0
    return { name: x.name, icon: x.icon, cd: left, max: max, locked: !!x.locked } }) }
  try { p.sendData('latun_abil', { j: JSON.stringify(data) }) } catch (e) { console.error('[classes] sendData: ' + e) }
}
function lcCast(p, n) {
  let s = lcS(p), sl = lcSlots(p), x = sl[n - 1]
  if (!x) return lcMsg(p, '§7Пустая ячейка')
  if (x.locked) return lcMsg(p, '§7Откроется в Древе (умение I подкласса)')
  let before = {}; for (let k in s.cd) before[k] = s.cd[k]
  lcUse(p, s, x.key, x.fn)
  s.slotCd = s.slotCd || {}; s.cdMax = s.cdMax || {}
  for (let k in s.cd) if (s.cd[k] != before[k] && s.cd[k] > LC.tick) { s.slotCd[x.id] = k; s.cdMax[k] = s.cd[k] - LC.tick }
  lcSendBar(p)
}
PlayerEvents.tick(event => { let p = event.player; if (LC.tick % 10 != 3) return; let s = lcS(p); if (s.stance) lcSendBar(p) })

// ═══════════════════════════════ СОБЫТИЯ ══════════════════════════════════════════════════════
function lcDef(p) { let k = lcSubKey(p); return k ? LC.subs[k] : null }
function lcCall(fn, args) { try { return fn.apply(null, args) } catch (e) { console.error('[classes] ' + e) } }

EntityEvents.beforeHurt(event => {
  let v = event.entity, src = event.source, atk = null
  try { atk = src.player || src.actual } catch (e) { }
  // атакует игрок с классом
  if (atk && atk.isPlayer && atk.isPlayer() && atk != v) {
    let p = atk, s = lcS(p); s.combat = LC.tick
    let c = { p: p, t: v, e: event, s: s }
    let h = LC.hearts[lcCls(p)]; if (h && h.hit && !LC.inner) lcCall(h.hit, [c])
    let d = lcDef(p); if (d && d.hit) lcCall(d.hit, [c])
    if (s.fireEdge > LC.tick && !LC.inner) { lcCall(() => { lcFire(v, 4); event.setDamage(event.damage + 3) }, []) }
  } else if (atk && atk.tags && v.isPlayer && v.isPlayer() && atk.tags.contains('lc_min')) { event.setDamage(0); return
  } else if (atk && atk.tags && !LC.inner) {
    // урон от призванного слуги — слуга растёт в ранге (Легион)
    try { if (atk.tags.contains('lc_min') && lcHp(v) - event.damage <= 0) atk.persistentData.putInt('lc_rank', (atk.persistentData.getInt('lc_rank') || 0) + 1) } catch (e) { }
  }
  // по игроку с классом
  if (v.isPlayer && v.isPlayer()) {
    let s = lcS(v); if (atk && atk != v) s.combat = LC.tick
    let c = { p: v, t: atk, e: event, s: s }
    let h = LC.hearts[lcCls(v)]; if (h && h.hurt) lcCall(h.hurt, [c])
    let d = lcDef(v); if (d && d.hurt) lcCall(d.hurt, [c])
    if (!LC.inner) lcCall(lcLinkedHurt, [c])
  } else {
    try { let ty = String(v.type); if ((ty.indexOf('villager') >= 0 || ty.indexOf('mca:') == 0) && !LC.inner) lcGuardShare(v.server, v, event.damage) } catch (e) { }
  }
})

EntityEvents.death(event => {
  let v = event.entity, p = null
  try { p = event.source.player } catch (e) { }
  if (!p) { try { let a = event.source.actual; if (a && a.tags.contains('lc_min')) { let tg = null; a.tags.forEach(t => { if (String(t).indexOf('lc_min_') == 0) tg = String(t).substring(7) }); if (tg) p = lcPlayers(v.server).find(q => lcShort(q) == tg) } } catch (e) { } }
  lcCall(lcSporeBurst, [v.server, v])
  if (!p || !p.isPlayer()) return
  let s = lcS(p), h = LC.hearts[lcCls(p)], d = lcDef(p)
  if (h && h.kill) lcCall(h.kill, [p, s, v])
  if (d && d.kill) lcCall(d.kill, [p, s, v])
})

function lcIsFocus(id) { id = String(id); return id == 'kubejs:class_focus' || id.indexOf('kubejs:focus_') == 0 }
ItemEvents.rightClicked(event => {
  let p = event.player; if (!lcIsFocus(event.item.id)) return; if (String(event.hand) != 'MAIN_HAND') return
  let s = lcS(p), d = lcDef(p), h = LC.hearts[lcCls(p)]
  if (!lcCls(p)) { p.tell(Text.of('§7Фокус пуст: выбери класс в Древе (клавиша K / меню навыков).')); return }
  if (p.isCrouching()) { if (d && d.a2 && lcOpen(p, d, 'a2')) lcUse(p, s, d.key + ':a2', d.a2); else if (h && h.a2) lcUse(p, s, lcCls(p) + ':a2', h.a2); else if (d && d.a2) lcMsg(p, '§7Второе умение откроется в Древе') }
  else { if (d && d.a1) lcUse(p, s, d.key + ':a1', d.a1); else lcMsg(p, '§7Выбери подкласс в Древе') }
  event.cancel()
})

ItemEvents.rightClicked(event => {   // клятвы, запрещающие есть/пить/пользоваться вещами
  let p = event.player, d = lcDef(p); if (!d || !d.use) return
  if (lcIsFocus(event.item.id)) return
  let block = lcCall(d.use, [p, lcS(p), event.item]); if (block) event.cancel()
})

ItemEvents.foodEaten(event => { let p = event.player, h = LC.hearts[lcCls(p)]; if (h && h.eat) lcCall(h.eat, [p, lcS(p), event.item]) })

try {
  ISSEvents.spellPreCast(event => {
    let p = event.entity; if (!p || !p.isPlayer || !p.isPlayer()) return
    let d = lcDef(p); if (!d) return
    let school = String(event.schoolType); try { school = String(event.schoolType.id) } catch (e) { }
    let block = false
    if (d.school && !d.school.some(x => school.indexOf(x) >= 0)) { lcMsg(p, '§7Клятва: только ' + d.school.join('/')); block = true }
    if (!block && d.pre) block = !!lcCall(d.pre, [p, lcS(p), { schoolType: school, spellId: String(event.spellId) }])
    if (block) event.cancel()
  })
  ISSEvents.spellOnCast(event => {
    let p = event.entity; if (!p || !p.isPlayer || !p.isPlayer()) return
    let s = lcS(p), h = LC.hearts[lcCls(p)], d = lcDef(p)
    if (h && h.cast) lcCall(h.cast, [p, s, event]); if (d && d.cast) lcCall(d.cast, [p, s, event])
  })
  ISSEvents.changeMana(event => { let p = event.entity; if (!p || !p.isPlayer || !p.isPlayer()) return; let d = lcDef(p); if (d && d.mana) lcCall(d.mana, [p, lcS(p), event]) })
} catch (e) { console.warn('[classes] Iron\'s Spells JS события недоступны: ' + e) }

try {
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingHealEvent', e => {
    let p = e.entity; if (!p || !p.isPlayer || !p.isPlayer()) return; let d = lcDef(p); if (d && d.heal) { let o = { amount: e.amount }; lcCall(d.heal, [p, lcS(p), o]); e.setAmount(o.amount) }
  })
} catch (e) { }

PlayerEvents.tick(event => {
  let p = event.player, t = LC.tick; if (t % 5 != 0) return
  let s = lcS(p)
  if (t % 10 == 0) { s.hist.push({ x: p.x, y: p.y, z: p.z, hp: lcHp(p) }); if (s.hist.length > 6) s.hist.shift() }
  let cls = lcCls(p); if (!cls) return
  let h = LC.hearts[cls], d = lcDef(p)
  if (h && h.tick && t % 10 == 0) lcCall(h.tick, [p, s, t])
  if (d && d.tick) lcCall(d.tick, [p, s, t])
  if (d && d.oath && t % 20 == 0) lcCall(d.oath, [p, s])
  if (t % 10 == 0 && !s.stance && (lcIsFocus(p.mainHandItem.id) || s.showHud)) lcMsg(p, lcHudText(p, s))
})

// Зоны: циферблаты, громоотводы, турели, купола, бомбы, облака, ловушки, цветы, блюда, стены.
ServerEvents.tick(event => {
  LC.tick++
  if (LC.tick % 5 != 0) return
  let server = event.server
  LC.zones = LC.zones.filter(zn => {
    let p = lcOwner(server, zn)
    if (zn.until <= LC.tick) { lcCall(lcZoneEnd, [server, p, zn]); return false }
    if (!p) return true
    lcCall(lcZoneTick, [server, p, zn])
    return true
  })
  // призванные слуги ищут врагов
  if (LC.tick % 20 == 0) server.players.forEach(p => { let ms = lcMinions(p); if (!ms.length) return
    ms.forEach(m => { try { let tg = m.target; if (tg && tg.isAlive() && !lcIsFriend(p, tg)) return; let e = lcEnemies(p, m.x, m.y, m.z, 16)[0]; if (e) m.setTarget(e); else if (lcDist(m, p) > 10) m.setTarget(null) } catch (x) { } }) })
})

function lcZoneTick(server, p, zn) {
  let age = Math.floor((LC.tick - zn.born) / 5) * 5  // зоны тикают раз в 5 тиков: без округления «age % 10» срабатывало лишь у каждой пятой
  if (zn.type == 'dial') { lcRing(p, 'minecraft:enchant', zn.x, zn.y + 0.2, zn.z, zn.d.r, 24); if (age % 10 != 0) return
    lcLiving(p.level, zn.x, zn.y, zn.z, zn.d.r).forEach(e => { if (lcIsFriend(p, e)) { lcFx(p, e, 'minecraft:speed', 1, 1); lcFx(p, e, 'minecraft:haste', 1, 1) } else { lcFx(p, e, 'minecraft:slowness', 1, 4); lcFx(p, e, 'minecraft:mining_fatigue', 1, 2); if (Math.random() < 0.3) lcPush(e, 0, 0, 0) } }) }
  if (zn.type == 'rod' && age % 20 == 0) lcPart(p, 'minecraft:electric_spark', zn.x, zn.y + 0.5, zn.z, 0.05, 0.4, 0.05, 0, 3)
  if (zn.type == 'turret' && age % 20 == 0) {
    let n = LC.zones.filter(z => z.type == 'turret' && z.owner == zn.owner && z.until > LC.tick).length
    let tgt = null; try { let look = lcLook(p, 40, 0.97); if (look && !lcIsFriend(p, look)) tgt = look } catch (x) { }
    if (!tgt) tgt = lcEnemies(p, zn.x, zn.y, zn.z, 16)[0]
    if (tgt && lcDist(tgt, zn) < 24) { lcBeam(p, 'minecraft:light_blue_stained_glass', { x: zn.x, y: zn.y + 0.9, z: zn.z }, lcMid(tgt), 0.12, 4); lcHurt(p, tgt, 2.5 + n * (lcHas(p, 2) ? 1.5 : 1), 'minecraft:magic') } }
  if (zn.type == 'dome') { if (age % 10 == 0) lcRing(p, 'minecraft:end_rod', zn.x, zn.y + 1.5, zn.z, zn.d.r, 28)
    lcLiving(p.level, zn.x, zn.y, zn.z, zn.d.r).forEach(e => { if (lcIsFriend(p, e)) { if (age % 20 == 0) lcFx(p, e, 'minecraft:resistance', 1, 1) } else lcAway(zn, e, 0.9, 0.2) }) }
  if (zn.type == 'bomb' && age % 5 == 0) lcPart(p, 'minecraft:smoke', zn.x, zn.y + 0.5, zn.z, 0.1, 0.1, 0.1, 0, 4)
  if (zn.type == 'abomb') { /* взрыв в lcZoneEnd */ }
  if (zn.type == 'acid' && age % 10 == 0) { lcPart(p, 'minecraft:item_slime', zn.x, zn.y + 0.5, zn.z, zn.d.r / 2, 0.4, zn.d.r / 2, 0, 20); lcEnemies(p, zn.x, zn.y, zn.z, zn.d.r).forEach(e => { lcFx(p, e, 'minecraft:poison', 2, 1); lcHurt(p, e, 1, 'minecraft:magic') }) }
  if (zn.type == 'healcloud' && age % 10 == 0) { lcPart(p, 'minecraft:happy_villager', zn.x, zn.y + 1, zn.z, zn.d.r / 2, 0.6, zn.d.r / 2, 0, 15)
    lcLiving(p.level, zn.x, zn.y, zn.z, zn.d.r).forEach(e => { if (!lcIsFriend(p, e)) return; lcFx(p, e, 'minecraft:regeneration', 2, 1); LC_BAD.forEach(b => lcCmd(server, `effect clear ${e.uuid} minecraft:${b}`))
      if (zn.d.bonus.indexOf('heal') >= 0 && age % 40 == 0) e.heal(2); if (zn.d.bonus.indexOf('abs') >= 0) lcFx(p, e, 'minecraft:absorption', 6, 0); if (zn.d.bonus.indexOf('speed') >= 0) lcFx(p, e, 'minecraft:speed', 2, 0) }) }
  if (zn.type == 'wall') { let nx = zn.d.nx, nz = zn.d.nz, w = zn.d.w
    if (age % 5 == 0) for (let i = -w; i <= w; i += 0.7) for (let h = 0; h < 3; h += 1) lcPart(p, zn.d.rule ? 'minecraft:dust{color:[1,0.2,0.2],scale:0.8}' : 'minecraft:dust{color:[0.2,0.7,1],scale:0.8}', zn.x - nz * i, zn.y + h + 0.3, zn.z + nx * i, 0, 0, 0, 0, 1)
    lcBox(p.level, zn.x, zn.y + 1, zn.z, w + 1).forEach(e => { try { let rx = e.x - zn.x, rz = e.z - zn.z, along = Math.abs(-rx * nz + rz * nx), across = rx * nx + rz * nz; if (along > w || Math.abs(across) > 1.4) return
        let ty = String(e.type), proj = /arrow|fireball|projectile|bolt|trident|snowball|potion|missile|spit|bullet/.test(ty)
        if (proj && !zn.d.rule) { let m = e.getDeltaMovement(); e.setMotion(-m.x() * 1.2, m.y(), -m.z() * 1.2); e.hurtMarked = true }
        else if (e.isLiving() && !lcIsFriend(p, e)) { lcPush(e, (across >= 0 ? 1 : -1) * nx * 0.8 * (zn.d.rule ? -1 : 1), 0.1, (across >= 0 ? 1 : -1) * nz * 0.8 * (zn.d.rule ? -1 : 1)) } } catch (x) { } }) }
  if (zn.type == 'trap') { if (age % 40 == 0) lcPart(p, 'minecraft:crit', zn.x, zn.y + 0.1, zn.z, 0.3, 0, 0.3, 0, 2)
    let e = lcEnemies(p, zn.x, zn.y, zn.z, 1.6)[0]; if (e) { lcFx(p, e, 'minecraft:slowness', 3, 255); lcFx(p, e, 'minecraft:weakness', 3, 3); e.persistentData.putLong('lc_trapped', LC.tick + 60); lcDisp(p, 'block', 'minecraft:iron_bars', e.x, e.y, e.z, { tr: [-(e.bbWidth + 0.4) / 2, 2, -(e.bbWidth + 0.4) / 2], sc: [e.bbWidth + 0.4, e.bbHeight + 0.2, e.bbWidth + 0.4] }, { tr: [-(e.bbWidth + 0.4) / 2, 0, -(e.bbWidth + 0.4) / 2], sc: [e.bbWidth + 0.4, e.bbHeight + 0.2, e.bbWidth + 0.4] }, 3, 60); lcAt(p, `playsound minecraft:block.chain.break player @a[distance=..32] ${zn.x.toFixed(1)} ${zn.y.toFixed(1)} ${zn.z.toFixed(1)} 1.5 0.6`); zn.until = 0; lcCmd(server, `kill @e[tag=${zn.d.vis}]`); lcMsg(p, '§6Капкан сработал!') } }
  if (zn.type == 'flower' && age % 20 == 0) { let f = LC_FLOWERS[zn.d.f], b = p.level.getBlock(zn.d.bx, zn.d.by, zn.d.bz); if (String(b.id) != f[0]) { zn.until = 0; return }
    let weak = String(p.level.getBlock(zn.d.bx, zn.d.by - 1, zn.d.bz).id).indexOf('grass') < 0 && String(p.level.getBlock(zn.d.bx, zn.d.by - 1, zn.d.bz).id).indexOf('dirt') < 0
    lcLiving(p.level, zn.x, zn.y, zn.z, lcHas(p, 2) ? 5 : 3.5).forEach(e => { if (lcIsFriend(p, e)) lcFx(p, e, f[1], 2, weak ? 0 : (lcHas(p, 'k') ? 1 : 0)) }); lcPart(p, 'minecraft:happy_villager', zn.x, zn.y + 0.5, zn.z, 0.4, 0.3, 0.4, 0, 3) }
  if (zn.type == 'camp') { if (age % 10 == 0) lcPart(p, 'minecraft:campfire_cosy_smoke', zn.x, zn.y + 1.4, zn.z, 0.1, 0.2, 0.1, 0.01, 2)
    if (age % 40 == 0) lcLiving(p.level, zn.x, zn.y + 1, zn.z, 5).forEach(e => { if (!e.isPlayer()) return; lcFx(p, e, 'minecraft:regeneration', 3, 0); try { let fd = e.foodData; if (fd.getFoodLevel() < 20) fd.setFoodLevel(Math.min(20, fd.getFoodLevel() + 1)) } catch (x) { } if (lcCls(e) == 'cook') lcHeat(e, 8) }) }
  if (zn.type == 'wheel' && age < 42) lcEnemies(p, zn.x, zn.y + 1, zn.z, zn.d.r + 1.2).forEach(e => { let dx = zn.x - e.x, dz = zn.z - e.z, d = Math.hypot(dx, dz); lcFx(p, e, 'minecraft:slowness', 1, 2); if (d > 1 && lcMaxHp(e) < 200) lcPush(e, dx / d * 0.18, 0, dz / d * 0.18) })
  if (zn.type == 'saltwall') { if (age % 5 == 0) lcRing(p, 'minecraft:white_ash', zn.x, zn.y + 1, zn.z, 2, 16); lcEnemies(p, zn.x, zn.y, zn.z, 2.5).forEach(e => lcAway(zn, e, 0.7, 0.15)) }
  if (zn.type == 'holy' && age % 10 == 0) { lcRing(p, 'minecraft:end_rod', zn.x, zn.y + 0.2, zn.z, zn.d.r, 24)
    lcLiving(p.level, zn.x, zn.y, zn.z, zn.d.r).forEach(e => { if (lcIsFriend(p, e)) { lcFx(p, e, 'minecraft:regeneration', 2, 1); lcFx(p, e, 'minecraft:resistance', 2, 0) } else { let und = false; try { und = e.isInvertedHealAndHarm() } catch (x) { } if (und) lcHurt(p, e, 3, 'minecraft:magic') } }) }
  if (zn.type == 'duel') { if (age % 5 == 0) lcRing(p, 'minecraft:dust{color:[0.6,0,0],scale:1.2}', zn.x, zn.y + 0.3, zn.z, zn.d.r, 30)
    lcLiving(p.level, zn.x, zn.y, zn.z, zn.d.r + 4).forEach(e => { let d = Math.hypot(e.x - zn.x, e.z - zn.z), duelist = e == p || String(e.uuid) == zn.d.foe
      if (duelist && d > zn.d.r - 0.5) lcPush(e, (zn.x - e.x) / d * 0.7, 0.1, (zn.z - e.z) / d * 0.7)
      if (!duelist && d < zn.d.r + 0.5 && !e.isPlayer()) lcPush(e, (e.x - zn.x) / (d || 1) * 0.7, 0.1, (e.z - zn.z) / (d || 1) * 0.7) })
    let foe = lcLiving(p.level, zn.x, zn.y, zn.z, zn.d.r + 6).find(e => String(e.uuid) == zn.d.foe); if (!foe) zn.until = 0 }
  if (zn.type == 'minion_life') { }
}
function lcZoneEnd(server, p, zn) {
  if (zn.type == 'turret') lcCmd(server, `kill @e[tag=lct${zn.born}]`)
  if (zn.type == 'trap' && zn.d.vis) lcCmd(server, `kill @e[tag=${zn.d.vis}]`)
  if (zn.type == 'wheel' && p) { let z = zn.d, es = lcEnemies(p, zn.x, zn.y + 1, zn.z, z.r + 1.2), k = z.n >= 8 ? 1.25 : 1, isBlack = z.slot && z.slot % 2 == 0
    let col = !z.slot ? 'lime' : isBlack ? 'black' : 'red'; lcDisc(p, `minecraft:${col}_stained_glass`, zn.x, zn.y + 0.2, zn.z, z.r, 4, 16)
    if (!z.slot) { es.forEach(e => { lcgHit(p, e, 22 * k, 'minecraft:player_attack'); lcFx(p, e, 'minecraft:slowness', 3, 6) }); lcgBank(p, 30); lcMsg(p, '§a§lЗЕРО! §r§aКазино платит всем'); lcSnd(p, 'minecraft:entity.player.levelup', 1, 0.8) }
    else if (isBlack == z.black) { es.forEach(e => { if (isBlack) { lcgHit(p, e, 12 * k, 'minecraft:magic'); lcFx(p, e, 'minecraft:wither', 4, 1) } else { lcgHit(p, e, 13 * k, 'minecraft:on_fire'); lcFire(e, 5) } }); if (isBlack && es.length) p.heal(Math.min(8, 2 + es.length * 2)); lcMsg(p, `${isBlack ? '§8Чёрное' : '§cКрасное'}! §aСтавка сыграла`); lcSnd(p, 'minecraft:block.note_block.bell', 1, 1.5) }
    else { es.forEach(e => lcgHit(p, e, 4, 'minecraft:player_attack')); lcgBank(p, 18); lcMsg(p, `Выпало ${isBlack ? '§8чёрное' : '§cкрасное'}§7: мимо. Банк: §6${Math.round(lcS(p).r)}%`); lcSnd(p, 'minecraft:block.note_block.bass', 1, 0.7) } }
  if (zn.type == 'flower' && p) { let b = p.level.getBlock(zn.d.bx, zn.d.by, zn.d.bz); if (String(b.id) == LC_FLOWERS[zn.d.f][0]) b.set('minecraft:air') }
  if (zn.type == 'bomb' && p) lcBoom(p, zn)
  if (zn.type == 'abomb' && p) {
    let pair = LC.zones.find(o => o.type == 'abomb' && o != zn && o.owner == zn.owner && o.d.kind != zn.d.kind && Math.hypot(o.x - zn.x, o.z - zn.z) < 4.5 && LC.tick - o.born < 80)
    if (pair) { pair.until = 0; pair.d.used = true; lcReact(p, zn, pair); return }
    if (zn.d.used) return
    let pow = lcHas(p, 'k') ? 1.4 : 1
    if (zn.d.kind == 0) lcEnemies(p, zn.x, zn.y, zn.z, 3).forEach(e => { lcHurt(p, e, 5 * pow, 'minecraft:on_fire'); lcFire(e, 4) })
    if (zn.d.kind == 1) { lcEnemies(p, zn.x, zn.y, zn.z, 3).forEach(e => lcAway(zn, e, 1.4, 0.5)); lcAllies(p, 4, true).forEach(a => lcFx(p, a, 'minecraft:resistance', 6, 0)) }
    if (zn.d.kind == 2) { lcEnemies(p, zn.x, zn.y, zn.z, 3.5).forEach(e => lcFx(p, e, 'minecraft:slowness', 5, 2)); lcAllies(p, 4, true).forEach(a => lcFx(p, a, 'minecraft:speed', 6, 1)) }
    lcPart(p, ['minecraft:lava', 'minecraft:white_ash', 'minecraft:falling_water'][zn.d.kind], zn.x, zn.y + 0.5, zn.z, 1.2, 0.5, 1.2, 0.1, 40)
    lcAt(p, `playsound minecraft:entity.splash_potion.break player @a[distance=..24] ${zn.x.toFixed(1)} ${zn.y.toFixed(1)} ${zn.z.toFixed(1)} 1 0.8`)
  }
  if (zn.type == 'minion_life') lcCmd(server, `kill @e[tag=${zn.tag},type=${zn.mtype}]`)
}

// Излучатель: облучение переходит на соседей.
ServerEvents.tick(event => {
  if (LC.tick % 40 != 0) return
  event.server.players.forEach(p => { if (lcSubKey(p) != 'irradiator') return
    lcLiving(p.level, p.x, p.y, p.z, 32).forEach(e => { let until = e.persistentData.getLong('lc_irr'); if (!until || until < LC.tick) return
      lcFx(p, e, 'minecraft:wither', 3, 0); lcFx(p, e, 'minecraft:weakness', 3, 0); lcPart(p, 'minecraft:dust{color:[0.4,1,0.2],scale:1}', e.x, e.y + 1, e.z, 0.3, 0.5, 0.3, 0, 6)
      lcEnemies(p, e.x, e.y, e.z, 3).forEach(o => { if (!o.persistentData.getLong('lc_irr') || o.persistentData.getLong('lc_irr') < LC.tick) o.persistentData.putLong('lc_irr', LC.tick + 120) }) }) })
})

// Фокус пути — выдаётся, как только игрок выбрал класс; рецепт — на случай потери.
PlayerEvents.tick(event => {
  let p = event.player; if (LC.tick % 100 != 0) return
  let cls = lcCls(p); if (!cls) return; let mine = 'kubejs:focus_' + cls
  // общий или чужой Фокус превращается в Фокус своего класса
  let inv = p.inventory; for (let i = 0; i < inv.containerSize; i++) { let st = inv.getItem(i); if (!st.empty && lcIsFocus(st.id) && String(st.id) != mine) inv.setItem(i, Item.of(mine)) }
  if (!p.persistentData.getBoolean('lc_stance_told')) { p.persistentData.putBoolean('lc_stance_told', true); p.tell(Text.of('§6Ты выбрал путь. §fJ§6 — стойка умений: хотбар сменится полоской умений, цифры §f1–9§6 применяют их, оружие остаётся в руке.')) }
})
ServerEvents.recipes(event => {
  event.shapeless('4x kubejs:spice_pepper', ['minecraft:blaze_powder', '#c:seeds']).id('latun:spice_pepper')
  event.shapeless('4x kubejs:spice_salt', ['minecraft:water_bucket', 'minecraft:bone_meal', 'minecraft:bone_meal']).id('latun:spice_salt')
  event.shapeless('8x kubejs:casino_chip', ['createdeco:gold_coin', '#c:foods/bread', '#c:foods/bread', '#c:dyes/red']).id('latun:casino_chip')  // фишка — ставка Лудомана
})

// /lclass — показать свой класс; /lclass reset — сбросить состояние (для отладки).
ServerEvents.commandRegistry(event => {
  const { commands: C } = event
  const IntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')
  event.register(C.literal('lclass')
    .then(C.literal('stance').then(C.literal('on').executes(ctx => { let p = ctx.source.player; if (!p) return 0; lcS(p).stance = true; lcSendBar(p); return 1 }))
                             .then(C.literal('off').executes(ctx => { let p = ctx.source.player; if (!p) return 0; lcS(p).stance = false; return 1 })))
    .then(C.literal('cast').then(C.argument('n', IntArg.integer(1, 9)).executes(ctx => { let p = ctx.source.player; if (!p) return 0; lcCast(p, IntArg.getInteger(ctx, 'n')); return 1 })))
    .executes(ctx => { let p = ctx.source.player; if (!p) return 0; let s = lcS(p)
    p.tell(Text.of(`Класс: ${lcCls(p) || '—'}, подкласс: ${lcSubKey(p) || '—'}, умения: ${['1', '2', 'k'].filter(n => lcHas(p, n)).join(',') || '—'}`)); s.showHud = !s.showHud; return 1 }))
})
