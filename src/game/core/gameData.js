'use strict';

// 게임 데이터 읽기 — CSV/JSON 표를 읽어 engine.data에 담는다
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class GameDataPart {
  // 표를 전부 읽어 engine.data 모양으로 돌려준다
  loadGameData() {
    const rawRecipes = require('../data/recipes.json');
    const traits = this._need(this._loadTraitsFromCSV(), 'traits.csv');
    const units = this._need(this._loadUnitsFromCSV(), 'units.csv');
    this._nameAdultTraits(units, traits);
    return {
      materials: require('../data/materials.json'),
      units,
      dungeonMap: this._flattenDungeon(require('../data/dungeonMap.json')), // {floors:{...}} → 평평한 배열
      recipes: [...(rawRecipes.basic || []), ...(rawRecipes.hidden || [])],
      processing: this._flattenProcessing(require('../data/processing.json')),
      traits,
      traitSynthesis: this._need(this._loadSynthesisFromCSV(), 'traitSynthesis.csv')
    };
  }

  // units.csv에는 성인 특성의 id만 있다. 이름과 설명은 traits.csv에서 찾아 붙인다
  _nameAdultTraits(units, traits) {
    for (const { adultTrait } of units) {
      if (!adultTrait) continue;
      const trait = traits.find(t => t.id === adultTrait.id);
      adultTrait.name = trait ? trait.name : '(이름 미정)';
      adultTrait.description = (trait && trait.description) || '';
    }
  }

  // 표가 비거나 깨졌으면 낡은 값으로 넘어가지 않고 바로 알린다
  _need(rows, filename) {
    if (!rows) throw new Error(`${filename} 표를 읽지 못했습니다. src/game/balance/${filename} 파일을 확인하세요.`);
    return rows;
  }

  // ===== Data normalization helpers =====

  _flattenDungeon(raw) {
    // Convert {floors: {"1": {nodes:[...]}, ...}} to flat node array
    if (Array.isArray(raw)) return raw;
    const nodes = [];
    const floors = raw.floors || raw;
    for (const [floorKey, floorData] of Object.entries(floors)) {
      const floorNodes = floorData.nodes || floorData;
      if (Array.isArray(floorNodes)) {
        for (const node of floorNodes) {
          nodes.push(node);
        }
      }
    }
    return nodes;
  }

  _flattenProcessing(raw) {
    // Convert processing data to flat lookup: { "MAT_ID_equipmentId": result }
    if (!raw) return {};
    const flat = {};

    // Map equipment IDs to our internal names
    const equipIdMap = { 'EQUIP_KILN': 'furnace', 'EQUIP_CRUSHER': 'crusher', 'EQUIP_COMPRESSOR': 'compressor' };

    // Handle rules array: [{materialId, equipment, resultId, ...}]
    if (Array.isArray(raw.rules)) {
      for (const rule of raw.rules) {
        const equipKey = equipIdMap[rule.equipment] || rule.equipment;
        const matId = rule.materialId;
        if (matId && equipKey) {
          flat[`${matId}_${equipKey}`] = {
            resultId: rule.resultId,
            resultName: rule.resultName,
            resultTags: rule.resultTags || {},
            description: rule.description || ''
          };
        }
      }
    }
    return flat;
  }

  // ===== CSV loaders (balance/ directory) =====

  _loadTraitsFromCSV() {
    try {
      // 정규화 로더: effects/bridges 파싱 + 모든 컬럼(subMain/acquire/contraPair 등) 보존
      const cats = this.balance.loadTraits('traits.csv');
      const result = [];
      for (const section of ['combat', 'personality', 'adult', 'body']) {
        for (const trait of (cats[section] || [])) {
          // landscapeTags 중첩 (body)
          if (trait.ls_smell || trait.ls_sound || trait.ls_visual || trait.ls_temperature || trait.ls_texture) {
            trait.landscapeTags = {
              smell: trait.ls_smell || null, sound: trait.ls_sound || null,
              visual: trait.ls_visual || null, temperature: trait.ls_temperature || null,
              texture: trait.ls_texture || null,
            };
          }
          result.push(trait);
        }
      }
      return result.length > 0 ? result : null;
    } catch (e) {
      return null;
    }
  }

  _loadUnitsFromCSV() {
    try {
      const rows = this.balance.load('units.csv');
      const unitRows = rows.units;
      if (!unitRows || !Array.isArray(unitRows)) return null;
      const result = [];
      for (const row of unitRows) {
        if (row._headers || row._kv) continue;
        const unit = {
          id: row.id, name: row.name, level: row.level,
          sigil: row.sigil, sigilName: row.sigilName,
          category: row.category,
          primaryElement: row.primaryElement || null,
          secondaryElement: row.secondaryElement || null,
          acquisition: row.acquisition || null,
          combatTraits: (row.combatTraits || '').split(';').filter(Boolean).map(id => ({ id })),
          personalityTraits: (row.personalityTraits || '').split(';').filter(Boolean).map(id => ({ id })),
          adultTrait: row.adultTrait ? { id: row.adultTrait } : null,
          habitat: row.habitat || '',
          appearance: row.appearance || ''
        };
        unit.baseStats = this.unitBaseStats(unit); // units.csv의 hp·atk·def·spd 칸은 쓰지 않는다
        result.push(unit);
      }
      return result.length > 0 ? result : null;
    } catch (e) {
      return null;
    }
  }

  _loadSynthesisFromCSV() {
    try {
      const rows = this.balance.load('traitSynthesis.csv');
      const result = [];
      for (const [section, sectionData] of Object.entries(rows)) {
        if (!Array.isArray(sectionData)) continue;
        for (const row of sectionData) {
          if (row._headers || row._kv) continue;
          result.push({
            id: row.id, name: row.name,
            requiredTraits: (row.requiredTraits || '').split(';').filter(Boolean),
            resultTrait: row.resultTrait,
            resultCategory: row.resultCategory || null,
            tier: row.tier,
            effect: row.effect || '',
            description: row.description || ''
          });
        }
      }
      return result.length > 0 ? result : null;
    } catch (e) {
      return null;
    }
  }
}

module.exports = GameDataPart;
