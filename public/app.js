import { createPetModalsController } from './modals-pet.js';
import { createScoringModalsController } from './modals-scoring.js';
import { createGrowthLogsController } from './modal-growth-logs.js';

const state = {
  maxLevel: 10,
  deductDeltas: [-1, -3, -5],
  pets: [],
  species: [],
  tiers: [],
  standardItems: {},
  selectedIds: new Set(),
  selectedSpeciesId: 'white_tiger',
  bannerError: null,
  corruptDataMode: false,
  stageUpIds: new Set(),
  levelUpAnimations: new Map(),
  openMenuPetId: null,
  renamingPetId: null,
  removingPet: null,
  addSubmitting: false,
  renameSubmitting: false,
  removeSubmitting: false,
  addScoreTier: 'achieve',
  addScoreStandardItemId: null,
  addScoreSubmitting: false,
  deductScoreDelta: -1,
  deductScoreSubmitting: false,
  manageStandardsTier: 'achieve',
  editingStandardItemId: null,
  manageStandardsSubmitting: false,
};

const els = {
  toolbarActions: document.getElementById('toolbar-actions'),
  selectionCount: document.getElementById('selection-count'),
  btnSelectAll: document.getElementById('btn-select-all'),
  btnClearSelection: document.getElementById('btn-clear-selection'),
  btnAddXp: document.getElementById('btn-add-xp'),
  btnSubXp: document.getElementById('btn-sub-xp'),
  bannerArea: document.getElementById('banner-area'),
  emptyState: document.getElementById('empty-state'),
  petGrid: document.getElementById('pet-grid'),
  btnAddPet: document.getElementById('btn-add-pet'),
  btnEmptyAdd: document.getElementById('btn-empty-add'),
  modalAdd: document.getElementById('modal-add'),
  formAddPet: document.getElementById('form-add-pet'),
  addStudentInput: document.getElementById('add-student-name'),
  addPetInput: document.getElementById('add-pet-name'),
  addStudentError: document.getElementById('add-student-error'),
  addPetError: document.getElementById('add-pet-error'),
  addSpeciesList: document.getElementById('add-species-list'),
  btnAddCancel: document.getElementById('btn-add-cancel'),
  btnAddSubmit: document.getElementById('btn-add-submit'),
  modalRename: document.getElementById('modal-rename'),
  formRenamePet: document.getElementById('form-rename-pet'),
  renameStudentInput: document.getElementById('rename-student-name'),
  renamePetInput: document.getElementById('rename-pet-name'),
  renameStudentError: document.getElementById('rename-student-error'),
  renamePetError: document.getElementById('rename-pet-error'),
  btnRenameCancel: document.getElementById('btn-rename-cancel'),
  btnRenameSubmit: document.getElementById('btn-rename-submit'),
  modalAddScore: document.getElementById('modal-add-score'),
  formAddScore: document.getElementById('form-add-score'),
  addScoreTargets: document.getElementById('add-score-targets'),
  addScoreTiers: document.getElementById('add-score-tiers'),
  addScoreStandardItems: document.getElementById('add-score-standard-items'),
  btnManageStandards: document.getElementById('btn-manage-standards'),
  addScoreItemError: document.getElementById('add-score-item-error'),
  addScoreDetail: document.getElementById('add-score-detail'),
  btnAddScoreCancel: document.getElementById('btn-add-score-cancel'),
  btnAddScoreSubmit: document.getElementById('btn-add-score-submit'),
  modalDeductScore: document.getElementById('modal-deduct-score'),
  formDeductScore: document.getElementById('form-deduct-score'),
  deductScoreTargets: document.getElementById('deduct-score-targets'),
  deductScoreDeltas: document.getElementById('deduct-score-deltas'),
  deductScoreNote: document.getElementById('deduct-score-note'),
  btnDeductScoreCancel: document.getElementById('btn-deduct-score-cancel'),
  btnDeductScoreSubmit: document.getElementById('btn-deduct-score-submit'),
  modalRemovePet: document.getElementById('modal-remove-pet'),
  removePetTargetLabel: document.getElementById('remove-pet-target-label'),
  btnRemovePetCancel: document.getElementById('btn-remove-pet-cancel'),
  btnRemovePetConfirm: document.getElementById('btn-remove-pet-confirm'),
  modalManageStandards: document.getElementById('modal-manage-standards'),
  manageStandardsTabs: document.getElementById('manage-standards-tabs'),
  formAddStandard: document.getElementById('form-add-standard'),
  manageStandardInput: document.getElementById('manage-standard-input'),
  btnManageStandardAdd: document.getElementById('btn-manage-standard-add'),
  manageStandardsError: document.getElementById('manage-standards-error'),
  manageStandardsList: document.getElementById('manage-standards-list'),
  btnManageStandardsClose: document.getElementById('btn-manage-standards-close'),
  modalGrowthLogs: document.getElementById('modal-growth-logs'),
  modalGrowthLogsTitle: document.getElementById('modal-growth-logs-title'),
  growthLogsSummary: document.getElementById('growth-logs-summary'),
  growthLogsError: document.getElementById('growth-logs-error'),
  growthLogsList: document.getElementById('growth-logs-list'),
  btnGrowthLogsClose: document.getElementById('btn-growth-logs-close'),
};

