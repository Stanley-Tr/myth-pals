const state = {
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

let frontendScoreQueue = Promise.resolve();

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

const addFormFields = {
  studentInput: els.addStudentInput,
  studentError: els.addStudentError,
  petInput: els.addPetInput,
  petError: els.addPetError,
};

const renameFormFields = {
  studentInput: els.renameStudentInput,
  studentError: els.renameStudentError,
  petInput: els.renamePetInput,
  petError: els.renamePetError,
};

function syncPayloadState(body) {
  state.pets = body.pets || [];
  if (Array.isArray(body.species)) state.species = body.species;
  if (Array.isArray(body.tiers)) state.tiers = body.tiers;
  if (body.standardItems) state.standardItems = body.standardItems;

  const selectableIds = new Set(
    state.pets.filter((pet) => !pet.isMaxLevel).map((pet) => pet.id),
  );
  for (const id of [...state.selectedIds]) {
    if (!selectableIds.has(id)) {
      state.selectedIds.delete(id);
    }
  }
}

function getSelectablePets() {
  return state.pets.filter((pet) => !pet.isMaxLevel);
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
        stepLevel >= 10 ? `升至 ${stepLevel} 级 · 已满级！` : `升至 ${stepLevel} 级！`;
      visual.appendChild(toast);
    }
    const img = document.createElement('img');
    img.src = pet.stageAsset;
    img.alt = `${pet.studentName}的${pet.petName}（${pet.speciesName}第${pet.stageNumber}成长阶段）`;
    const stageClass = pet.stageNumber >= 3 ? 'stage-3' : `stage-${pet.stageNumber}`;
    const animClass = state.stageUpIds.has(pet.id) ? ' is-stage-up' : '';
    img.className = `pet-image ${stageClass}${animClass}`;
    visual.appendChild(img);

    // Footer: bottom-left ⋯ actions menu (rename / remove), bottom-right petName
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
      state.openMenuPetId = null;
      openGrowthLogsModal(pet);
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
        openRenameModal(pet);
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
        openRemovePetModal(pet);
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

function renderSpeciesSelector() {
  els.addSpeciesList.innerHTML = '';
  for (const sp of state.species) {
    const firstStage = sp.stages[0];
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSelected = sp.id === state.selectedSpeciesId;
    btn.className = `species-option${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));
    btn.dataset.speciesId = sp.id;

    const check = document.createElement('span');
    check.className = 'species-check';
    check.textContent = '✓';

    const img = document.createElement('img');
    img.src = `/assets/pets/${firstStage.assetFile}`;
    img.alt = sp.name;
    img.className = 'species-preview';

    const name = document.createElement('div');
    name.className = 'species-name';
    name.textContent = sp.name;

    const sub = document.createElement('div');
    sub.className = 'species-sub';
    sub.textContent = sp.subtitle || '';

    btn.append(check, img, name, sub);
    btn.addEventListener('click', () => {
      state.selectedSpeciesId = sp.id;
      renderSpeciesSelector();
    });
    els.addSpeciesList.appendChild(btn);
  }
}

function setModalFieldErrors(fields, errors = {}) {
  const { studentInput, studentError, petInput, petError } = fields;
  if (errors.studentName) {
    studentInput.classList.add('is-invalid');
    studentError.textContent = errors.studentName;
    studentError.hidden = false;
  } else {
    studentInput.classList.remove('is-invalid');
    studentError.hidden = true;
    studentError.textContent = '';
  }

  if (errors.petName) {
    petInput.classList.add('is-invalid');
    petError.textContent = errors.petName;
    petError.hidden = false;
  } else {
    petInput.classList.remove('is-invalid');
    petError.hidden = true;
    petError.textContent = '';
  }
}

function validateModalNames(fields) {
  const studentName = fields.studentInput.value.trim();
  const petName = fields.petInput.value.trim();
  const errors = {};
  if (!studentName) errors.studentName = '请填写学生姓名';
  if (!petName) errors.petName = '请填写神兽名称';
  return { ok: Object.keys(errors).length === 0, studentName, petName, errors };
}

function openAddModal() {
  state.addSubmitting = false;
  els.btnAddSubmit.disabled = false;
  els.btnAddCancel.disabled = false;
  els.addStudentInput.value = '';
  els.addPetInput.value = '';
  state.selectedSpeciesId = state.species[0]?.id || 'white_tiger';
  setModalFieldErrors(addFormFields, {});
  renderSpeciesSelector();
  els.modalAdd.hidden = false;
  els.addStudentInput.focus();
}

function closeAddModal() {
  state.addSubmitting = false;
  els.btnAddSubmit.disabled = false;
  els.btnAddCancel.disabled = false;
  els.modalAdd.hidden = true;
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

els.btnAddPet.addEventListener('click', openAddModal);
els.btnEmptyAdd.addEventListener('click', openAddModal);
els.btnAddCancel.addEventListener('click', () => {
  if (!state.addSubmitting) {
    closeAddModal();
  }
});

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
  } else if (!els.modalManageStandards.hidden && !state.manageStandardsSubmitting) {
    closeManageStandardsModal();
  } else if (!els.modalAdd.hidden && !state.addSubmitting) {
    closeAddModal();
  } else if (!els.modalRename.hidden && !state.renameSubmitting) {
    closeRenameModal();
  } else if (!els.modalAddScore.hidden && !state.addScoreSubmitting) {
    closeAddScoreModal();
  } else if (!els.modalDeductScore.hidden && !state.deductScoreSubmitting) {
    closeDeductScoreModal();
  } else if (!els.modalRemovePet.hidden && !state.removeSubmitting) {
    closeRemovePetModal();
  } else if (!els.modalGrowthLogs.hidden) {
    closeGrowthLogsModal();
  }
});

function openRenameModal(pet) {
  state.renamingPetId = pet.id;
  state.renameSubmitting = false;
  els.btnRenameSubmit.disabled = false;
  els.btnRenameCancel.disabled = false;
  els.renameStudentInput.value = pet.studentName;
  els.renamePetInput.value = pet.petName;
  setModalFieldErrors(renameFormFields, {});
  els.modalRename.hidden = false;
  els.renameStudentInput.focus();
}

function closeRenameModal() {
  state.renamingPetId = null;
  state.renameSubmitting = false;
  els.btnRenameSubmit.disabled = false;
  els.btnRenameCancel.disabled = false;
  els.modalRename.hidden = true;
}

els.btnRenameCancel.addEventListener('click', () => {
  if (!state.renameSubmitting) {
    closeRenameModal();
  }
});

els.formRenamePet.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.renamingPetId || state.renameSubmitting) return;

  const check = validateModalNames(renameFormFields);
  if (!check.ok) {
    setModalFieldErrors(renameFormFields, check.errors);
    return;
  }
  const { studentName, petName } = check;
  setModalFieldErrors(renameFormFields, {});

  state.renameSubmitting = true;
  els.btnRenameSubmit.disabled = true;
  els.btnRenameCancel.disabled = true;
  const targetPetId = state.renamingPetId;
  const previousPets = state.pets;
  try {
    const res = await fetch(`/api/pets/${encodeURIComponent(targetPetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName, petName }),
    });
    const body = await res.json();
    if (!res.ok) {
      if (body.errors) {
        setModalFieldErrors(renameFormFields, body.errors);
      } else {
        state.pets = previousPets;
        state.bannerError = body.error || '修改名称失败，已恢复原名称。';
        closeRenameModal();
        renderPets();
      }
      return;
    }
    syncPayloadState(body);
    state.bannerError = null;
    closeRenameModal();
    renderPets();
  } catch {
    state.pets = previousPets;
    state.bannerError = '无法连接本地神兽服务，已恢复原名称。';
    closeRenameModal();
    renderPets();
  } finally {
    state.renameSubmitting = false;
    els.btnRenameSubmit.disabled = false;
    els.btnRenameCancel.disabled = false;
  }
});

