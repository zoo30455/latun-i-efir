// Новый мир: точка появления переносится к ближайшей сухопутной деревне (тег kubejs:spawn_village).
// Делается один раз (флаг в persistentData). Сюжет Акта I и жители MCA ждут игрока с первого дня.
ServerEvents.loaded(event => {
  let server = event.server
  let pd = server.persistentData
  if (pd.getBoolean('tm_spawn_village_done')) return
  pd.putBoolean('tm_spawn_village_done', true)
  // мир уже обжит (обновление старого мира) — спавн не трогаем
  if (server.overworld().getDayTime() > 24000) return
  try {
    let TagKey = Java.loadClass('net.minecraft.tags.TagKey')
    let Registries = Java.loadClass('net.minecraft.core.registries.Registries')
    let RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
    let Heightmap = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
    let level = server.overworld()
    let pos = svPlains(server, level)
    if (!pos) pos = level.findNearestMapStructure(TagKey.create(Registries.STRUCTURE, RL.parse('kubejs:spawn_village')), level.getSharedSpawnPos(), 150, false)
    if (!pos) { console.warn('[spawn_village] деревня не найдена, спавн по умолчанию'); return }
    let x = pos.getX() + 8, z = pos.getZ() + 8
    level.getChunk(x >> 4, z >> 4)
    let y = level.getHeight(Heightmap.MOTION_BLOCKING_NO_LEAVES, x, z)
    server.runCommandSilent(`setworldspawn ${x} ${y} ${z}`)
    server.runCommandSilent('gamerule spawnRadius 4')
    console.info(`[spawn_village] спавн перенесён к деревне: ${x} ${y} ${z}`)
    // Дом Ивара на окраине деревни: игроки просыпаются в нём (Акт I, «Странное утро»)
    let spot = ivarSpot(level, x, z)
    if (spot) ivarBuild(server, spot[0], spot[1], spot[2])
    else console.warn('[spawn_village] ровного места для дома Ивара не нашлось')
    // Ведана — живая жительница у центра деревни, с ней можно говорить и торговать; умереть она не может
    server.runCommandSilent(`summon mca:female_villager ${x} ${y} ${z} {CustomName:'"Ведана"',Invulnerable:1b,PersistenceRequired:1b,Tags:["vedana"],VillagerData:{profession:"minecraft:librarian",level:2,type:"minecraft:plains"}}`)
  } catch (e) {
    console.error('[spawn_village] ' + e)
  }
})

// Самая большая и ровная равнина с деревней: перебираем равнинные деревни на 5 км вокруг и меряем каждую.
// Чанки не создаём — спрашиваем генератор мира, какие там биомы и высоты.
function svPlains(server, level) {
  let TagKey = Java.loadClass('net.minecraft.tags.TagKey'), Reg = Java.loadClass('net.minecraft.core.registries.Registries')
  let RL = Java.loadClass('net.minecraft.resources.ResourceLocation'), HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
  let BP = Java.loadClass('net.minecraft.core.BlockPos')
  let tag = TagKey.create(Reg.STRUCTURE, RL.parse('kubejs:plains_village')), PLAINS = { 'minecraft:plains': 1, 'minecraft:sunflower_plains': 1, 'minecraft:river': 1 }
  let src = level.getChunkSource(), gen = src.getGenerator(), rs = src.randomState(), t0 = Date.now(), seen = {}, best = null
  for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) {
    if (Date.now() - t0 > 75000) break   // сервер не ждёт вечно: берём лучшее из найденного
    let v = level.findNearestMapStructure(tag, new BP(ox * 2000, 64, oz * 2000), 3, false)
    if (!v) continue
    let x = v.getX() + 8, z = v.getZ() + 8, id = x + ' ' + z
    if (seen[id]) continue; seen[id] = true
    let all = 0, pl = 0, hs = []
    for (let dx = -360; dx <= 360; dx += 40) for (let dz = -360; dz <= 360; dz += 40) {
      if (dx * dx + dz * dz > 360 * 360) continue
      all++; if (PLAINS[String(level.getUncachedNoiseBiome((x + dx) >> 2, 18, (z + dz) >> 2).unwrapKey().get().location())]) pl++
    }
    let share = pl / all
    if (best && share + 1 < best.score) continue
    for (let dx = -240; dx <= 240; dx += 80) for (let dz = -240; dz <= 240; dz += 80) hs.push(gen.getBaseHeight(x + dx, z + dz, HM.WORLD_SURFACE_WG, level, rs))
    let mid = hs.slice().sort((a, b) => a - b)[Math.floor(hs.length / 2)]
    let flat = hs.filter(h => Math.abs(h - mid) <= 4).length / hs.length
    console.info(`[spawn_village] деревня ${id}: равнина ${Math.round(share * 100)}%, ровно ${Math.round(flat * 100)}%`)
    let score = share + flat; if (!best || score > best.score) best = { score: score, pos: v }
  }
  console.info(`[spawn_village] выбор равнины: ${Date.now() - t0} мс, оценка ${best ? best.score.toFixed(2) : 'нет'}`)
  return best ? best.pos : null
}

