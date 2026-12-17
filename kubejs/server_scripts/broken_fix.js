// Выключаем то, что роняет сервер: эти части модов сделаны под другие версии соседей.
// Подробно: ВОПРОСЫ/БАГИ.md, раздел «17.12». Вышла исправленная версия мода — убрать отсюда его строки
// и файл из kubejs/data/<мод>/irons_spellbooks_spell_config/.
//
// enabled:false в настройках Iron's убирает заклинание из добычи и крафта, но само применение не запрещает
// (старый свиток, книга пустыни), поэтому запрещаем и его.
const BF_SPELLS = ['wind_spellbooks:tornado', 'cataclysm_spellbooks:desert_winds', 'somakespells:desert_wrath', 'somakespells:pumpkin_bomb']
const BF_ENTITIES = ['wind_spellbooks:tornado', 'somakespells:desert_wrath_controller', 'somakespells:pumpkin_zone']
const BF_BLOCKS = ['aethersdelight:holystone_stove', 'appliedcreate:me_blueprint_cannon']

ISSEvents.spellPreCast(event => {
  if (BF_SPELLS.indexOf(String(event.spellId)) < 0) return
  let p = event.entity
  if (p && p.isPlayer && p.isPlayer()) p.displayClientMessage(Component.literal('§7Это заклинание выключено: оно ломает мир.'), true)
  event.cancel()
})

const BF_GOAL = Java.loadClass('io.redspace.ironsspellbooks.entity.mobs.goals.WizardAttackGoal')
const BF_REG = Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry')
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent', e => {
  if (e.level.isClientSide()) return
  let type = String(e.entity.type)
  if (BF_ENTITIES.indexOf(type) >= 0) { e.setCanceled(true); return }
  // Аэромант один раз за бой применяет «Торнадо» мимо всех запретов — отбираем.
  if (type != 'wind_spellbooks:aeromancer') return
  try {
    e.entity.goalSelector.getAvailableGoals().forEach(w => {
      let g = w.getGoal()
      if (g instanceof BF_GOAL) g.setSingleUseSpell(BF_REG.none(), 100000, 100001, 1, 1)
    })
  } catch (x) { console.error('broken_fix аэромант: ' + x); e.setCanceled(true) }
})

BF_BLOCKS.forEach(id => BlockEvents.placed(id, event => {
  let p = event.entity
  if (p && p.isPlayer && p.isPlayer()) p.displayClientMessage(Component.literal('§7Этот блок выключен: он роняет сервер.'), true)
  event.cancel()
}))

ServerEvents.recipes(event => { BF_BLOCKS.forEach(id => event.remove({ output: id })) })
