// ═══ Рейды: рейдовые боссы по печатям + ночные осады деревень и баз ═══
// Предметы — startup_scripts/raid_items.js. Квесты — глава «Рейды» (quests-src/chapters/50_raids.py).
//
// РЕЙДОВЫЕ БОССЫ. Печать призыва (I/II/III) вызывает случайного босса своего яруса — усиленного
// (много здоровья, сила, сопротивление) и со случайными «чертами». У каждого яруса общий на сервер
// откат по игровым дням (идёт, только пока сервер работает): нельзя убить десять раз за вечер.
// Лут: родной лут босса + личная добыча каждому участнику рядом + рейдовые трофеи.
//
// НОЧНЫЕ ОСАДЫ. С наступлением ночи (с 4-го дня) с шансом начинается осада: если игрок в деревне
// (3+ жителя рядом) или у своей точки возрождения, к нему идут 3 волны нежити, в последней — вожак.
// Победа — знаки защитника (для печати I) и опыт. На рассвете остатки орды отступают.

let RAID = {
  // день = 24000 тиков (20 минут игры)
  1: { cd: 3, hp: 1.0, guard: 3, affixes: 1, effects: [['minecraft:strength', 0]], trophies: [1, 1], rolls: 2, rare: 0.05,
       bosses: [['mowziesmobs:ferrous_wroughtnaut', 450], ['born_in_chaos_v1:lord_pumpkinhead', 420],
                ['born_in_chaos_v1:supreme_bonescaller', 400], ['born_in_chaos_v1:krampus', 450],
                ['block_factorys_bosses:yeti', 500], ['panascraftrpgmod:golem_king', 450], ['panascraftrpgmod:pumpking_lord', 450]] },
  2: { cd: 5, hp: 1.0, guard: 4, affixes: 2, effects: [['minecraft:strength', 0], ['minecraft:resistance', 0]], trophies: [2, 3], rolls: 3, rare: 0.07,
       bosses: [['irons_spellbooks:dead_king', 900], ['mowziesmobs:umvuthi', 900],
                ['mowziesmobs:frostmaw', 900], ['cataclysm:ender_guardian', 1000],
                ['block_factorys_bosses:underworld_knight', 1000], ['panascraftrpgmod:demon_general', 900], ['panascraftrpgmod:echo_king', 900]] },
  3: { cd: 7, hp: 1.0, guard: 5, affixes: 2, effects: [['minecraft:strength', 1], ['minecraft:resistance', 0]], trophies: [3, 5], rolls: 4, rare: 0.10,
       bosses: [['cataclysm:ignis', 1600], ['cataclysm:netherite_monstrosity', 1800], ['cataclysm:maledictus', 1500],
                ['block_factorys_bosses:infernal_dragon', 1800], ['panascraftrpgmod:demonic_king', 1700], ['panascraftrpgmod:lava_god', 1700]] },
}

// Черты рейдового босса.
let AFFIXES = [
  { id: 'furious',  name: 'Яростный',      effects: [['minecraft:speed', 1], ['minecraft:strength', 1]] },
  { id: 'armored',  name: 'Бронированный', attrs: [['minecraft:generic.armor', 20], ['minecraft:generic.armor_toughness', 10]] },
  { id: 'summoner', name: 'Призыватель',   tag: 'tm_summoner' },
  { id: 'vampiric', name: 'Кровожадный',   effects: [['minecraft:regeneration', 1]] },
]