els.formAddPet.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.addSubmitting) return;

  const check = validateModalNames(addFormFields);
  if (!check.ok) {
    setModalFieldErrors(addFormFields, check.errors);
    return;
  }
  const { studentName, petName } = check;
  setModalFieldErrors(addFormFields, {});

  state.addSubmitting = true;
  els.btnAddSubmit.disabled = true;
  els.btnAddCancel.disabled = true;
  const previousPets = state.pets;
  try {
    const res = await fetch('/api/pets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentName,
        petName,
        speciesId: state.selectedSpeciesId,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      if (body.errors) {
        setModalFieldErrors(addFormFields, body.errors);
      } else {
        state.pets = previousPets;
        state.bannerError = body.error || '创建神兽失败，请稍后重试。';
        closeAddModal();
        renderPets();
      }
      return;
    }
    syncPayloadState(body);
    state.bannerError = null;
    closeAddModal();
    renderPets();
  } catch {
    state.pets = previousPets;
    state.bannerError = '保存新神兽失败，本地服务未响应。';
    closeAddModal();
    renderPets();
  } finally {
    state.addSubmitting = false;
    els.btnAddSubmit.disabled = false;
    els.btnAddCancel.disabled = false;
  }
});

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

function setAddScoreItemError(message) {
  if (message) {
    els.addScoreItemError.textContent = message;
    els.addScoreItemError.hidden = false;
  } else {
    els.addScoreItemError.textContent = '';
    els.addScoreItemError.hidden = true;
  }
}

