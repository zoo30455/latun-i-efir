// Подсказки связки: что с чем теперь работает
ItemEvents.modifyTooltips(event => {
  const t = (id, l) => event.add(id, l.map(x => Text.of('§7' + x)))
  t('kubejs:rift_shard', ['Скрепляет латунь и эфир: Печати, камни перемещения,', 'именные клинки, семена высших ярусов, опыт реликвий.'])
  t('kubejs:cursed_slug', ['Снаряд для рельсотрона. Бьёт по душе:', 'убитый им отдаёт духов Malum.'])
  t('irons_spellbooks:scroll', ['ПКМ по станку большой пушки: следующий снаряд', 'понесёт это заклинание.'])
  t('#latun:blade_blank', ['Кузнечный стол: осколок разлома + этот клинок', '+ трофей босса = именное оружие.'])
  t(/^waystones:.*(waystone|sharestone|warp_plate)$/, ['Молчит рядом с открытым разломом.'])
  t(['twilightforest:hydra_chop', 'twilightforest:meef_stroganoff', /^iceandfire:cooked_rice_with_.*_dragon_meat$/, 'cataclysm:blessed_amethyst_crab_meat'], ['Съешь перед боем: хозяин этого мяса', '10 минут бьёт тебя слабее на четверть.'])
})
