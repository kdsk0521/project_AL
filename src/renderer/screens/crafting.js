'use strict';
module.exports = function (App) {
  // ============================================================
  //  SCREEN: Crafting
  // ============================================================
  App.prototype.showCrafting = function () {
    this.currentScreen = 'crafting';
    this.clearOutput();
    this.printSeparator();
    this.print('【 공방 — 가공/연구 】', 'location');
    this.printBlank();
    this.print('작업대 위에 도구들이 정리되어 있다.', 'description');

    // Show available equipment
    var eq = this.engine.state.equipment;
    this.print('  장비: 가마' + (eq.furnace ? '(O)' : '(X)') + ' | 분쇄기' + (eq.crusher ? '(O)' : '(X)') + ' | 압축기' + (eq.compressor ? '(O)' : '(X)'), 'dim');
    var job = this.crafting.runningJob('compressor');
    if (job) this.print('  압축기가 돌아가는 중: ' + this.engine.getMaterialName(job.matId) + ' ×' + job.qty + ' (' + job.daysLeft + '일 뒤)', 'dim');
    this.print('  연구노트: 오늘 ' + this.crafting.notesLeft() + '장 남음 (처음 해보는 조합에만 쓴다)', 'system');
    this.printBlank();
    this.printOption('1', '  1. 가공 (재료에 장비 사용)');
    this.printOption('2', '  2. 조합 (재료 2개 합성)');
    this.printOption('3', '  3. 레시피 확인');
    this.printOption('4', '  4. 연구노트 (적어 둔 조합 다시 만들기)');
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
    this.setActions([{key:'1', label:'가공'}, {key:'2', label:'조합'}, {key:'3', label:'레시피'}, {key:'4', label:'연구노트'}, {key:'0', label:'돌아가기'}]);
    this.updateStatus();
  };

  App.prototype.handleCrafting = function (cmd) {
    switch (cmd) {
      case '1': this.showCraftingProcess(); break;
      case '2': this.showCraftingCombine(); break;
      case '3': this.showRecipeList();      break;
      case '4': this.showNotebook();        break;
      case '0': this.showTownMenu();        break;
      default:
        this.print('0~4 사이의 번호를 입력하세요.', 'error');
        break;
    }
  };

  App.prototype.showCraftingProcess = function () {
    this.currentScreen = 'crafting_process';
    this.printBlank();
    this.print('── 가공할 재료 선택 ──', 'system');

    var inv = this.engine.state.inventory;
    var matIds = Object.keys(inv).filter(function (id) { return inv[id] > 0; });
    this._inventoryList = matIds;

    if (matIds.length === 0) {
      this.print('  가공 가능한 재료가 없습니다.', 'dim');
      this.printBlank();
      this.printOption('0', '  0. 돌아가기');
      return;
    }

    var self = this;
    matIds.forEach(function (matId, i) {
      var name = self.engine.getMaterialName(matId);
      self.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + name + ' x' + inv[matId]);
    });
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
  };

  App.prototype.handleCraftingProcess = function (cmd) {
    if (cmd === '0') {
      this.showCrafting();
      return;
    }
    var idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || idx > this._inventoryList.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }

    var matId = this._inventoryList[idx - 1];
    this._processingMatId = matId;

    // Show processing options for this material
    var options = this.crafting.getProcessingOptions(matId);
    this._processingOptions = options;

    if (options.length === 0) {
      this.print('이 재료에 사용 가능한 가공 장비가 없습니다.', 'dim');
      return;
    }

    this.currentScreen = 'crafting_process_eq';
    var matName = this.engine.getMaterialName(matId);
    this.printBlank();
    this.print('── ' + matName + ' 가공 장비 선택 ──', 'system');
    options.forEach(function (opt, i) {
      var rule = this.crafting.machineRule(opt.id);
      var wait = this.crafting.runningJob(opt.id) ? ' [돌아가는 중]' : rule.days > 0 ? ' — ' + rule.days + '일 뒤에 나온다, 한 번에 ' + rule.max_qty + '개까지' : '';
      this.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + opt.name + wait);
    }.bind(this));
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
  };

  // 압축기처럼 여러 개를 거는 기기: 개수
  App.prototype.handleCraftingQty = function (cmd) {
    if (cmd === '0') { this.showCrafting(); return; }
    var qty = parseInt(cmd);
    if (isNaN(qty) || qty < 1 || qty > this._processingMost) {
      this.print('1~' + this._processingMost + ' 사이의 숫자를 입력하세요.', 'error');
      return;
    }
    this.handleCraftingProcessEq(this._processingCmd, qty);
  };

  App.prototype.handleCraftingProcessEq = function (cmd, qty) {
    if (cmd === '0') {
      this.showCraftingProcess();
      return;
    }
    var idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || idx > this._processingOptions.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }

    var equipId = this._processingOptions[idx - 1].id;
    var most = Math.min(this.crafting.machineRule(equipId).max_qty, this.engine.state.inventory[this._processingMatId] || 0);
    if (qty === undefined && most > 1 && !this.crafting.runningJob(equipId)) {
      this._processingCmd = cmd;
      this._processingMost = most;
      this.currentScreen = 'crafting_qty';
      this.printBlank();
      this.print('몇 개를 걸까? (1~' + most + ', 0 = 취소)', 'system');
      var keys = [];
      for (var q = 1; q <= most; q++) keys.push({key:'' + q, label:q + '개'});
      this.setActions(keys.concat([{key:'0', label:'취소'}]));
      return;
    }
    if (!this.canActNow()) {
      this.print(this.NO_AP_TEXT, 'error');
      return;
    }
    if (this._askLastSpring([this._processingMatId], qty || 1, function () { this.handleCraftingProcessEq(cmd, qty); }, this.showCrafting)) return;
    var result = this.crafting.processMaterial(this._processingMatId, equipId, qty || 1);

    if (!result.success) {
      this.print(result.reason, 'error');
      return;
    }
    this.payAct('연성 공방');

    this.printBlank();
    if (result.pending) {
      this.print(result.input + ' ×' + result.qty + '을(를) 걸어 두었다. ' + (result.days === 1 ? '내일 아침' : result.days + '일 뒤') + '에 열어 보자.', 'success');
    } else {
      this.print('가공 완료!', 'success');
      this.print('  ' + result.input + ' → ' + (result.result.name || '가공물'), 'lore');
      this._printTagSummary(result.result);
    }
    this.printBlank();
    this.printOption('1', '  [공방으로]');
    this.currentScreen = 'craft_result';
    this.setActions([{key:'1', label:'공방으로'}]);
    this.updateStatus();

    var self = this;
    this._craftResultHandler = function (_c) {
      delete self._craftResultHandler;
      self.showCrafting();
    };
  };

  App.prototype.showCraftingCombine = function () {
    this.currentScreen = 'crafting_combine';
    this._combineStep = 1;
    this.printBlank();
    this.print('── 조합: 첫 번째 재료 선택 ──', 'system');

    var inv = this.engine.state.inventory;
    var matIds = Object.keys(inv).filter(function (id) { return inv[id] > 0; });
    this._inventoryList = matIds;

    if (matIds.length < 2) {
      this.print('  조합하려면 재료가 2종류 이상 필요합니다.', 'dim');
      this.printBlank();
      this.printOption('0', '  0. 돌아가기');
      this.setActions([{key:'0', label:'돌아가기'}]);
      return;
    }

    var self = this;
    matIds.forEach(function (matId, i) {
      var name = self.engine.getMaterialName(matId);
      self.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + name + ' x' + inv[matId]);
    });
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
    this.setActions([{key:'0', label:'돌아가기'}]);
  };

  App.prototype.handleCraftingCombine = function (cmd) {
    if (cmd === '0') {
      this.showCrafting();
      return;
    }
    var idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || idx > this._inventoryList.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }

    this._combineMatA = this._inventoryList[idx - 1];
    var nameA = this.engine.getMaterialName(this._combineMatA);
    this.print('  첫 번째 재료: ' + nameA, 'system');
    this.printBlank();

    // Show second material list
    this.currentScreen = 'crafting_combine_b';
    this.print('── 두 번째 재료 선택 ──', 'system');

    var inv = this.engine.state.inventory;
    var combineMatA = this._combineMatA;
    var matIds = Object.keys(inv).filter(function (id) {
      if (id === combineMatA && inv[id] < 2) return false;
      return inv[id] > 0;
    });
    this._inventoryList = matIds;

    var self = this;
    matIds.forEach(function (matId, i) {
      var name = self.engine.getMaterialName(matId);
      self.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + name + ' x' + inv[matId]);
    });
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
  };

  App.prototype.handleCraftingCombineB = function (cmd) {
    if (cmd === '0') {
      this.showCraftingCombine();
      return;
    }
    var idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || idx > this._inventoryList.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }

    this._combineMatB = this._inventoryList[idx - 1];
    var nameA = this.engine.getMaterialName(this._combineMatA);
    var nameB = this.engine.getMaterialName(this._combineMatB);

    this.printBlank();
    this.print('조합: ' + nameA + ' + ' + nameB, 'system');

    if (!this.canActNow()) {
      this.print(this.NO_AP_TEXT, 'error');
      return;
    }
    if (this._askLastSpring([this._combineMatA, this._combineMatB], 1, function () { this.handleCraftingCombineB(cmd); }, this.showCrafting)) return;
    var result = this.crafting.combine(this._combineMatA, this._combineMatB);

    if (!result.success) {
      this.print(result.reason, 'error');
      this.showCrafting();
      return;
    }
    this.payAct('연성 공방');

    this.printBlank();
    if (result.type === 'special') {
      this.print('특수 레시피 발동!', 'lore');
    } else if (result.type === 'unknown') {
      this.print('모순이 너무 많아 미지의 결과물이 생성되었다...', 'error');
    }

    this.print('결과: ' + result.result.name, 'success');
    this._printNoteUse(result);
    this.engine.markTutorial('firstCrafting');
    this._printTagSummary(result.result);
    if (result.result.effect && result.result.effect.desc) {
      this.print('  효과: ' + result.result.effect.desc, 'dim');
    }
    if (result.contradictions !== undefined && result.contradictions > 0) {
      this.print('  모순: ' + result.contradictions + '쌍', 'dim');
    }

    // Special: 압축기 제작 시 자동 설비 설치
    if (result.result.id === 'ITEM_COMPRESSOR' && this.engine.installCompressor()) {
      this.printBlank();
      this.print('★ 압축기가 공방에 설치되었다!', 'success');
      this.print('  새로운 가공 경로 개방: 압축 (위 주입 + 동 해방)', 'lore');
      this.print('  주의: 이제부터 월간 유지비가 발생합니다.', 'error');
    }

    // 조합 상태 리셋
    this._combineMatA = null;
    this._combineMatB = null;
    this._combineStep = 0;

    this.printBlank();
    this.printOption('1', '  [공방으로]');
    this.currentScreen = 'craft_result'; // 전용 화면으로 (crafting_combine_b 탈출)
    this.setActions([{key:'1', label:'공방으로'}]);
    this.updateStatus();

    var self = this;
    this._craftResultHandler = function (_c) {
      delete self._craftResultHandler;
      self.showCrafting();
    };
  };

  App.prototype.showRecipeList = function () {
    this.currentScreen = 'recipe_list';
    this.clearOutput();
    this.printSeparator();
    this.print('【 레시피 목록 】', 'location');
    this.printBlank();

    var recipes = this.crafting.getKnownRecipes();
    this._recipeList = recipes;

    if (recipes.length === 0) {
      this.print('  아직 발견한 레시피가 없습니다.', 'dim');
    } else {
      var self = this;
      recipes.forEach(function (r, i) {
        var matNames = (r.materials || []).map(function (mid) { return self.engine.getMaterialName(mid); });
        var canCraft = self.crafting.canCraftRecipe(r);
        var craftTag = canCraft ? '[제작 가능]' : '[재료 부족]';
        if (canCraft) {
          self.printOption('' + (i + 1), '  ' + (i + 1) + '. ' + r.name + ' ← ' + matNames.join(' + ') + ' ' + craftTag);
        } else {
          self.print('  ' + (i + 1) + '. ' + r.name + ' ← ' + matNames.join(' + ') + ' ' + craftTag, 'dim');
        }
      });
    }
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
    this.setActions([{key:'0', label:'돌아가기'}]);
  };

  App.prototype.handleRecipeList = function (cmd) {
    if (cmd === '0') { this.showCrafting(); return; }
    var idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || !this._recipeList || idx > this._recipeList.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }
    var recipe = this._recipeList[idx - 1];
    if (!this.canActNow()) {
      this.print(this.NO_AP_TEXT, 'error');
      return;
    }
    var result = this.crafting.craftRecipe(recipe.id);
    this.printBlank();
    if (!result.success) {
      this.print(result.reason, 'error');
      return;
    }
    this.payAct('연성 공방');
    this.print('제작 완료: ' + result.result.name, 'success');
    this._printNoteUse(result);
    this._printTagSummary(result.result);
    var effect = result.result.effect;
    var effectText = effect && (typeof effect === 'string' ? effect : effect.desc);
    if (effectText) this.print('  효과: ' + effectText, 'dim');

    // 압축기 자동 설치
    if (result.result.id === 'ITEM_COMPRESSOR' && this.engine.installCompressor()) {
      this.printBlank();
      this.print('★ 압축기가 공방에 설치되었다!', 'success');
      this.print('  주의: 이제부터 월간 유지비가 발생합니다.', 'error');
    }

    this.printBlank();
    this.updateStatus();
    var self = this;
    this.keepMessages(function () { self.showRecipeList(); });
  };

  App.prototype._printNoteUse = function (result) {
    if (result.firstTime) this.print('  연구노트에 적었다. (오늘 ' + this.crafting.notesLeft() + '장 남음)', 'lore');
  };

  // 연구노트: 적어 둔 조합을 골라 바로 다시 만든다
  App.prototype.showNotebook = function () {
    this.currentScreen = 'notebook';
    this.clearOutput();
    this.printSeparator();
    this.print('【 연구노트 】', 'location');
    this.print('  오늘 ' + this.crafting.notesLeft() + '장 남음. 적어 둔 조합은 장수를 쓰지 않는다.', 'dim');
    this.printBlank();
    var hints = this.crafting.openHints();
    if (hints.length) this.print('── 상자에서 나온 쪽지 ──', 'system');
    hints.forEach(function (h) {
      this.print('  ' + h.item.name + ' (' + h.item.tier + '등급, ' + h.item.effect.desc + ') ← ' + h.hint, 'lore');
    }.bind(this));
    if (hints.length) this.printBlank();
    this._noteList = this.crafting.getNotes();
    if (!this._noteList.length) this.print('  아직 적은 조합이 없다.', 'dim');
    this._noteList.forEach(function (note, i) {
      var text = '  ' + (i + 1) + '. ' + this.noteText(note);
      if (this.hasNoteMats(note)) this.printOption('' + (i + 1), text);
      else this.print(text + ' [재료 부족]', 'dim');
    }.bind(this));
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
    this.setActions([{key:'0', label:'돌아가기'}]);
  };

  App.prototype.noteText = function (note) {
    var name = this.engine.getMaterialName.bind(this.engine);
    return name(note.result) + ' ← ' + note.mats.map(name).join(' + ');
  };

  App.prototype.hasNoteMats = function (note) {
    var inv = this.engine.state.inventory;
    return note.mats.every(function (id) {
      return (inv[id] || 0) >= note.mats.filter(function (m) { return m === id; }).length;
    });
  };

  App.prototype.handleNotebook = function (cmd) {
    if (cmd === '0') { this.showCrafting(); return; }
    var note = this._noteList[parseInt(cmd) - 1];
    if (!note) { this.print('올바른 번호를 입력하세요.', 'error'); return; }
    if (!this.hasNoteMats(note)) { this.print('재료가 부족합니다.', 'error'); return; }
    if (!this.canActNow()) { this.print(this.NO_AP_TEXT, 'error'); return; }
    if (this._askLastSpring(note.mats, 1, function () { this.handleNotebook(cmd); }, this.showNotebook)) return;
    var recipe = this.crafting.getKnownRecipes().find(function (r) {
      return this.crafting.noteKey(r.materials) === this.crafting.noteKey(note.mats);
    }.bind(this));
    var result = recipe ? this.crafting.craftRecipe(recipe.id) : this.crafting.combine(note.mats[0], note.mats[1]);
    if (!result.success) { this.print(result.reason, 'error'); return; }
    this.payAct('연성 공방');
    this.print('제작 완료: ' + result.result.name, 'success');
    if (result.result.id === 'ITEM_COMPRESSOR' && this.engine.installCompressor()) this.print('★ 압축기가 공방에 설치되었다!', 'success');
    this.updateStatus();
    var self = this;
    this.keepMessages(function () { self.showNotebook(); });
  };

  // 마지막 스프링이면 묻고 true. '쓴다'를 고르면 go를 다시 부르고, 그때는 묻지 않는다
  App.prototype._askLastSpring = function (matIds, qtyEach, go, cancel) {
    if (this._springOk || !this.crafting.usesLastSpring(matIds, qtyEach)) return false;
    this._springGo = go;
    this._springCancel = cancel;
    this.currentScreen = 'spring_confirm';
    this.printBlank();
    this.print('스프링이 손안에서 천천히 되감긴다. 남은 건 이것뿐이다.', 'lore');
    this.print('압축기를 만들려면 스프링이 하나 필요하다. 여기에 써버릴까? (보스를 다시 잡으면 또 얻는다)', 'system');
    this.printOption('1', '  1. 그래도 쓴다');
    this.printOption('0', '  0. 남겨 둔다');
    this.setActions([{key:'1', label:'쓴다'}, {key:'0', label:'남겨 둔다'}]);
    return true;
  };

  App.prototype.handleSpringConfirm = function (cmd) {
    if (cmd === '1') {
      this._springOk = true;
      try { this._springGo(); } finally { this._springOk = false; }
    } else if (cmd === '0') {
      this._springCancel();
    } else {
      this.print('1 또는 0을 입력하세요.', 'error');
    }
  };

  App.prototype.handleCraftResult = function (cmd) {
    if (this._craftResultHandler) this._craftResultHandler(cmd); else this.showCrafting();
  };
};
