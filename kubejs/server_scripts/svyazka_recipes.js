// ═══ Связка: рецепты ═══
// Правило: каждая важная вещь берёт деталь у соседнего ремесла. Осколок разлома — общий клей латуни и эфира.
// Замысел — ЕДИНЫЙ_МИР.md, часть 5. Урон и стихии — мод «Пульт», пакет svyazka. Живая часть — svyazka.js.

ServerEvents.recipes(event => {
  const SH = 'kubejs:rift_shard', K = n => 'kubejs:svyazka/' + n
  const swap = (id, json) => { event.remove({ id: id }); event.custom(json).id(K(id.split(':')[1].replace(/\//g, '_'))) }
  const shaped = (out, n, pattern, key, type) => ({ type: type || 'minecraft:crafting_shaped', category: 'misc', pattern: pattern, key: key, result: { id: out, count: n } })
  const I = x => x[0] == '#' ? { tag: x.substring(1) } : { item: x }

  // ── миры и техника ──
  // Лес × Create: ремень из чешуи наги, шестерни из живокорня
  event.shaped('8x create:belt_connector', ['KNK'], { K: 'minecraft:dried_kelp', N: 'twilightforest:naga_scale' }).id(K('belt_naga'))
  event.shaped('6x create:cogwheel', ['LSL'], { L: 'twilightforest:liveroot', S: 'create:shaft' }).id(K('cogwheel_liveroot'))
  // Рай × Aeronautics: гравитит сам тянет вверх
  event.custom({ type: 'create:mixing', heat_requirement: 'heated',
    ingredients: [I('aether:enchanted_gravitite'), I('#c:nuggets/zinc'), I('#c:nuggets/zinc'), { type: 'neoforge:tag', tag: 'c:water', amount: 1000 }],
    results: [{ id: 'aeronautics:levitite_blend', amount: 1000 }] }).id(K('levitite_gravitite'))
  // Рай × Iron's и Ars: амброзий — свет и исток
  event.shaped('irons_spellbooks:holy_rune', ['AAA', 'ARA', 'AAA'], { A: 'aether:ambrosium_block', R: 'irons_spellbooks:blank_rune' }).id(K('holy_rune_ambrosium'))
  event.custom({ type: 'ars_nouveau:imbuement', input: I('aether:ambrosium_shard'), output: { count: 1, id: 'ars_nouveau:source_gem' }, pedestalItems: [], source: 250 }).id(K('source_gem_ambrosium'))
  // Ice and Fire × IE: драконья сталь в дуговой печи
  ;['fire', 'ice', 'lightning'].forEach(d => event.custom({ type: 'immersiveengineering:arc_furnace', input: I('#c:ingots/steel'), additives: [I(`iceandfire:${d}_dragon_blood`)],
    results: [{ item: `iceandfire:dragonsteel_${d}_ingot` }], time: 600, energy: 307200 }).id(K('arc_dragonsteel_' + d)))
  // Cataclysm × Mekanism: нагрудник МекаКостюма не собрать без победы над Игнисом
  swap('mekanism:mekasuit_bodyarmor', shaped('mekanism:mekasuit_bodyarmor', 1, ['PCP', 'G#G', 'AEA'], { '#': I('minecraft:netherite_chestplate'), A: I('#c:pellets/polonium'),
    C: I('#c:circuits/ultimate'), E: I('mekanism:basic_induction_cell'), P: I('mekanism:hdpe_sheet'), G: I('cataclysm:ignitium_ingot') }))

  // ── техника и магия ──
  // AE2 × Ars: процессоры на истоке — путь мага, без прессов из метеорита
  ;[['logic', '#c:ingots/gold'], ['calculation', 'ae2:certus_quartz_crystal'], ['engineering', '#c:gems/diamond']].forEach(r => event.custom({ type: 'ars_nouveau:enchanting_apparatus',
    keepNbtOfReagent: false, reagent: I('ae2:silicon'), pedestalItems: [I(r[1]), I('#c:dusts/redstone'), I('#c:gems/source')], result: { count: 1, id: `ae2:${r[0]}_processor` }, sourceCost: 500 }).id(K('source_' + r[0] + '_processor')))
  // IE × Malum: проклятый сердечник для рельсотрона
  event.custom({ type: 'malum:spirit_infusion', input: { count: 4, item: 'immersiveengineering:stick_steel' }, extraInputs: [{ count: 1, item: SH }], result: { count: 4, id: 'kubejs:cursed_slug' },
    spirits: [{ type: 'malum:wicked', count: 4 }, { type: 'malum:eldritch', count: 1 }] }).id(K('cursed_slug'))
  // Mystical Agriculture × разломы: семена четвёртого яруса и выше просят осколок
  try {
    let CR = Java.loadClass('com.blakebr0.mysticalagriculture.registry.CropRegistry').getInstance(), RL = Java.loadClass('net.minecraft.resources.ResourceLocation'), n = 0
    event.forEachRecipe({ type: 'mysticalagriculture:infusion' }, r => {
      let id = String(r.getId()); if (id.indexOf('mysticalagriculture:seed/infusion/') != 0) return
      let j = JSON.parse(String(r.json)), crop = CR.getCropById(RL.parse(String(j.input.crop || 'x:x'))); if (!crop || crop.getTier().getValue() < 4) return
      let k = j.ingredients.findIndex(x => x.component == 'material'); if (k < 0) return
      j.ingredients[k] = { item: SH }; event.remove({ id: id }); event.custom(j).id(K('seed_' + id.split('/').pop())); n++
    })
    console.info('[svyazka] семян с осколком: ' + n)
  } catch (e) { console.error('[svyazka] семена: ' + e) }
  // Draconic × миры: пробуждённое ядро просит Рай, Лес и Cataclysm
  swap('draconicevolution:components/awakened_core', { type: 'draconicevolution:fusion_crafting', totalEnergy: 1000000, techLevel: 'wyvern', catalyst: { tag: 'c:nether_stars' },
    ingredients: ['draconicevolution:wyvern_core', 'draconicevolution:wyvern_core', 'aether:enchanted_gravitite', 'twilightforest:fiery_ingot', 'cataclysm:ignitium_ingot',
      '#c:ingots/draconium_awakened', 'draconicevolution:wyvern_core', 'draconicevolution:wyvern_core'].map(x => ({ ingredient: I(x), consume: true })), result: { id: 'draconicevolution:awakened_core', count: 1 } })

  // ── оружие и вещи ──
  // Simply Swords × миры: заготовка + трофей босса + осколок = именной клинок
  const SOUL = [['twilightforest:naga_trophy', 'toxic_longsword'], ['twilightforest:lich_trophy', 'soulstealer'], ['twilightforest:minoshroom_trophy', 'bramblethorn'], ['twilightforest:hydra_trophy', 'brimstone_claymore'],
    ['twilightforest:knight_phantom_trophy', 'shadowsting'], ['twilightforest:ur_ghast_trophy', 'gloampiercer'], ['twilightforest:alpha_yeti_trophy', 'frostfall'], ['twilightforest:snow_queen_trophy', 'icewhisper'],
    ['iceandfire:fire_dragon_heart', 'emberblade'], ['iceandfire:lightning_dragon_heart', 'thunderbrand'], ['iceandfire:hydra_heart', 'the_devourer'],
    ['cataclysm:essence_of_the_storm', 'stormscale'], ['cataclysm:ignitium_ingot', 'sunfire'], ['cataclysm:cursium_ingot', 'soulrender'], ['born_in_chaos_v1:lifestealer_bone', 'soulkeeper'],
    ['born_in_chaos_v1:fangofthe_hound_leader', 'bloodwake'], ['born_in_chaos_v1:nightmare_claw', 'dreadwhisper'], ['mowziesmobs:ice_crystal', 'whisperwind']]
  SOUL.forEach(r => event.custom({ type: 'minecraft:smithing_transform', template: I(SH), base: I('#latun:blade_blank'), addition: I(r[0]), result: { id: 'simplyswords:' + r[1], count: 1 } }).id(K('blade_' + r[1])))
  // Relics × разломы: осколок учит реликвию
  event.shapeless('2x relics:relic_experience_bottle', [SH, 'minecraft:glass_bottle', 'minecraft:glass_bottle', '#c:gems/lapis']).id(K('relic_bottle'))
  // Рюкзаки × три пути: железо листами (пресс Create или молот IE), магнит на катушке IE, рюкзак в рюкзаке — с камнем духов
  swap('sophisticatedbackpacks:iron_backpack', shaped('sophisticatedbackpacks:iron_backpack', 1, ['IPI', 'PBP', 'IPI'], { I: I('#c:ingots/iron'), P: I('#c:plates/iron'), B: I('sophisticatedbackpacks:backpack') }, 'sophisticatedbackpacks:backpack_upgrade'))
  swap('sophisticatedbackpacks:magnet_upgrade', shaped('sophisticatedbackpacks:magnet_upgrade', 1, ['EIE', 'IPI', 'C L'], { E: I('#c:ender_pearls'), I: I('#c:ingots/iron'), P: I('sophisticatedbackpacks:pickup_upgrade'),
    C: I('immersiveengineering:wirecoil_copper'), L: I('#c:gems/lapis') }, 'sophisticatedcore:upgrade_next_tier'))
  swap('sophisticatedbackpacks:inception_upgrade', shaped('sophisticatedbackpacks:inception_upgrade', 1, ['ESE', 'DBD', 'EDE'], { E: I('occultism:spirit_attuned_gem'), S: I('#c:nether_stars'), D: I('#c:gems/diamond'), B: I('sophisticatedbackpacks:upgrade_base') }))
  // Камни перемещения × разломы
  swap('waystones:waystone', shaped('waystones:waystone', 1, [' S ', 'SWS', 'ORO'], { S: I('minecraft:stone_bricks'), W: I('waystones:warp_stone'), O: I('minecraft:obsidian'), R: I(SH) }))

  // ── одна жуткая руна и одна сфера (Discerning the Eldritch), чужие меняются на них ──
  ;['somakespells:eldritch_rune', 'somakespells:eldritch_upgrade_orb', 'hazennstuff:crafting/runes/eldritch_rune', 'hazennstuff:crafting/upgrade_orbs/eldritch_upgrade_orb',
    'hazennstuff:crafting/materials/eldritch_rune_to_dte', 'hazennstuff:crafting/materials/eldritch_rune_to_hns', 'hazennstuff:crafting/materials/steel_nugget'].forEach(id => event.remove({ id: id }))
  ;['rune', 'upgrade_orb'].forEach(t => ['somakespells', 'hazennstuff'].forEach(m => event.shapeless(`discerning_the_eldritch:eldritch_${t}`, [`${m}:eldritch_${t}`]).id(K(`eldritch_${t}_${m}`))))
})

// ═══ Слово и Письмо: Iron's и Ars не растут друг без друга ═══
// Первые книги обоих модов свободны. Дальше Письму нужны руны и чернила, а Слову — исток и эссенции.
ServerEvents.recipes(event => {
  const K = n => 'kubejs:efir/' + n, I = x => x[0] == '#' ? { tag: x.substring(1) } : { item: x }
  const book = (tier, ings) => { event.remove({ id: `ars_nouveau:${tier}_book_upgrade` })
    event.custom({ type: 'ars_nouveau:book_upgrade', category: 'misc', ingredients: ings.map(I), result: { id: `ars_nouveau:${tier}_spell_book`, count: 1 } }).id(K(tier + '_book')) }
  book('apprentice', ['ars_nouveau:novice_spell_book', '#c:obsidians', '#c:gems/diamond', '#c:gems/diamond', 'minecraft:quartz_block', 'minecraft:quartz_block', '#c:rods/blaze',
    'irons_spellbooks:arcane_rune', 'irons_spellbooks:uncommon_ink'])
  book('archmage', ['ars_nouveau:apprentice_spell_book', '#c:ender_pearls', '#c:ender_pearls', '#c:gems/emerald', 'minecraft:totem_of_undying', 'minecraft:nether_star', 'ars_nouveau:wilden_tribute',
    'irons_spellbooks:cooldown_rune', 'irons_spellbooks:epic_ink'])

  // вещь Iron's → [новая сетка, деталь Ars]. Остальное в рецепте не меняем, запись книги берём из самого рецепта
  const WORD = { diamond_spell_book: [['DHS', 'TET', 'DHS'], 'source_gem_block'], netherite_spell_book: [['TNT', 'BRB', 'SLS'], 'conjuration_essence'], dragonskin_spell_book: [['DSD', 'DRD', 'DOD'], 'abjuration_essence'],
    ice_spell_book: [['VVV', 'MRM', 'CSC'], 'water_essence'], druidic_spell_book: [['ZSC', 'HRA', 'CGZ'], 'earth_essence', 'Z'], upgrade_orb: [['ISI', 'CXC', 'ISI'], 'source_gem_block'] }
  let done = {}
  Object.keys(WORD).forEach(n => { let w = WORD[n], part = { item: 'ars_nouveau:' + w[1] }
    event.forEachRecipe({ id: 'irons_spellbooks:' + n }, r => { let j = JSON.parse(String(r.json)), sym = w[2] || 'S'
      if (n == 'upgrade_orb') { j.key.X = j.key.S }  // S был мифрилом
      j.pattern = w[0]; j.key[sym] = part; event.remove({ id: 'irons_spellbooks:' + n }); event.custom(j).id(K(n)); done[n] = 1 })
    let seq = 'irons_spellbooks:sequenced_assembly/' + n
    event.forEachRecipe({ id: seq }, r => { let j = JSON.parse(String(r.json)), last = j.sequence.length - 1, t = j.sequence[last].ingredients[0]
      j.sequence.splice(last, 0, { type: 'create:deploying', ingredients: [t, part], results: j.sequence[last].results }); event.remove({ id: seq }); event.custom(j).id(K('line_' + n)); done['line_' + n] = 1 }) })
  console.info('[svyazka] слово и письмо: ' + Object.keys(done).join(', '))
})