// Личная добыча: [id, мин, макс, вес]
let LOOT = {
  1: [['minecraft:diamond', 3, 5, 10], ['minecraft:netherite_scrap', 1, 2, 6], ['irons_spellbooks:arcane_essence', 4, 8, 10],
      ['irons_spellbooks:upgrade_orb', 1, 1, 6], ['apotheosis:gem_dust', 8, 16, 10], ['born_in_chaos_v1:dark_metal_ingot', 2, 4, 8],
      ['minecraft:golden_apple', 2, 3, 6], ['apotheosis:sigil_of_socketing', 1, 1, 4], ['theurgy:mercury_shard', 8, 16, 6]],
  2: [['minecraft:diamond', 6, 10, 8], ['minecraft:netherite_scrap', 2, 3, 8], ['apotheosis:gem_dust', 16, 32, 8],
      ['cataclysm:ancient_metal_ingot', 2, 4, 6], ['cataclysm:black_steel_ingot', 2, 4, 6], ['apotheosis:sigil_of_socketing', 1, 2, 6],
      ['minecraft:enchanted_golden_apple', 1, 1, 2], ['SCHOOL_ORB', 1, 1, 8], ['psi:psigem', 1, 2, 4]],
  3: [['minecraft:netherite_ingot', 1, 2, 8], ['cataclysm:witherite_ingot', 1, 2, 6], ['cataclysm:cursium_ingot', 1, 1, 4],
      ['apotheosis:sigil_of_enhancement', 1, 1, 6], ['SCHOOL_ORB', 1, 2, 8], ['minecraft:enchanted_golden_apple', 1, 2, 4],
      ['apotheosis:gem_dust', 32, 64, 8], ['cataclysm:ignitium_ingot', 1, 2, 4]],
}
let RARE = {
  1: ['minecraft:totem_of_undying', 'apotheosis:sigil_of_enhancement'],
  2: ['minecraft:totem_of_undying', 'irons_spellbooks:cooldown_upgrade_orb', 'mowziesmobs:wrought_helmet'],
  3: ['apotheosis:sigil_of_supremacy', 'mowziesmobs:earthrend_gauntlet', 'mowziesmobs:sol_visage'],
}
let SCHOOL_ORBS = ['fire', 'ice', 'lightning', 'holy', 'ender', 'blood', 'evocation', 'nature', 'mana', 'protection']
  .map(s => `irons_spellbooks:${s}_upgrade_orb`)

// Орда осад по прогрессу (день мира).
let SIEGE_POOL = [
  ['minecraft:zombie', 'minecraft:husk', 'minecraft:skeleton', 'minecraft:spider',
   'born_in_chaos_v1:decaying_zombie', 'born_in_chaos_v1:bone_imp'],
  ['born_in_chaos_v1:barrel_zombie', 'born_in_chaos_v1:zombie_lumberjack', 'born_in_chaos_v1:skeleton_thrasher',
   'born_in_chaos_v1:dread_hound', 'born_in_chaos_v1:zombie_clown', 'born_in_chaos_v1:decrepit_skeleton',
   'block_factorys_bosses:crossbow_pirate', 'block_factorys_bosses:pirate_rook', 'block_factorys_bosses:frozen_skeleton',
   'panascraftrpgmod:skeleton_wolf'],
  ['born_in_chaos_v1:zombie_bruiser', 'born_in_chaos_v1:nightmare_stalker', 'cataclysm:draugr',
   'cataclysm:royal_draugr', 'cataclysm:elite_draugr',
   'block_factorys_bosses:flaming_skeleton_guard_sword', 'block_factorys_bosses:flaming_skeleton_guard_fireball',
   'block_factorys_bosses:soul_knight_wither_skeleton', 'panascraftrpgmod:gargoyle', 'panascraftrpgmod:speeder_mutant_zombie'],
]
let SIEGE_LEADER = ['born_in_chaos_v1:barrel_zombie', 'born_in_chaos_v1:zombie_bruiser', 'born_in_chaos_v1:dire_hound_leader']

