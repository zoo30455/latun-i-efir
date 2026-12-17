// ═══ Связка: живая часть ═══ разломы × камни перемещения, деревня × разломы и ремёсла, кухня × боссы, находки.

const SV_MCA = 'mca:'
function svVillagers(level, x, y, z, r) {
  let A = Java.loadClass('net.minecraft.world.phys.AABB'), V = Java.loadClass('net.conczin.mca.entity.VillagerEntityMCA')
  let out = []  // Array.from списков Java не понимает
  level.getEntitiesOfClass(V, new A(x - r, y - Math.min(r, 48), z - r, x + r, y + Math.min(r, 48), z + r)).forEach(v => { if (v.isAlive()) out.push(v) })
  return out
}
function svTime(p) { return Number(p.level.getLevelData().getGameTime()) }  // getGameTime() у самого мира KubeJS прячет
function svName(v) { return String(v.getName().getString()) }
function svPick(a) { return a[Math.floor(Math.random() * a.length)] }

// ── камень молчит рядом с открытым разломом ──
BlockEvents.rightClicked(event => {
  let id = String(event.block.id)
  if (id.indexOf('waystones:') != 0 || !/waystone|sharestone|warp_plate|portstone/.test(id) || String(event.level.dimension) != 'minecraft:overworld') return
  if (!global.latun.inRift || !global.latun.inRift(event.block.x, event.block.z)) return
  if (String(event.hand) == 'MAIN_HAND') event.player.displayClientMessage(Text.of('§5Камень молчит: рядом открыт разлом. Закрой его, и дорога вернётся.'), true)
  event.cancel()
})

// ── деревня чувствует разлом ──
const SV_FEAR = ['Ты тоже это слышал? Земля будто застонала.', 'Собака с утра не ест и смотрит в одну сторону.', 'Молоко свернулось, а утром было свежее. Это оно, да?', 'Не ходи туда без Печати, ладно?', 'Я сегодня запру дверь дважды.']
const SV_THANKS = ['%s, спасибо тебе! Наконец-то тихо.', 'Это ведь ты, %s? Дети снова играют на улице.', '%s, я видел свет над холмами. Мы твои должники.', 'Заходи на ужин, %s. Сегодня есть что отпраздновать.', 'Воздух другой стал. Спасибо, %s!']
global.latun.riftOpened = (server, rift) => {
  try {
    let vs = svVillagers(server.overworld(), rift.x, rift.y, rift.z, 160); if (!vs.length) return
    vs.slice(0, 12).forEach(v => v.getVillagerBrain().modifyMoodValue(-3))
    let v = svPick(vs)
    server.overworld().getPlayers().forEach(p => { if (p.distanceToSqr(v) < 96 * 96) p.tell(Text.of(`§7<${svName(v)}> ${svPick(SV_FEAR)}`)) })
  } catch (e) { console.error('[svyazka] деревня: ' + e) }
}
global.latun.riftClosed = (server, rift, closer) => {
  let level = server.overworld()
  try {
    let vs = svVillagers(level, rift.x, rift.y, rift.z, 160)
    vs.slice(0, 12).forEach((v, i) => {
      v.getVillagerBrain().modifyMoodValue(5); v.getVillagerBrain().getMemoriesForPlayer(closer).modHearts(4 + rift.lvl)
      if (i < 2) server.scheduleInTicks(60 + 50 * i, () => closer.tell(Text.of(`§e<${svName(v)}> §f${svPick(SV_THANKS).replace('%s', String(closer.username))}`)))
    })
  } catch (e) { console.error('[svyazka] благодарность: ' + e) }
  // Artifacts и Relics × разломы: разлом отдаёт то, что проглотил
  try {
    level.getPlayers().forEach(p => {
      let dx = p.x - rift.x, dz = p.z - rift.z; if (dx * dx + dz * dz > 48 * 48) return
      if (Math.random() < 0.15 + 0.07 * rift.lvl) svFind(p, 'artifacts:artifacts', 'Разлом выплюнул находку: ')
      if (rift.lvl >= 2 && Math.random() < 0.05 + 0.05 * rift.lvl) svFind(p, 'relics:relic', 'В осколках лежит реликвия: ')
    })
  } catch (e) { console.error('[svyazka] находки: ' + e) }
}
function svFind(p, tag, text) {
  let ids = []; Ingredient.of('#' + tag).itemIds.forEach(i => { ids.push(String(i)) }); if (!ids.length) return
  let it = Item.of(svPick(ids)); p.tell(Text.of('§d✦ ' + text).append(it.hoverName)); p.give(it)
}

