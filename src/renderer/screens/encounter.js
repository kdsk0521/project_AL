'use strict';

// 화면: 조우 — 대화, 도주, 영입
module.exports = function (App) {

  // ============================================================
  //  SCREEN: Encounter (unit meeting in dungeon)
  // ============================================================
  App.prototype.showEncounter = function () {
    this.currentScreen = 'encounter';
    this.clearOutput();
    this.printSeparator();
    this.print('【 조우 】', 'location');
    this.printBlank();

    var enc = this._encounter;
    if (!enc || !enc.unitDef) {
      this.print('알 수 없는 조우입니다.', 'error');
      this.showDungeonNode();
      return;
    }

    var ud = enc.unitDef;
    this.print(ud.name + '이(가) 나타났다!', 'unit');
    this.print('  Lv.' + ud.level + '  인: ' + ud.sigilName + '  원소: ' + (ud.primaryElement || '없음') + '  분류: ' + ud.category, 'dim');
    if (ud.personalityTraits && ud.personalityTraits.length > 0) {
      var names = ud.personalityTraits.map(function (t) { return typeof t === 'object' ? t.name : t; }).filter(Boolean);
      if (names.length > 0) this.print('  성향: ' + names.join(', '), 'dim');
    }
    this.printBlank();
    this.printOption('1', '  1. 대화 (교섭)');
    this.printOption('2', '  2. 전투');
    this.printOption('3', '  3. 도주');
    this.printBlank();
    this.setActions([
      {key:'1', label:'대화(교섭)'}, {key:'2', label:'전투'}, {key:'3', label:'도주'}
    ]);
  };

  App.prototype.handleEncounter = function (cmd) {
    switch (cmd) {
      case '1':
        this.doNegotiation();
        break;
      case '2':
        this.startCombatFromEncounter();
        break;
      case '3':
        this.doEncounterFlee();
        break;
      default:
        this.print('1~3 사이의 번호를 입력하세요.', 'error');
        break;
    }
  };

  App.prototype.doNegotiation = function () {
    var enc = this._encounter;
    if (!enc || !enc.unitDef) return;

    this._negotiationAttempt++;
    var result = this.dungeon.attemptNegotiation(enc.unitDef, null);

    this.printBlank();
    this.print('교섭 시도... (성공률: ' + result.chance + '%)', 'system');
    this.printBlank();

    if (result.success) {
      // Recruit!
      var instance = this.dungeon.recruitUnit(enc.unitDef);
      if (this.engine.state.tutorial) this.engine.state.tutorial.firstRecruitment = true;
      this.print(enc.unitDef.name + '이(가) 동료가 되었다!', 'success');
      this.print('  인: ' + instance.sigilName + ' | Lv.' + instance.level + ' | ' + instance.category, 'unit');
      this.printBlank();

      // Check if party has room
      var partySize = this.engine.state.party.length;
      var maxParty = this.engine.state.maxPartySize;
      if (partySize < maxParty) {
        this.print('파티에 빈 자리가 있다. (' + partySize + '/' + maxParty + ')', 'system');
        this.printOption('1', '  1. 파티에 편입');
        this.printOption('2', '  2. 공방으로 송환');
        this.printBlank();
        this._recruitedInstance = instance;
        this.currentScreen = 'recruit_choice';
      } else {
        this.print('파티가 가득 차 있어 공방으로 송환된다. (' + partySize + '/' + maxParty + ')', 'dim');
        this.printBlank();
        this.printOption('1', '  [계속]');
        this.currentScreen = 'dungeon_node';
        var self = this;
        var origHandler = this.handleDungeonNode.bind(this);
        this.handleDungeonNode = function (_c) {
          self.handleDungeonNode = origHandler;
          self.updateStatus();
          self.showDungeonNode();
        };
      }
    } else {
      // Failure
      var failResult = this.dungeon.handleNegotiationFailure(enc.unitDef, this._negotiationAttempt);
      this.print(failResult.message, 'error');
      this.printBlank();

      if (failResult.result === 'fight') {
        this.print('전투가 시작된다!', 'combat');
        this.printBlank();
        this.printOption('1', '  [전투 시작]');
        this.currentScreen = 'encounter';
        var self2 = this;
        var origEncHandler = this.handleEncounter.bind(this);
        this.handleEncounter = function (_c) {
          self2.handleEncounter = origEncHandler;
          self2.startCombatFromEncounter();
        };
      } else if (failResult.result === 'flee') {
        this.printOption('1', '  [계속]');
        this.currentScreen = 'dungeon_node';
        var self3 = this;
        var origHandler2 = this.handleDungeonNode.bind(this);
        this.handleDungeonNode = function (_c) {
          self3.handleDungeonNode = origHandler2;
          self3.showDungeonNode();
        };
      } else if (failResult.result === 'rejected' && this._negotiationAttempt < 2) {
        // Can try again
        this.printOption('1', '  1. 다시 대화 시도');
        this.printOption('2', '  2. 전투');
        this.printOption('3', '  3. 도주');
        this.printBlank();
        // Stay on encounter screen
      } else {
        // ignore — unit leaves
        this.printOption('1', '  [계속]');
        this.currentScreen = 'dungeon_node';
        var self4 = this;
        var origHandler3 = this.handleDungeonNode.bind(this);
        this.handleDungeonNode = function (_c) {
          self4.handleDungeonNode = origHandler3;
          self4.showDungeonNode();
        };
      }
    }
  };

  App.prototype.doEncounterFlee = function () {
    this.printBlank();
    if (Math.random() < 0.7) {
      this.print('빠르게 뒤로 물러선다. 도주 성공!', 'success');
      this.printBlank();
      this.printOption('1', '  [계속]');
      this.currentScreen = 'dungeon_node';
      var self = this;
      var origHandler = this.handleDungeonNode.bind(this);
      this.handleDungeonNode = function (_c) {
        self.handleDungeonNode = origHandler;
        self.showDungeonNode();
      };
    } else {
      this.print('도주에 실패했다! 전투가 시작된다!', 'combat');
      this.printBlank();
      this.printOption('1', '  [전투 시작]');
      this.currentScreen = 'encounter';
      var self2 = this;
      var origEncHandler = this.handleEncounter.bind(this);
      this.handleEncounter = function (_c) {
        self2.handleEncounter = origEncHandler;
        self2.startCombatFromEncounter();
      };
    }
  };

  // ============================================================
  //  SCREEN: Combat
  // ============================================================
  App.prototype.handleRecruitChoice = function (cmd) {
    var n = parseInt(cmd);
    var instance = this._recruitedInstance;
    if (!instance) { this.showDungeonNode(); return; }

    if (n === 1) {
      // 파티 편입
      this.engine.state.party.push(instance.instanceId);
      this.print(instance.name + '이(가) 파티에 합류했다!', 'success');
    } else {
      this.print(instance.name + '은(는) 공방으로 보내졌다.', 'dim');
    }
    this._recruitedInstance = null;
    this.printBlank();
    this.updateStatus();
    this.showDungeonNode();
  };
};
