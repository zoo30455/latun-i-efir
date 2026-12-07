// Связка Draconic Evolution с Mekanism, Create и Ice and Fire.
// Идея: DE остаётся эндгеймом, но в него нельзя прыгнуть, минуя Mekanism и Create.

ServerEvents.recipes(event => {
  const DE = id => `draconicevolution:${id}`

  // ── 1. Переработка дракониевой руды ────────────────────────────────
  // Руда сама даёт 2–4 пыли; с шёлковым касанием её выгоднее переработать.
  event.custom({
    type: 'mekanism:enriching',
    input: { count: 1, tag: 'c:ores/draconium' },
    output: { count: 4, id: DE('draconium_dust') }
  }).id('kubejs:de/enriching_draconium_ore')

  event.custom({
    type: 'mekanism:crushing',
    input: { count: 1, tag: 'c:ingots/draconium' },
    output: { count: 1, id: DE('draconium_dust') }
  }).id('kubejs:de/crushing_draconium_ingot')

  event.custom({
    type: 'mekanism:crushing',
    input: { count: 1, tag: 'c:ingots/draconium_awakened' },
    output: { count: 1, id: DE('awakened_draconium_dust') }
  }).id('kubejs:de/crushing_awakened_ingot')

  event.custom({
    type: 'create:crushing',
    ingredients: [{ tag: 'c:ores/draconium' }],
    processing_time: 400,
    results: [
      { id: DE('draconium_dust'), count: 3 },
      { id: DE('draconium_dust'), chance: 0.5 },
      { id: 'create:experience_nugget', chance: 0.75 }
    ]
  }).id('kubejs:de/create_crushing_draconium_ore')

  // ── 2. Ранний уровень: ядро дракона и базовые машины ───────────────
  event.remove({ id: DE('components/draconium_core') })
  event.shaped(DE('draconium_core'), ['ABA', 'DCD', 'ABA'], {
    A: '#c:ingots/draconium',
    B: 'mekanism:advanced_control_circuit',
    D: 'create:precision_mechanism',
    C: '#c:gems/diamond'
  }).id('kubejs:de/draconium_core')

  event.remove({ id: DE('machines/generator') })
  event.shaped(DE('generator'), ['ABA', 'BCB', 'ADA'], {
    A: '#c:bricks/nether',
    B: '#c:ingots/iron',
    C: 'mekanism:steel_casing',
    D: DE('draconium_core')
  }).id('kubejs:de/generator')

  event.remove({ id: DE('machines/basic_crafting_injector') })
  event.shaped(DE('basic_crafting_injector'), ['ABA', 'CDC', 'CCC'], {
    A: '#c:gems/diamond',
    B: DE('draconium_core'),
    C: '#c:stones',
    D: 'create:brass_casing'
  }).id('kubejs:de/basic_crafting_injector')

  // ── 3. Уровень Виверны ─────────────────────────────────────────────
  event.remove({ id: DE('components/wyvern_core') })
  event.shaped(DE('wyvern_core'), ['ABA', 'BCB', 'AEA'], {
    A: '#c:ingots/draconium',
    B: DE('draconium_core'),
    C: '#c:nether_stars',
    E: 'mekanism:elite_control_circuit'
  }).id('kubejs:de/wyvern_core')

  event.remove({ id: DE('components/wyvern_energy_core') })
  event.shaped(DE('wyvern_energy_core'), ['ABA', 'TCT', 'ABA'], {
    A: '#c:ingots/draconium',
    B: '#c:storage_blocks/redstone',
    T: 'mekanism:energy_tablet',
    C: DE('draconium_core')
  }).id('kubejs:de/wyvern_energy_core')

  // ── 4. Дракониевый реактор: детали из эндгейма Mekanism ────────────
  event.remove({ id: DE('machines/reactor_prt_stab_frame') })
  event.shaped(DE('reactor_prt_stab_frame'), ['AAA', 'BC ', 'AAA'], {
    A: '#c:ingots/refined_obsidian',
    B: DE('wyvern_core'),
    C: '#c:ingots/draconium_awakened'
  }).id('kubejs:de/reactor_prt_stab_frame')

  event.remove({ id: DE('machines/reactor_prt_focus_ring') })
  event.shaped(DE('reactor_prt_focus_ring'), ['ABA', 'CBC', 'ABA'], {
    A: 'mekanism:alloy_atomic',
    B: '#c:gems/diamond',
    C: DE('wyvern_core')
  }).id('kubejs:de/reactor_prt_focus_ring')

  // ── 5. Связь с драконами Ice and Fire ──────────────────────────────
  // Альтернатива сердцу Эндер-дракона: сердца огненного, ледяного и грозового драконов.
  event.shapeless(DE('dragon_heart'), [
    'iceandfire:fire_dragon_heart',
    'iceandfire:ice_dragon_heart',
    'iceandfire:lightning_dragon_heart',
    '#c:nether_stars'
  ]).id('kubejs:de/dragon_heart_from_iaf')
})