function getSelectablePets() {
  return state.pets.filter((pet) => !pet.isMaxLevel);
}

function getSelectedSelectablePets() {
  return state.pets.filter(
    (pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id),
  );
}

function syncPayloadState(body) {
  if (Number.isInteger(body.maxLevel)) state.maxLevel = body.maxLevel;
  if (Array.isArray(body.deductDeltas)) state.deductDeltas = body.deductDeltas;
  state.pets = body.pets || [];
  if (Array.isArray(body.species)) state.species = body.species;
  if (Array.isArray(body.tiers)) state.tiers = body.tiers;
  if (body.standardItems) state.standardItems = body.standardItems;

  const selectableIds = new Set(getSelectablePets().map((pet) => pet.id));
  for (const id of [...state.selectedIds]) {
    if (!selectableIds.has(id)) {
      state.selectedIds.delete(id);
    }
  }
}

function formatXpDisplay(pet) {
  if (pet.isMaxLevel) {
    return `经验 ${pet.xp} · 已满级`;
  }
  if (pet.xp < 0) {
    return `经验 ${pet.xp}`;
  }
  return `经验 ${pet.xp} (${pet.progress}/${pet.nextLevelSpan})`;
}

function clearLevelUpAnimation(petId) {
  const existing = state.levelUpAnimations.get(petId);
  if (existing && existing.timerId) {
    clearTimeout(existing.timerId);
  }
  state.levelUpAnimations.delete(petId);
}

function scheduleNextLevelUpStep(petId) {
  const anim = state.levelUpAnimations.get(petId);
  if (!anim) return;
  anim.timerId = setTimeout(() => {
    const current = state.levelUpAnimations.get(petId);
    if (!current) return;
    if (current.index + 1 < current.steps.length) {
      current.index += 1;
      state.stageUpIds.add(petId);
      renderPets();
      scheduleNextLevelUpStep(petId);
    } else {
      state.levelUpAnimations.delete(petId);
      renderPets();
    }
  }, 750);
}

function startLevelUpAnimations(leveledUpByPetId = {}) {
  for (const [petId, steps] of Object.entries(leveledUpByPetId)) {
    if (!Array.isArray(steps) || steps.length === 0) continue;
    clearLevelUpAnimation(petId);
    state.levelUpAnimations.set(petId, {
      steps: [...steps],
      index: 0,
      timerId: null,
    });
    state.stageUpIds.add(petId);
    scheduleNextLevelUpStep(petId);
  }
}

function renderToolbar() {
  const selectablePets = getSelectablePets();
  const count = state.selectedIds.size;
  els.selectionCount.textContent = `已选择 ${count} 只`;
  els.selectionCount.classList.toggle('is-active', count > 0);
  els.btnAddXp.disabled = count === 0;
  els.btnSubXp.disabled = count === 0;
  els.btnClearSelection.disabled = count === 0;
  els.btnSelectAll.disabled =
    selectablePets.length === 0 || count === selectablePets.length;
}

function renderBanner() {
  if (!state.bannerError) {
    els.bannerArea.hidden = true;
    els.bannerArea.innerHTML = '';
    return;
  }
  els.bannerArea.hidden = false;
  els.bannerArea.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'banner-warn';
  box.setAttribute('role', 'alert');
  box.textContent = state.bannerError;
  els.bannerArea.appendChild(box);
}

