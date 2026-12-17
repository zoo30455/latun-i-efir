// Связка модов: вещи, которых не хватало между ремёслами. Логика в моде «Пульт» (svyazka) и в server_scripts/svyazka*.js
StartupEvents.registry('item', event => {
  event.create('cursed_slug').texture('kubejs:item/cursed_slug').rarity('uncommon')  // снаряд рельсотрона IE × Malum
})

// Общая полка для серверных скриптов: писать прямо в global им нельзя, а внутрь этого объекта можно
global.latun = {}