function renderAddScoreTargets() {
  els.addScoreTargets.innerHTML = '';
  const selectedPets = state.pets.filter(
    (pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id),
  );
  for (const pet of selectedPets) {
    const chip = document.createElement('span');
    chip.className = 'target-chip';
    chip.textContent = `${pet.studentName} · ${pet.petName}`;
    els.addScoreTargets.appendChild(chip);
  }
}

function renderAddScoreTiers() {
  els.addScoreTiers.innerHTML = '';
  for (const tier of state.tiers) {
    const isSelected = tier.key === state.addScoreTier;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tier-card${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));
    btn.dataset.tierKey = tier.key;

    const head = document.createElement('div');
    head.className = 'tier-card-head';

    const title = document.createElement('span');
    title.className = 'tier-title';
    title.textContent = tier.title;

    const delta = document.createElement('span');
    delta.className = 'tier-delta';
    delta.textContent = `+${tier.delta}`;

    const check = document.createElement('span');
    check.className = 'tier-check';
    check.textContent = '✓';

    head.append(title, delta, check);

    const criterion = document.createElement('div');
    criterion.className = 'tier-criterion';
    criterion.textContent = tier.criterion;

    const kidPhrase = document.createElement('div');
    kidPhrase.className = 'tier-kid-phrase';
    kidPhrase.textContent = `孩子能理解的话：“${tier.kidPhrase}”`;

    btn.append(head, criterion, kidPhrase);
    btn.addEventListener('click', () => {
      if (state.addScoreSubmitting) return;
      state.addScoreTier = tier.key;
      const tierItems = state.standardItems[tier.key] || [];
      state.addScoreStandardItemId = tierItems[0]?.id || null;
      setAddScoreItemError('');
      renderAddScoreTiers();
      renderAddScoreStandardItems();
    });
    els.addScoreTiers.appendChild(btn);
  }
}

