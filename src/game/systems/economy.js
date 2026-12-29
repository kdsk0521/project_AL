'use strict';

// Economy System - Soul power, city facilities, maintenance
class EconomySystem {
  constructor(engine) {
    this.engine = engine;
  }

  maxFacilityLevel() {
    return this.engine.balance.num('economy.csv', 'facility_limits', 'max_level'); // 1=건설, 2~5=흑백황적 강화
  }

  // Build or upgrade a facility
  buildFacility(facilityKey) {
    const MAX_FACILITY_LEVEL = this.maxFacilityLevel();
    const state = this.engine.state;
    const facility = state.facilities[facilityKey];
    if (!facility) return { success: false, reason: '시설을 찾을 수 없습니다.' };
    if (facility.level >= MAX_FACILITY_LEVEL) return { success: false, reason: `이미 최대 레벨(${MAX_FACILITY_LEVEL})입니다.` };

    const cost = this.getFacilityCost(facilityKey, facility.level + 1);

    if (state.soulPower < cost.soulPower) {
      return { success: false, reason: `영혼력이 부족합니다. (필요: ${cost.soulPower})` };
    }

    // Check material requirements
    for (const [matId, qty] of Object.entries(cost.materials || {})) {
      if (!this.engine.hasMaterial(matId, qty)) {
        return { success: false, reason: `${this.engine.getMaterialName(matId)}이(가) 부족합니다. (필요: ${qty})` };
      }
    }

    // v4.8: 강화 게이트 — 색 일치 엘릭서 1개 (밀도 = 효과량 계수로 기록)
    let elixirUse = null;
    if (cost.elixir) {
      elixirUse = this._findOwnedElixir(cost.elixir.color);
      if (!elixirUse) {
        return { success: false, reason: `${cost.elixir.color}화 엘릭서가 필요합니다.` };
      }
    }

    // Consume resources
    state.soulPower -= cost.soulPower;
    for (const [matId, qty] of Object.entries(cost.materials || {})) {
      this.engine.removeMaterial(matId, qty);
    }
    if (elixirUse) {
      this.engine.removeMaterial(elixirUse.id, 1);
      facility.enhDensity = facility.enhDensity || {};
      facility.enhDensity[facility.level + 1] = elixirUse.density || 1;
    }

    facility.level++;

    return {
      success: true,
      facilityKey,
      newLevel: facility.level,
      message: `${this.getFacilityName(facilityKey)} 레벨 ${facility.level}로 확장 완료!`
    };
  }

  // 색이 맞는 엘릭서를 가지고 있나 (화면 표시용)
  hasElixir(color) {
    return !!this._findOwnedElixir(color);
  }

  // 보유 인벤토리에서 색 일치 엘릭서 탐색 — 밀도 높은 것 우선 (잠정. 선택 UI는 화면 패스)
  _findOwnedElixir(color) {
    const inv = this.engine.state.inventory || {};
    let best = null;
    for (const matId of Object.keys(inv)) {
      if (inv[matId] <= 0) continue;
      const m = this.engine.data.materials.find(x => x.id === matId);
      if (m && m.elixir && m.color === color) {
        if (!best || (m.density || 1) > (best.density || 1)) best = m;
      }
    }
    return best;
  }

  // 강화 밀도 → 효과량 계수 (수치 잠정 — balance/economy.csv [elixir_constants].densityEffBonus)
  getFacilityEfficiency(facilityKey) {
    const f = this.engine.state.facilities[facilityKey];
    if (!f || !f.enhDensity) return 1;
    const ds = Object.values(f.enhDensity);
    if (!ds.length) return 1;
    let c = 0.25;
    try {
      const kv = this.engine.balance.getKV('economy.csv', 'elixir_constants');
      if (kv && kv.densityEffBonus != null) c = Number(kv.densityEffBonus);
    } catch (e) { /* fallback */ }
    const avg = ds.reduce((sum, v) => sum + v, 0) / ds.length;
    return 1 + c * Math.max(0, avg - 1);
  }

