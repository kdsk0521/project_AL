'use strict';

// Crafting System - Processing (tag transformation) + Combining (tag-based)
// 가공품 id 끝에 붙는 표시
const PROCESS_SUFFIX = { furnace: '_FIRED', crusher: '_CRUSHED', compressor: '_COMPRESSED' };

class CraftingSystem {
  constructor(engine) {
    this.engine = engine;

    // 모순 태그 쌍 — processing.csv [tag_contradictions] (v4.8 데이터화, 하드코딩=폴백)
    let pairRows = [];
    try { pairRows = engine.balance ? engine.balance.getRows('processing.csv', 'tag_contradictions') : []; } catch (e) { /* fallback */ }
    this.contradictionPairs = (pairRows && pairRows.length)
      ? pairRows.map(r => [r.tagA, r.tagB])
      : [
        ['회복', '공격'], ['독성', '수호'], ['억제', '분산'],
        ['조련', '부여'], ['촉매', '마력촉매'],
        ['경도', '가공성'], ['전도', '보존'],
        ['열', '광'], ['위', '동'],
        ['기체', '결정'], ['액체', '분말'], ['식물', '광물']
      ];

    // Tag name mapping for auto-naming
    this.functionNames = {
      '회복': '회복', '독성': '맹독', '억제': '봉인', '분산': '확산',
      '공격': '파괴', '수호': '방호', '조련': '조련', '부여': '부여',
      '촉매': '변성', '마력촉매': '연성'
    };

    this.materialPropertyNames = {
      '경도': '견고한', '가공성': '용이한', '전도': '감응하는', '보존': '지속'
    };

    this.elementPrefixes = {
      '열': '열변의', '위': '압쇄의', '광': '광변의', '동': '진동의', '식': '기이한', '자': '끌리는'
    };

    this.formSuffixes = {
      '액체': '수', '분말': '분', '광물': '석', '유기': '체',
      '기체': '기', '결정': '정', '식물': '초'
    };
  }

  // ===== PROCESSING (가공) =====

  // Get available processing options for a material
  getProcessingOptions(matId) {
    const mat = this.engine.data.materials.find(m => m.id === matId);
    if (!mat) return [];

    const options = [];
    const equip = this.engine.state.equipment;

    // 가마 (furnace) - 열 주입 + 자 해방
    if (equip.furnace) {
      if (mat.tags.form !== '기체' || mat.id === 'MAT_WATER') {
        // Water can be processed (becomes steam)
        options.push({ equipment: 'furnace', name: '가마 (굽기)', id: 'furnace' });
      }
    }

    // 분쇄기 (crusher) - 위 해방 + 식 해방
    if (equip.crusher) {
      if (mat.tags.form !== '액체' && mat.tags.form !== '기체') {
        options.push({ equipment: 'crusher', name: '분쇄기 (부수기)', id: 'crusher' });
      }
    }

    // 압축기 (compressor) - 위 주입 + 동 해방
    if (equip.compressor) {
      options.push({ equipment: 'compressor', name: '압축기 (누르기)', id: 'compressor' });
    }

    return options;
  }

  // 압축기를 짓기 전에 마지막 스프링을 다른 데 쓰려는가 (화면이 한 번 물어본다)
  usesLastSpring(matIds, qtyEach = 1) {
    const s = this.engine.state;
    if (s.equipment.compressor) return false;
    const used = matIds.filter(id => id === 'MAT_SPRING').length * qtyEach;
    if (!used || (matIds.includes('ITEM_MAGIC_STEEL') && matIds.length === 2)) return false; // 압축기 제작
    return (s.inventory.MAT_SPRING || 0) - used < 1;
  }

  // ═══ 연구노트 — 처음 해보는 조합만 하루 몇 장으로 막는다 (economy.csv [notebook]) ═══

  noteKey(matIds) {
    return [...matIds].sort().join('+');
  }

  notesLeft() {
    return Math.max(0, this.engine.balance.num('economy.csv', 'notebook', 'notes_per_day') - this.engine.state.notebook.usedToday);
  }

  isNoted(matIds) {
    return !!this.engine.state.notebook.entries[this.noteKey(matIds)];
  }

