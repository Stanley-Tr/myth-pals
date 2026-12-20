export const STAGE_LEVEL_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const DEFAULT_SPECIES_LIST = [
  {
    id: 'white_tiger',
    name: '白虎',
    subtitle: '纯白虎仔 · 威风成长',
    stages: [
      { stageNumber: 1, minLevel: 0, label: '新生小白虎', assetFile: 'tiger_01.png' },
      { stageNumber: 2, minLevel: 1, label: '精神小虎仔', assetFile: 'tiger_02.png' },
      { stageNumber: 3, minLevel: 2, label: '威风小神虎', assetFile: 'tiger_03.png' },
    ],
  },
  {
    id: 'nine_tailed_fox',
    name: '九尾狐',
    subtitle: '深粉灵狐 · 尾羽舒展',
    stages: [
      { stageNumber: 1, minLevel: 0, label: '一尾小粉狐', assetFile: 'fox_01.png' },
      { stageNumber: 2, minLevel: 1, label: '二尾小仙狐', assetFile: 'fox_02.png' },
      { stageNumber: 3, minLevel: 2, label: '三尾灵狐', assetFile: 'fox_03.png' },
    ],
  },
  {
    id: 'golden_dragon',
    name: '原创金龙',
    subtitle: '金红龙蛋 · 破壳成龙',
    stages: [
      { stageNumber: 1, minLevel: 0, label: '金红龙蛋', assetFile: 'dragon_01.png' },
      { stageNumber: 2, minLevel: 1, label: '破壳小金龙', assetFile: 'dragon_02.png' },
      { stageNumber: 3, minLevel: 2, label: '幼年长金龙', assetFile: 'dragon_03.png' },
      { stageNumber: 4, minLevel: 3, label: '跃步小金龙', assetFile: 'dragon_04.png' },
      { stageNumber: 5, minLevel: 4, label: '踏云少年龙', assetFile: 'dragon_05.png' },
      { stageNumber: 6, minLevel: 5, label: '乘风青金龙', assetFile: 'dragon_06.png' },
      { stageNumber: 7, minLevel: 6, label: '腾云瑞金龙', assetFile: 'dragon_07.png' },
      { stageNumber: 8, minLevel: 7, label: '耀鳞灵金龙', assetFile: 'dragon_08.png' },
      { stageNumber: 9, minLevel: 8, label: '御珠威金龙', assetFile: 'dragon_09.png' },
      { stageNumber: 10, minLevel: 9, label: '凌霄圣金龙', assetFile: 'dragon_10.png' },
      { stageNumber: 11, minLevel: 10, label: '至尊天金龙', assetFile: 'dragon_11.png' },
    ],
  },
];

export function resolveStage(species, level) {
  const eligible = species.stages.filter((stage) => stage.minLevel <= level);
  if (eligible.length === 0) {
    throw new Error(`物种 ${species.id} 缺少等级 ${level} 对应的成长阶段配置`);
  }
  return eligible.reduce((best, current) =>
    current.minLevel >= best.minLevel ? current : best,
  );
}

export function createPetCatalog(speciesList = DEFAULT_SPECIES_LIST) {
  const byId = new Map();
  const normalizedList = speciesList.map((species) => {
    const sortedStages = [...species.stages].sort((a, b) => a.minLevel - b.minLevel);
    const entry = {
      id: species.id,
      name: species.name,
      subtitle: species.subtitle ?? '',
      stages: sortedStages,
      stageSlots: STAGE_LEVEL_SLOTS.map((level) => {
        const resolved = resolveStage({ id: species.id, stages: sortedStages }, level);
        return {
          level,
          stageNumber: resolved.stageNumber,
          label: resolved.label,
          assetFile: resolved.assetFile,
        };
      }),
    };
    byId.set(entry.id, entry);
    return entry;
  });

  return {
    listSpecies() {
      return normalizedList;
    },
    hasSpecies(speciesId) {
      return byId.has(speciesId);
    },
    getSpecies(speciesId) {
      const found = byId.get(speciesId);
      if (!found) {
        throw new Error(`未知神兽物种: ${speciesId}`);
      }
      return found;
    },
    getStageSlots(speciesId) {
      return this.getSpecies(speciesId).stageSlots;
    },
  };
}
