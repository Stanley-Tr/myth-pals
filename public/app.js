const state = {
  pets: [],
  species: [],
  selectedIds: new Set(),
  selectedSpeciesId: 'white_tiger',
  bannerError: null,
  corruptDataMode: false,
  leveledUpIds: new Set(),
  renamingPetId: null,
  eraseModalOpen: false,
  eraseSubmitting: false,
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
  modalRename: document.getElementById('modal-rename'),
  formRenamePet: document.getElementById('form-rename-pet'),
  renameStudentInput: document.getElementById('rename-student-name'),
  renamePetInput: document.getElementById('rename-pet-name'),
  renameStudentError: document.getElementById('rename-student-error'),
  renamePetError: document.getElementById('rename-pet-error'),
  btnRenameCancel: document.getElementById('btn-rename-cancel'),
  modalErase: document.getElementById('modal-erase'),
  eraseTargetList: document.getElementById('erase-target-list'),
  btnEraseCancel: document.getElementById('btn-erase-cancel'),
  btnEraseConfirm: document.getElementById('btn-erase-confirm'),
};

function renderToolbar() {
  const count = state.selectedIds.size;
  els.selectionCount.textContent = `已选择 ${count} 只`;
  els.selectionCount.classList.toggle('is-active', count > 0);
  els.btnAddXp.disabled = count === 0;
  els.btnSubXp.disabled = count === 0;
  els.btnClearSelection.disabled = count === 0;
  els.btnSelectAll.disabled = state.pets.length === 0 || count === state.pets.length;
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
    const isSelected = state.selectedIds.has(pet.id);
    const card = document.createElement('article');
    card.className = `pet-card${isSelected ? ' is-selected' : ''}`;
    card.dataset.petId = pet.id;

    // Header: top-left studentName, top-center circle checkbox, top-right 3-line stats
    const header = document.createElement('div');
    header.className = 'card-header';

    const studentEl = document.createElement('div');
    studentEl.className = 'student-name';
    studentEl.textContent = pet.studentName;
    studentEl.title = pet.studentName;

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

    const stats = document.createElement('div');
    stats.className = 'stats-box';
    const xpLine = document.createElement('div');
    xpLine.className = 'stats-xp';
    xpLine.textContent = `经验 ${pet.xp} (${pet.progress}/10)`;
    const levelLine = document.createElement('div');
    levelLine.textContent = `等级 ${pet.level}`;
    const badgeLine = document.createElement('div');
    badgeLine.textContent = `徽章 ${pet.badges}`;
    stats.append(xpLine, levelLine, badgeLine);

    header.append(studentEl, selectBtn, stats);

    // Center: large transparent PNG (clicking image never toggles selection or scores)
    const visual = document.createElement('div');
    visual.className = 'card-visual';
    const img = document.createElement('img');
    img.src = pet.stageAsset;
    img.alt = `${pet.studentName}的${pet.petName}（${pet.speciesName}第${pet.stageNumber}成长阶段）`;
    const stageClass = pet.stageNumber >= 3 ? 'stage-3' : `stage-${pet.stageNumber}`;
    const animClass = state.leveledUpIds.has(pet.id) ? ' is-level-up' : '';
    img.className = `pet-image ${stageClass}${animClass}`;
    visual.appendChild(img);

    // Footer: bottom-left rename button, bottom-right petName
    const footer = document.createElement('div');
    footer.className = 'card-footer';
    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'btn btn-ghost btn-small btn-rename';
    renameBtn.textContent = '改名';
    renameBtn.dataset.petId = pet.id;
    renameBtn.addEventListener('click', () => openRenameModal(pet));

    const petNameEl = document.createElement('div');
    petNameEl.className = 'pet-name';
    petNameEl.textContent = pet.petName;
    petNameEl.title = pet.petName;

    footer.append(renameBtn, petNameEl);
    card.append(header, visual, footer);
    els.petGrid.appendChild(card);
  }
  state.leveledUpIds.clear();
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