  canResearch(matIds) {
    return this.isNoted(matIds) || this.notesLeft() > 0;
  }

  // 성공한 조합을 적는다. 처음이면 한 장을 쓰고 true
  _writeNote(matIds, resultId) {
    if (this.isNoted(matIds)) return false;
    this.engine.state.notebook.entries[this.noteKey(matIds)] = { mats: [...matIds], result: resultId };
    this.engine.state.notebook.usedToday++;
    return true;
  }

  // 적어 둔 조합 목록
  getNotes() {
    return Object.values(this.engine.state.notebook.entries);
  }

  // ═══ 상자의 연구 힌트 — 재료 하나는 이름으로, 다른 하나는 성질로만 알려 준다 ═══

  chestItem(node) {
    return this._rebuildItem('CRAFT_' + [...node.chest.recipe].sort().join('_'));
  }

  chestHint(node) {
    const [hidden, named] = node.chest.recipe.map(id => this._rebuildItem(id));
    const funcs = hidden.tags.functions || [];
    return `${named.name} + ${funcs[0]} 성질이 ${funcs.length}겹인 ${(hidden.tags.forms || [])[0]} 재료`;
  }

  // 연 상자의 힌트 가운데 아직 풀지 못한 것
  openHints() {
    return this.engine.data.dungeonMap
      .filter(n => n.chest && this.engine.state.dungeon.visitedChests.includes(n.id) && !this.isNoted(n.chest.recipe))
      .map(n => ({ item: this.chestItem(n), hint: this.chestHint(n) }));
  }

  // ═══ 기기 시간 — economy.csv [machine_time]. 0일이면 바로 나온다 ═══

  machineRule(equipmentId) {
    return this.engine.balance.getRows('economy.csv', 'machine_time').find(row => row.machine === equipmentId)
      || { days: 0, max_qty: 1 };
  }

  // 돌아가는 중이면 { matId, resultId, qty, daysLeft }
  runningJob(equipmentId) {
    return this.engine.state.machines[equipmentId] || null;
  }

  // Process a material. 시간이 걸리는 기기는 qty개까지 한 번에 걸고, 결과는 하루를 넘길 때 나온다
  processMaterial(matId, equipmentId, qty = 1) {
    const mat = this.engine.data.materials.find(m => m.id === matId);
    if (!mat) return { success: false, reason: '재료를 찾을 수 없습니다.' };
    if (!this.engine.hasMaterial(matId)) return { success: false, reason: '재료가 부족합니다.' };

    const rule = this.machineRule(equipmentId);
    if (this.runningJob(equipmentId)) return { success: false, reason: '아직 돌아가는 중이다. 끝나야 다시 걸 수 있다.' };
    if (qty > rule.max_qty) return { success: false, reason: `한 번에 ${rule.max_qty}개까지 걸 수 있다.` };
    if (this.engine.state.inventory[matId] < qty) return { success: false, reason: '재료가 부족합니다.' };

    this.engine.removeMaterial(matId, qty);

    // Look up processing result from data
    const procData = this.engine.data.processing;
    const key = `${matId}_${equipmentId}`;
    const procResult = procData ? procData[key] : null;

    if (rule.days > 0) {
      const resultId = procResult ? procResult.resultId : this.applyProcessingRules(mat, equipmentId).id;
      this.engine.state.machines[equipmentId] = { matId, resultId, qty, daysLeft: rule.days };
      return { success: true, pending: true, days: rule.days, input: mat.name, equipment: equipmentId, qty };
    }

    if (procResult) {
      // Add result to inventory
      this.engine.addMaterial(procResult.resultId, 1);
      return {
        success: true,
        input: mat.name,
        equipment: equipmentId,
        result: procResult
      };
    }

    // Fallback: generate result from rules
    const result = this.applyProcessingRules(mat, equipmentId);
    this.engine.addMaterial(result.id, 1);

    return {
      success: true,
      input: mat.name,
      equipment: equipmentId,
      result
    };
  }