  // 비용 표 = economy.csv [facility_costs] · [facility_enhance]
  getFacilityCost(facilityKey, targetLevel) {
    const rows = this.engine.balance.getRows('economy.csv', 'facility_costs');
    const row = rows.find(r => r.facility === facilityKey);
    if (!row) throw new Error(`economy.csv 표의 [facility_costs]에 ${facilityKey} 줄이 없습니다.`);

    // Lv1 = 건설: 영혼력 전액 + 재료
    if (targetLevel <= 1) {
      const materials = {};
      for (const cell of [row.mat1, row.mat2]) {
        if (!cell) continue;
        const [matId, qty] = cell.split('=');
        materials[matId] = Number(qty);
      }
      return { soulPower: row.build_soul, elixir: null, materials };
    }

    // Lv2~5 = 강화: 기준액 × 비율 + 색 맞는 엘릭서 1개 (재료 요구는 엘릭서로 대체, v4.8)
    // 기준액이 건설비와 다른 시설은 해금보다 강화가 본체인 곳 (관측소, 유닛 거처, 조교 공방)
    const steps = this.engine.balance.getRows('economy.csv', 'facility_enhance');
    const step = steps.find(r => r.level === targetLevel) || steps[steps.length - 1];
    return {
      soulPower: Math.floor(row.enhance_base * step.cost_ratio),
      elixir: { color: step.elixir, count: 1 },
      materials: {}
    };
  }

  getFacilityName(key) {
    const names = {
      well: '우물',
      slimeFarm: '슬라임 농장',
      fishery: '낚시터',
      greenhouse: '온실',
      expeditionHQ: '탐사 경비 시설',
      workshop: '가공소',
      kitchen: '주방',
      storage: '식량 저장고',
      compendiumOffice: '전서 관리소',
      trainingGround: '훈련장',
      dormitory: '유닛 거처',
      plaza: '광장',
      trainingWorkshop: '조교 공방',
      butterflyFarm: '수정나비 양식장',
      observatory: '관측소',
      laboratory: '연구소'
    };
    return names[key] || key;
  }

  getFacilityDescription(key, level) {
    if (level === 0) {
      const descs = {
        well: '물을 자동으로 수급할 수 있다.',
        slimeFarm: '슬라임핵을 자동으로 수급할 수 있다.',
        fishery: '독물고기를 자동으로 수급할 수 있다.',
        greenhouse: '촉매초를 자동으로 수급할 수 있다.',
        expeditionHQ: '전멸 시 유실물 회수 + 탐사 보급.',
        workshop: '유닛을 배치하면 매일 밤 맡긴 일을 한다. 레벨↑ = 맡길 수 있는 일↑'
      };
      return descs[key] || '';
    }
    const production = this.getProductionPerMonth(key, level);
    return key === 'workshop' ? `Lv.${level} — ${production}` : `Lv.${level} — 월 생산: ${production}`;
  }

  getProductionPerMonth(key, level) {
    const row = this.engine.balance.getRows('economy.csv', 'facility_production').find(r => r.facility === key);
    if (row) return `${this.engine.getMaterialName(row.material)} ×${row.qty_per_level * level}`;
    if (key === 'expeditionHQ') return `회수율 ${100 * this.engine.balance.num('economy.csv', 'facility_limits', 'expedition_recovery_per_level') * level}%`;
    if (key === 'workshop') return `하룻밤에 맡긴 일 ${level * this.engine.balance.num('economy.csv', 'workshop_auto', 'processes_per_level')}개`;
    return '—';
  }