// ── утилиты ──────────────────────────────────────────────────────────
let rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
let pick = arr => arr[Math.floor(Math.random() * arr.length)]
let DAY = 24000
let HEIGHTMAP = null
try { HEIGHTMAP = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types').MOTION_BLOCKING_NO_LEAVES } catch (e) { }

function gameTime(server) { return server.overworld().getDayTime() }
function dist2(a, x, y, z) { let dx = a.x - x, dy = a.y - y, dz = a.z - z; return dx * dx + dy * dy + dz * dz }
function playersNear(level, x, y, z, r) { return level.getPlayers().filter(p => dist2(p, x, y, z) <= r * r) }
function surfaceY(level, x, z, fallback) {
  if (!HEIGHTMAP) return fallback
  try { return level.getHeight(HEIGHTMAP, Math.floor(x), Math.floor(z)) } catch (e) { return fallback }
}
function entityName(id) { let s = id.split(':'); return `entity.${s[0]}.${s[1]}` }
function nbtList(arr) { return '[' + arr.join(',') + ']' }

// summon через команду: так надёжно ставятся имя, атрибуты, эффекты и теги одной строкой.
function summon(server, level, id, x, y, z, opts) {
  let parts = ['PersistenceRequired:1b']
  if (opts.tags) parts.push('Tags:' + nbtList(opts.tags.map(t => `"${t}"`)))
  if (opts.name) parts.push(`CustomName:'${opts.name}'`, 'CustomNameVisible:1b')
  if (opts.attrs && opts.attrs.length) parts.push('attributes:' + nbtList(opts.attrs.map(a => `{id:"${a[0]}",base:${a[1]}d}`)))
  if (opts.health) parts.push(`Health:${opts.health}f`)
  if (opts.effects && opts.effects.length) parts.push('active_effects:' + nbtList(opts.effects.map(e =>
    `{id:"${e[0]}",amplifier:${e[1]}b,duration:-1,show_particles:0b}`)))
  let dim = String(level.dimension)
  server.runCommandSilent(`execute in ${dim} run summon ${id} ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)} {${parts.join(',')}}`)
}

function weighted(table) {
  let total = 0
  table.forEach(r => total += r[3])
  let roll = Math.random() * total
  for (let r of table) { roll -= r[3]; if (roll <= 0) return r }
  return table[0]
}

// ── печати призыва ───────────────────────────────────────────────────
function useSeal(event, tier) {
  let player = event.player, server = event.server, level = event.level
  let cfg = RAID[tier]
  let pd = server.persistentData
  let key = `tm_raid_cd_${tier}`
  let now = gameTime(server)
  let ready = pd.getLong(key)
  if (now < ready) {
    let min = Math.ceil((ready - now) / 1200)
    player.tell(Text.of(`§5Печать холодна.§7 Рейды яруса ${tier} снова откроются через §e${min} мин§7 игрового времени.`))
    return
  }
  if (pd.getBoolean('tm_raid_active_' + tier)) {
    player.tell(Text.of('§7Рейдовый босс этого яруса уже где-то в мире. Сначала одолейте его.'))
    return
  }
  pd.putLong(key, now + cfg.cd * DAY)
  pd.putBoolean('tm_raid_active_' + tier, true)
  if (!player.isCreative()) event.item.shrink(1)

  // точка призыва — 7 блоков перед игроком, на поверхности
  let yaw = player.yRot * Math.PI / 180
  let x = player.x - Math.sin(yaw) * 7, z = player.z + Math.cos(yaw) * 7
  let y = Math.max(surfaceY(level, x, z, player.y), player.y - 3)
  let dim = String(level.dimension)

  server.runCommandSilent(`execute in ${dim} run playsound minecraft:entity.wither.spawn hostile @a ${x} ${y} ${z} 3 0.6`)
  server.runCommandSilent(`execute in ${dim} run particle minecraft:reverse_portal ${x} ${y + 1} ${z} 1 2 1 0.2 400 force`)
  server.tell(Text.of(`§5§l⚠ Рейд яруса ${tier}!§r§d ${player.username} сломал печать призыва. Земля дрожит…`))

  server.scheduleInTicks(60, () => spawnRaidBoss(server, level, tier, x, y, z))
}

function spawnRaidBoss(server, level, tier, x, y, z) {
    let cfg = RAID[tier]
    let dim = String(level.dimension)
    let bossDef = pick(cfg.bosses), id = bossDef[0], baseHp = bossDef[1]
    let party = Math.max(1, playersNear(level, x, y, z, 64).length)
    let hp = Math.round(baseHp * cfg.hp * (1 + 0.5 * (party - 1)))
    let affixes = []
    let pool = AFFIXES.slice()
    for (let i = 0; i < cfg.affixes && pool.length; i++) affixes.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])

    let attrs = [['minecraft:generic.max_health', hp], ['minecraft:generic.knockback_resistance', 1],
                   ['minecraft:generic.follow_range', 64]]
    let effects = cfg.effects.slice()
    let tags = ['tm_raid', `tm_raid_t${tier}`]
    affixes.forEach(a => {
      if (a.attrs) a.attrs.forEach(v => attrs.push(v))
      if (a.effects) effects = effects.filter(e => !a.effects.some(n => n[0] == e[0])).concat(a.effects)
      if (a.tag) tags.push(a.tag)
    })
    // У ванили потолок здоровья 1024: излишек переводим в «Сопротивление» (каждый уровень −20% урона).
    let realHp = Math.min(hp, 1024)
    if (hp > 1024) {
      let need = Math.min(2, Math.ceil((1 - 1024 / hp) / 0.2) - 1)
      let cur = effects.filter(e => e[0] == 'minecraft:resistance')
      let lvl = Math.max(need, cur.length ? cur[0][1] : -1)
      effects = effects.filter(e => e[0] != 'minecraft:resistance').concat([['minecraft:resistance', lvl]])
      attrs[0] = ['minecraft:generic.max_health', realHp]
    }
    let title = affixes.map(a => a.name).join(' ')
    let name = `[{"text":"[Рейд] ","color":"dark_red","bold":true},{"text":"${title} ","color":"gold","bold":false},{"translate":"${entityName(id)}","color":"gold","bold":false}]`
    summon(server, level, id, x, y, z, { tags: tags, name: name, attrs: attrs, health: realHp, effects: effects })
    server.runCommandSilent(`execute in ${dim} run particle minecraft:explosion_emitter ${x} ${y + 1} ${z} 0 0 0 0 1 force`)
    for (let i = 0; i < cfg.guard; i++) {
      let gx = x + rnd(-4, 4), gz = z + rnd(-4, 4)
      summon(server, level, pick(SIEGE_POOL[Math.min(tier, 2)]), gx, surfaceY(level, gx, gz, y), gz, { tags: ['tm_raid_guard'] })
    }
    server.tell(Text.of(`§6Явился рейдовый босс: §c${title}§6 (≈${hp} ед. здоровья). Удачи!`))
}