  applyProcessingRules(mat, equipmentId) {
    // 태그를 배열로 정규화 (복수 태그 대응)
    const tags = mat.tags || {};
    let funcs = tags.functions || (tags.function ? (Array.isArray(tags.function) ? [...tags.function] : [tags.function]) : []);
    let elems = tags.elements || (tags.element ? (Array.isArray(tags.element) ? [...tags.element] : [tags.element]) : []);
    let forms = tags.forms || (tags.form ? (Array.isArray(tags.form) ? [...tags.form] : [tags.form]) : []);
    funcs = funcs.filter(Boolean);
    elems = elems.filter(Boolean);
    forms = forms.filter(Boolean);

    const furnaceMap = { '회복':'보존', '촉매':'억제', '경도':'공격', '독성':'가공성', '전도':'수호', '가공성':'가공성', '분산':'부여' };
    const compressMap = { '회복':'수호', '촉매':'부여', '독성':'조련', '전도':'보존', '가공성':'전도', '경도':'경도', '분산':'전도' };

    if (equipmentId === 'furnace') {
      // 가마: 열 주입 (기능 전부 변환) + 자 해방 (자 원소 전부 제거)
      funcs = funcs.map(f => furnaceMap[f] || f);
      forms = forms.map(f => f === '액체' ? '기체' : f);
      elems = elems.filter(e => e !== '자'); // 자 제거
    } else if (equipmentId === 'crusher') {
      // 분쇄기: 위 해방 (형태 전부 → 분말) + 식 해방 (식 원소 전부 제거)
      forms = forms.map(() => '분말');
      elems = elems.filter(e => e !== '식'); // 식 제거
    } else if (equipmentId === 'compressor') {
      // 압축기: 위 주입 (기능 전부 변환) + 동 해방 (동 원소 전부 제거)
      funcs = funcs.map(f => compressMap[f] || f);
      forms = forms.map(() => '결정');
      elems = elems.filter(e => e !== '동'); // 동 제거
    }

    // 중복 유지! 중복 = tier 결정의 핵심
    // (보존×2, 식×2, 식물×2 → tier 2)
    const resultTags = {
      function: funcs.length === 1 ? funcs[0] : funcs,
      element: elems.length === 0 ? null : (elems.length === 1 ? elems[0] : elems),
      form: forms.length === 1 ? forms[0] : forms,
      functions: funcs, elements: elems, forms: forms
    };

    // ID format
    const resultId = `${mat.id}${PROCESS_SUFFIX[equipmentId] || '_PROC'}`;
    const resultName = this.generateName(resultTags);

    // Register as a material if not already exists
    // 가공 결과의 tier도 태그 밀도로 재계산
    const allProcTags = [...funcs, ...elems, ...forms].filter(Boolean);
    const procCounts = {};
    allProcTags.forEach(t => { procCounts[t] = (procCounts[t] || 0) + 1; });
    const procTotalTier = Object.values(procCounts).reduce((s, v) => s + v, 0);
    const procUnique = Object.keys(procCounts).length;
    const resultTier = procUnique > 0 ? Math.max(1, Math.floor(procTotalTier / procUnique)) : mat.tier;

    const existing = this.engine.data.materials.find(m => m.id === resultId);
    if (!existing) {
      this.engine.registerItem({
        id: resultId,
        name: resultName,
        tier: resultTier,
        tags: resultTags,
        source: `가공(${mat.name})`,
        lore: `${mat.name}을(를) 가공한 결과물.`
      });
    }

    return {
      id: resultId,
      name: resultName,
      tags: resultTags,
      tier: resultTier
    };
  }

  // ===== COMBINING (조합) =====

  // Combine two materials
  combine(matIdA, matIdB) {
    const matA = this.engine.data.materials.find(m => m.id === matIdA);
    const matB = this.engine.data.materials.find(m => m.id === matIdB);

    if (!matA || !matB) return { success: false, reason: '재료를 찾을 수 없습니다.' };
    if (!this.engine.hasMaterial(matIdA)) return { success: false, reason: `${matA.name}이(가) 부족합니다.` };
    if (!this.engine.hasMaterial(matIdB)) return { success: false, reason: `${matB.name}이(가) 부족합니다.` };

    if (!this.canResearch([matIdA, matIdB])) return { success: false, reason: this.NO_NOTE_TEXT };

    const made = this._combineNow(matA, matB);
    made.firstTime = this._writeNote([matIdA, matIdB], made.result.id);
    return made;
  }

