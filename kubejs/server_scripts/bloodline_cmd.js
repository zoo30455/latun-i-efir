// Затычка, пока мод MCA Bloodline с книгой для игроков не залит:
// /rod <друг> [имя рода] — основать род: ты и друг — основатели, ты — глава. Только для операторов.
// Членство в роду мод считает сам: основатели + их потомки по семейному древу MCA.
// Классы мода — один раз на весь файл (Rhino ругается на повторные const/let с теми же именами).
let RodBM = Java.loadClass('net.bloodline.mcabloodline.data.BloodlineManager')
let RodBL = Java.loadClass('net.bloodline.mcabloodline.data.Bloodline')
let RodBD = Java.loadClass('net.bloodline.mcabloodline.data.BloodlineData')
let RodUUID = Java.loadClass('java.util.UUID')
let RodLong = Java.loadClass('java.lang.Long') // время основания мод нигде не использует — 0

ServerEvents.commandRegistry(event => {
  const { commands: C, arguments: A } = event
  const StrArg = Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType')
  let found = (ctx, name) => {
    let p = ctx.source.player
    if (!p) return 0
    let step = 'начало'
    try {
    step = 'игрок'
    let t = A.PLAYER.getResult(ctx, 'friend')
    step = 'проверка'
    if (t.uuid.equals(p.uuid)) { p.tell(Text.red('Второй основатель должен быть другим игроком.')); return 0 }
    if (RodBM.bloodlineOf(p.level, p.uuid).isPresent() || RodBM.bloodlineOf(p.level, t.uuid).isPresent()) { p.tell(Text.translatable('message.mcabloodline.book.already_in_bloodline').red()); return 0 }
    if (!name) name = 'Род ' + String(p.username)
    step = 'создание рода'
    let bl = new RodBL(RodUUID.randomUUID(), name, p.uuid, t.uuid, p.uuid, null, RodLong.valueOf(0))
    step = 'запись рода'
    RodBD.get(p.server).add(bl)
    step = 'сообщение'
    p.server.tell(Text.of('§4§lОснован новый род: ' + name + '. Да не смешается кровь.'))
    return 1
    } catch (e) {
      console.error('rod (' + step + '): ' + e)
      p.tell(Text.red('Ошибка на шаге «' + step + '»: ' + e))
      return 0
    }
  }
  event.register(C.literal('rod').requires(s => s.hasPermission(2))
    .then(C.argument('friend', A.PLAYER.create(event))
      .executes(ctx => found(ctx, null))
      .then(C.argument('name', StrArg.greedyString()).executes(ctx => found(ctx, String(StrArg.getString(ctx, 'name')))))))
})

// То же через чат, чтобы не делать /reload: после «/kubejs reload server-scripts» сразу работает.
// В чат (только оператор): !род <ник друга> [имя рода]
// В KubeJS 2101 event.cancel() сразу выходит из обработчика — поэтому всё делаем в rodChat(), а глушим сообщение в конце.
function rodChat(p, msg) {
  if (!p.hasPermissions(2)) { p.tell(Text.red('Только для операторов.')); return }
  let parts = msg.split(/\s+/)
  if (parts.length < 2) { p.tell(Text.yellow('Пиши: !rod <ник друга> [имя рода]')); return }
  let step = 'игрок'
  try {
    let t = p.server.playerList.getPlayerByName(parts[1])
    if (!t) { p.tell(Text.red('Игрок ' + parts[1] + ' не в сети.')); return }
    step = 'проверка'
    if (t.uuid.equals(p.uuid)) { p.tell(Text.red('Второй основатель должен быть другим игроком.')); return }
    let lvl = p.server.overworld()
    if (RodBM.bloodlineOf(lvl, p.uuid).isPresent()) { p.tell(Text.red('Ты уже в роду: ' + RodBM.bloodlineOf(lvl, p.uuid).get().name())); return }
    if (RodBM.bloodlineOf(lvl, t.uuid).isPresent()) { p.tell(Text.red(parts[1] + ' уже в роду: ' + RodBM.bloodlineOf(lvl, t.uuid).get().name())); return }
    let name = parts.length > 2 ? parts.slice(2).join(' ') : 'Род ' + String(p.username)
    step = 'создание рода'
    let bl = new RodBL(RodUUID.randomUUID(), name, p.uuid, t.uuid, p.uuid, null, RodLong.valueOf(0))
    step = 'запись рода'
    RodBD.get(p.server).add(bl)
    console.info('[род] основан: ' + name)
    p.server.tell(Text.of('§4§lОснован новый род: ' + name + '. Да не смешается кровь.'))
  } catch (e) {
    console.error('!rod (' + step + '): ' + e)
    p.tell(Text.red('Ошибка на шаге «' + step + '»: ' + e))
  }
}

// В чат (только оператор): !rod <ник друга> [имя рода]
PlayerEvents.chat(event => {
  let msg = String(event.message).trim()
  if (!/^!\s*(род|rod)/i.test(msg)) return
  rodChat(event.player, msg.replace(/^!\s*(род|rod)/i, '!rod'))
  event.cancel()
})

// Затычка до перезапуска с новым модом: игрок-глава после обычной смерти остаётся главой.
// Помним глав-игроков (раз в 5 с), после смерти такого игрока через тик возвращаем ему титул.
// Отцеубийство (убил игрок того же рода) не трогаем — там мод решает сам.
let rodHeads = {}
ServerEvents.tick(event => {
  if (event.server.tickCount % 100 != 0) return
  let m = {}
  RodBD.get(event.server).all().forEach(line => { if (line.head() && event.server.playerList.getPlayer(line.head())) m[String(line.id())] = line.head() })
  rodHeads = m
})
EntityEvents.death('minecraft:player', event => {
  let p = event.entity, src = event.source.actual
  let parricide = src && src.isPlayer && src.isPlayer() && !src.uuid.equals(p.uuid)
  if (parricide) return
  let server = p.server, id = p.uuid
  let mine = []
  RodBD.get(server).all().forEach(line => { let h = rodHeads[String(line.id())]; if ((h && h.equals(id)) || id.equals(line.head())) mine.push(line.id()) })
  if (!mine.length) return
  server.scheduleInTicks(1, () => {
    let d = RodBD.get(server)
    mine.forEach(lid => d.byId(lid).ifPresent(line => { if (!id.equals(line.head())) { line.setHead(id); d.changed(); server.tell(Text.of('§6Глава рода ' + line.name() + ' лишь пал в бою — титул остаётся за ним.')) } }))
  })
})

// Вернуть себе главенство в своём роду (только оператор): !глава  (или !head)
PlayerEvents.chat(event => {
  let msg = String(event.message).trim()
  if (!/^!\s*(глава|head)\b/i.test(msg) && !/^!\s*глава/i.test(msg)) return
  let p = event.player
  rodHeadChat(p)
  event.cancel()
})
function rodHeadChat(p) {
  if (!p.hasPermissions(2)) { p.tell(Text.red('Только для операторов.')); return }
  try {
    let d = RodBD.get(p.server), found = false
    d.all().forEach(line => {
      if (line.isFounder(p.uuid) || RodBM.isMember(p.server.overworld(), p.uuid, line)) {
        found = true
        line.setHead(p.uuid); if (p.uuid.equals(line.heir())) line.setHeir(null); line.setSchism(false); d.changed()
        p.server.tell(Text.of('§4§l' + p.username + ' снова глава рода ' + line.name() + '.'))
      }
    })
    if (!found) p.tell(Text.red('Ты не состоишь ни в одном роду.'))
  } catch (e) { console.error('!глава: ' + e); p.tell(Text.red('Ошибка: ' + e)) }
}