// Команда оператора (отладка и «ивенты» вручную): /tmraid 1|2|3 — босс у ваших ног, /tmraid siege — осада
ServerEvents.commandRegistry(event => {
  let C = event.commands
  let at = (ctx, fn) => { let src = ctx.source, pos = src.position; fn(src.server, src.level, pos.x(), pos.y(), pos.z()); return 1 }
  let root = C.literal('tmraid').requires(s => s.hasPermission(2))
  let tierCmd = t => C.literal(String(t)).executes(ctx => at(ctx, (server, level, x, y, z) => spawnRaidBoss(server, level, t, x, y, z)))
  root = root.then(tierCmd(1)).then(tierCmd(2)).then(tierCmd(3))
  root = root.then(C.literal('siege').executes(ctx => at(ctx, (server, level, x, y, z) => {
    SIEGE = { x: x, y: y, z: z, wave: 0, next: server.tickCount + 20, where: 'вас', players: 1 }
  })))
  event.register(root)
})

ItemEvents.rightClicked('kubejs:raid_seal_1', e => { useSeal(e, 1); e.cancel() })  // cancel() прерывает обработчик — только в конце
ItemEvents.rightClicked('kubejs:raid_seal_2', e => { useSeal(e, 2); e.cancel() })  // cancel() прерывает обработчик — только в конце
ItemEvents.rightClicked('kubejs:raid_seal_3', e => { useSeal(e, 3); e.cancel() })  // cancel() прерывает обработчик — только в конце