function setAddFieldErrors(errors = {}) {
  if (errors.studentName) {
    els.addStudentInput.classList.add('is-invalid');
    els.addStudentError.textContent = errors.studentName;
    els.addStudentError.hidden = false;
  } else {
    els.addStudentInput.classList.remove('is-invalid');
    els.addStudentError.hidden = true;
    els.addStudentError.textContent = '';
  }

  if (errors.petName) {
    els.addPetInput.classList.add('is-invalid');
    els.addPetError.textContent = errors.petName;
    els.addPetError.hidden = false;
  } else {
    els.addPetInput.classList.remove('is-invalid');
    els.addPetError.hidden = true;
    els.addPetError.textContent = '';
  }
}

function openAddModal() {
  els.addStudentInput.value = '';
  els.addPetInput.value = '';
  state.selectedSpeciesId = state.species[0]?.id || 'white_tiger';
  setAddFieldErrors({});
  renderSpeciesSelector();
  els.modalAdd.hidden = false;
  els.addStudentInput.focus();
}

function closeAddModal() {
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
      if (Array.isArray(body.species)) {
        state.species = body.species;
      }
      renderPets();
      return;
    }
    state.corruptDataMode = false;
    state.pets = body.pets || [];
    state.species = body.species || [];
    state.bannerError = null;
    renderPets();
  } catch {
    state.bannerError = '无法连接本地神兽服务，请确认服务正在运行。';
    renderPets();
  }
}

els.btnAddPet.addEventListener('click', openAddModal);
els.btnEmptyAdd.addEventListener('click', openAddModal);
els.btnAddCancel.addEventListener('click', closeAddModal);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!els.modalAdd.hidden) {
    closeAddModal();
  } else if (!els.modalRename.hidden) {
    closeRenameModal();
  } else if (!els.modalErase.hidden && !state.eraseSubmitting) {
    closeEraseModal();
  }
});

function setRenameFieldErrors(errors = {}) {
  if (errors.studentName) {
    els.renameStudentInput.classList.add('is-invalid');
    els.renameStudentError.textContent = errors.studentName;
    els.renameStudentError.hidden = false;
  } else {
    els.renameStudentInput.classList.remove('is-invalid');
    els.renameStudentError.hidden = true;
    els.renameStudentError.textContent = '';
  }

  if (errors.petName) {
    els.renamePetInput.classList.add('is-invalid');
    els.renamePetError.textContent = errors.petName;
    els.renamePetError.hidden = false;
  } else {
    els.renamePetInput.classList.remove('is-invalid');
    els.renamePetError.hidden = true;
    els.renamePetError.textContent = '';
  }
}

function openRenameModal(pet) {
  state.renamingPetId = pet.id;
  els.renameStudentInput.value = pet.studentName;
  els.renamePetInput.value = pet.petName;
  setRenameFieldErrors({});
  els.modalRename.hidden = false;
  els.renameStudentInput.focus();
}

function closeRenameModal() {
  state.renamingPetId = null;
  els.modalRename.hidden = true;
}

els.btnRenameCancel.addEventListener('click', closeRenameModal);

