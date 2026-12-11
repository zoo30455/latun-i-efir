StartupEvents.registry('item', event => {
  event.create('class_focus').texture('kubejs:item/class_focus').maxStackSize(1).rarity('rare').glow(true)
  // свой Фокус у каждого класса: своя текстура, модель «в руке» — assets/kubejs/models/item/focus_*.json
  ;['brass', 'aether', 'captain', 'gunner', 'seamer', 'reaper', 'spirit', 'blood', 'alchemist', 'coder', 'druid', 'tamer', 'wanderer', 'elder', 'hunter', 'atom', 'smith', 'cook'].forEach(c => event.create('focus_' + c).texture('kubejs:item/focus_' + c).maxStackSize(1).rarity('epic').glow(true))
  event.create('spice_pepper').texture('kubejs:item/spice_pepper')
  event.create('spice_salt').texture('kubejs:item/spice_salt')
})
