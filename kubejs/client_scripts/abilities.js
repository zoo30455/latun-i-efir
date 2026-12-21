// Стойка умений: сервер (server_scripts/classes.js → sendData 'latun_abil') присылает состав полоски,
// перезарядки и строку ресурса — передаём в мод «Пульт», он рисует полоску вместо хотбара.
const LA_BAR = Java.loadClass('net.technomagic.pult.client.AbilityBar')
NetworkEvents.dataReceived('latun_abil', event => {
  try { LA_BAR.update(String(event.data.getString('j'))) } catch (e) { console.error('[abilities] ' + e) }
})
// Показ умений (разрезы, печати, двойники): описание с сервера рисует мод «Пульт» (client/fx).
const LA_FX = Java.loadClass('net.technomagic.pult.client.fx.Fx')
NetworkEvents.dataReceived('latun_fx', event => {
  try { LA_FX.spawn(String(event.data.getString('j'))) } catch (e) { console.error('[fx] ' + e) }
})
// Сюжет: реплики, цель и замки глав (server_scripts/saga.js) рисует мод «Пульт» (client/Story).
const LA_STORY = Java.loadClass('net.technomagic.pult.client.Story')
NetworkEvents.dataReceived('latun_story', event => {
  try { LA_STORY.receive(String(event.data.getString('j'))) } catch (e) { console.error('[story] ' + e) }
})
