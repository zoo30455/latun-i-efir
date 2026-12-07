// Связка Twilight Forest и Apotheosis с техникой и магией.
// Принцип: автоматизировать то, что в оригинале крафтится вручную, и дать технике
// обычный бонус переработки. Прогрессию боссов не трогаем: трофеи и материалы
// боссов (Twilight Forest, Cataclysm) пойдут в балансную правку после теста.

ServerEvents.recipes(event => {
  // ── Twilight Forest ──────────────────────────────────────────────

  // Огненный слиток: в оригинале огненная кровь/слёзы + железо на верстаке.
  // Смешивание Create с нагревом позволяет автоматизировать.
  event.custom({
    type: 'create:mixing',
    heat_requirement: 'heated',
    ingredients: [{ tag: 'twilightforest:fiery_vial' }, { tag: 'c:ingots/iron' }],
    results: [{ id: 'twilightforest:fiery_ingot', count: 1 }]
  }).id('kubejs:twilight/mixing/fiery_ingot')

  // Сырое железное дерево: живокорень + сырое железо + золотой самородок → 2 (как в оригинале).
  event.custom({
    type: 'create:mixing',
    ingredients: [{ item: 'twilightforest:liveroot' }, { item: 'minecraft:raw_iron' }, { tag: 'c:nuggets/gold' }],
    results: [{ id: 'twilightforest:raw_ironwood', count: 2 }]
  }).id('kubejs:twilight/mixing/raw_ironwood')

  // Рыцарский металл: обогатитель Mekanism даёт 2 слитка из связки осколков брони
  // (в печи — 1), как бонус переработки руд.
  event.custom({
    type: 'mekanism:enriching',
    input: { count: 1, item: 'twilightforest:armor_shard_cluster' },
    output: { count: 2, id: 'twilightforest:knightmetal_ingot' }
  }).id('kubejs:twilight/enriching/knightmetal')

  // Дробилка Create: связка осколков → слиток + шанс второго.
  event.custom({
    type: 'create:crushing',
    ingredients: [{ item: 'twilightforest:armor_shard_cluster' }],
    processing_time: 300,
    results: [{ id: 'twilightforest:knightmetal_ingot', count: 1 }, { id: 'twilightforest:knightmetal_ingot', chance: 0.5 }]
  }).id('kubejs:twilight/crushing/knightmetal')

  // Факельные ягоды → светокаменная пыль.
  event.custom({
    type: 'create:crushing',
    ingredients: [{ item: 'twilightforest:torchberries' }],
    processing_time: 100,
    results: [{ id: 'minecraft:glowstone_dust', count: 2 }, { id: 'minecraft:glowstone_dust', chance: 0.25 }]
  }).id('kubejs:twilight/crushing/torchberries')

  // Магия: эссенция сверлильщика (моб Сумеречного леса) в огне духов Occultism
  // превращается в эссенцию волшебства Iron's.
  event.custom({
    type: 'occultism:spirit_fire',
    ingredient: { item: 'twilightforest:borer_essence' },
    result: { count: 2, id: 'irons_spellbooks:arcane_essence' }
  }).id('kubejs:twilight/spirit_fire/borer_essence')

  // ── Apotheosis ───────────────────────────────────────────────────

  // Таинственный металлолом (от разбора снаряжения) можно переплавить на дробилке Create:
  // железные самородки и шанс пыли самоцветов.
  event.custom({
    type: 'create:crushing',
    ingredients: [{ item: 'apotheosis:mysterious_scrap_metal' }],
    processing_time: 200,
    results: [{ id: 'minecraft:iron_nugget', count: 6 }, { id: 'apotheosis:gem_dust', chance: 0.3 }]
  }).id('kubejs:apotheosis/crushing/scrap_metal')
})