  _combineNow(matA, matB) {
    const matIdA = matA.id, matIdB = matB.id;
    // Consume materials
    this.engine.removeMaterial(matIdA, 1);
    this.engine.removeMaterial(matIdB, 1);

    // Step 1: Check special recipes
    const specialResult = this.checkSpecialRecipe(matIdA, matIdB);
    if (specialResult) {
      this.engine.addMaterial(specialResult.id, 1);
      return { success: true, result: specialResult, type: 'special' };
    }

    // Step 2: Tag-based combining
    const combinedTags = this.mergeTags(matA.tags, matB.tags);
    const contradictions = this.countContradictions(combinedTags);

    if (contradictions >= 5) {
      // v4.8: 5쌍+ 붕괴 — 마력촉매(엘릭서 결)면 까마귀 머리(고정 아이템), 아니면 일반 미지 결과물
      const _allT = [...(combinedTags.functions || []), ...(combinedTags.elements || []), ...(combinedTags.forms || [])];
      if (_allT.includes('마력촉매')) {
        const caput = this.caputCorvi();
        this.engine.addMaterial('MAT_CAPUT_CORVI', 1);
        return { success: true, result: caput, type: 'collapse', contradictions };
      }
      // Unknown result
      // 같은 순간에 둘이 생겨도 id가 겹치지 않게 한다
      let stamp = Date.now();
      while (this.engine.data.materials.some(m => m.id === `UNK_${stamp}`)) stamp++;
      const unknownId = `UNK_${stamp}`;
      const unknownResult = {
        id: unknownId,
        name: '미지의 결과물',
        tier: Math.floor((matA.tier + matB.tier) / 2),
        tags: combinedTags,
        category: 'unknown',
        lore: '해석할 수 없는 무언가가 만들어졌다.'
      };
      this.engine.registerItem(unknownResult);
      this.engine.addMaterial(unknownId, 1);
      return { success: true, result: unknownResult, type: 'unknown', contradictions };
    }

    // Normal combination
    const result = this.createCombinedItem(matA, matB, combinedTags, contradictions);
    this.engine.addMaterial(result.id, 1);
    return { success: true, result, type: 'normal', contradictions };
  }

  // 까마귀 머리 — 엘릭서 결이 무너졌을 때 나오는 고정 아이템
  caputCorvi() {
    const known = this.engine.data.materials.find(m => m.id === 'MAT_CAPUT_CORVI');
    return known || this.engine.registerItem({
      id: 'MAT_CAPUT_CORVI', name: '미지 침전물', tier: 1,
      tags: { functions: [], elements: [], forms: [] }, category: 'unknown',
      source: '양조 붕괴',
      lore: '까마귀 머리(caput corvi) — 다섯 겹의 모순이 한 그릇 안에서 무너져 내린 검은 앙금. 연구소라면 무언가 읽어낼 수 있을지도 모른다.'
    });
  }

  // 예전 저장 파일에는 만든 아이템의 id와 수량만 있다. id에 적힌 재료로 정보를 다시 만든다
  restoreMissingItems() {
    for (const id of this.engine.findUnknownItemIds()) this._rebuildItem(id);
  }

