// ═══ Ночи Разлома: каждую ночь к игрокам приходит босс, и с каждой ночью — сильнее ═══
//
// На закате (12300 тиков) к каждому игроку в обычном мире (группе игроков рядом — один босс на всех)
// выходит босс в 24–32 блоках. Счётчик ночей общий на сервер: ночь N сильнее ночи N-1 —
// больше здоровья и урона, каждые 6 ночей на одного босса больше.
// По сюжету «Разлом отвечает на вашу силу»: КОГО присылают, зависит от числа разных боссов,
// которых игроки уже победили (любых, не только ночных). Ярус = min(ярус по ночам, ярус по победам).
// На рассвете выжившие боссы уходят. За убийство — опыт, растущий с номером ночи.
//
// Управление (оператор): /bossnight — статус; on / off; set <ночь>; now — призвать прямо сейчас.

let BN = {
  START: 12300,           // закат: в кровать ещё не лечь (можно с 12542), так что ночь не проспать
  DAWN: 23000,
  GROUP: 64,              // игроки ближе этого — одна группа, один босс
  // [с какой ночи, сколько разных боссов надо победить, набор боссов]
  TIERS: [
    [1,  0, ['born_in_chaos_v1:dire_hound_leader', 'born_in_chaos_v1:fallen_chaos_knight', 'born_in_chaos_v1:sir_pumpkinhead',
             'panascraftrpgmod:ice_bear']],
    [4,  1, ['born_in_chaos_v1:lord_pumpkinhead', 'born_in_chaos_v1:supreme_bonescaller', 'born_in_chaos_v1:krampus',
             'mowziesmobs:ferrous_wroughtnaut', 'block_factorys_bosses:yeti', 'block_factorys_bosses:pirate_captain',
             'panascraftrpgmod:golem_king', 'panascraftrpgmod:pumpking_lord', 'panascraftrpgmod:wendingo']],
    [8,  3, ['irons_spellbooks:dead_king', 'mowziesmobs:frostmaw', 'cataclysm:ender_guardian', 'cataclysm:ancient_remnant',
             'block_factorys_bosses:underworld_knight', 'panascraftrpgmod:demon_general', 'panascraftrpgmod:echo_king',
             'panascraftrpgmod:t_rex', 'panascraftrpgmod:cursed_beast']],
    [13, 6, ['cataclysm:ignis', 'cataclysm:netherite_monstrosity', 'cataclysm:maledictus', 'cataclysm:the_harbinger',
             'block_factorys_bosses:infernal_dragon', 'panascraftrpgmod:demonic_king', 'panascraftrpgmod:lava_god',
             'panascraftrpgmod:void_dragon']],
  ],
  // кого считаем «настоящим боссом» для прогресса (первая победа над каждым видом)
  BOSSES: ['twilightforest:naga', 'twilightforest:lich', 'twilightforest:minoshroom', 'twilightforest:hydra',
           'twilightforest:knight_phantom', 'twilightforest:ur_ghast', 'twilightforest:alpha_yeti', 'twilightforest:snow_queen',
           'aether:slider', 'aether:valkyrie_queen', 'aether:sun_spirit', 'minecraft:wither', 'minecraft:ender_dragon',
           'minecraft:elder_guardian', 'minecraft:warden', 'iceandfire:fire_dragon', 'iceandfire:ice_dragon',
           'iceandfire:lightning_dragon', 'iceandfire:dread_lich', 'mowziesmobs:umvuthi', 'mowziesmobs:sculptor',
           'cataclysm:the_leviathan', 'cataclysm:scylla', 'block_factorys_bosses:kraken', 'block_factorys_bosses:sandworm',
           'oddities:queen_of_orchid', 'panascraftrpgmod:ice_lord', 'panascraftrpgmod:furacas',
           'panascraftrpgmod:the_silence_death', 'panascraftrpgmod:lava_lord', 'panascraftrpgmod:skeleton_god',
           'panascraftrpgmod:abomination', 'panascraftrpgmod:the_queen_of_the_abyss', 'panascraftrpgmod:the_chaos'],
}

