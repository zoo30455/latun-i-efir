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
  } catch (e) {
    console.error('[spawn_village] ' + e)
  }
})