// ── смерть рейдового босса: добыча каждому участнику ────────────────
EntityEvents.death(event => {
  let ent = event.entity
  let tags = ent.tags
  if (tags.contains('tm_siege')) return
  if (!tags.contains('tm_raid') || tags.contains('tm_raid_dead')) return
  ent.addTag('tm_raid_dead')  // некоторые боссы «умирают» дважды (фазы) — награда только раз
  let tier = tags.contains('tm_raid_t3') ? 3 : tags.contains('tm_raid_t2') ? 2 : 1
  let cfg = RAID[tier]
  let server = event.server
  server.persistentData.putBoolean('tm_raid_active_' + tier, false)
  let party = playersNear(event.level, ent.x, ent.y, ent.z, 64)
  party.forEach(p => {
    let got = []
    let tr = rnd(cfg.trophies[0], cfg.trophies[1])
    p.give(Item.of('kubejs:raid_trophy', tr)); got.push(`трофей ×${tr}`)
    for (let i = 0; i < cfg.rolls; i++) {
      let r = weighted(LOOT[tier])
      let id = r[0] == 'SCHOOL_ORB' ? pick(SCHOOL_ORBS) : r[0]
      p.give(Item.of(id, rnd(r[1], r[2])))
    }
    if (Math.random() < cfg.rare) {
      let id = pick(RARE[tier])
      p.give(Item.of(id, 1))
      server.tell(Text.of(`§6✦ ${p.username} получает редкую добычу рейда!`))
    }
    p.giveExperiencePoints(500 * tier)
  })
  server.tell(Text.of(`§a§lРейд яруса ${tier} пройден!§r§a Добыча роздана ${party.length} участникам.`))
})

// ── черта «Призыватель»: свита на 66% и 33% здоровья + сброс зависшего рейда ─
ServerEvents.tick(event => {
  let server = event.server
  if (server.tickCount % 40 != 0) return
  // нет рейдов — незачем перебирать всех сущностей всех миров
  if (![1, 2, 3].some(n => server.persistentData.getBoolean('tm_raid_active_' + n))) return
  let seen = { 1: false, 2: false, 3: false }
  server.getAllLevels().forEach(level => {
    level.getEntities().forEach(ent => {
      let tags = ent.tags
      if (!tags.contains('tm_raid')) return
      let tier = tags.contains('tm_raid_t3') ? 3 : tags.contains('tm_raid_t2') ? 2 : 1
      seen[tier] = true
      if (!tags.contains('tm_summoner')) return
      let frac = ent.health / ent.maxHealth
      let stage = frac < 0.33 ? 2 : frac < 0.66 ? 1 : 0
      let done = tags.contains('tm_wave2') ? 2 : tags.contains('tm_wave1') ? 1 : 0
      if (stage > done) {
        ent.addTag('tm_wave' + stage)
        for (let i = 0; i < 2 + tier; i++) {
          let gx = ent.x + rnd(-5, 5), gz = ent.z + rnd(-5, 5)
          summon(server, level, pick(SIEGE_POOL[Math.min(tier, 2)]), gx, surfaceY(level, gx, gz, ent.y), gz, { tags: ['tm_raid_guard'] })
        }
        server.tell(Text.of('§c Рейдовый босс зовёт подмогу!'))
      }
    })
  })
  // если босс выгрузился/исчез — не блокировать ярус навсегда (раз в минуту)
  if (server.tickCount % 1200 == 0) {
    let pd = server.persistentData
    for (let t of [1, 2, 3]) {
      if (pd.getBoolean('tm_raid_active_' + t) && !seen[t]) {
        let miss = pd.getInt('tm_raid_miss_' + t) + 1
        if (miss >= 10) { pd.putBoolean('tm_raid_active_' + t, false); pd.putInt('tm_raid_miss_' + t, 0) }
        else pd.putInt('tm_raid_miss_' + t, miss)
      } else pd.putInt('tm_raid_miss_' + t, 0)
    }
  }
})