let bnPick = arr => arr[Math.floor(Math.random() * arr.length)]
let BN_HEIGHTMAP = null
try { BN_HEIGHTMAP = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types').MOTION_BLOCKING_NO_LEAVES } catch (e) { }

function bnSurface(level, x, z, fallback) {
  if (!BN_HEIGHTMAP) return fallback
  try { return level.getHeight(BN_HEIGHTMAP, Math.floor(x), Math.floor(z)) } catch (e) { return fallback }
}
function bnSlain(server) {
  let raw = String(server.persistentData.getString('bn_slain') || '')
  return raw ? raw.split(',') : []
}
function bnTierIndex(server, night) {
  let slain = bnSlain(server).length, idx = 0
  BN.TIERS.forEach((t, i) => { if (night >= t[0] && slain >= t[1]) idx = i })
  return idx
}
function bnPool(server, night) { return BN.TIERS[bnTierIndex(server, night)][2] }
let BN_ALL = {}
BN.TIERS.forEach(t => t[2].forEach(id => BN_ALL[id] = true))
BN.BOSSES.forEach(id => BN_ALL[id] = true)
// сила ночи: множители к базовым здоровью/урону босса, число боссов, эффекты
function bnPower(night) {
  return {
    hp: 0.10 * (night - 1),                       // +10% здоровья за ночь
    dmg: 0.05 * (night - 1),                      // +5% урона за ночь
    count: Math.min(1 + Math.floor((night - 1) / 6), 3),   // ещё один босс каждые 6 ночей, максимум 3
    resist: night >= 20 ? 1 : night >= 10 ? 0 : -1,          // сопротивление I с 10-й, II с 20-й
  }
}
function bnName(id) { let s = id.split(':'); return `entity.${s[0]}.${s[1]}` }

function bnSpawnBoss(server, level, night, cx, cy, cz) {
  let id = bnPick(bnPool(server, night))
  let pw = bnPower(night)
  let ang = Math.random() * Math.PI * 2, r = 24 + Math.random() * 8
  let x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r
  let y = Math.max(bnSurface(level, x, z, cy), cy - 10)
  let dim = String(level.dimension)
  let name = `[{"text":"Ночь Разлома ${night}: ","color":"dark_red","bold":true},{"translate":"${bnName(id)}","color":"gold","bold":false}]`
  server.runCommandSilent(`execute in ${dim} run summon ${id} ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)} ` +
    `{PersistenceRequired:1b,Tags:["bn_boss","bn_fresh"],CustomName:'${name}',CustomNameVisible:1b}`)
  let sel = '@e[tag=bn_fresh]'
  server.runCommandSilent(`execute in ${dim} run attribute ${sel.replace(']', ',limit=1]')} minecraft:generic.max_health modifier add kubejs:bossnight_hp ${pw.hp.toFixed(2)} add_multiplied_base`)
  server.runCommandSilent(`execute in ${dim} run attribute ${sel.replace(']', ',limit=1]')} minecraft:generic.attack_damage modifier add kubejs:bossnight_dmg ${pw.dmg.toFixed(2)} add_multiplied_base`)
  server.runCommandSilent(`execute in ${dim} run attribute ${sel.replace(']', ',limit=1]')} minecraft:generic.follow_range base set 64`)
  if (pw.resist >= 0) server.runCommandSilent(`execute in ${dim} run effect give ${sel} minecraft:resistance infinite ${pw.resist} true`)
  let hp = 0
  level.getEntities().forEach(e => {
    if (!e.tags.contains('bn_fresh')) return
    e.removeTag('bn_fresh')
    e.addTag('bn_night_' + night)
    try { e.setHealth(e.getMaxHealth()); hp = Math.round(e.getMaxHealth()) } catch (err) { }
  })
  server.runCommandSilent(`execute in ${dim} run particle minecraft:explosion_emitter ${x.toFixed(1)} ${(y + 1).toFixed(1)} ${z.toFixed(1)} 0 0 0 0 1 force`)
  server.runCommandSilent(`execute in ${dim} run playsound minecraft:entity.wither.spawn hostile @a ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)} 4 0.7`)
  return { id: id, hp: hp }
}

function bnStartNight(server, night) {
  let level = server.overworld()
  let players = level.getPlayers().filter(p => !p.isSpectator() && !p.isCreative())
  if (!players.length) return false
  // группы игроков: один «якорь» на каждую кучку в радиусе GROUP
  let anchors = []
  players.forEach(p => {
    if (!anchors.some(a => (a.x - p.x) * (a.x - p.x) + (a.z - p.z) * (a.z - p.z) < BN.GROUP * BN.GROUP)) anchors.push(p)
  })
  let pw = bnPower(night)
  players.forEach(p => {
    server.runCommandSilent(`title ${p.username} times 10 60 20`)
    server.runCommandSilent(`title ${p.username} subtitle {"text":"Разлом отвечает на вашу силу. Кто-то уже идёт.","color":"gray"}`)
    server.runCommandSilent(`title ${p.username} title {"text":"Ночь Разлома ${night}","color":"dark_red","bold":true}`)
  })
  // боссы уходят на ближайшем рассвете (23000), даже если ночь проспали и время перескочило
  let dt = level.getDayTime(), d = Math.floor(dt / 24000)
  server.persistentData.putLong('bn_expire', (dt % 24000 < BN.DAWN ? d : d + 1) * 24000 + BN.DAWN)
  server.persistentData.putBoolean('bn_active', true)
  server.scheduleInTicks(80, () => {
    anchors.forEach(a => {
      for (let i = 0; i < pw.count; i++) {
        let b = bnSpawnBoss(server, level, night, a.x, a.y, a.z)
        server.tell(Text.of(`§4☠ Ночь Разлома ${night}.§c К ${a.username} идёт `).append(Text.translate(bnName(b.id)).gold())
          .append(Text.of(b.hp ? `§7 (${b.hp} ед. здоровья)` : '')))
      }
    })
  })
  return true
}

ServerEvents.tick(event => {
  let server = event.server
  if (server.tickCount % 20 != 0) return
  let pd = server.persistentData
  if (!pd.getBoolean('bn_on')) return  // Ночи боссов выключены по умолчанию (09.12); включить: /bossnight on
  let level = server.overworld()
  let dt = level.getDayTime()
  let t = dt % 24000, day = Math.floor(dt / 24000)
  let diff = String(level.getDifficulty()).toLowerCase()

  if (t >= BN.START && t < BN.DAWN && pd.getLong('bn_last_day') != day + 1 && diff != 'peaceful') {
    pd.putLong('bn_last_day', day + 1)
    let night = pd.getInt('bn_night') + 1
    if (bnStartNight(server, night)) pd.putInt('bn_night', night)
  }
  // рассвет: выжившие боссы уходят (проверяем только в окне рассвета и только если кто-то призван)
  if (pd.getBoolean('bn_active') && dt >= pd.getLong('bn_expire')) {
    pd.putBoolean('bn_active', false)
    let gone = 0
    server.getAllLevels().forEach(lv => lv.getEntities().forEach(e => {
      if (e.tags.contains('bn_boss') && !e.tags.contains('bn_stay')) { e.discard(); gone++ }
    }))
    if (gone) server.tell(Text.of(`§eРассвет. Гости Разлома отступили в трещины (${gone}).`))
  }
})

// прогресс «силы»: первая победа игроков над каждым видом босса
EntityEvents.death(event => {
  let ent = event.entity
  let id = String(ent.getEncodeId ? ent.getEncodeId() : ent.type)
  if (!BN_ALL[id]) return
  let src = event.source, killer = null
  try { killer = src.player || src.actual } catch (e) { }
  if (!killer || !killer.isPlayer()) return
  let slain = bnSlain(event.server)
  if (slain.indexOf(id) >= 0) return
  slain.push(id)
  event.server.persistentData.putString('bn_slain', slain.join(','))
    event.server.tell(Text.of(`§5Разлом запомнил вашу победу.§7 Повержено разных боссов: §e${slain.length}`))
})

EntityEvents.death(event => {
  let ent = event.entity
  if (!ent.tags.contains('bn_boss') || ent.tags.contains('bn_dead')) return
  ent.addTag('bn_dead')
  let night = 1
  ent.tags.forEach(tg => { let m = String(tg).match(/^bn_night_(\d+)$/); if (m) night = parseInt(m[1]) })
  let players = event.level.getPlayers().filter(p => (p.x - ent.x) * (p.x - ent.x) + (p.z - ent.z) * (p.z - ent.z) < 64 * 64)
  players.forEach(p => p.giveExperiencePoints(100 + 50 * night))
  event.server.tell(Text.of(`§a§lБосс ночи ${night} повержен!§r§a Опыт получили: ${players.map(p => p.username).join(', ') || 'никто'}.`))
})

ServerEvents.commandRegistry(event => {
  let C = event.commands
  let IntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')
  let status = ctx => {
    let pd = ctx.source.server.persistentData
    let n = pd.getInt('bn_night'), pw = bnPower(n + 1)
    ctx.source.sendSystemMessage(Text.of(`§6Ночи Разлома: ${pd.getBoolean('bn_off') ? '§cвыключены' : '§aвключены'}§6. ` +
      `Прошло ночей: §e${n}§6, повержено разных боссов: §e${bnSlain(ctx.source.server).length}§6. Следующая — ночь §e${n + 1}§6: ярус ${bnTierIndex(ctx.source.server, n + 1) + 1}/4, здоровье +${Math.round(pw.hp * 100)}%, урон +${Math.round(pw.dmg * 100)}%, боссов: ${pw.count}.`))
    return 1
  }
  event.register(C.literal('bossnight').requires(s => s.hasPermission(2))
    .executes(status)
    .then(C.literal('on').executes(ctx => { ctx.source.server.persistentData.putBoolean('bn_on', true); return status(ctx) }))
    .then(C.literal('off').executes(ctx => { ctx.source.server.persistentData.putBoolean('bn_on', false); return status(ctx) }))
    .then(C.literal('set').then(C.argument('night', IntArg.integer(1, 10000)).executes(ctx => {
      ctx.source.server.persistentData.putInt('bn_night', Math.max(0, IntArg.getInteger(ctx, 'night') - 1))
      return status(ctx)
    })))
    .then(C.literal('now').executes(ctx => {
      let server = ctx.source.server, pd = server.persistentData
      let night = pd.getInt('bn_night') + 1
      if (bnStartNight(server, night)) pd.putInt('bn_night', night)
      return 1
    })))
})