  _rebuildItem(id) {
    const known = this.engine.data.materials.find(m => m.id === id);
    if (known) return known;
    if (id === 'MAT_CAPUT_CORVI') return this.caputCorvi();

    // 미지의 결과물은 id에 재료가 없어 태그를 되살릴 수 없다
    if (id.startsWith('UNK_')) {
      return this.engine.registerItem({
        id, name: '미지의 결과물', tier: 1, category: 'unknown',
        tags: { functions: [], elements: [], forms: [] },
        lore: '해석할 수 없는 무언가가 만들어졌다.'
      });
    }

    // 조합품: CRAFT_<재료A>_<재료B>
    if (id.startsWith('CRAFT_')) {
      const rest = id.slice('CRAFT_'.length);
      for (let i = rest.indexOf('_'); i !== -1; i = rest.indexOf('_', i + 1)) {
        const idB = rest.slice(i + 1);
        if (!/^(CRAFT|MAT|ITEM|UNK)_/.test(idB)) continue;
        const matA = this._rebuildItem(rest.slice(0, i));
        const matB = matA && this._rebuildItem(idB);
        if (!matB) continue;
        const tags = this.mergeTags(matA.tags, matB.tags);
        return this.createCombinedItem(matA, matB, tags, this.countContradictions(tags));
      }
    }

    // 가공품: <재료>_FIRED 등
    for (const [equipmentId, suffix] of Object.entries(PROCESS_SUFFIX)) {
      if (!id.endsWith(suffix)) continue;
      const mat = this._rebuildItem(id.slice(0, -suffix.length));
      if (mat) {
        this.applyProcessingRules(mat, equipmentId);
        return this.engine.data.materials.find(m => m.id === id);
      }
    }
    return null;
  }

  checkSpecialRecipe(matIdA, matIdB) {
    const recipes = this.engine.data.recipes;
    if (!recipes) return null;

    for (const recipe of recipes) {
      const mats = recipe.materials || [];
      if (mats.length === 2) {
        if ((mats[0] === matIdA && mats[1] === matIdB) ||
            (mats[0] === matIdB && mats[1] === matIdA)) {
          // Check if already registered as material
          let existing = this.engine.data.materials.find(m => m.id === recipe.resultId);
          if (!existing) {
            existing = {
              id: recipe.resultId,
              name: recipe.name,
              tier: recipe.tier || 1,
              tags: recipe.resultTags || {},
              source: '특수 레시피',
              lore: recipe.lore || '',
              category: recipe.category,
              effect: recipe.effect
            };
            this.engine.registerItem(existing);
          }
          return existing;
        }
      }
    }
    return null;
  }

  mergeTags(tagsA, tagsB) {
    const merged = {};

    // 배열화 헬퍼: 값을 무조건 배열로
    const toArr = (v) => !v ? [] : (Array.isArray(v) ? [...v] : [v]);

    // 기능 태그: 중복 유지 (회복+회복 = 회복×2)
    {
      const a = [...toArr(tagsA.functions || tagsA.function)];
      const b = [...toArr(tagsB.functions || tagsB.function)];
      merged.functions = [...a, ...b].filter(Boolean);
      merged.function = merged.functions[0] || null;
    }
    // 원소 태그: 중복 유지
    {
      const a = [...toArr(tagsA.elements || tagsA.element)];
      const b = [...toArr(tagsB.elements || tagsB.element)];
      merged.elements = [...a, ...b].filter(Boolean);
      merged.element = merged.elements[0] || null;
    }
    // 형태 태그: 중복 유지
    {
      const a = [...toArr(tagsA.forms || tagsA.form)];
      const b = [...toArr(tagsB.forms || tagsB.form)];
      merged.forms = [...a, ...b].filter(Boolean);
      merged.form = merged.forms[0] || null;
    }

    return merged;
  }

  countContradictions(tags) {
    let count = 0;
    const allTags = [
      ...(tags.functions || []),
      ...(tags.elements || []),
      ...(tags.forms || [])
    ];

    for (const [a, b] of this.contradictionPairs) {
      if (allTags.includes(a) && allTags.includes(b)) {
        count++;
      }
    }
    return count;
  }