// ── друг рядом помогает делом ──
// Житель, у которого к тебе 100 сердец и больше, работает с тобой: кузнецы ускоряют руки, книжники и лекари — ману, кормильцы — силы.
const SV_HELP = [[/armorer|weaponsmith|toolsmith|mason|miner/, 'minecraft:haste', 0, 'подаёт инструмент: руки работают быстрее'],
  [/cleric|librarian|cartographer/, 'ars_nouveau:mana_regen', 1, 'держит свечу и читает вслух: мана возвращается быстрее'],
  [/farmer|butcher|fisherman|shepherd|baker|cook/, 'farmersdelight:nourishment', 0, 'сунул тебе пирожок: голод подождёт'],
  [/guard|archer|fletcher|warrior|leatherworker/, 'minecraft:resistance', 0, 'прикрывает тебе спину']]
let SV_SAID = {}
PlayerEvents.tick(event => {
  let p = event.player; if (p.age % 200 != 37) return
  try {
    let vs = svVillagers(p.level, p.x, p.y, p.z, 10); if (!vs.length) return
    let day = Math.floor(p.level.getDayTime() / 24000), done = {}
    vs.forEach(v => {
      if (v.isSleeping() || v.isBaby()) return
      let job = String(v.getProfessionId()), h = SV_HELP.findIndex(x => x[0].test(job)); if (h < 0 || done[h]) return
      if (v.getVillagerBrain().getMemoriesForPlayer(p).getHearts() < 100) return
      done[h] = true; p.potionEffects.add(SV_HELP[h][1], 260, SV_HELP[h][2], true, false)
      let key = p.uuid + ':' + h; if (SV_SAID[key] == day) return
      SV_SAID[key] = day; p.tell(Text.of(`§a${svName(v)} §7${SV_HELP[h][3]}.`))
    })
  } catch (e) { if (!SV_SAID.err) { SV_SAID.err = true; console.error('[svyazka] помощь жителей: ' + e) } }
})

// ── кухня × боссы: блюдо из добычи защищает от её хозяина ──
const SV_FOOD = {
  'twilightforest:hydra_chop': ['гидры', /hydra/], 'twilightforest:meef_stroganoff': ['минотавров', /minotaur|minoshroom/],
  'iceandfire:cooked_rice_with_fire_dragon_meat': ['огненных драконов, Игниса и их родни', /fire_dragon|ignis|ignited|infernal_dragon|lava_god|fire_boss/],
  'iceandfire:cooked_rice_with_ice_dragon_meat': ['ледяных драконов, йети и Снежной королевы', /ice_dragon|yeti|snow_queen|frostmaw|ice_bear|cryomancer/],
  'iceandfire:cooked_rice_with_lightning_dragon_meat': ['грозовых драконов и Сциллы', /lightning_dragon|scylla|electromancer/],
  'cataclysm:blessed_amethyst_crab_meat': ['стражей Края и морских чудищ', /ender_guardian|ender_golem|leviathan|amethyst_crab|coral|kraken|clawdian/],
}
const SV_FOOD_TICKS = 12000
ItemEvents.foodEaten(event => {
  let p = event.player, id = String(event.item.id), f = SV_FOOD[id]; if (!f || !p || !p.isPlayer()) return
  p.persistentData.putString('latun_dish', id); p.persistentData.putLong('latun_dish_until', svTime(p) + SV_FOOD_TICKS)
  p.tell(Text.of(`§6Ты знаешь вкус врага: 10 минут удары ${f[0]} слабее на четверть.`))
})
EntityEvents.beforeHurt(event => {
  let p = event.entity; if (!p.isPlayer || !p.isPlayer()) return
  let id = String(p.persistentData.getString('latun_dish')), f = SV_FOOD[id]; if (!f) return
  if (svTime(p) > p.persistentData.getLong('latun_dish_until')) { p.persistentData.remove('latun_dish'); return }
  let a = null; try { a = event.source.actual || event.source.immediate } catch (e) { }
  if (a && f[1].test(String(a.type))) event.setDamage(event.damage * 0.75)
})