  // Assign unit to facility
  assignUnit(instanceId, facilityKey) {
    const unit = this.engine.getUnitInstance(instanceId);
    if (!unit) return { success: false, reason: '유닛을 찾을 수 없습니다.' };

    const facility = this.engine.state.facilities[facilityKey];
    if (!facility) return { success: false, reason: '시설을 찾을 수 없습니다.' };
    if (facility.level === 0) return { success: false, reason: '시설이 건설되지 않았습니다.' };

    // Remove from party if in party
    this.engine.state.party = this.engine.state.party.filter(id => id !== instanceId);

    // Unassign from current facility
    if (unit.assignedFacility) {
      const oldFac = this.engine.state.facilities[unit.assignedFacility];
      if (oldFac) oldFac.unitId = null;
    }

    // Assign
    facility.unitId = instanceId;
    unit.assignedFacility = facilityKey;

    return {
      success: true,
      message: `${unit.name}을(를) ${this.getFacilityName(facilityKey)}에 배치했다.`
    };
  }

  // Remove unit from facility
  unassignUnit(facilityKey) {
    const facility = this.engine.state.facilities[facilityKey];
    if (!facility || !facility.unitId) return { success: false, reason: '배치된 유닛이 없습니다.' };

    const unit = this.engine.getUnitInstance(facility.unitId);
    if (unit) {
      unit.assignedFacility = null;
    }
    facility.unitId = null;

    return {
      success: true,
      message: `${this.getFacilityName(facilityKey)}에서 유닛을 해제했다.`
    };
  }

  // Get monthly report
  getMonthlyReport() {
    const state = this.engine.state;
    const report = {
      income: 0,
      expenses: 0,
      facilityProduction: [],
      balance: state.soulPower
    };

    // Expenses
    if (state.milestones.compressorBuilt) {
      report.expenses = this.engine.calcMaintenanceCost();
    }

    // Facility production summary
    for (const [key, fac] of Object.entries(state.facilities)) {
      if (fac.level > 0) {
        report.facilityProduction.push({
          name: this.getFacilityName(key),
          level: fac.level,
          production: this.getProductionPerMonth(key, fac.level),
          unitAssigned: fac.unitId ? this.engine.getUnitInstance(fac.unitId)?.name : '없음'
        });
      }
    }

    return report;
  }

  // Get all facilities info for display
  getAllFacilities() {
    const result = [];
    for (const [key, fac] of Object.entries(this.engine.state.facilities)) {
      const assignedUnit = fac.unitId ? this.engine.getUnitInstance(fac.unitId) : null;
      result.push({
        key,
        name: this.getFacilityName(key),
        level: fac.level,
        description: this.getFacilityDescription(key, fac.level),
        assignedUnit: assignedUnit ? assignedUnit.name : null,
        upgradeCost: fac.level < this.maxFacilityLevel() ? this.getFacilityCost(key, fac.level + 1) : null
      });
    }
    return result;
  }

  // Build compressor (special milestone)
  buildCompressor() {
    const state = this.engine.state;

    if (state.equipment.compressor) {
      return { success: false, reason: '이미 압축기가 있습니다.' };
    }

    // Requires: 스프링 ×1 + 마법강철 ×1
    if (!this.engine.hasMaterial('MAT_SPRING', 1)) {
      return { success: false, reason: '스프링이 부족합니다.' };
    }

    // Check for 마법강철 (crafted material)
    const magicSteel = Object.keys(state.inventory).find(id => {
      const mat = this.engine.data.materials.find(m => m.id === id);
      return mat && mat.name === '마법강철';
    });

    if (!magicSteel || !this.engine.hasMaterial(magicSteel, 1)) {
      return { success: false, reason: '마법강철이 부족합니다.' };
    }

    this.engine.removeMaterial('MAT_SPRING', 1);
    this.engine.removeMaterial(magicSteel, 1);

    state.equipment.compressor = true;
    state.milestones.compressorBuilt = true;

    return {
      success: true,
      message: '압축기를 제작했다! 새로운 가공 경로가 개방되었다. (주의: 이제부터 월간 유지비가 발생합니다)'
    };
  }

  // Check bankruptcy
  checkBankruptcy() {
    if (this.engine.state.soulPower < 0) {
      return {
        bankrupt: true,
        message: '영혼력이 바닥났다... 공방을 유지할 수 없다.'
      };
    }
    return { bankrupt: false };
  }
}

module.exports = EconomySystem;
