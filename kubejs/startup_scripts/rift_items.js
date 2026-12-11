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
  // Порча разлома — верхний слой мёртвой земли. Пульсирует, слабо светится, копается лопатой, ничего не даёт.
  event.create('rift_blight')
    .displayName('Rift Blight')
    .soundType('sculk')
    .hardness(1.2).resistance(3)
    .noDrops()
    .lightLevel(0.2)
    .mapColor('color_purple')
    .tagBlock('minecraft:mineable/shovel')
  // Кора разлома — так умирает камень: угольная корка с тлеющими трещинами.
  event.create('rift_crust').displayName('Rift Crust').soundType('deepslate').hardness(2.5).resistance(6)
    .noDrops().lightLevel(0.15).mapColor('color_black').requiresTool(true).tagBlock('minecraft:mineable/pickaxe')
  // Пепел разлома — так умирают песок, снег и гравий: зола с искрами.
  event.create('rift_ash').displayName('Rift Ash').soundType('sand').hardness(0.6)
    .noDrops().mapColor('color_gray').tagBlock('minecraft:mineable/shovel')
  // Прорастание — кристаллы-«потоки энергии», которыми разлом прорастает сквозь мёртвую землю.
  event.create('rift_growth').displayName('Rift Growth').soundType('amethyst_cluster').hardness(1.0)
    .noDrops().noCollision().notSolid().defaultCutout().lightLevel(0.6).box(2, 0, 2, 14, 13, 14, true)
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