const petModals = createPetModalsController({
  state,
  els,
  syncPayloadState,
  renderPets,
  clearLevelUpAnimation,
});

const scoringModals = createScoringModalsController({
  state,
  els,
  getSelectedSelectablePets,
  syncPayloadState,
  renderPets,
  startLevelUpAnimations,
  clearLevelUpAnimation,
});

const growthLogsModal = createGrowthLogsController({
  state,
  els,
});

function renderPets() {
  renderBanner();

  els.btnAddPet.disabled = state.corruptDataMode;
  const hasPets = state.pets.length > 0;
  els.emptyState.hidden = hasPets || state.corruptDataMode;
  els.petGrid.hidden = !hasPets;
  els.toolbarActions.hidden = !hasPets;
  renderToolbar();

  if (!hasPets) {
    els.petGrid.innerHTML = '';
    return;
  }

  els.petGrid.innerHTML = '';
  for (const pet of state.pets) {
    const isSelected = !pet.isMaxLevel && state.selectedIds.has(pet.id);
    const card = document.createElement('article');
    card.className = `pet-card${isSelected ? ' is-selected' : ''}${pet.isMaxLevel ? ' is-maxed' : ''}`;
    card.dataset.petId = pet.id;

    // Header: top-left studentName, top-center circle checkbox (or maxed badge), top-right 3-line stats
    const header = document.createElement('div');
    header.className = 'card-header';

    const studentEl = document.createElement('div');
    studentEl.className = 'student-name';
    studentEl.textContent = pet.studentName;
    studentEl.title = pet.studentName;

    let centerEl;
    if (pet.isMaxLevel) {
      centerEl = document.createElement('span');
      centerEl.className = 'maxed-badge';
      centerEl.textContent = '已满级';
    } else {
      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'select-toggle';
      selectBtn.setAttribute('aria-label', `选择 ${pet.studentName} 的 ${pet.petName}`);
      selectBtn.setAttribute('aria-pressed', String(isSelected));
      const circle = document.createElement('span');
      circle.className = 'select-circle';
      circle.textContent = '✓';
      selectBtn.appendChild(circle);
      selectBtn.addEventListener('click', () => {
        if (state.selectedIds.has(pet.id)) {
          state.selectedIds.delete(pet.id);
        } else {
          state.selectedIds.add(pet.id);
        }
        renderPets();
      });
      centerEl = selectBtn;
    }

    const stats = document.createElement('div');
    stats.className = 'stats-box';
    const xpLine = document.createElement('div');
    xpLine.className = 'stats-xp';
    xpLine.textContent = formatXpDisplay(pet);
    const levelLine = document.createElement('div');
    levelLine.textContent = `等级 ${pet.level}`;
    const badgeLine = document.createElement('div');
    badgeLine.textContent = `徽章 ${pet.badges}`;
    stats.append(xpLine, levelLine, badgeLine);

    header.append(studentEl, centerEl, stats);

    // Center: large transparent PNG (clicking image never toggles selection or scores)
    const visual = document.createElement('div');
    visual.className = 'card-visual';
    const levelUpAnim = state.levelUpAnimations.get(pet.id);
    if (levelUpAnim) {
      const stepLevel = levelUpAnim.steps[levelUpAnim.index];
      const toast = document.createElement('div');
      toast.className = 'level-up-toast';
      toast.textContent =
        stepLevel >= state.maxLevel
          ? `升至 ${stepLevel} 级 · 已满级！`
          : `升至 ${stepLevel} 级！`;
      visual.appendChild(toast);
    }
    const img = document.createElement('img');
    img.src = pet.stageAsset;
    img.alt = `${pet.studentName}的${pet.petName}（${pet.speciesName}第${pet.stageNumber}成长阶段）`;
    const stageClass = pet.stageNumber >= 3 ? 'stage-3' : `stage-${pet.stageNumber}`;
    const animClass = state.stageUpIds.has(pet.id) ? ' is-stage-up' : '';
    img.className = `pet-image ${stageClass}${animClass}`;
    visual.appendChild(img);

    // Footer: bottom-left growth logs + ⋯ actions menu, bottom-right petName
    const footer = document.createElement('div');
    footer.className = 'card-footer';

    const footerActions = document.createElement('div');
    footerActions.className = 'card-footer-actions';

    const logsBtn = document.createElement('button');
    logsBtn.type = 'button';
    logsBtn.className = 'btn btn-ghost btn-small btn-logs';
    logsBtn.textContent = '成长记录';
    logsBtn.dataset.petId = pet.id;
    logsBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (state.openMenuPetId !== null) {
        state.openMenuPetId = null;
        renderPets();
      }
      growthLogsModal.openGrowthLogsModal(pet);
    });

    const menuWrap = document.createElement('div');
    menuWrap.className = 'card-menu-wrap';

    const isMenuOpen = state.openMenuPetId === pet.id;
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'btn btn-ghost btn-small btn-more';
    moreBtn.textContent = '⋯';
    moreBtn.setAttribute('aria-label', `${pet.studentName} 的 ${pet.petName} 更多操作`);
    moreBtn.setAttribute('aria-haspopup', 'menu');
    moreBtn.setAttribute('aria-expanded', String(isMenuOpen));
    moreBtn.dataset.petId = pet.id;
    moreBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      state.openMenuPetId = state.openMenuPetId === pet.id ? null : pet.id;
      renderPets();
    });

    menuWrap.appendChild(moreBtn);
    if (isMenuOpen) {
      const menu = document.createElement('div');
      menu.className = 'card-menu';
      menu.setAttribute('role', 'menu');

      const renameItem = document.createElement('button');
      renameItem.type = 'button';
      renameItem.className = 'card-menu-item';
      renameItem.setAttribute('role', 'menuitem');
      renameItem.textContent = '改名';
      renameItem.addEventListener('click', (event) => {
        event.stopPropagation();
        state.openMenuPetId = null;
        renderPets();
        petModals.openRenameModal(pet);
      });

      const removeItem = document.createElement('button');
      removeItem.type = 'button';
      removeItem.className = 'card-menu-item card-menu-item-warn';
      removeItem.setAttribute('role', 'menuitem');
      removeItem.textContent = '移除神兽';
      removeItem.addEventListener('click', (event) => {
        event.stopPropagation();
        state.openMenuPetId = null;
        renderPets();
        petModals.openRemovePetModal(pet);
      });

      menu.append(renameItem, removeItem);
      menuWrap.appendChild(menu);
    }

    footerActions.append(logsBtn, menuWrap);

    const petNameEl = document.createElement('div');
    petNameEl.className = 'pet-name';
    petNameEl.textContent = pet.petName;
    petNameEl.title = pet.petName;

    footer.append(footerActions, petNameEl);
    card.append(header, visual, footer);
    els.petGrid.appendChild(card);
  }
  state.stageUpIds.clear();
}

