'use strict';

// 화면: 전투 (텍스트판) — 전투 시작과 결과 처리. 관전 화면은 combat2.js
module.exports = function (App) {

  App.prototype.startCombatFromEncounter = function () {
    var enc = this._encounter;
    if (!enc) {
      this.print('조우 정보가 없습니다.', 'error');
      this.showDungeonNode();
      return;
    }

    // Commander system: only units fight. Player commands.
    var partyInstances = this.engine.getPartyUnits().filter(function (u) { return !u.isKnockedOut; });
    if (partyInstances.length === 0) {
      this.print('전투 가능한 유닛이 없다! 귀환해야 한다.', 'error');
      this.dungeon.retreat();
      this.showTownMenu();
      return;
    }

    this.combat.startBattle(partyInstances, enc.enemies);
    this.showCombatScreen();
  };

  App.prototype.showCombatScreen = function () {
    this.currentScreen = 'combat';
    this.clearOutput();
    this.printSeparator();
    this.print('【 전투 】', 'combat');
    this.printBlank();

    var bs = this.combat.battleState;

    // Commander status
    this.print('☆ ' + this.engine.state.player.name + ' [지휘 중]', 'system');
    this.printBlank();
    // Show ally/enemy HP
    this.print('— 아군 유닛 —', 'system');
    for (var ai = 0; ai < bs.allies.length; ai++) {
      var u = bs.allies[ai];
      var koText = u.isKO ? ' [기절]' : '';
      this.print('  ' + u.name + ' HP:' + Math.max(0, u.hp) + '/' + u.maxHp + koText, 'unit');
    }
    this.printBlank();
    this.print('— 적 —', 'system');
    for (var ei = 0; ei < bs.enemies.length; ei++) {
      var e = bs.enemies[ei];
      var eKoText = e.isKO ? ' [기절]' : '';
      this.print('  ' + e.name + ' HP:' + Math.max(0, e.hp) + '/' + e.maxHp + eKoText, 'danger');
    }
    this.printBlank();

    if (bs.finished) {
      this.showCombatEnd();
      return;
    }

    this.printOption('1', '  1. 다음 라운드 (계속)');
    this.printOption('2', '  2. 아이템 사용');
    this.printOption('3', '  3. 도주');
    this.setActions([{key:'1', label:'계속'}, {key:'2', label:'아이템'}, {key:'3', label:'도주'}]);
    this.printBlank();
  };

  App.prototype.handleCombat = function (cmd) {
    switch (cmd) {
      case '1':
        this.executeCombatRound();
        break;
      case '2':
        this.doCombatItem();
        break;
      case '3':
        this.doCombatFlee();
        break;
      default:
        this.print('1~3 사이의 번호를 입력하세요.', 'error');
        break;
    }
  };

  App.prototype.executeCombatRound = function () {
    var roundResult = this.combat.executeRound();

    this.printBlank();
    for (var li = 0; li < roundResult.log.length; li++) {
      var entry = roundResult.log[li];
      var cls = 'dim';
      if (entry.type === 'round') cls = 'system';
      else if (entry.type === 'action') cls = 'description';
      else if (entry.type === 'skill') cls = 'lore';
      else if (entry.type === 'ko') cls = 'combat';
      else if (entry.type === 'summary') cls = 'system';
      else if (entry.type === 'result') cls = entry.text.includes('승리') ? 'success' : 'danger';
      this.print(entry.text, cls);
    }
    this.printBlank();

    if (roundResult.finished) {
      this.showCombatEnd();
    } else {
      // Show updated HP
      var bs = this.combat.battleState;
      this.print('— 아군 —', 'system');
      for (var ai = 0; ai < bs.allies.length; ai++) {
        var u = bs.allies[ai];
        if (!u.isKO) this.print('  ' + u.name + ' HP:' + u.hp + '/' + u.maxHp, 'unit');
      }
      this.print('— 적 —', 'system');
      for (var ei = 0; ei < bs.enemies.length; ei++) {
        var e = bs.enemies[ei];
        if (!e.isKO) this.print('  ' + e.name + ' HP:' + e.hp + '/' + e.maxHp, 'danger');
      }
      this.printBlank();
      this.printOption('1', '  1. 다음 라운드 (계속)');
      this.printOption('2', '  2. 아이템 사용');
      this.printOption('3', '  3. 도주');
      this.printBlank();
    }
    this.updateStatus();
  };

  App.prototype.doCombatItem = function () {
    // List usable items (전투 중: 물약만. 식량은 전투 중 사용 불가)
    var inv = this.engine.state.inventory;
    var usableItems = [];
    var matEntries = Object.entries(inv);
    for (var mi = 0; mi < matEntries.length; mi++) {
      var matId = matEntries[mi][0];
      var qty = matEntries[mi][1];
      if (qty <= 0) continue;
      if (matId.startsWith('MAT_')) continue;
      var mat = this.engine.data.materials.find(function (m) { return m.id === matId; });
      if (!mat) continue;
      if (mat.category === 'consumable_food') continue; // 식량은 전투 중 사용 불가
      if (mat.effect && (mat.effect.type === 'heal' || mat.effect.type === 'damage' || mat.effect.type === 'debuff')) {
        usableItems.push({ id: matId, name: mat.name, qty: qty, effect: mat.effect });
      }
    }

    if (usableItems.length === 0) {
      this.print('사용 가능한 아이템이 없습니다. (물약/독물약을 만들어오세요. 식량은 전투 밖에서만 사용 가능)', 'dim');
      return;
    }

    this.print('사용 가능한 아이템:', 'system');
    for (var ui = 0; ui < usableItems.length; ui++) {
      var uItem = usableItems[ui];
      this.printOption('' + (ui + 1), '  ' + (ui + 1) + '. ' + uItem.name + ' x' + uItem.qty + ' — ' + uItem.effect.desc);
    }
    this.printOption('0', '  0. 취소');
    this.printBlank();

    // Temporarily override handler for item selection
    this._combatItems = usableItems;
    var self = this;
    var origHandler = this.handleCombat.bind(this);
    this.handleCombat = function (c) {
      self.handleCombat = origHandler;
      if (c === '0') {
        self.print('취소했습니다.', 'dim');
        return;
      }
      var idx = parseInt(c);
      if (isNaN(idx) || idx < 1 || idx > self._combatItems.length) {
        self.print('올바른 번호를 입력하세요.', 'error');
        return;
      }
      var selected = self._combatItems[idx - 1];
      self.engine.removeMaterial(selected.id, 1);

      if (selected.effect.type === 'heal') {
        // Heal lowest HP ally
        var allies = self.combat.battleState.allies.filter(function (u) { return !u.isKO; });
        var target = allies.reduce(function (min, u) { return u.hp < min.hp ? u : min; }, allies[0]);
        if (target) {
          target.hp = Math.min(target.maxHp, target.hp + selected.effect.value);
          self.print(target.name + '의 HP가 ' + selected.effect.value + ' 회복되었다!', 'heal');
        }
      } else if (selected.effect.type === 'damage') {
        // Damage first alive enemy
        var enemies = self.combat.battleState.enemies.filter(function (u) { return !u.isKO; });
        if (enemies.length > 0) {
          var target2 = enemies[0];
          target2.hp = Math.max(0, target2.hp - selected.effect.value);
          self.print(target2.name + '에게 ' + selected.effect.value + ' 데미지!', 'combat');
          if (target2.hp <= 0) {
            target2.isKO = true;
            self.print(target2.name + '이(가) 쓰러졌다!', 'combat');
          }
        }
      }
      self.updateStatus();
    };
  };

  App.prototype.doCombatFlee = function () {
    var partyUnits = this.engine.getPartyUnits().filter(function (u) { return !u.isKnockedOut; });
    var partySpeed = partyUnits.reduce(function (sum, u) { return sum + u.spd; }, this.engine.state.player.spd) /
      (partyUnits.length + 1);

    var success = this.combat.attemptFlee(partySpeed);

    if (success) {
      this.print('도주에 성공했다!', 'success');
      this.printBlank();
      // Apply partial results
      this.combat.applyBattleResults();
      this.updateStatus();
      this.printOption('1', '  [계속]');
      this.currentScreen = 'combat_result';
      this._combatWon = false;
      this._combatFled = true;
    } else {
      this.print('도주에 실패했다!', 'error');
      this.printBlank();
      // Enemy gets a free round
      this.executeCombatRound();
    }
  };

  App.prototype.showCombatEnd = function () {
    this.currentScreen = 'combat_result';
    var bs = this.combat.battleState;
    var won = bs.result === 'win';
    this._combatWon = won;
    this._combatFled = bs.result === 'flee';

    this.printSeparator();
    if (won) {
      this.print('전투 승리!', 'success');
    } else if (bs.result === 'flee') {
      this.print('도주 성공.', 'system');
    } else {
      this.print('유닛 전멸... 연금술사가 부상을 입었다!', 'danger');
    }
    this.printBlank();

    // Apply battle results
    var results = this.combat.applyBattleResults();
    if (results) {
      if (results.won) {
        if (results.drops.length > 0) {
          this.print('획득 아이템:', 'system');
          for (var di = 0; di < results.drops.length; di++) {
            var drop = results.drops[di];
            this.print('  ▸ ' + drop.name + ' ×' + drop.qty, 'lore');
          }
        }
        if (results.expGained > 0) {
          this.print('전투 경험치: +' + Math.floor(results.expGained), 'success');
        }
        if (results.levelUps && results.levelUps.length > 0) {
          for (var lui = 0; lui < results.levelUps.length; lui++) {
            var lu = results.levelUps[lui];
            this.print('  ★ ' + lu.name + ' 레벨 업! → Lv.' + lu.newLevel, 'success');
          }
        }

        // Boss milestone check
        var enemies = bs.enemies || [];
        var defeatedBoss = enemies.find(function (e) { return e.isBoss; });
        if (defeatedBoss) {
          var floor = this.engine.state.dungeon.currentFloor;
          this.printBlank();
          this.print('★ 보스 격파! (' + floor + '층)', 'lore');

          if (floor === 5 && !this.engine.state.milestones.firstBossDefeated) {
            this.engine.state.milestones.firstBossDefeated = true;
          }
          if (floor === 10 && !this.engine.state.milestones.floor10Cleared) {
            this.engine.state.milestones.floor10Cleared = true;
          }
          if (floor === 15 && !this.engine.state.milestones.floor15Cleared) {
            this.engine.state.milestones.floor15Cleared = true;
          }

          // Apply milestone rewards (party expansion etc.)
          var rewards = this.engine.checkMilestones();
          for (var ri = 0; ri < rewards.length; ri++) {
            this.print('  ★ ' + rewards[ri], 'success');
          }
        }
      }
    }

    // Show player injury on loss
    if (results && results.playerInjury) {
      this.printBlank();
      var p = this.engine.state.player;
      this.print('연금술사 부상: HP -' + results.playerInjury + ' (잔여 HP: ' + p.hp + '/' + p.maxHp + ')', 'error');
      if (p.hp <= 0) {
        p.hp = 0;
        p.recoveryDays = 3;
        this.print('심각한 부상! 3일간 탐사 불가.', 'error');
      }
    }

    this.printBlank();
    this.printOption('1', '  [계속]');
    this.setActions([{key:'1', label:'계속'}]);
    this.updateStatus();
  };

  App.prototype.handleCombatResult = function (_cmd) {
    var bs = this.combat.battleState;
    if (bs && bs.result === 'lose') {
      // Wipe
      var wipeResult = this.dungeon.handleWipe();
      this.clearOutput();
      this.printSeparator();
      this.print('의식을 잃고 도시로 강제 귀환되었다...', 'danger');
      this.printBlank();
      this.print(wipeResult.message, 'system');
      if (wipeResult.lost && wipeResult.lost.length > 0) {
        this.print('잃어버린 재료:', 'error');
        for (var li = 0; li < wipeResult.lost.length; li++) {
          var item = wipeResult.lost[li];
          this.print('  ' + item.name + ' x' + item.qty, 'dim');
        }
      }
      this.printBlank();
      this.updateStatus();

      // Check bankruptcy
      var bankCheck = this.economy.checkBankruptcy();
      if (bankCheck.bankrupt) {
        this.showEndGame(false);
        return;
      }

      this.showTownMenu();
    } else {
      // Won or fled — return to dungeon
      this.showDungeonNode();
    }
  };
};
