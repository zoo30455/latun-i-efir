// Immersive Engineering ↔ остальная техника.
// Из коробки: Create дробит руды IE, дробилка IE перерабатывает руды Mekanism (осмий, олово),
// Almost Unified (плагин almostunified_ie) объединяет металлы. Mekanism не знает руд IE —
// добавляем обогащение (×2, как у его собственных руд) и измельчение сырья.

ServerEvents.recipes(event => {
  const metals = ['nickel', 'aluminum']
  metals.forEach(m => {
    event.custom({
      type: 'mekanism:enriching',
      input: { count: 1, tag: `c:ores/${m}` },
      output: { count: 2, id: `immersiveengineering:dust_${m}` }
    }).id(`kubejs:ie/enriching/${m}_ore`)
    event.custom({
      type: 'mekanism:crushing',
      input: { count: 1, tag: `c:raw_materials/${m}` },
      output: { count: 1, id: `immersiveengineering:dust_${m}` }
    }).id(`kubejs:ie/crushing/raw_${m}`)
    event.custom({
      type: 'mekanism:crushing',
      input: { count: 1, tag: `c:ingots/${m}` },
      output: { count: 1, id: `immersiveengineering:dust_${m}` }
    }).id(`kubejs:ie/crushing/${m}_ingot`)
  })
})
