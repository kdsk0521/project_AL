'use strict';
module.exports = function (App) {

  // ============================================================
  //  SCREEN: Dungeon Preparation
  // ============================================================
  App.prototype.showDungeonPrep = function () {
    this.currentScreen = 'dungeon_prep';
    this.clearOutput();
    this.printSeparator();
    this.print('【 탐사 준비 】', 'location');
    this.printBlank();

    // Party display
    var partyUnits = this.engine.getPartyUnits();
    this.print('현재 파티:', 'system');
    if (partyUnits.length > 0) {
      partyUnits.forEach(function (u, i) {
        var koText = u.isKnockedOut ? ' [기절]' : '';
        this.print('  ' + (i + 1) + '. ' + u.name + ' (Lv.' + u.level + ' HP:' + u.hp + '/' + u.maxHp + koText + ')', 'unit');
      }.bind(this));
    } else {
      this.print('  파티에 편성된 유닛이 없습니다!', 'error');
    }
    this.printBlank();

    // 시작 층 고르기 — 1층이 기본, 보스를 잡으면 그다음 층부터도 시작할 수 있다
    var maxFloor = this.engine.state.dungeon.maxFloorReached;
    var startFloors = this.engine.getStartFloors();

    // 지금까지 내려간 층의 구조도 (한 층 아래까지 보인다)
    this.print('── 미궁 구조도 ──', 'lore');
    var bossFloors = [5, 10, 15];
    var zones = { 1:'석굴',2:'석굴/수계',3:'수계/독림',4:'석굴/독림/결빙',5:'석굴심부★',
      6:'석굴심부/수계',7:'기관부/독림',8:'기관부/수계/결빙',9:'독림심부/수계심부',10:'경계★',
      11:'위험/기관부',12:'경계/결빙',13:'기관부/수계심부',14:'위험/기관부',15:'위험★' };
    for (var f = Math.min(15, maxFloor + 1); f >= 1; f--) {
      var marker = bossFloors.includes(f) ? '◆' : '│';
      var status = f <= maxFloor ? '  ' : '新';
      this.print('  ' + marker + ' ' + String(f).padStart(2) + 'F ' + status + ' [' + (zones[f] || '???') + ']', 'dim');
    }
    this.printBlank();

    this.print('어디서부터 내려갈까?', 'system');
    var floorActions = [];
    startFloors.forEach(function (s) {
      if (s.open) {
        this.printOption('' + s.floor, '  ' + s.floor + '. ' + s.floor + '층부터 [' + zones[s.floor] + ']');
        floorActions.push({ key: '' + s.floor, label: s.floor + '층부터' });
      }
    }.bind(this));
    var locked = startFloors.find(function (s) { return !s.open; });
    if (locked) {
      this.print('  ' + locked.bossFloor + '층의 보스를 잡으면 ' + locked.floor + '층부터 시작할 수 있다.', 'dim');
    }
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();

    floorActions.push({ key: '0', label: '돌아가기' });
    this.setActions(floorActions);
    this.updateStatus();
  };

  App.prototype.handleDungeonPrep = function (cmd) {
    if (cmd === '0') {
      this.showTownMenu();
      return;
    }
    var floor = parseInt(cmd);
    var open = this.engine.getStartFloors().filter(function (s) { return s.open; }).map(function (s) { return s.floor; });

    if (!open.includes(floor)) {
      this.print('시작할 수 있는 층: ' + open.join(', ') + ' (0 = 돌아가기)', 'error');
      return;
    }

    if (!this.canActNow()) {
      this.print(this.NO_AP_TEXT, 'error');
      return;
    }
    var result = this.dungeon.enterDungeon(floor);
    if (!result.success) {
      this.print(result.reason, 'error');
      return;
    }
    this.payAct('미궁 탐사');

    this.print(result.message, 'success');
    this.updateStatus();
    this.showDungeonNode();
  };

  // ============================================================
  //  SCREEN: Dungeon Node
  // ============================================================
  App.prototype.showDungeonNode = function () {
    this.currentScreen = 'dungeon_node';
    this.clearOutput();
    this.printSeparator();

    var node = this.dungeon.getCurrentNode();
    var floor = this.engine.state.dungeon.currentFloor;

    if (!node) {
      this.print('노드 정보를 찾을 수 없습니다. 귀환합니다.', 'error');
      this.doRetreat();
      return;
    }

    this.print('【 미궁 ' + floor + '층 — ' + (node.zone || '구역') + ' 】', 'location');
    this.printBlank();

    // Zone description
    var desc = this.dungeon.getFloorDescription(floor);
    this.print(desc, 'description');
    this.printBlank();

    // Node info
    var typeNames = {
      entrance: '입구', exit: '출구', combat: '전투 구역',
      collect: '채집 구역', rest: '휴식처', chest: '보물 상자',
      event: '이벤트', boss: '보스 구역'
    };
    this.print('현재 노드: ' + (node.name || node.id) + ' (' + (typeNames[node.type] || node.type) + ')', 'system');
    this.printBlank();

    // ASCII mini-map of current floor
    var floorNodes = this.dungeon.getFloorNodes(floor);
    if (floorNodes.length > 0) {
      var typeIcons = { entrance:'입', exit:'출', combat:'⚔', collect:'♦', rest:'♥', chest:'★', event:'?', boss:'◆' };
      var typeNamesMap = { entrance:'입구', exit:'출구', combat:'전투', collect:'채집', rest:'휴식', chest:'상자', event:'이벤트', boss:'보스' };

      // BFS from entrance to build order
      var visited = new Set();
      var queue = [floorNodes.find(function (n) { return n.type === 'entrance'; })].filter(Boolean);
      var displayed = [];
      while (queue.length > 0) {
        var n = queue.shift();
        if (!n || visited.has(n.id)) continue;
        visited.add(n.id);
        displayed.push(n);
        var connections = n.connections || [];
        for (var ci = 0; ci < connections.length; ci++) {
          var connId = connections[ci];
          var conn = floorNodes.find(function (fn) { return fn.id === connId; });
          if (conn && !visited.has(conn.id)) queue.push(conn);
        }
      }

      // Render each node as a line (vertical map)
      this.print('  ┌─ 층 구조도 ─┐', 'dim');
      for (var di = 0; di < displayed.length; di++) {
        var dn = displayed[di];
        var icon = typeIcons[dn.type] || '○';
        var isCurrent = dn.id === node.id;
        var zoneLabel = dn.zone ? '' + dn.zone : '';
        var typeName = typeNamesMap[dn.type] || dn.type;
        var label = zoneLabel ? typeName + '/' + zoneLabel : typeName;

        // Connections indicator
        var connCount = (dn.connections || []).length;
        var branch = connCount > 2 ? '╠' : '│';

        if (isCurrent) {
          this.print('  ' + branch + ' ▶ [' + icon + ' ' + label + '] ◀ 현재', 'system');
        } else {
          this.print('  ' + branch + '   ' + icon + ' ' + label, 'dim');
        }

        // Draw connector to next
        if (di < displayed.length - 1) {
          var nextConn = (dn.connections || []).filter(function (c) {
            var idx = displayed.findIndex(function (d) { return d.id === c; });
            return idx > di;
          });
          if (nextConn.length > 1) {
            this.print('  ├───┬───┤', 'dim');
          } else {
            this.print('  │', 'dim');
          }
        }
      }
      this.print('  └───────────┘', 'dim');
      this.printBlank();
    }

    // Connected nodes
    var connected = this.dungeon.getConnectedNodes();
    if (connected.length > 0) {
      this.print('이동 가능한 노드:', 'system');
      connected.forEach(function (n, i) {
        var nType = typeNames[n.type] || n.type;
        this.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + (n.name || n.id) + ' [' + nType + ']');
      }.bind(this));
    }
    this.printBlank();

    // Node-type-specific actions
    switch (node.type) {
      case 'entrance':
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'exit':
        this.printOption('d', '  d. 다음 층으로 내려가기');
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'collect':
        this.printOption('c', '  c. 채집하기 (남은 횟수 ' + this.dungeon.nodeUsesLeft(node) + ')');
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'rest':
        this.printOption('h', '  h. 휴식하기 (체력 회복, 남은 횟수 ' + this.dungeon.nodeUsesLeft(node) + ')');
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'chest':
        this.printOption('o', this.dungeon.nodeUsesLeft(node) ? '  o. 상자 열기' : '  o. 상자 (이미 비었다)');
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'event':
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'combat':
        this.printOption('r', '  r. 귀환하기');
        break;
      case 'boss':
        this.printOption('r', '  r. 귀환하기');
        break;
      default:
        this.printOption('r', '  r. 귀환하기');
        break;
    }
    this.printBlank();

    // Build fixed action bar for dungeon
    var actions = [];
    connected.forEach(function (n, i) {
      var nType = typeNames[n.type] || n.type;
      actions.push({key: '' + (i + 1), label: n.id + ' [' + nType + ']'});
    });
    if (node.type === 'exit') actions.push({key:'d', label:'다음 층'});
    if (node.type === 'collect') actions.push({key:'c', label:'채집'});
    if (node.type === 'rest') actions.push({key:'h', label:'휴식'});
    if (node.type === 'chest') actions.push({key:'o', label:'상자'});
    actions.push({key:'r', label:'귀환'});
    this.setActions(actions);

    this.updateStatus();
  };

  App.prototype.handleDungeonNode = function (cmd) {
    var lowerCmd = cmd.toLowerCase();

    // Retreat
    if (lowerCmd === 'r') {
      this.doRetreat();
      return;
    }

    // Descend (exit node only)
    if (lowerCmd === 'd') {
      var currentNode = this.dungeon.getCurrentNode();
      if (!currentNode || currentNode.type !== 'exit') {
        this.print('여기서는 내려갈 수 없습니다.', 'error');
        return;
      }
      var result = this.dungeon.moveToNextFloor();
      if (!result.success) {
        this.print(result.reason, 'error');
        return;
      }
      this.print(result.message, 'success');
      this.updateStatus();
      this.showDungeonNode();
      return;
    }

    // Collect
    if (lowerCmd === 'c') {
      var currentNodeC = this.dungeon.getCurrentNode();
      if (!currentNodeC || currentNodeC.type !== 'collect') {
        this.print('여기서는 채집할 수 없습니다.', 'error');
        return;
      }
      var collectibles = this.dungeon.getCollectibles(currentNodeC);
      if (collectibles.length === 0) {
        this.print('채집할 수 있는 것이 없다.', 'dim');
        return;
      }
      var collectResult = this.dungeon.collectMaterials(collectibles);
      if (!collectResult.success) {
        this.print(collectResult.reason, 'error');
        return;
      }
      this.print('【 채집 】 (남은 횟수 ' + this.dungeon.nodeUsesLeft() + ')', 'system');
      for (var ci = 0; ci < collectResult.items.length; ci++) {
        var item = collectResult.items[ci];
        this.print('  ▸ ' + item.name + ' ×' + item.qty, 'success');
      }
      this.printBlank();
      this.updateStatus();
      return;
    }

    // Rest / Heal
    if (lowerCmd === 'h') {
      var currentNodeH = this.dungeon.getCurrentNode();
      if (!currentNodeH || currentNodeH.type !== 'rest') {
        this.print('여기서는 휴식할 수 없습니다.', 'error');
        return;
      }
      if (!this.dungeon.useNode()) {
        this.print('이번 탐사에서는 여기서 이미 쉬었다.', 'error');
        return;
      }
      var healed = this.dungeon.restAtNode();
      if (healed.length > 0) {
        this.print('휴식을 취했다.', 'success');
        for (var hi = 0; hi < healed.length; hi++) {
          var h = healed[hi];
          this.print('  ' + h.name + ': HP +' + h.healed, 'heal');
        }
      } else {
        this.print('모두 건강하다. 특별히 회복할 것이 없다.', 'dim');
      }
      this.printBlank();
      this.updateStatus();
      return;
    }

    // Open chest (탐사 한 번에 한 번)
    if (lowerCmd === 'o') {
      var currentNodeO = this.dungeon.getCurrentNode();
      if (!currentNodeO || currentNodeO.type !== 'chest') {
        this.print('여기에 상자가 없습니다.', 'error');
        return;
      }
      if (!this.dungeon.useNode()) {
        this.print('상자는 이미 비었다.', 'error');
        return;
      }
      var chest = this.dungeon.openChest(currentNodeO);
      this.print('【 상자 】', 'system');
      if (chest.loot) {
        for (var li = 0; li < chest.loot.length; li++) {
          var lootItem = chest.loot[li];
          this.print('  ▸ ' + lootItem.name + ' ×' + lootItem.qty, 'success');
        }
      }
      this.printBlank();
      this.updateStatus();
      return;
    }

    // Move to connected node (number input)
    var idx = parseInt(cmd);
    var connected = this.dungeon.getConnectedNodes();
    if (isNaN(idx) || idx < 1 || idx > connected.length) {
      this.print('올바른 번호 또는 명령어를 입력하세요.', 'error');
      return;
    }

    var targetNode = connected[idx - 1];
    var moveResult = this.dungeon.moveToNode(targetNode.id);

    if (!moveResult.success) {
      this.print(moveResult.reason, 'error');
      return;
    }

    // Handle node-type-specific events on arrival
    if (moveResult.encounter) {
      // Combat or unit encounter
      this._encounter = moveResult.encounter;
      this._negotiationAttempt = 0;
      if (moveResult.encounter.canNegotiate) {
        this.showEncounter();
      } else {
        // Direct combat (slime or boss)
        this.startCombatFromEncounter();
      }
      return;
    }

    if (moveResult.event) {
      this.clearOutput();
      this.printSeparator();
      this.print('【 이벤트 】', 'location');
      this.printBlank();
      this.print(moveResult.event.text, 'lore');
      if (moveResult.event.lore) {
        this.printBlank();
        this.print(moveResult.event.lore, 'lore');
      }
      this.printBlank();
      this.printOption('1', '  [계속]');
      this.currentScreen = 'dungeon_node';
      var self = this;
      var origHandler = this.handleDungeonNode.bind(this);
      this.handleDungeonNode = function (_c) {
        self.handleDungeonNode = origHandler;
        self.showDungeonNode();
      };
      return;
    }

    // Normal move — show the new node
    this.showDungeonNode();
  };

  App.prototype.doRetreat = function () {
    var result = this.dungeon.retreat();
    this.clearOutput();
    this.printSeparator();
    this.print(result.message, 'success');
    this.printBlank();
    if (result.collected && result.collected.length > 0) {
      this.print('이번 탐사에서 수집한 재료:', 'system');
      for (var i = 0; i < result.collected.length; i++) {
        var item = result.collected[i];
        this.print('  ' + item.name + ' x' + item.qty, 'dim');
      }
      this.printBlank();
    }
    this.printOption('1', '  [마을로 돌아가기]');
    this.currentScreen = 'advance_day';
    var self = this;
    this.handleAdvanceDay = function (_c) {
      self.handleAdvanceDay = App.prototype.handleAdvanceDay.bind(self);
      self.updateStatus();
      self.showTownMenu();
    };
  };
};