function renderAddScoreStandardItems() {
  els.addScoreStandardItems.innerHTML = '';
  const items = state.standardItems[state.addScoreTier] || [];
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'standard-empty';
    empty.textContent = '当前档位暂无表现标准项';
    els.addScoreStandardItems.appendChild(empty);
    return;
  }

  for (const item of items) {
    const isSelected = item.id === state.addScoreStandardItemId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `standard-chip${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));
    btn.dataset.standardItemId = item.id;

    const dot = document.createElement('span');
    dot.className = 'standard-chip-dot';
    dot.textContent = '✓';

    const label = document.createElement('span');
    label.textContent = item.label;

    btn.append(dot, label);
    btn.addEventListener('click', () => {
      if (state.addScoreSubmitting) return;
      state.addScoreStandardItemId = item.id;
      setAddScoreItemError('');
      renderAddScoreStandardItems();
    });
    els.addScoreStandardItems.appendChild(btn);
  }
}

function openAddScoreModal() {
  const selectableSelected = state.pets.filter(
    (pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id),
  );
  if (selectableSelected.length === 0) return;

  state.addScoreSubmitting = false;
  els.btnAddScoreSubmit.disabled = false;
  els.btnAddScoreCancel.disabled = false;
  state.addScoreTier = state.tiers[0]?.key || 'achieve';
  const defaultItems = state.standardItems[state.addScoreTier] || [];
  state.addScoreStandardItemId = defaultItems[0]?.id || null;
  els.addScoreDetail.value = '';
  setAddScoreItemError('');
  renderAddScoreTargets();
  renderAddScoreTiers();
  renderAddScoreStandardItems();
  els.modalAddScore.hidden = false;
}

function closeAddScoreModal() {
  state.addScoreSubmitting = false;
  els.btnAddScoreSubmit.disabled = false;
  els.btnAddScoreCancel.disabled = false;
  els.modalAddScore.hidden = true;
}

els.btnAddScoreCancel.addEventListener('click', () => {
  if (!state.addScoreSubmitting) {
    closeAddScoreModal();
  }
});

els.formAddScore.addEventListener('submit', (event) => {
  event.preventDefault();
  if (state.addScoreSubmitting) return;

  const selectedIds = state.pets
    .filter((pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id))
    .map((pet) => pet.id);
  if (selectedIds.length === 0) {
    closeAddScoreModal();
    return;
  }

  const tierItems = state.standardItems[state.addScoreTier] || [];
  const chosenItem = tierItems.find((item) => item.id === state.addScoreStandardItemId);
  if (!chosenItem) {
    setAddScoreItemError('请先选择一项表现标准项');
    return;
  }

  setAddScoreItemError('');
  state.addScoreSubmitting = true;
  els.btnAddScoreSubmit.disabled = true;
  els.btnAddScoreCancel.disabled = true;

  const tier = state.addScoreTier;
  const standardItemId = chosenItem.id;
  const detail = els.addScoreDetail.value.trim();

  const run = async () => {
    const previousPets = state.pets;
    const prevStages = new Map(previousPets.map((p) => [p.id, p.stageNumber]));

    try {
      const res = await fetch('/api/pets/score/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedIds, tier, standardItemId, detail }),
      });
      const body = await res.json();
      if (!res.ok) {
        state.pets = previousPets;
        state.bannerError = body.error || '加分保存失败，已恢复原分数。';
        closeAddScoreModal();
        renderPets();
        return;
      }

      state.stageUpIds = new Set(
        (body.pets || [])
          .filter((p) => (prevStages.get(p.id) ?? p.stageNumber) < p.stageNumber)
          .map((p) => p.id),
      );
      syncPayloadState(body);
      startLevelUpAnimations(body.leveledUpByPetId || {});
      state.bannerError = null;
      closeAddScoreModal();
      renderPets();
    } catch {
      state.pets = previousPets;
      state.bannerError = '无法连接本地神兽服务，已恢复原分数。';
      closeAddScoreModal();
      renderPets();
    } finally {
      state.addScoreSubmitting = false;
      els.btnAddScoreSubmit.disabled = false;
      els.btnAddScoreCancel.disabled = false;
    }
  };

  frontendScoreQueue = frontendScoreQueue.then(run, run);
});

const DEDUCT_OPTIONS = [
  { delta: -1, label: '-1 分', desc: '轻微提醒' },
  { delta: -3, label: '-3 分', desc: '常规纠错' },
  { delta: -5, label: '-5 分', desc: '重点提醒' },
];

function renderDeductScoreTargets() {
  els.deductScoreTargets.innerHTML = '';
  const selectedPets = state.pets.filter(
    (pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id),
  );
  for (const pet of selectedPets) {
    const chip = document.createElement('span');
    chip.className = 'target-chip target-chip-brown';
    chip.textContent = `${pet.studentName} · ${pet.petName}`;
    els.deductScoreTargets.appendChild(chip);
  }
}

function renderDeductScoreDeltas() {
  els.deductScoreDeltas.innerHTML = '';
  for (const opt of DEDUCT_OPTIONS) {
    const isSelected = opt.delta === state.deductScoreDelta;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `deduct-delta-btn${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));
    btn.dataset.delta = String(opt.delta);

    const valueEl = document.createElement('span');
    valueEl.className = 'deduct-delta-value';
    valueEl.textContent = opt.label;

    const descEl = document.createElement('span');
    descEl.className = 'deduct-delta-desc';
    descEl.textContent = opt.desc;

    btn.append(valueEl, descEl);
    btn.addEventListener('click', () => {
      if (state.deductScoreSubmitting) return;
      state.deductScoreDelta = opt.delta;
      renderDeductScoreDeltas();
    });
    els.deductScoreDeltas.appendChild(btn);
  }
}

function openDeductScoreModal() {
  const selectableSelected = state.pets.filter(
    (pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id),
  );
  if (selectableSelected.length === 0) return;

  state.deductScoreSubmitting = false;
  els.btnDeductScoreSubmit.disabled = false;
  els.btnDeductScoreCancel.disabled = false;
  state.deductScoreDelta = -1;
  els.deductScoreNote.value = '';
  renderDeductScoreTargets();
  renderDeductScoreDeltas();
  els.modalDeductScore.hidden = false;
}

