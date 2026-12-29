'use strict';

// 달력 — 하루/한 달 넘기기, 유지비, 월말 생산
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class CalendarPart {
  // Time management
  advanceDay() {
    this.state.day++;
    this.state.stamina = this.state.maxStamina; // reset stamina
    this.state.ap = this.state.apMax || 3; // v2: 행동 회복
    this.state.dayAction = null; // 하루 행동 루트 리셋

    // Player natural HP recovery (30% per day)
    const player = this.state.player;
    if (player.hp < player.maxHp) {
      const heal = Math.floor(player.maxHp * this.balance.num('economy.csv', 'recovery', 'daily_player_heal_ratio'));
      player.hp = Math.min(player.maxHp, player.hp + heal);
    }
    // Player injury recovery
    if (player.recoveryDays > 0) {
      player.recoveryDays--;
    }

    // 유닛도 하루가 지나면 체력이 찬다 (기절해 있는 동안에도 차오른다)
    const unitHeal = this.balance.num('economy.csv', 'recovery', 'daily_unit_heal_ratio');
    for (const unit of this.state.ownedUnits) {
      unit.hp = Math.min(unit.maxHp, unit.hp + Math.floor(unit.maxHp * unitHeal));
      if (unit.recoveryDays > 0) {
        unit.recoveryDays--;
        if (unit.recoveryDays <= 0) {
          unit.isKnockedOut = false;
        }
      }
    }

    // Check month end
    if (this.state.day > 30) {
      this.advanceMonth();
    }

    return this.getDayReport();
  }

  advanceMonth() {
    this.state.day = 1;
    this.state.month++;

    if (this.state.month > 12) {
      this.state.month = 1;
      this.state.year++;
    }

    // Monthly maintenance cost
    if (this.state.milestones.compressorBuilt) {
      this.state.maintenanceCost = this.calcMaintenanceCost();
      this.state.soulPower -= this.state.maintenanceCost;
    }

    // Facility production
    this.processFacilityProduction();

    // 훅: 트레잇 월말생산 (황금알·야금계 — 밤이 낳는 금)
    this._processTraitMonthlyProduce();

    // Update active sigils for the month
    this.updateActiveSignals();

    return this.getMonthReport();
  }

  _processTraitMonthlyProduce() {
    const reg = (this.data && this.data.traits) || [];
    const byId = new Map(reg.map(t => [t.id, t]));
    const PER_UNIT = 25; // 잠정 — 통합 밸런싱
    let total = 0;
    const producers = [];
    for (const u of (this.state.ownedUnits || [])) {
      const has = (u.traits || []).some(tid => {
        const t = byId.get(tid);
        return t && (t.effects || []).some(e => e.target === '월말생산' && e.op === 'unlock');
      });
      if (has) { total += PER_UNIT; producers.push(u.name || u.id); }
    }
    if (total > 0) {
      this.state.soulPower += total;
      this.state.lastTraitProduce = { total, producers };
    } else {
      this.state.lastTraitProduce = null;
    }
    return total;
  }

  calcMaintenanceCost() {
    // economy_soul_curve v1.0 §5: 기본 + 압축기 + 시설당 + 강화 단계당
    const m = key => this.balance.num('economy.csv', 'maintenance', key);
    let cost = m('base_cost');
    if (this.state.equipment.compressor) cost += m('compressor_cost');
    for (const fac of Object.values(this.state.facilities)) {
      if (fac.level >= 1) cost += m('facility_base') + m('facility_per_enhance') * (fac.level - 1);
    }
    return cost;
  }

  processFacilityProduction() {
    const fac = this.state.facilities;
    for (const row of this.balance.getRows('economy.csv', 'facility_production')) {
      const level = fac[row.facility].level;
      if (level > 0) this.addMaterial(row.material, row.qty_per_level * level);
    }

    // 가공소: 자동 가공 (레벨 × 횟수만큼 인벤토리 재료를 가공)
    if (fac.workshop.level > 0 && fac.workshop.unitId) {
      this.state._workshopResults = this.processWorkshopAuto(fac.workshop.level);
    }
  }

  // 가공소 자동 가공: 인벤토리에서 원재료를 가마로 가공
  processWorkshopAuto(level) {
    const results = [];
    const maxProcesses = level * this.balance.num('economy.csv', 'workshop_auto', 'processes_per_level');
    const processable = ['MAT_HERB', 'MAT_CATALYST_HERB', 'MAT_IRON_ORE', 'MAT_MAGIC_STONE', 'MAT_POISON_FISH', 'MAT_SLIME_CORE', 'MAT_CRYSTAL_BUTTERFLY', 'MAT_LODESTONE_TOOTH'];

    // Lv1: 가마만, Lv2: 가마+분쇄, Lv3: 가마+분쇄+압축
    const availEquip = ['furnace'];
    if (level >= 2) availEquip.push('crusher');
    if (level >= 3 && this.state.equipment.compressor) availEquip.push('compressor');

    let processed = 0;
    for (const matId of processable) {
      if (processed >= maxProcesses) break;
      const qty = this.state.inventory[matId] || 0;
      if (qty <= 1) continue; // 최소 1개는 남김

      // 가공할 장비 선택 (순서대로)
      const equipId = availEquip[processed % availEquip.length];
      const suffixMap = { furnace: '_FIRED', crusher: '_CRUSHED', compressor: '_COMPRESSED' };
      const resultId = `${matId}${suffixMap[equipId]}`;
      const resultMat = this.data.materials.find(m => m.id === resultId);

      if (resultMat) {
        this.removeMaterial(matId, 1);
        this.addMaterial(resultId, 1);
        results.push({ from: this.getMaterialName(matId), to: resultMat.name, equipment: equipId });
        processed++;
      }
    }
    return results;
  }

  updateActiveSignals() {
    // Rotate active sigils (2-3 per month)
    const sigils = [1, 2, 3, 4, 5, 6, 7];
    const monthIndex = (this.state.month - 1) % 7;
    this.state.activeSignals = [
      sigils[monthIndex],
      sigils[(monthIndex + 3) % 7]
    ];
  }

  // 월말 가공소 결과를 꺼낸다 (한 번 보여주면 비운다)
  takeWorkshopResults() {
    const results = this.state._workshopResults;
    if (results && results.length) this.state._workshopResults = null;
    return results || [];
  }

  getDayReport() {
    return { day: this.state.day, month: this.state.month };
  }

  getMonthReport() {
    return {
      month: this.state.month,
      year: this.state.year,
      maintenanceCost: this.state.maintenanceCost,
      facilityProduction: true,
      activeSignals: this.state.activeSignals
    };
  }
}

module.exports = CalendarPart;
