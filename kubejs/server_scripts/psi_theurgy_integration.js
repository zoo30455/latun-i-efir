// Связка Psi и Theurgy с остальной сборкой (как для других магических модов).
// Основной путь модов не трогаем (трюки CAD, алхимия Theurgy) — добавляем альтернативы через технику и магию,
// чтобы «всё было смешано»: пси-материалы можно поставить на поток в Create, а нашатырь — перерабатывать как руду.

ServerEvents.recipes(event => {
  // ── Psi ↔ Create / Iron's / Ars ────────────────────────────────────
  // Пси-пыль на потоке: нагретый миксер, редстоун + эссенция волшебства Iron's.
  event.custom({
    type: 'create:mixing',
    heat_requirement: 'heated',
    ingredients: [
      { tag: 'c:dusts/redstone' },
      { tag: 'c:dusts/redstone' },
      { item: 'irons_spellbooks:arcane_essence' }
    ],
    results: [{ id: 'psi:psidust', count: 2 }]
  }).id('kubejs:psi/create_mixing_psidust')

  // Пси-металл: перегретый миксер, золото + пси-пыль (дороже, чем вливание через CAD, зато автоматически).
  event.custom({
    type: 'create:mixing',
    heat_requirement: 'superheated',
    ingredients: [
      { tag: 'c:ingots/gold' },
      { item: 'psi:psidust' },
      { item: 'psi:psidust' }
    ],
    results: [{ id: 'psi:psimetal', count: 1 }]
  }).id('kubejs:psi/create_mixing_psimetal')

  // Пси-самоцвет в камере наполнения Ars: алмаз + пси-металл + камень истока.
  event.custom({
    type: 'ars_nouveau:imbuement',
    input: { tag: 'c:gems/diamond' },
    output: { count: 1, id: 'psi:psigem' },
    pedestalItems: [
      { item: 'psi:psimetal' },
      { item: 'psi:psimetal' },
      { tag: 'c:gems/source' }
    ],
    source: 1000
  }).id('kubejs:psi/imbuement_psigem')

  // ── Theurgy ↔ Mekanism / Create ────────────────────────────────────
  // Нашатырная руда перерабатывается как обычная: обогатитель Mekanism и дробильные колёса Create.
  for (const ore of ['theurgy:sal_ammoniac_ore', 'theurgy:deepslate_sal_ammoniac_ore']) {
    const name = ore.split(':')[1]
    event.custom({
      type: 'mekanism:enriching',
      input: { count: 1, item: ore },
      output: { count: 3, id: 'theurgy:sal_ammoniac_crystal' }
    }).id(`kubejs:theurgy/enriching/${name}`)
    event.custom({
      type: 'create:crushing',
      ingredients: [{ item: ore }],
      processing_time: 250,
      results: [
        { id: 'theurgy:sal_ammoniac_crystal', count: 2 },
        { id: 'theurgy:sal_ammoniac_crystal', chance: 0.5 },
        { id: 'create:experience_nugget', chance: 0.75 }
      ]
    }).id(`kubejs:theurgy/create_crushing/${name}`)
  }

  // Осколки ртути из духов Malum: тайный дух — «дух» вещества, как и ртуть у алхимиков.
  event.custom({
    type: 'create:mixing',
    heat_requirement: 'heated',
    ingredients: [
      { item: 'malum:arcane_spirit' },
      { tag: 'c:dusts/redstone' }
    ],
    results: [{ id: 'theurgy:mercury_shard', count: 4 }]
  }).id('kubejs:theurgy/create_mixing_mercury')
})
