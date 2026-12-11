// Стойка умений: сервер (server_scripts/classes.js → sendData 'latun_abil') присылает состав полоски,
// перезарядки и строку ресурса — передаём в мод «Пульт», он рисует полоску вместо хотбара.
const LA_BAR = Java.loadClass('net.technomagic.pult.client.AbilityBar')
NetworkEvents.dataReceived('latun_abil', event => {
  try { LA_BAR.update(String(event.data.getString('j'))) } catch (e) { console.error('[abilities] ' + e) }
})