  createCombinedItem(matA, matB, combinedTags, contradictions) {
    const tier = this.calcTier(matA, matB, combinedTags);
    const name = this.generateName(combinedTags);
    const category = this.determineCategory(combinedTags);
    // Deterministic ID: same inputs always produce same ID (so items stack)
    const idA = matA.id < matB.id ? matA.id : matB.id;
    const idB = matA.id < matB.id ? matB.id : matA.id;
    const id = `CRAFT_${idA}_${idB}`;

    // If already exists in materials, reuse it
    const existingCraft = this.engine.data.materials.find(m => m.id === id);
    if (existingCraft) {
      return existingCraft;
    }

    const item = {
      id,
      name,
      tier: Math.min(tier, 4),
      tags: combinedTags,
      category,                                      // 레거시 호환
      usages: this.determineUsages(combinedTags),    // v4.2 용도축
      functions: this.determineFunctions(combinedTags), // v4.2 기능축
      source: `조합(${matA.name}+${matB.name})`,
      lore: this.generateLore(combinedTags),
      effect: this.generateEffect(combinedTags, tier)
    };

    // ═══ v4.8 엘릭서 판정: 마력촉매 앵커 + 활성 모순쌍 1~4 = 색 ═══
    const elx = this.classifyElixir(combinedTags, contradictions);
    if (elx) {
      item.elixir = true;
      item.color = elx.color;        // 흑|백|황|적
      item.colorIdx = elx.colorIdx;  // 1~4
      item.density = item.tier;      // 밀도 = 태그 밀도 (tier 식 재사용, 방법 비지정)
      item.name = elx.color + '화 엘릭서';
      item.category = 'elixir';
      item.lore = CraftingSystem.ELIXIR_LORE[elx.color] || item.lore;
      item.effect = { type: 'elixir', color: elx.color, density: item.tier, desc: '시설 강화 재료 (' + elx.color + '화 · 밀도 ' + item.tier + ')' };
    }

    this.engine.registerItem(item);
    return item;
  }

  // 엘릭서 색 판정 (v4.8): 활성 모순쌍 수 = 색 (1흑/2백/3황/4적), 마력촉매 태그 = 판정 앵커 (물약과 구분)
  classifyElixir(tags, contradictions) {
    if (contradictions < 1 || contradictions > 4) return null;
    const allT = [...(tags.functions || []), ...(tags.elements || []), ...(tags.forms || [])];
    if (!allT.includes('마력촉매')) return null;
    const COLORS = { 1: '흑', 2: '백', 3: '황', 4: '적' };
    return { color: COLORS[contradictions], colorIdx: contradictions };
  }

  countDuplicates(tagsA, tagsB) {
    let count = 0;
    for (const key of Object.keys(tagsA)) {
      if (tagsA[key] && tagsA[key] === tagsB[key]) count++;
    }
    return count;
  }

  // ═══ Tier 계산: 태그 중복 = 집중 = 고tier, 태그 분산 = 다양 = 저tier ═══
  calcTier(matA, matB, combinedTags) {
    // 모든 태그를 풀어서 중복 카운트
    const allTags = [];
    for (const mat of [matA, matB]) {
      const tags = mat.tags || {};
      const funcs = tags.functions || (tags.function ? (Array.isArray(tags.function) ? tags.function : [tags.function]) : []);
      const elems = tags.elements || (tags.element ? [tags.element] : []);
      const forms = tags.forms || (tags.form ? [tags.form] : []);
      allTags.push(...funcs.filter(Boolean), ...elems.filter(Boolean), ...forms.filter(Boolean));
    }

    if (allTags.length === 0) return 1;

    // 태그별 중복 횟수 = 해당 태그의 tier
    const counts = {};
    allTags.forEach(t => { counts[t] = (counts[t] || 0) + 1; });

    // 전체 tier 합 ÷ 고유 태그 수 (버림)
    const totalTier = Object.values(counts).reduce((s, v) => s + v, 0);
    const uniqueTags = Object.keys(counts).length;
    const result = Math.floor(totalTier / uniqueTags);

    return Math.max(1, Math.min(result, 5)); // 최소 1, 최대 5
  }

  // ═══ v4.2: 2축 카테고리 시스템 ═══

