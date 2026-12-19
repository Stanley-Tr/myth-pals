const state = {
  pets: [],
  species: [],
  selectedIds: new Set(),
  selectedSpeciesId: 'white_tiger',
  bannerError: null,
};

const els = {
  toolbarActions: document.getElementById('toolbar-actions'),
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
};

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

  const hasPets = state.pets.length > 0;
  els.emptyState.hidden = hasPets;
  els.petGrid.hidden = !hasPets;
  els.toolbarActions.hidden = !hasPets;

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

    // Center: large transparent PNG
    const visual = document.createElement('div');
    visual.className = 'card-visual';
    const img = document.createElement('img');
    img.src = pet.stageAsset;
    img.alt = `${pet.studentName}的${pet.petName}（${pet.speciesName}第${pet.stageNumber}成长阶段）`;
    const stageClass = pet.stageNumber >= 3 ? 'stage-3' : `stage-${pet.stageNumber}`;
    img.className = `pet-image ${stageClass}`;
    visual.appendChild(img);

    // Footer: bottom-left rename button, bottom-right petName
    const footer = document.createElement('div');
    footer.className = 'card-footer';
    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'btn btn-ghost btn-small btn-rename';
    renameBtn.textContent = '改名';
    renameBtn.dataset.petId = pet.id;

    const petNameEl = document.createElement('div');
    petNameEl.className = 'pet-name';
    petNameEl.textContent = pet.petName;
    petNameEl.title = pet.petName;

    footer.append(renameBtn, petNameEl);
    card.append(header, visual, footer);
    els.petGrid.appendChild(card);
  }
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
      state.bannerError = body.error || '读取班级神兽数据失败，请检查本地数据文件。';
      if (Array.isArray(body.species)) {
        state.species = body.species;
      }
      renderPets();
      return;
    }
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
  if (event.key === 'Escape' && !els.modalAdd.hidden) {
    closeAddModal();
  }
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

loadInitialState();