async function loadInitialState() {
  try {
    const res = await fetch('/api/pets');
    const body = await res.json();
    if (!res.ok) {
      if (body.code === 'CORRUPT_DATA') {
        state.corruptDataMode = true;
        const pathHint = body.filePath ? `（文件路径：${body.filePath}）` : '';
        state.bannerError = `读取本地数据失败：${body.error}。系统已保留原文件未做覆盖${pathHint}，请先备份或修复该文件后刷新页面。`;
      } else {
        state.bannerError = body.error || '读取班级神兽数据失败，请检查本地数据文件。';
      }
      renderPets();
      return;
    }
    state.corruptDataMode = false;
    syncPayloadState(body);
    state.bannerError = null;
    renderPets();
  } catch {
    state.bannerError = '无法连接本地神兽服务，请确认服务正在运行。';
    renderPets();
  }
}

els.btnAddPet.addEventListener('click', petModals.openAddModal);
els.btnEmptyAdd.addEventListener('click', petModals.openAddModal);

document.addEventListener('click', () => {
  if (state.openMenuPetId !== null) {
    state.openMenuPetId = null;
    renderPets();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (state.openMenuPetId !== null) {
    state.openMenuPetId = null;
    renderPets();
    return;
  }
  if (scoringModals.handleEscape()) return;
  if (petModals.handleEscape()) return;
  growthLogsModal.handleEscape();
});

els.btnSelectAll.addEventListener('click', () => {
  state.selectedIds = new Set(getSelectablePets().map((p) => p.id));
  renderPets();
});

els.btnClearSelection.addEventListener('click', () => {
  state.selectedIds.clear();
  renderPets();
});

els.btnAddXp.addEventListener('click', scoringModals.openAddScoreModal);
els.btnSubXp.addEventListener('click', scoringModals.openDeductScoreModal);

loadInitialState();
