// Разломы: ядро разлома (невидимая точка внутри разрыва), сам разрыв (рисуется item_display),
// осколки, Печати разлома I–V и Стрелка разлома.
// Логика — в server_scripts/rift.js. Названия — в assets/kubejs/lang.

StartupEvents.registry('block', event => {
  event.create('rift_core')
    .displayName('Rift Core')
    .soundType('amethyst')
    .unbreakable()
    .noDrops()
    .noItem()
    .noCollision()
    .notSolid()
    .defaultCutout()
    .noValidSpawns(true)
    .suffocating(false)
    .viewBlocking(false)
    .lightLevel(1.0)
    .box(3, 0, 3, 13, 16, 13, true)
})

StartupEvents.registry('item', event => {
  event.create('drevo_xp').texture('kubejs:item/drevo_xp').glow(true).maxStackSize(1)  // иконка награды «опыт Древа» в квестах
  event.create('rift_tear').texture('kubejs:item/rift_tear').maxStackSize(1).rarity('epic')
  event.create('rift_shard').texture('kubejs:item/rift_shard').glow(true).rarity('uncommon')
  const rar = ['uncommon', 'uncommon', 'rare', 'rare', 'epic']
  for (let n = 1; n <= 5; n++) {
    event.create('rift_seal_' + n).texture('kubejs:item/rift_seal_' + n).glow(n >= 3).maxStackSize(16).rarity(rar[n - 1])
  }
  event.create('rift_compass').texture('kubejs:item/rift_compass').maxStackSize(1).rarity('uncommon')
})