  // 용도축: 형태 태그에서 도출 (복수 가능)
  determineUsages(tags) {
    const form = tags.forms || (tags.form ? [tags.form] : []);
    const func = tags.functions || (tags.function ? (Array.isArray(tags.function) ? tags.function : [tags.function]) : []);
    const usages = [];

    // 장비 판정: 광물/유기 + 공격/수호/부여
    if (form.some(f => ['광물','유기','결정'].includes(f)) && func.some(f => ['공격','수호','부여'].includes(f))) {
      usages.push('equipment');
    }
    // 소비재 판정: 액체/분말/기체 or 회복/독성/억제/분산
    if (form.some(f => ['액체','분말','기체','식물'].includes(f)) || func.some(f => ['회복','독성','억제','분산'].includes(f))) {
      usages.push('consumable');
    }
    // 도구 판정: 조련 태그
    if (func.includes('조련')) {
      usages.push('tool');
    }
    // 소재 판정: 촉매/마력촉매 or 재료성질만
    if (func.some(f => ['촉매','마력촉매','경도','가공성','전도','보존'].includes(f))) {
      usages.push('material');
    }

    return usages.length > 0 ? [...new Set(usages)] : ['material'];
  }

  // 기능축: 기능 태그에서 도출 (복수 가능)
  determineFunctions(tags) {
    const func = tags.functions || (tags.function ? (Array.isArray(tags.function) ? tags.function : [tags.function]) : []);
    const functionMap = {
      '공격': 'attack', '수호': 'defense', '회복': 'heal', '독성': 'poison',
      '억제': 'debuff', '분산': 'aoe', '조련': 'training', '부여': 'enchant',
      '촉매': 'catalyst', '마력촉매': 'magic_catalyst'
    };
    const result = [];
    for (const f of func) {
      if (functionMap[f]) result.push(functionMap[f]);
    }
    return result.length > 0 ? [...new Set(result)] : ['material'];
  }

  // 레거시 호환: 단일 카테고리 문자열 반환
  determineCategory(tags) {
    const usages = this.determineUsages(tags);
    const functions = this.determineFunctions(tags);
    // 레거시 매핑
    if (usages.includes('equipment') && functions.includes('attack')) return 'equipment_weapon';
    if (usages.includes('equipment') && functions.includes('defense')) return 'equipment_armor';
    if (usages.includes('equipment') && functions.includes('enchant')) return 'equipment_accessory';
    if (usages.includes('tool') && functions.includes('training')) return 'tool_training';
    if (usages.includes('consumable') && functions.includes('heal')) {
      const func = tags.functions || (tags.function ? [tags.function] : []);
      if (func.includes('보존')) return 'consumable_food';
      return 'consumable_potion';
    }
    if (usages.includes('consumable') && functions.includes('poison')) return 'consumable_attack';
    if (usages.includes('consumable') && functions.includes('debuff')) return 'consumable_debuff';
    return 'material_refined';
  }

  // ═══ 이름 생성 (중복 수정) ═══

  generateName(tags) {
    const parts = [];

    // Element prefix (중복 제거)
    const elements = [...new Set(tags.elements || (tags.element ? [tags.element] : []))].filter(Boolean);
    for (const el of elements) {
      if (this.elementPrefixes[el]) parts.push(this.elementPrefixes[el]);
    }

    // Material property adjective (중복 제거)
    const funcs = [...new Set(tags.functions || (tags.function ? (Array.isArray(tags.function) ? tags.function : [tags.function]) : []))];
    const addedProps = new Set();
    for (const f of funcs) {
      if (this.materialPropertyNames[f] && !addedProps.has(this.materialPropertyNames[f])) {
        parts.push(this.materialPropertyNames[f]);
        addedProps.add(this.materialPropertyNames[f]);
      }
    }

    // Function keyword (첫 번째만)
    for (const f of funcs) {
      if (this.functionNames[f]) {
        parts.push(this.functionNames[f]);
        break;
      }
    }

    // Form suffix (첫 번째만)
    const forms = [...new Set(tags.forms || (tags.form ? [tags.form] : []))].filter(Boolean);
    const primaryForm = forms[0];
    if (primaryForm && this.formSuffixes[primaryForm]) {
      const lastPart = parts[parts.length - 1] || '';
      parts[parts.length - 1] = lastPart + this.formSuffixes[primaryForm];
    }

    return parts.join(' ') || '알 수 없는 물체';
  }

  generateLore(tags) {
    const elements = tags.elements || [];
    if (elements.includes('식')) return '기이한 마력이 깃든 물건이다.';
    if (elements.includes('열')) return '미약한 열기가 느껴진다.';
    if (elements.includes('동')) return '미세하게 진동하고 있다.';
    return '연금술로 만들어진 물건이다.';
  }