// ── ночные осады ─────────────────────────────────────────────────────
let SIEGE = null  // { x, y, z, wave, next, players, ended }

function siegeTarget(level, players) {
  // приоритет: игрок в деревне (3+ жителя рядом), иначе — у своей точки возрождения
  let villagers = level.getEntities().filter(e => {
    let id = e.getEncodeId()
    return id && String(id).indexOf('villager') >= 0
  })
  for (let p of players) {
    let n = villagers.filter(v => dist2(v, p.x, p.y, p.z) < 48 * 48).length
    if (n >= 3) return { p: p, where: 'деревню' }
  }
  for (let p of players) {
    let rp = p.getRespawnPosition()
    if (rp && dist2(p, rp.getX(), rp.getY(), rp.getZ()) < 48 * 48) return { p: p, where: 'ваш дом' }
  }
  return null
}

function spawnWave(server, level, s) {
  let day = Math.floor(level.getDayTime() / DAY)
  // третий пул (драугры, гаргульи) — только после 3 разных побеждённых боссов: один лишь возраст мира орду не раздувает
  let slainRaw = String(server.persistentData.getString('bn_slain') || ''), slain = slainRaw ? slainRaw.split(',').length : 0
  let tierMax = day < 10 ? 0 : day < 25 || slain < 3 ? 1 : 2
  let count = Math.min(3 + Math.floor(day / 8), 9) + 2 * (s.players - 1)
  let ang = Math.random() * Math.PI * 2
  let cx = s.x + Math.cos(ang) * 28, cz = s.z + Math.sin(ang) * 28
  for (let i = 0; i < count; i++) {
    let pool = SIEGE_POOL[rnd(0, tierMax)]
    let x = cx + rnd(-5, 5), z = cz + rnd(-5, 5)
    summon(server, level, pick(pool), x, surfaceY(level, x, z, s.y), z,
      { tags: ['tm_siege'], attrs: [['minecraft:generic.follow_range', 48]] })
  }
  if (s.wave == 3) {
    let x = cx, z = cz
    summon(server, level, SIEGE_LEADER[tierMax], x, surfaceY(level, x, z, s.y), z, {
      tags: ['tm_siege'], name: '{"text":"Вожак осады","color":"red","bold":true}',
      attrs: [['minecraft:generic.follow_range', 64], ['minecraft:generic.knockback_resistance', 0.6]],
      effects: [['minecraft:strength', 0], ['minecraft:resistance', 0], ['minecraft:glowing', 0]] })
  }
  server.runCommandSilent(`execute in minecraft:overworld run playsound minecraft:event.raid.horn hostile @a ${s.x} ${s.y} ${s.z} 4 0.8`)
  server.tell(Text.of(`§c☠ Волна ${s.wave}/3 идёт на ${s.where}!`))
}

function siegeAlive(level) {
  let n = 0
  level.getEntities().forEach(e => { if (e.tags.contains('tm_siege') && e.isAlive()) n++ })
  return n
}