els.formRenamePet.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.renamingPetId) return;

  const studentName = els.renameStudentInput.value.trim();
  const petName = els.renamePetInput.value.trim();
  const localErrors = {};
  if (!studentName) localErrors.studentName = '请填写学生姓名';
  if (!petName) localErrors.petName = '请填写神兽名称';
  if (Object.keys(localErrors).length > 0) {
    setRenameFieldErrors(localErrors);
    return;
  }
  setRenameFieldErrors({});

  const previousPets = state.pets;
  try {
    const res = await fetch(`/api/pets/${encodeURIComponent(state.renamingPetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName, petName }),
    });
    const body = await res.json();
    if (!res.ok) {
      if (body.errors) {
        setRenameFieldErrors(body.errors);
      } else {
        state.pets = previousPets;
        state.bannerError = body.error || '修改名称失败，已恢复原名称。';
        closeRenameModal();
        renderPets();
      }
      return;
    }
    state.pets = body.pets || [];
    state.bannerError = null;
    closeRenameModal();
    renderPets();
  } catch {
    state.pets = previousPets;
    state.bannerError = '无法连接本地神兽服务，已恢复原名称。';
    closeRenameModal();
    renderPets();
  }
});

function openEraseModal(targets) {
  state.eraseModalOpen = true;
  state.eraseSubmitting = false;
  els.btnEraseConfirm.disabled = false;
  els.btnEraseCancel.disabled = false;
  els.eraseTargetList.innerHTML = '';
  for (const pet of targets) {
    const li = document.createElement('li');
    li.textContent = `「${pet.studentName}」的「${pet.petName}」`;
    els.eraseTargetList.appendChild(li);
  }
  els.modalErase.hidden = false;
  els.btnEraseCancel.focus();
}

function closeEraseModal() {
  state.eraseModalOpen = false;
  state.eraseSubmitting = false;
  els.modalErase.hidden = true;
}

els.btnEraseCancel.addEventListener('click', () => {
  if (!state.eraseSubmitting) {
    closeEraseModal();
  }
});

els.btnEraseConfirm.addEventListener('click', async () => {
  if (state.eraseSubmitting) return;
  state.eraseSubmitting = true;
  els.btnEraseConfirm.disabled = true;
  els.btnEraseCancel.disabled = true;
  await enqueueScore(-1, { confirmErase: true });
  closeEraseModal();
});

els.formAddPet.addEventListener('submit', async (event) => {
  event.preventDefault();
  const studentName = els.addStudentInput.value.trim();
  const petName = els.addPetInput.value.trim();
  const localErrors = {};
  if (!studentName) localErrors.studentName = '请填写学生姓名';
  if (!petName) localErrors.petName = '请填写神兽名称';
  if (Object.keys(localErrors).length > 0) {
    setAddFieldErrors(localErrors);
    return;
  }
  setAddFieldErrors({});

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
        setAddFieldErrors(body.errors);
      } else {
        state.bannerError = body.error || '创建神兽失败，请稍后重试。';
        renderBanner();
      }
      return;
    }
    state.pets = body.pets;
    state.bannerError = null;
    closeAddModal();
    renderPets();
  } catch {
    state.bannerError = '保存新神兽失败，本地服务未响应。';
    renderBanner();
  }
});

function enqueueScore(delta, { confirmErase = false } = {}) {
  const selectedIds = [...state.selectedIds];
  if (selectedIds.length === 0) return Promise.resolve();

  const run = async () => {
    const previousPets = state.pets;
    const prevStages = new Map(previousPets.map((p) => [p.id, p.stageNumber]));

    try {
      const res = await fetch('/api/pets/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedIds, delta, confirmErase }),
      });
      const body = await res.json();
      if (!res.ok) {
        state.pets = previousPets;
        state.bannerError = body.error || '计分保存失败，已恢复原分数。';
        renderPets();
        return;
      }

      if (body.status === 'needs_confirm') {
        openEraseModal(body.zeroEraseTargets || []);
        return;
      }

      for (const removedId of body.removedIds || []) {
        state.selectedIds.delete(removedId);
      }

      state.leveledUpIds = new Set(
        (body.pets || [])
          .filter((p) => (prevStages.get(p.id) ?? p.stageNumber) < p.stageNumber)
          .map((p) => p.id),
      );

      state.pets = body.pets || [];
      state.bannerError = null;
      renderPets();
    } catch {
      state.pets = previousPets;
      state.bannerError = '无法连接本地神兽服务，已恢复原分数。';
      renderPets();
    }
  };

  frontendScoreQueue = frontendScoreQueue.then(run, run);
  return frontendScoreQueue;
}

els.btnSelectAll.addEventListener('click', () => {
  state.selectedIds = new Set(state.pets.map((p) => p.id));
  renderPets();
});

els.btnClearSelection.addEventListener('click', () => {
  state.selectedIds.clear();
  renderPets();
});

els.btnAddXp.addEventListener('click', () => {
  if (state.eraseModalOpen) return;
  enqueueScore(1);
});

els.btnSubXp.addEventListener('click', () => {
  if (state.eraseModalOpen) return;
  enqueueScore(-1);
});

loadInitialState();