  // ═══ 효과 생성 (복수 기능 대응) ═══

  generateEffect(tags, tier) {
    const funcs = tags.functions || (tags.function ? (Array.isArray(tags.function) ? tags.function : [tags.function]) : []);
    const baseValue = 10 + tier * 8;
    const effects = [];

    // 각 기능 태그에서 효과 추출
    if (funcs.includes('회복')) effects.push({ type: 'heal', value: baseValue, desc: `HP ${baseValue} 회복` });
    if (funcs.includes('독성')) effects.push({ type: 'damage', value: baseValue, element: '식', desc: `${baseValue} 독 데미지` });
    if (funcs.includes('공격')) effects.push({ type: 'atkUp', value: Math.floor(baseValue * 0.5), desc: `공격 +${Math.floor(baseValue * 0.5)}` });
    if (funcs.includes('수호')) effects.push({ type: 'defUp', value: Math.floor(baseValue * 0.5), desc: `방어 +${Math.floor(baseValue * 0.5)}` });
    if (funcs.includes('부여')) effects.push({ type: 'buff', value: Math.floor(baseValue * 0.3), desc: `스탯 +${Math.floor(baseValue * 0.3)}` });
    if (funcs.includes('조련')) effects.push({ type: 'training', value: baseValue, desc: `조교 도구 (효율 ${baseValue})` });
    if (funcs.includes('억제')) effects.push({ type: 'debuff', value: baseValue, desc: `디버프 (${baseValue})` });

    if (effects.length === 0) return { type: 'material', value: 0, desc: '조합 재료' };
    if (effects.length === 1) return effects[0];

    // 복합 효과: 첫 번째를 주 효과로, 나머지를 desc에 병합
    const primary = effects[0];
    primary.desc = effects.map(e => e.desc).join(' + ');
    primary.subEffects = effects.slice(1);
    return primary;
  }

  // Get all craftable combinations for display
  getKnownRecipes() {
    return this.engine.data.recipes || [];
  }

  // Check if player has materials for a recipe
  canCraftRecipe(recipe) {
    for (const matId of recipe.materials) {
      if (!this.engine.hasMaterial(matId)) return false;
    }
    return true;
  }

  // Craft a specific recipe
  craftRecipe(recipeId) {
    const recipe = (this.engine.data.recipes || []).find(r => r.id === recipeId);
    if (!recipe) return { success: false, reason: '레시피를 찾을 수 없습니다.' };

    // Check materials
    for (const matId of recipe.materials) {
      if (!this.engine.hasMaterial(matId)) {
        return { success: false, reason: `${this.engine.getMaterialName(matId)}이(가) 부족합니다.` };
      }
    }

    if (!this.canResearch(recipe.materials)) return { success: false, reason: this.NO_NOTE_TEXT };

    // Consume materials
    for (const matId of recipe.materials) {
      this.engine.removeMaterial(matId, 1);
    }

    // Create result
    let result = this.engine.data.materials.find(m => m.id === recipe.resultId);
    if (!result) {
      result = {
        id: recipe.resultId,
        name: recipe.name,
        tier: recipe.tier || 1,
        tags: recipe.resultTags || {},
        category: recipe.category,
        effect: recipe.effect,
        lore: recipe.lore
      };
      this.engine.registerItem(result);
    }

    this.engine.addMaterial(recipe.resultId, 1);
    return { success: true, result, firstTime: this._writeNote(recipe.materials, recipe.resultId) };
  }
}

CraftingSystem.prototype.NO_NOTE_TEXT = '오늘 쓸 연구노트를 다 썼다. 이미 적어 둔 조합만 할 수 있다.';

CraftingSystem.ELIXIR_LORE = {
  '흑': '니그레도 — 모든 작업은 검게 시작한다.',
  '백': '알베도 — 씻겨나간 것 위로 흰 빛이 남는다.',
  '황': '키트리니타스 — 노란 새벽이 물질을 통과한다.',
  '적': '루베도 — 대업의 끝, 붉은 완성.'
};

module.exports = CraftingSystem;
