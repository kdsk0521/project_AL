'use strict';
module.exports = function (App) {
  // ============================================================
  //  SCREEN: City Facilities
  // ============================================================
  App.prototype.showCityFacilities = function () {
    this.currentScreen = 'city_facilities';
    this.clearOutput();
    this.printSeparator();
    this.print('【 도시 시설 】', 'location');
    this.printBlank();
    this.print('도시의 시설을 관리하고 확장할 수 있다.', 'description');
    this.printBlank();

    const facilities = this.economy.getAllFacilities();
    this._facilityList = facilities;

    facilities.forEach((fac, i) => {
      const unitName = fac.assignedUnit || '없음';
      const levelStr = fac.level > 0 ? `Lv.${fac.level}` : '미건설';
      this.printOption(`${i + 1}`, `  ${i + 1}. ${fac.name} [${levelStr}] — 배치: ${unitName}`);
      this.print(`     ${fac.description}`, 'dim');
    });

    this.printBlank();
    this.print('시설 번호를 입력하여 관리 (0 = 돌아가기)', 'dim');
    this.printBlank();
    this.setActions([{key:'0', label:'돌아가기'}]);
    this.updateStatus();
  };

  App.prototype.handleCityFacilities = function (cmd) {
    if (cmd === '0') {
      this.showTownMenu();
      return;
    }
    const idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || idx > this._facilityList.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }

    this._facilityKey = this._facilityList[idx - 1].key;
    this.showFacilityDetail();
  };

  App.prototype.showFacilityDetail = function () {
    this.currentScreen = 'facility_detail';
    const fac = this._facilityList.find(f => f.key === this._facilityKey);
    if (!fac) {
      this.showCityFacilities();
      return;
    }

    this.printBlank();
    this.printSeparator();
    this.print(`【 ${fac.name} 】`, 'location');
    const levelStr = fac.level > 0 ? `Lv.${fac.level}` : '미건설';
    this.print(`  현재 레벨: ${levelStr}`, 'dim');
    this.print(`  ${fac.description}`, 'dim');
    this.print(`  배치 유닛: ${fac.assignedUnit || '없음'}`, 'dim');
    this.printBlank();

    // Upgrade cost
    if (fac.upgradeCost) {
      const cost = fac.upgradeCost;
      this.print(`  업그레이드 비용: 영혼력 ${cost.soulPower}`, 'system');
      if (cost.materials && Object.keys(cost.materials).length > 0) {
        for (const [matId, qty] of Object.entries(cost.materials)) {
          const name = this.engine.getMaterialName(matId);
          const have = this.engine.state.inventory[matId] || 0;
          const tag = have >= qty ? '[충족]' : '[부족]';
          this.print(`    ${name} x${qty} (보유: ${have}) ${tag}`, 'dim');
        }
      }
      if (cost.elixir) {
        const tag = this.economy.hasElixir(cost.elixir.color) ? '[충족]' : '[부족]';
        this.print(`    ${cost.elixir.color}화 엘릭서 x${cost.elixir.count} ${tag}`, 'dim');
      }
    } else {
      this.print('  최대 레벨에 도달했습니다.', 'dim');
    }
    this.printBlank();

    const actions = [];
    if (fac.upgradeCost) {
      this.printOption('1', '  1. 업그레이드 (건설)');
      actions.push({key:'1', label:'업그레이드'});
    }
    this.printOption('2', '  2. 유닛 배치');
    this.printOption('3', '  3. 유닛 해제');
    const isWorkshop = this._facilityKey === 'workshop' && fac.level > 0;
    if (isWorkshop) this.printOption('4', `  4. 맡길 일 정하기 (${this.engine.state.workshopOrders.length}/${this.engine.workshopSlots()})`);
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
    this.setActions([...actions, {key:'2',label:'배치'},{key:'3',label:'해제'},...(isWorkshop ? [{key:'4',label:'맡길 일'}] : []),{key:'0',label:'돌아가기'}]);
  };

  App.prototype.handleFacilityDetail = function (cmd) {
    switch (cmd) {
      case '1':
        this.doFacilityUpgrade();
        break;
      case '2':
        this.showFacilityAssign();
        break;
      case '3':
        this.doFacilityUnassign();
        break;
      case '4':
        if (this._facilityKey === 'workshop' && this.engine.state.facilities.workshop.level > 0) this.showWorkshopOrders();
        else this.print('맡길 일은 지어 둔 가공소에서만 정한다.', 'error');
        break;
      case '0':
        this.showCityFacilities();
        break;
      default:
        this.print('0~3 사이의 번호를 입력하세요.', 'error');
        break;
    }
  };

  App.prototype.doFacilityUpgrade = function () {
    const result = this.economy.buildFacility(this._facilityKey);
    this.printBlank();
    if (result.success) {
      this.print(result.message, 'success');
      // Refresh facility list
      this._facilityList = this.economy.getAllFacilities();
    } else {
      this.print(result.reason, 'error');
    }
    this.printBlank();
    this.setActions([{key:'1',label:'업그레이드'},{key:'2',label:'배치'},{key:'3',label:'해제'},{key:'0',label:'돌아가기'}]);
    this.updateStatus();
    this.showFacilityDetail();
  };

  // 가공소: 매일 밤 할 일을 고른다. 굽기·부수기와, 연구노트에 적힌 조합
  App.prototype.showWorkshopOrders = function () {
    this.currentScreen = 'workshop_orders';
    this.clearOutput();
    this.printSeparator();
    this.print('【 가공소 — 맡길 일 】', 'location');
    const orders = this.engine.state.workshopOrders;
    const slots = this.engine.workshopSlots();
    this.print(`  배치한 유닛이 매일 밤 ${slots}개까지 한다. 재료가 없으면 그 일은 건너뛴다.`, 'dim');
    if (!this.engine.state.facilities.workshop.unitId) this.print('  아직 배치한 유닛이 없다.', 'error');
    this.printBlank();
    this.print('── 맡긴 일 (고르면 뺀다) ──', 'system');
    if (!orders.length) this.print('  없음', 'dim');
    this._orderChoices = [];
    const add = (text, choice) => {
      this._orderChoices.push(choice);
      this.printOption(`${this._orderChoices.length}`, `  ${this._orderChoices.length}. ${text}`);
    };
    orders.forEach((o, i) => add(this.noteText(o), { remove: i }));
    this.printBlank();
    this.print('── 맡길 수 있는 일 ──', 'system');
    this.getWorkshopChoices().forEach(o => add(this.noteText(o), { order: o }));
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
    this.setActions([{key:'0', label:'돌아가기'}]);
  };

  // 하나뿐일 수 있는 스프링은 맡기지 않는다
  App.prototype.getWorkshopChoices = function () {
    const inv = this.engine.state.inventory;
    const choices = [];
    for (const id of Object.keys(inv).filter(k => inv[k] > 0 && /^MAT_[A-Z_]+$/.test(k))) {
      for (const suffix of ['_FIRED', '_CRUSHED']) {
        if (this.engine.data.materials.some(m => m.id === id + suffix)) choices.push({ mats: [id], result: id + suffix });
      }
    }
    choices.push(...this.crafting.getNotes());
    return choices.filter(o => !o.mats.includes('MAT_SPRING') && o.result !== 'ITEM_COMPRESSOR' && !o.result.startsWith('UNK_'));
  };

  App.prototype.handleWorkshopOrders = function (cmd) {
    if (cmd === '0') { this.showFacilityDetail(); return; }
    const choice = this._orderChoices[parseInt(cmd) - 1];
    if (!choice) { this.print('올바른 번호를 입력하세요.', 'error'); return; }
    const orders = this.engine.state.workshopOrders;
    if (choice.order) {
      if (orders.length >= this.engine.workshopSlots()) {
        this.print('더 맡길 수 없다. 맡긴 일을 하나 빼야 한다.', 'error');
        return;
      }
      orders.push({ mats: [...choice.order.mats], result: choice.order.result });
    } else {
      orders.splice(choice.remove, 1);
    }
    this.showWorkshopOrders();
  };

  App.prototype.showFacilityAssign = function () {
    this.currentScreen = 'facility_assign';

    const availableUnits = this.engine.state.ownedUnits.filter(u =>
      !u.isKnockedOut && !u.assignedFacility && !this.engine.state.party.includes(u.instanceId)
    );
    this._unitList = availableUnits;

    this.printBlank();
    this.print('── 배치할 유닛 선택 ──', 'system');

    if (availableUnits.length === 0) {
      this.print('  배치 가능한 유닛이 없습니다.', 'dim');
      this.print('  (파티/시설에 속하지 않고 기절하지 않은 유닛만 가능)', 'dim');
      this.printOption('0', '  0. 돌아가기');
      return;
    }

    availableUnits.forEach((u, i) => {
      this.printOption(`${i + 1}`, `  ${i + 1}. ${u.name} Lv.${u.level}`);
    });
    this.printBlank();
    this.printOption('0', '  0. 돌아가기');
    this.printBlank();
  };

  App.prototype.handleFacilityAssign = function (cmd) {
    if (cmd === '0') {
      this.showFacilityDetail();
      return;
    }
    const idx = parseInt(cmd);
    if (isNaN(idx) || idx < 1 || idx > this._unitList.length) {
      this.print('올바른 번호를 입력하세요.', 'error');
      return;
    }

    const unitInstance = this._unitList[idx - 1];
    const result = this.economy.assignUnit(unitInstance.instanceId, this._facilityKey);
    this.printBlank();
    if (result.success) {
      this.print(result.message, 'success');
      this.engine.markTutorial('firstPlacement');
      this._facilityList = this.economy.getAllFacilities();
    } else {
      this.print(result.reason, 'error');
    }
    this.printBlank();
    this.setActions([{key:'0', label:'돌아가기'}]);
    this.updateStatus();
    this.showFacilityDetail();
  };

  App.prototype.doFacilityUnassign = function () {
    const result = this.economy.unassignUnit(this._facilityKey);
    this.printBlank();
    if (result.success) {
      this.print(result.message, 'success');
      this._facilityList = this.economy.getAllFacilities();
    } else {
      this.print(result.reason, 'error');
    }
    this.printBlank();
    this.updateStatus();
    this.showFacilityDetail();
  };
};