ServerEvents.tick(event => {
  let server = event.server
  if (server.tickCount % 20 != 0) return
  let level = server.overworld()
  let t = level.getDayTime() % DAY
  let day = Math.floor(level.getDayTime() / DAY)
  let pd = server.persistentData

  // начало ночи: решаем, будет ли осада
  if (!SIEGE && t >= 13000 && t < 14000 && pd.getLong('tm_siege_day') != day + 1) {
    pd.putLong('tm_siege_day', day + 1)
    if (day < 3 || String(level.getDifficulty()) == 'PEACEFUL' || String(level.getDifficulty()) == 'peaceful') return
    let chance = day % 8 == 0 ? 0.6 : 0.25  // полнолуние — чаще
    if (Math.random() > chance) return
    let players = level.getPlayers().filter(p => !p.isSpectator() && !p.isCreative())
    let target = siegeTarget(level, players)
    if (!target) return
    let p = target.p
    SIEGE = { x: p.x, y: p.y, z: p.z, wave: 0, next: server.tickCount + 200, where: target.where,
              players: Math.max(1, playersNear(level, p.x, p.y, p.z, 64).length) }
    server.tell(Text.of(`§4§lНочь неспокойна.§r§c Из темноты слышен вой: орда идёт на ${target.where}! Готовьтесь — 10 секунд.`))
    return
  }
  if (!SIEGE) return

  // рассвет: остатки отступают
  if (t < 13000 || t > 23000) {
    server.runCommandSilent('kill @e[tag=tm_siege]')
    server.tell(Text.of('§eРассвет. Остатки орды отступили во тьму.'))
    playersNear(level, SIEGE.x, SIEGE.y, SIEGE.z, 80).forEach(p => p.give(Item.of('kubejs:siege_badge', 1)))
    SIEGE = null
    return
  }
  if (SIEGE.wave < 3 && server.tickCount >= SIEGE.next) {
    SIEGE.wave++
    SIEGE.next = server.tickCount + 20 * 75
    spawnWave(server, level, SIEGE)
    return
  }
  if (SIEGE.wave == 3 && server.tickCount > SIEGE.next - 20 * 60 && siegeAlive(level) == 0) {
    let party = playersNear(level, SIEGE.x, SIEGE.y, SIEGE.z, 80)
    party.forEach(p => {
      p.give(Item.of('kubejs:siege_badge', rnd(2, 3)))
      p.give(Item.of('minecraft:emerald', rnd(4, 8)))
      p.giveExperiencePoints(150)
    })
    server.tell(Text.of(`§a§lОсада отбита!§r§a ${SIEGE.where == 'деревню' ? 'Деревня спасена — жители этого не забудут.' : 'Дом устоял.'}`))
    SIEGE = null
  }
})

// ── рецепты ──────────────────────────────────────────────────────────
ServerEvents.recipes(event => {
  // Печать I — знаки защитника с осад + обе половины ремесла
  event.shapeless('kubejs:raid_seal_1', ['2x kubejs:siege_badge', 'create:brass_ingot', 'irons_spellbooks:arcane_essence', 'minecraft:ender_pearl'])
    .id('kubejs:raids/seal_1')
  // Печать II — трофеи + сталь Mekanism + камень истока Ars + душевная сталь Malum
  event.shapeless('kubejs:raid_seal_2', ['3x kubejs:raid_trophy', 'mekanism:alloy_reinforced', 'ars_nouveau:source_gem',
    'malum:soul_stained_steel_ingot', 'minecraft:ender_eye']).id('kubejs:raids/seal_2')
  // Печать III — много трофеев + звезда Незера + атомный сплав + пси-самоцвет
  event.shapeless('kubejs:raid_seal_3', ['6x kubejs:raid_trophy', 'minecraft:nether_star', 'mekanism:alloy_atomic', 'psi:psigem'])
    .id('kubejs:raids/seal_3')
  // Обмен трофеев (лут «на заказ», но дорого)
  event.shapeless('apotheosis:sigil_of_socketing', ['4x kubejs:raid_trophy']).id('kubejs:raids/trophy_socketing')
  event.shapeless('minecraft:totem_of_undying', ['8x kubejs:raid_trophy']).id('kubejs:raids/trophy_totem')
  event.shapeless('apotheosis:sigil_of_enhancement', ['12x kubejs:raid_trophy']).id('kubejs:raids/trophy_enhancement')
})
