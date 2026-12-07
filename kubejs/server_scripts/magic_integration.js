// Связка магических модов между собой и с техникой (Create, Mekanism).
// Что уже было из коробки: Iron's ↔ Create (Create Wizardry + create_compat), Malum ↔ Create.
// Здесь добавляем то, чего не хватало: Mekanism для магических руд, Create для иесния,
// и перекрёстные рецепты Ars Nouveau ↔ Iron's ↔ Malum ↔ Occultism.

ServerEvents.recipes(event => {
  const enrich = (input, output, count, name) =>
    event.custom({
      type: 'mekanism:enriching',
      input: Object.assign({ count: 1 }, input),
      output: { count: count, id: output }
    }).id(`kubejs:magic/enriching/${name}`)

  const crush = (input, output, count, name) =>
    event.custom({
      type: 'mekanism:crushing',
      input: Object.assign({ count: 1 }, input),
      output: { count: count, id: output }
    }).id(`kubejs:magic/crushing/${name}`)

  // ── 1. Mekanism перерабатывает магические руды ─────────────────────
  // Обогатитель даёт двойной выход, как и для обычных руд Mekanism.
  enrich({ tag: 'c:ores/silver' }, 'occultism:silver_dust', 2, 'silver_ore')
  enrich({ item: 'occultism:iesnium_ore' }, 'occultism:iesnium_dust', 2, 'iesnium_ore')
  enrich({ item: 'occultism:iesnium_ore_natural' }, 'occultism:iesnium_dust', 2, 'iesnium_ore_natural')
  enrich({ item: 'irons_spellbooks:mithril_ore' }, 'irons_spellbooks:raw_mithril', 2, 'mithril_ore')
  enrich({ item: 'irons_spellbooks:deepslate_mithril_ore' }, 'irons_spellbooks:raw_mithril', 2, 'deepslate_mithril_ore')
  enrich({ item: 'malum:soulstone_ore' }, 'malum:crushed_soulstone', 3, 'soulstone_ore')
  enrich({ item: 'malum:deepslate_soulstone_ore' }, 'malum:crushed_soulstone', 3, 'deepslate_soulstone_ore')
  enrich({ item: 'malum:brilliant_stone' }, 'malum:crushed_brilliance', 3, 'brilliant_stone')
  enrich({ item: 'malum:brilliant_deepslate' }, 'malum:crushed_brilliance', 3, 'brilliant_deepslate')
  enrich({ item: 'malum:blazing_quartz_ore' }, 'malum:blazing_quartz', 3, 'blazing_quartz_ore')
  enrich({ item: 'malum:cthonic_gold_ore' }, 'malum:cthonic_gold_fragment', 6, 'cthonic_gold_ore')

  // Дробитель: сырьё → измельчённое (как у Create, но без шанса).
  crush({ item: 'malum:raw_soulstone' }, 'malum:crushed_soulstone', 1, 'raw_soulstone')
  crush({ item: 'malum:raw_brilliance' }, 'malum:crushed_brilliance', 1, 'raw_brilliance')
  crush({ item: 'occultism:raw_iesnium' }, 'occultism:iesnium_dust', 1, 'raw_iesnium')
  crush({ tag: 'c:ingots/iesnium' }, 'occultism:iesnium_dust', 1, 'iesnium_ingot')
  crush({ tag: 'c:ingots/silver' }, 'occultism:silver_dust', 1, 'silver_ingot')

  // ── 2. Create перерабатывает иесний (у Occultism нет своей совместимости) ──
  for (const ore of ['occultism:iesnium_ore', 'occultism:iesnium_ore_natural']) {
    event.custom({
      type: 'create:crushing',
      ingredients: [{ item: ore }],
      processing_time: 350,
      results: [
        { id: 'occultism:raw_iesnium', count: 1 },
        { id: 'occultism:raw_iesnium', chance: 0.75 },
        { id: 'create:experience_nugget', chance: 0.75 },
        { id: 'occultism:otherstone', chance: 0.12 }
      ]
    }).id(`kubejs:magic/create_crushing/${ore.split(':')[1]}`)
  }

  // ── 3. Ars Nouveau ↔ Iron's Spells ↔ Create ────────────────────────
  // Камень истока можно сварить в нагретом миксере из аметиста и эссенции волшебства.
  event.custom({
    type: 'create:mixing',
    heat_requirement: 'heated',
    ingredients: [
      { tag: 'c:gems/amethyst' },
      { item: 'irons_spellbooks:arcane_essence' }
    ],
    results: [{ id: 'ars_nouveau:source_gem', count: 1 }]
  }).id('kubejs:magic/create_mixing_source_gem')

  // Камера наполнения Ars: камень истока + духи Malum → эссенция волшебства Iron's.
  event.custom({
    type: 'ars_nouveau:imbuement',
    input: { tag: 'c:gems/source' },
    output: { count: 4, id: 'irons_spellbooks:arcane_essence' },
    pedestalItems: [
      { item: 'malum:arcane_spirit' },
      { item: 'malum:arcane_spirit' },
      { tag: 'c:gems/lapis' }
    ],
    source: 500
  }).id('kubejs:magic/imbuement_arcane_essence')

  // ── 4. Occultism ↔ Ars / Iron's ────────────────────────────────────
  // Духовный огонь превращает камень истока в эссенция волшебства.
  event.custom({
    type: 'occultism:spirit_fire',
    ingredient: { tag: 'c:gems/source' },
    result: { count: 2, id: 'irons_spellbooks:arcane_essence' }
  }).id('kubejs:magic/spirit_fire_arcane_essence')

  // Чарующий аппарат Ars делает настроенный на духов камень Occultism без духовного огня.
  event.custom({
    type: 'ars_nouveau:enchanting_apparatus',
    keepNbtOfReagent: false,
    reagent: { tag: 'c:gems/diamond' },
    pedestalItems: [
      { tag: 'c:gems/source' },
      { item: 'occultism:otherworld_essence' },
      { tag: 'c:gems/source' },
      { item: 'occultism:otherworld_essence' }
    ],
    result: { count: 1, id: 'occultism:spirit_attuned_gem' },
    sourceCost: 1000
  }).id('kubejs:magic/apparatus_spirit_attuned_gem')

  // ── 5. Malum ↔ Occultism / Iron's ──────────────────────────────────
  // Вливание духов: серебро Occultism + эссенция волшебства → освящённое золото Malum
  // (альтернатива кварцу).
  event.custom({
    type: 'malum:spirit_infusion',
    input: { count: 1, item: 'minecraft:gold_ingot' },
    extraInputs: [
      { count: 2, tag: 'c:ingots/silver' },
      { count: 2, item: 'irons_spellbooks:arcane_essence' }
    ],
    result: { count: 1, id: 'malum:hallowed_gold_ingot' },
    spirits: [
      { type: 'malum:sacred', count: 2 },
      { type: 'malum:arcane', count: 1 }
    ]
  }).id('kubejs:magic/infusion_hallowed_gold_silver')

  // Вливание духов: иесний + жуткие духи → мифрил Iron's (поздняя альтернатива шахте).
  event.custom({
    type: 'malum:spirit_infusion',
    input: { count: 1, tag: 'c:ingots/iesnium' },
    extraInputs: [
      { count: 4, item: 'irons_spellbooks:arcane_essence' },
      { count: 1, tag: 'c:gems/source' }
    ],
    result: { count: 1, id: 'irons_spellbooks:mithril_scrap' },
    spirits: [
      { type: 'malum:eldritch', count: 2 },
      { type: 'malum:earthen', count: 2 }
    ]
  }).id('kubejs:magic/infusion_mithril_scrap')
})
