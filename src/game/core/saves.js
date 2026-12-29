'use strict';

// 저장과 불러오기
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class SavesPart {
  // Save / Load — 3 slots + auto save
  saveGame(slot = 0) {
    try {
      const saveData = JSON.stringify(this.state);
      const meta = {
        slot,
        date: `${this.state.year}년 ${this.state.month}월 ${this.state.day}일`,
        soulPower: this.state.soulPower,
        units: this.state.ownedUnits.length,
        floor: this.state.dungeon.maxFloorReached,
        realTime: new Date().toLocaleString('ko-KR'),
        playerHp: `${this.state.player.hp}/${this.state.player.maxHp}`
      };
      localStorage.setItem(`project_al_save_${slot}`, saveData);
      localStorage.setItem(`project_al_meta_${slot}`, JSON.stringify(meta));
      return true;
    } catch(e) {
      return false;
    }
  }

  loadGame(slot = 0) {
    try {
      const saveData = localStorage.getItem(`project_al_save_${slot}`);
      if (saveData) {
        this.state = JSON.parse(saveData);
        this.refreshUnitNames();
        this.ensureV2State();
        this.resetItemList();
        this.upgradeOldSave();
        return true;
      }
      return false;
    } catch(e) {
      return false;
    }
  }

  // 예전 저장 파일을 지금 규칙에 맞춘다
  upgradeOldSave() {
    this.refreshPartTiers();
    // 시작 층 해금이 생기기 전의 저장: 이미 지나간 만큼 열어 준다
    if (!this.state.dungeon.startFloors) {
      this.state.dungeon.startFloors = [1];
      this.openStartFloorsUpTo(this.state.dungeon.maxFloorReached);
      if (this.state.milestones.firstBossDefeated) this.openStartFloor(6);
      if (this.state.milestones.floor10Cleared) this.openStartFloor(11);
    }
    for (const unit of this.state.ownedUnits) {
      // 기초 무기·방어구에 수치가 생기기 전에 입힌 장비는 한 번만 더해 준다
      if (!this.state.basicGearCounted) {
        for (const id of Object.values(unit.equipment || {})) {
          if (id !== 'ITEM_BASIC_WEAPON' && id !== 'ITEM_BASIC_ARMOR') continue;
          const { type, value } = this.data.materials.find(m => m.id === id).effect;
          unit[type === 'atkUp' ? 'atk' : 'def'] += value;
        }
      }
      this.refreshDefenseProfile(unit);
    }
    this.state.basicGearCounted = true;
  }

  // Auto save (slot 0)
  autoSave() {
    return this.saveGame(0);
  }

  // Get save slot info for display
  getSaveSlots() {
    const slots = [];
    for (let i = 0; i <= 2; i++) {
      try {
        const meta = localStorage.getItem(`project_al_meta_${i}`);
        if (meta) {
          slots.push({ slot: i, ...JSON.parse(meta) });
        } else {
          slots.push({ slot: i, empty: true });
        }
      } catch(e) {
        slots.push({ slot: i, empty: true });
      }
    }
    return slots;
  }

  deleteSave(slot) {
    localStorage.removeItem(`project_al_save_${slot}`);
    localStorage.removeItem(`project_al_meta_${slot}`);
  }

  // 유닛 이름을 바꿨을 때, 예전 저장에 남은 옛 이름을 지금 이름으로 맞춘다
  refreshUnitNames() {
    for (const unit of this.state.ownedUnits) {
      const unitDef = this.data.units.find(u => u.id === unit.unitId);
      if (unitDef) unit.name = unitDef.name;
    }
  }
}

module.exports = SavesPart;