function closeDeductScoreModal() {
  state.deductScoreSubmitting = false;
  els.btnDeductScoreSubmit.disabled = false;
  els.btnDeductScoreCancel.disabled = false;
  els.modalDeductScore.hidden = true;
}

els.btnDeductScoreCancel.addEventListener('click', () => {
  if (!state.deductScoreSubmitting) {
    closeDeductScoreModal();
  }
});

els.formDeductScore.addEventListener('submit', (event) => {
  event.preventDefault();
  if (state.deductScoreSubmitting) return;

  const selectedIds = state.pets
    .filter((pet) => !pet.isMaxLevel && state.selectedIds.has(pet.id))
    .map((pet) => pet.id);
  if (selectedIds.length === 0) {
    closeDeductScoreModal();
    return;
  }

  state.deductScoreSubmitting = true;
  els.btnDeductScoreSubmit.disabled = true;
  els.btnDeductScoreCancel.disabled = true;
  const delta = state.deductScoreDelta;
  const note = els.deductScoreNote.value.trim();

  const run = async () => {
    const previousPets = state.pets;
    try {
      const res = await fetch('/api/pets/score/deduct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedIds, delta, note }),
      });
      const body = await res.json();
      if (!res.ok) {
        state.pets = previousPets;
        state.bannerError = body.error || '扣分保存失败，已恢复原分数。';
        closeDeductScoreModal();
        renderPets();
        return;
      }

      syncPayloadState(body);
      state.bannerError = null;
      closeDeductScoreModal();
      renderPets();
    } catch {
      state.pets = previousPets;
      state.bannerError = '无法连接本地神兽服务，已恢复原分数。';
      closeDeductScoreModal();
      renderPets();
    } finally {
      state.deductScoreSubmitting = false;
      els.btnDeductScoreSubmit.disabled = false;
      els.btnDeductScoreCancel.disabled = false;
    }
  };

  frontendScoreQueue = frontendScoreQueue.then(run, run);
});

function openRemovePetModal(pet) {
  state.removingPet = pet;
  state.removeSubmitting = false;
  els.btnRemovePetConfirm.disabled = false;
  els.btnRemovePetCancel.disabled = false;
  els.removePetTargetLabel.textContent = `「${pet.studentName}」的「${pet.petName}」`;
  els.modalRemovePet.hidden = false;
  els.btnRemovePetCancel.focus();
}

function closeRemovePetModal() {
  state.removingPet = null;
  state.removeSubmitting = false;
  els.btnRemovePetConfirm.disabled = false;
  els.btnRemovePetCancel.disabled = false;
  els.modalRemovePet.hidden = true;
}

els.btnRemovePetCancel.addEventListener('click', () => {
  if (!state.removeSubmitting) {
    closeRemovePetModal();
  }
});

els.btnRemovePetConfirm.addEventListener('click', async () => {
  if (!state.removingPet || state.removeSubmitting) return;
  const targetPet = state.removingPet;
  state.removeSubmitting = true;
  els.btnRemovePetConfirm.disabled = true;
  els.btnRemovePetCancel.disabled = true;

  const previousPets = state.pets;
  try {
    const res = await fetch(`/api/pets/${encodeURIComponent(targetPet.id)}`, {
      method: 'DELETE',
    });
    const body = await res.json();
    if (!res.ok) {
      state.pets = previousPets;
      state.bannerError = body.error || '移除神兽失败，已恢复原名单。';
      closeRemovePetModal();
      renderPets();
      return;
    }

    state.selectedIds.delete(targetPet.id);
    clearLevelUpAnimation(targetPet.id);
    syncPayloadState(body);
    state.bannerError = null;
    closeRemovePetModal();
    renderPets();
  } catch {
    state.pets = previousPets;
    state.bannerError = '无法连接本地神兽服务，已恢复原名单。';
    closeRemovePetModal();
    renderPets();
  } finally {
    state.removeSubmitting = false;
    els.btnRemovePetConfirm.disabled = false;
    els.btnRemovePetCancel.disabled = false;
  }
});

function setManageStandardsError(message) {
  if (message) {
    els.manageStandardsError.textContent = message;
    els.manageStandardsError.hidden = false;
  } else {
    els.manageStandardsError.textContent = '';
    els.manageStandardsError.hidden = true;
  }
}

