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
    let tag = TagKey.create(Registries.STRUCTURE, RL.parse('kubejs:spawn_village'))
    let pos = level.findNearestMapStructure(tag, level.getSharedSpawnPos(), 150, false)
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
  } catch (e) {
    console.error('[spawn_village] ' + e)
  }
})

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