// Ровное сухое место 11×9 в 26–44 блоках от центра деревни: меньше всего перепад высот
function ivarSpot(level, cx, cz) {
  let Heightmap = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
  let best = null, bestScore = 1e9, why = { wet: 0, built: 0, steep: 0 }
  for (let r = 24; r <= 120; r += 6) for (let k = 0; k < 16; k++) {
    let a = k * Math.PI / 8, x0 = Math.floor(cx + Math.cos(a) * r), z0 = Math.floor(cz + Math.sin(a) * r)
    let hs = [], wet = false, built = false, nw = 0
    for (let dx = -1; dx <= 9 && !wet && !built; dx += 2) for (let dz = -1; dz <= 7; dz += 2) {
      level.getChunk((x0 + dx) >> 4, (z0 + dz) >> 4)
      // без листвы; стволы деревьев не в счёт — площадку всё равно расчистят
      let h = level.getHeight(Heightmap.MOTION_BLOCKING_NO_LEAVES, x0 + dx, z0 + dz)
      let top = String(level.getBlock(x0 + dx, h - 1, z0 + dz).id)
      while (/_log|_wood|mushroom_block/.test(top) && h > 0) { h--; top = String(level.getBlock(x0 + dx, h - 1, z0 + dz).id) }
      if (/lava/.test(top)) { wet = true; break }
      if (/water|ice/.test(top)) { nw++; if (nw > 5) { wet = true; break } }  // немного воды — фундамент её засыплет
      if (/plank|cobble|brick|glass|door|fence|path|hay|bed|wool|stairs|slab|bell|crafting|farmland/.test(top)) { built = true; break }
      hs.push(h)
    }
    if (wet) { why.wet++; continue }
    if (built) { why.built++; continue }
    hs.sort((a, b) => a - b)
    let mid = hs[Math.floor(hs.length / 2)], spread = hs[hs.length - 1] - hs[0]
    let score = spread * 10 + r / 10
    if (spread > 6) { why.steep++; continue }
    if (spread > 2) score += 100   // склон годится только если ровного места нет вовсе: дом врезается в холм
    // из двери (она смотрит на юг) должен быть виден луг: там во вступлении рвётся разлом
    for (let dz = 9; dz <= 30 && score < bestScore; dz += 3) for (let dx = 1; dx <= 8; dx += 3) {
      level.getChunk((x0 + dx) >> 4, (z0 + dz) >> 4)
      let h = level.getHeight(Heightmap.MOTION_BLOCKING_NO_LEAVES, x0 + dx, z0 + dz)
      if (h > mid + 2) score += 8; else if (h < mid - 5 || /water/.test(String(level.getBlock(x0 + dx, h - 1, z0 + dz).id))) score += 4
    }
    if (score < bestScore) { bestScore = score; best = [x0, mid - 1, z0] }
  }
  if (!best) console.warn('[spawn_village] дом Ивара: вода ' + why.wet + '' + ', постройки ' + why.built + ', круто ' + why.steep)
  return best
}
function ivarBuild(server, x, y, z) {
  server.runCommandSilent(`execute in minecraft:overworld positioned ${x} ${y} ${z} run function latun:ivar_house`)
  server.runCommandSilent(`setworldspawn ${x + 4} ${y + 1} ${z + 3}`)
  server.runCommandSilent('gamerule spawnRadius 0')
  server.persistentData.putIntArray('tm_ivar_house', [x, y, z])
  console.info(`[spawn_village] дом Ивара: ${x} ${y} ${z}`)
}
// Оператор: /ivarhouse — поставить дом Ивара у ног (для уже начатого мира) и перенести туда спавн
ServerEvents.commandRegistry(event => {
  const { commands: C } = event
  event.register(C.literal('ivarhouse').requires(s => s.hasPermission(2))
    // /ivarhouse auto — найти ровное место у точки спавна (деревни) и поставить дом там
    .then(C.literal('auto').executes(ctx => {
      let server = ctx.source.server, level = server.overworld(), sp = level.getSharedSpawnPos()
      let spot = ivarSpot(level, sp.getX(), sp.getZ())
      if (!spot) { ctx.source.sendSystemMessage(Text.of('§cРовного места рядом не нашлось.')); return 0 }
      ivarBuild(server, spot[0], spot[1], spot[2])
      ctx.source.sendSystemMessage(Text.of(`§7Дом Ивара: ${spot[0]} ${spot[1]} ${spot[2]}`))
      return 1
    }))
    .executes(ctx => {
    let p = ctx.source.player; if (!p) return 0
    ivarBuild(ctx.source.server, Math.floor(p.x) - 4, Math.floor(p.y) - 1, Math.floor(p.z) - 3)
    p.tell(Text.of('§7Дом Ивара построен вокруг тебя, спавн перенесён в него.'))
    return 1
  }))
})