function renderManageStandardsTabs() {
  els.manageStandardsTabs.innerHTML = '';
  for (const tier of state.tiers) {
    const isSelected = tier.key === state.manageStandardsTier;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `manage-tab${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(isSelected));
    btn.dataset.tierKey = tier.key;
    btn.textContent = `${tier.title} +${tier.delta}`;
    btn.addEventListener('click', () => {
      if (state.manageStandardsSubmitting) return;
      state.manageStandardsTier = tier.key;
      state.editingStandardItemId = null;
      setManageStandardsError('');
      renderManageStandardsTabs();
      renderManageStandardsList();
    });
    els.manageStandardsTabs.appendChild(btn);
  }
}

function renderManageStandardsList() {
  els.manageStandardsList.innerHTML = '';
  const items = state.standardItems[state.manageStandardsTier] || [];
  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'manage-item-row';
    li.dataset.standardItemId = item.id;

    if (state.editingStandardItemId === item.id) {
      const editInput = document.createElement('input');
      editInput.type = 'text';
      editInput.className = 'field-input manage-edit-input';
      editInput.value = item.label;
      editInput.autocomplete = 'off';

      const actions = document.createElement('div');
      actions.className = 'manage-item-actions';

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-amber btn-small';
      saveBtn.textContent = '保存';
      saveBtn.disabled = state.manageStandardsSubmitting;
      saveBtn.addEventListener('click', () => submitRenameStandardItem(item, editInput.value));

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost btn-small';
      cancelBtn.textContent = '取消';
      cancelBtn.disabled = state.manageStandardsSubmitting;
      cancelBtn.addEventListener('click', () => {
        state.editingStandardItemId = null;
        setManageStandardsError('');
        renderManageStandardsList();
      });

      actions.append(saveBtn, cancelBtn);
      li.append(editInput, actions);
    } else {
      const labelEl = document.createElement('span');
      labelEl.className = 'manage-item-label';
      labelEl.textContent = item.label;

      const actions = document.createElement('div');
      actions.className = 'manage-item-actions';

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'btn btn-ghost btn-small';
      renameBtn.textContent = '重命名';
      renameBtn.disabled = state.manageStandardsSubmitting;
      renameBtn.addEventListener('click', () => {
        state.editingStandardItemId = item.id;
        setManageStandardsError('');
        renderManageStandardsList();
      });

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-ghost btn-small btn-manage-delete';
      deleteBtn.textContent = '删除';
      deleteBtn.disabled = state.manageStandardsSubmitting;
      deleteBtn.addEventListener('click', () => submitDeleteStandardItem(item));

      actions.append(renameBtn, deleteBtn);
      li.append(labelEl, actions);
    }

    els.manageStandardsList.appendChild(li);
  }
}

function openManageStandardsModal() {
  state.manageStandardsTier = state.addScoreTier || state.tiers[0]?.key || 'achieve';
  state.editingStandardItemId = null;
  state.manageStandardsSubmitting = false;
  els.manageStandardInput.value = '';
  els.btnManageStandardAdd.disabled = false;
  els.btnManageStandardsClose.disabled = false;
  setManageStandardsError('');
  renderManageStandardsTabs();
  renderManageStandardsList();
  els.modalManageStandards.hidden = false;
  els.manageStandardInput.focus();
}

function closeManageStandardsModal() {
  state.editingStandardItemId = null;
  state.manageStandardsSubmitting = false;
  els.btnManageStandardAdd.disabled = false;
  els.btnManageStandardsClose.disabled = false;
  els.modalManageStandards.hidden = true;

  const currentItems = state.standardItems[state.addScoreTier] || [];
  if (!currentItems.some((item) => item.id === state.addScoreStandardItemId)) {
    state.addScoreStandardItemId = currentItems[0]?.id || null;
  }
  renderAddScoreStandardItems();
}

async function submitRenameStandardItem(item, rawLabel) {
  if (state.manageStandardsSubmitting) return;
  const label = rawLabel.trim();
  if (!label) {
    setManageStandardsError('请填写表现标准项名称');
    return;
  }
  const sameTier = state.standardItems[item.tier] || [];
  if (sameTier.some((other) => other.id !== item.id && other.label === label)) {
    setManageStandardsError('当前档位已存在相同的表现标准项');
    return;
  }

  state.manageStandardsSubmitting = true;
  els.btnManageStandardAdd.disabled = true;
  els.btnManageStandardsClose.disabled = true;
  const previousStandardItems = state.standardItems;
  try {
    const res = await fetch(`/api/standard-items/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    });
    const body = await res.json();
    if (!res.ok) {
      state.standardItems = previousStandardItems;
      setManageStandardsError(body.error || '重命名标准项失败，已恢复原名称。');
      return;
    }
    syncPayloadState(body);
    state.editingStandardItemId = null;
    setManageStandardsError('');
    renderManageStandardsList();
    renderAddScoreStandardItems();
  } catch {
    state.standardItems = previousStandardItems;
    setManageStandardsError('无法连接本地神兽服务，已恢复原名称。');
  } finally {
    state.manageStandardsSubmitting = false;
    els.btnManageStandardAdd.disabled = false;
    els.btnManageStandardsClose.disabled = false;
    renderManageStandardsList();
  }
}

