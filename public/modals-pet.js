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

export function createPetModalsController({
  state,
  els,
  syncPayloadState,
  renderPets,
  clearLevelUpAnimation,
}) {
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
        if (state.addSubmitting) return;
        state.selectedSpeciesId = sp.id;
        renderSpeciesSelector();
      });
      els.addSpeciesList.appendChild(btn);
    }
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

  els.btnAddCancel.addEventListener('click', () => {
    if (!state.addSubmitting) {
      closeAddModal();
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

  function handleEscape() {
    if (!els.modalAdd.hidden) {
      if (!state.addSubmitting) closeAddModal();
      return true;
    }
    if (!els.modalRename.hidden) {
      if (!state.renameSubmitting) closeRenameModal();
      return true;
    }
    if (!els.modalRemovePet.hidden) {
      if (!state.removeSubmitting) closeRemovePetModal();
      return true;
    }
    return false;
  }

  return {
    openAddModal,
    openRenameModal,
    openRemovePetModal,
    handleEscape,
  };
}
