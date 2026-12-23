'use strict';

// Screens: save_slot, heal_player, advance_day(미궁 귀환 뒤), end_game
// 마을 메뉴 자체는 hub.js에 있다.
module.exports = function (App) {

  // ── Heal Player ──

  // 연금술사가 쓸 수 있는 회복 아이템 (제작품만 — 원재료 제외)
  App.prototype._playerHealItems = function () {
    var inv = this.engine.state.inventory;
    var healItems = [];
    for (var matId of Object.keys(inv)) {
      if (inv[matId] <= 0 || matId.startsWith('MAT_')) continue;
      var mat = this.engine.data.materials.find(function (m) { return m.id === matId; });
      if (!mat) continue;
      var isHeal = (mat.effect && mat.effect.type === 'heal') ||
        (mat.category === 'consumable_potion') || (mat.category === 'consumable_food');
      if (isHeal) {
        healItems.push({ id: matId, name: mat.name, qty: inv[matId], value: (mat.effect && mat.effect.value) || 20 });
      }
    }
    return healItems;
  };

  App.prototype.showHealPlayer = function () {
    this.currentScreen = 'heal_player';
    this.clearOutput();
    var p = this.engine.state.player;
    this._healItems = this._playerHealItems();
    this.print('── 연금술사 회복 ──', 'system');
    this.print('연금술사 HP: ' + p.hp + '/' + p.maxHp, 'system');
    this.printBlank();
    var self = this;
    this._healItems.forEach(function (item, i) {
      self.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + item.name + ' ×' + item.qty + ' (HP +' + item.value + ')');
    });
    this.printOption('0', '  0. 취소');
    this.setActions([{ key: '0', label: '취소' }]);
  };

  App.prototype.handleHealPlayer = function (cmd) {
    if (cmd === '0') { this.showTownMenu(); return; }
    var selected = /^\d+$/.test(cmd) && this._healItems[parseInt(cmd) - 1];
    if (!selected) { this.print('올바른 번호를 입력하세요.', 'error'); return; }
    this.engine.removeMaterial(selected.id, 1);
    var result = this.engine.healPlayer(selected.value);
    this._hubAddLog(selected.name + ' 사용! 연금술사 HP +' + result.healed + ' (' + result.hp + '/' + result.maxHp + ')', 'tag');
    this.showTownMenu();
  };

  // ── Save Game ──

  App.prototype.showSaveSlots = function () {
    this.currentScreen = 'save_slot';
    this.clearOutput();
    this.print('── 저장할 슬롯 선택 ──', 'system');
    var slots = this.engine.getSaveSlots();
    var self = this;
    slots.forEach(function (s) {
      if (s.empty) {
        self.printOption('' + (s.slot + 1), '  슬롯 ' + (s.slot + 1) + ': [비어있음]');
      } else {
        self.printOption('' + (s.slot + 1), '  슬롯 ' + (s.slot + 1) + ': ' + s.date + ' | ' + s.realTime);
      }
    });
    this.printOption('0', '  0. 취소');
    this.setActions([{ key: '1', label: '슬롯1' }, { key: '2', label: '슬롯2' }, { key: '3', label: '슬롯3' }, { key: '0', label: '취소' }]);
  };

  App.prototype.handleSaveSlot = function (cmd) {
    if (cmd === '0') { this.showTownMenu(); return; }
    if (!['1', '2', '3'].includes(cmd)) { this.print('1~3 또는 0을 입력하세요.', 'error'); return; }
    this._currentSaveSlot = parseInt(cmd) - 1;
    if (this.engine.saveGame(this._currentSaveSlot)) {
      this._hubAddLog('슬롯 ' + cmd + '에 저장 완료!', 'tag');
    } else {
      this._hubAddLog('저장 실패.', 'warn');
    }
    this.showTownMenu();
  };

  App.prototype.autoSave = function () {
    if (this._currentSaveSlot != null) {
      this.engine.saveGame(this._currentSaveSlot);
    }
  };

  // ── 미궁 귀환 뒤 [마을로 돌아가기] ──

  App.prototype.handleAdvanceDay = function (_cmd) {
    this.showTownMenu();
  };

  // ── End Game ──

  App.prototype.showEndGame = function (victory) {
    this.currentScreen = 'end_game';
    this.clearOutput();
    this.printSeparator();

    if (victory) {
      this.print('╔══════════════════════════════════════════╗', 'success');
      this.print('║           게 임  클 리 어               ║', 'success');
      this.print('╚══════════════════════════════════════════╝', 'success');
      this.printBlank();
      this.print('미궁의 최심부에 도달하여 비밀을 밝혀냈다.', 'lore');
      this.print('당신은 전설적인 연금술사로 이름을 남긴다.', 'lore');
    } else {
      this.print('╔══════════════════════════════════════════╗', 'danger');
      this.print('║           게 임  오 버                  ║', 'danger');
      this.print('╚══════════════════════════════════════════╝', 'danger');
      this.printBlank();
      this.print('더 이상 활동을 계속할 수 없게 되었다.', 'description');
      this.print('공방의 문은 다시 닫혔다...', 'description');
    }

    this.printBlank();
    var s = this.engine.state;
    this.print('── 최종 기록 ──', 'system');
    this.print('  생존 기간: ' + s.year + '년 ' + s.month + '월 ' + s.day + '일', 'dim');
    this.print('  최종 영혼력: ' + s.soulPower, 'dim');
    this.print('  보유 유닛: ' + s.ownedUnits.length + '체', 'dim');
    this.print('  미궁 최고 도달층: ' + s.dungeon.maxFloorReached + '층', 'dim');
    this.print('  전서 등록 수: ' + s.compendium.registered.length + '종', 'dim');
    this.printBlank();
    this.printOption('1', '  1. 타이틀로 돌아가기');
    this.printBlank();
  };

  App.prototype.handleEndGame = function (cmd) {
    if (cmd === '1') this.showMainMenu();
  };
};
