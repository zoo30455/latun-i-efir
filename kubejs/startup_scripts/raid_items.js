// Предметы рейдов: печати призыва рейдовых боссов, трофеи и знак защитника (ночные осады).
// Логика — в server_scripts/raids.js. Названия — в assets/kubejs/lang.

StartupEvents.registry('item', event => {
  event.create('raid_seal_1').texture('minecraft:item/heart_of_the_sea').glow(true).maxStackSize(16).rarity('uncommon')
  event.create('raid_seal_2').texture('minecraft:item/ender_eye').glow(true).maxStackSize(16).rarity('rare')
  event.create('raid_seal_3').texture('minecraft:item/nether_star').glow(true).maxStackSize(16).rarity('epic')
  event.create('raid_trophy').texture('minecraft:item/amethyst_shard').glow(true).rarity('rare')
  event.create('siege_badge').texture('minecraft:item/iron_nugget').rarity('uncommon')
})