async function submitDeleteStandardItem(item) {
  if (state.manageStandardsSubmitting) return;
  const sameTier = state.standardItems[item.tier] || [];
  if (sameTier.length <= 1) {
    setManageStandardsError('每个档位至少保留 1 个表现标准项，不能删除最后一项');
    return;
  }

  state.manageStandardsSubmitting = true;
  els.btnManageStandardAdd.disabled = true;
  els.btnManageStandardsClose.disabled = true;
  const previousStandardItems = state.standardItems;
  try {
    const res = await fetch(`/api/standard-items/${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    });
    const body = await res.json();
    if (!res.ok) {
      state.standardItems = previousStandardItems;
      setManageStandardsError(body.error || '删除标准项失败，已恢复原列表。');
      return;
    }
    syncPayloadState(body);
    if (state.addScoreStandardItemId === item.id) {
      const nextItems = state.standardItems[state.addScoreTier] || [];
      state.addScoreStandardItemId = nextItems[0]?.id || null;
    }
    setManageStandardsError('');
    renderManageStandardsList();
    renderAddScoreStandardItems();
  } catch {
    state.standardItems = previousStandardItems;
    setManageStandardsError('无法连接本地神兽服务，已恢复原列表。');
  } finally {
    state.manageStandardsSubmitting = false;
    els.btnManageStandardAdd.disabled = false;
    els.btnManageStandardsClose.disabled = false;
    renderManageStandardsList();
  }
}

els.formAddStandard.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.manageStandardsSubmitting) return;

  const tier = state.manageStandardsTier;
  const label = els.manageStandardInput.value.trim();
  if (!label) {
    setManageStandardsError('请填写表现标准项名称');
    return;
  }
  const sameTier = state.standardItems[tier] || [];
  if (sameTier.some((item) => item.label === label)) {
    setManageStandardsError('当前档位已存在相同的表现标准项');
    return;
  }

  state.manageStandardsSubmitting = true;
  els.btnManageStandardAdd.disabled = true;
  els.btnManageStandardsClose.disabled = true;
  const previousStandardItems = state.standardItems;
  try {
    const res = await fetch('/api/standard-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier, label }),
    });
    const body = await res.json();
    if (!res.ok) {
      state.standardItems = previousStandardItems;
      setManageStandardsError(body.error || '新增标准项失败，已恢复原列表。');
      return;
    }
    syncPayloadState(body);
    els.manageStandardInput.value = '';
    if (tier === state.addScoreTier && body.standardItem) {
      state.addScoreStandardItemId = body.standardItem.id;
    }
    setManageStandardsError('');
    renderAddScoreStandardItems();
  } catch {
    state.standardItems = previousStandardItems;
    setManageStandardsError('无法连接本地神兽服务，已恢复原列表。');
  } finally {
    state.manageStandardsSubmitting = false;
    els.btnManageStandardAdd.disabled = false;
    els.btnManageStandardsClose.disabled = false;
    renderManageStandardsList();
  }
});

els.btnManageStandards.addEventListener('click', openManageStandardsModal);
els.btnManageStandardsClose.addEventListener('click', () => {
  if (!state.manageStandardsSubmitting) {
    closeManageStandardsModal();
  }
});

function formatLogTimestamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function getTierTitle(tierKey) {
  const found = state.tiers.find((t) => t.key === tierKey);
  return found ? found.title : tierKey;
}

function renderGrowthLogsSummary(summary) {
  els.growthLogsSummary.innerHTML = '';
  const totalPill = document.createElement('div');
  totalPill.className = 'growth-total-pill';
  totalPill.textContent = `累计正向收获 ${summary.totalPositiveCount} 次`;

  const grid = document.createElement('div');
  grid.className = 'growth-summary-grid';
  for (const tier of state.tiers) {
    const count = summary.countsByTier?.[tier.key] ?? 0;
    const card = document.createElement('div');
    card.className = 'growth-summary-card';

    const name = document.createElement('div');
    name.className = 'growth-summary-name';
    name.textContent = `${tier.title} +${tier.delta}`;

    const val = document.createElement('div');
    val.className = 'growth-summary-count';
    val.textContent = `${count} 次`;

    card.append(name, val);
    grid.appendChild(card);
  }

  els.growthLogsSummary.append(totalPill, grid);
}

function renderGrowthLogsList(logs) {
  els.growthLogsList.innerHTML = '';
  if (logs.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'growth-logs-empty';
    empty.textContent = '还没有成长记录，每一次用心达成、主动一步都会珍藏在这里。';
    els.growthLogsList.appendChild(empty);
    return;
  }

  for (const log of logs) {
    const li = document.createElement('li');
    const isDeduct = log.type === 'deduct';
    li.className = `growth-log-item${isDeduct ? ' is-deduct' : ' is-add'}`;

    const topRow = document.createElement('div');
    topRow.className = 'growth-log-top';

    const badge = document.createElement('span');
    badge.className = `growth-log-badge${isDeduct ? ' is-deduct' : ''}`;
    if (isDeduct) {
      badge.textContent = `调整 ${log.delta}`;
    } else {
      badge.textContent = `${getTierTitle(log.tier)} +${log.delta}`;
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'growth-log-time';
    timeEl.textContent = formatLogTimestamp(log.timestamp);

    topRow.append(badge, timeEl);

    if (!isDeduct && Array.isArray(log.leveledUpSteps) && log.leveledUpSteps.length > 0) {
      const lvlBadge = document.createElement('span');
      lvlBadge.className = 'growth-log-levelup';
      const reachedMax = log.leveledUpSteps.includes(10);
      lvlBadge.textContent = reachedMax
        ? '升至 10 级 · 已满级'
        : `升至 ${log.leveledUpSteps.join(' → ')} 级`;
      topRow.appendChild(lvlBadge);
    }

    const content = document.createElement('div');
    content.className = 'growth-log-content';
    if (isDeduct) {
      const parts = [];
      if (log.detail) parts.push(log.detail);
      if (log.appliedDelta !== log.delta) {
        parts.push(`实际变化 ${log.appliedDelta}（最低停在 -1 分）`);
      }
      content.textContent = parts.length > 0 ? parts.join(' · ') : '温和纠错提醒';
    } else {
      content.textContent = log.detail
        ? `${log.standardItemLabel} · ${log.detail}`
        : log.standardItemLabel;
    }

    li.append(topRow, content);
    els.growthLogsList.appendChild(li);
  }
}

async function openGrowthLogsModal(pet) {
  els.modalGrowthLogsTitle.textContent = `「${pet.studentName}」的「${pet.petName}」· 成长记录`;
  els.growthLogsError.hidden = true;
  els.growthLogsError.textContent = '';
  els.growthLogsSummary.innerHTML = '';
  els.growthLogsList.innerHTML = '<li class="growth-logs-empty">正在读取成长记录...</li>';
  els.modalGrowthLogs.hidden = false;

  try {
    const res = await fetch(`/api/pets/${encodeURIComponent(pet.id)}/logs`);
    const body = await res.json();
    if (!res.ok) {
      els.growthLogsList.innerHTML = '';
      els.growthLogsError.textContent = body.error || '读取成长记录失败，请稍后重试。';
      els.growthLogsError.hidden = false;
      return;
    }
    renderGrowthLogsSummary(body.summary);
    renderGrowthLogsList(body.logs || []);
  } catch {
    els.growthLogsList.innerHTML = '';
    els.growthLogsError.textContent = '无法连接本地神兽服务，读取成长记录失败。';
    els.growthLogsError.hidden = false;
  }
}

function closeGrowthLogsModal() {
  els.modalGrowthLogs.hidden = true;
}

els.btnGrowthLogsClose.addEventListener('click', closeGrowthLogsModal);

els.btnSelectAll.addEventListener('click', () => {
  state.selectedIds = new Set(getSelectablePets().map((p) => p.id));
  renderPets();
});

els.btnClearSelection.addEventListener('click', () => {
  state.selectedIds.clear();
  renderPets();
});

els.btnAddXp.addEventListener('click', openAddScoreModal);

els.btnSubXp.addEventListener('click', openDeductScoreModal);

loadInitialState();
