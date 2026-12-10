// «Возвращение смертью»: мгновенное возрождение + свой звук и вспышка тьмы.
// Звук — assets/kubejs/sounds/return_by_death.ogg (положите свой файл .ogg; без него будет только эффект).
ServerEvents.loaded(e => e.server.runCommandSilent('gamerule doImmediateRespawn true'))
PlayerEvents.respawned(e => {
  let p = e.player, n = p.username
  if (e.endConquered) return
  e.server.scheduleInTicks(2, () => {
    e.server.runCommandSilent(`execute as ${n} at @s run playsound kubejs:return_by_death master @s ~ ~ ~ 1 1`)
    e.server.runCommandSilent(`effect give ${n} minecraft:darkness 3 0 true`)
    e.server.runCommandSilent(`effect give ${n} minecraft:nausea 4 0 true`)
    e.server.runCommandSilent(`title ${n} times 5 30 20`)
    e.server.runCommandSilent(`title ${n} title {"text":"Снова здесь","color":"dark_purple"}`)
  })
})
