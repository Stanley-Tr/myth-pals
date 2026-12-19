const DEDUCT_DESC_BY_DELTA = {
  '-1': '轻微提醒',
  '-3': '常规纠错',
  '-5': '重点提醒',
};

function setInlineError(el, message) {
  if (message) {
    el.textContent = message;
    el.hidden = false;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

export function createScoringModalsController({
  state,
  els,
  getSelectedSelectablePets,
  syncPayloadState,
  renderPets,
  startLevelUpAnimations,
  clearLevelUpAnimation,
}) {
  let frontendScoreQueue = Promise.resolve();

  function renderTargetChips(container, extraClass = '') {
    container.innerHTML = '';
    const selectedPets = getSelectedSelectablePets();
    for (const pet of selectedPets) {
      const chip = document.createElement('span');
      chip.className = extraClass ? `target-chip ${extraClass}` : 'target-chip';
      chip.textContent = `${pet.studentName} · ${pet.petName}`;
      container.appendChild(chip);
    }
  }

  function setAddScoreControlsDisabled(disabled) {
    els.btnAddScoreSubmit.disabled = disabled;
    els.btnAddScoreCancel.disabled = disabled;
    els.btnManageStandards.disabled = disabled;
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
        setInlineError(els.addScoreItemError, '');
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
        setInlineError(els.addScoreItemError, '');
        renderAddScoreStandardItems();
      });
      els.addScoreStandardItems.appendChild(btn);
    }
  }

  function openAddScoreModal() {
    if (getSelectedSelectablePets().length === 0) return;

    state.addScoreSubmitting = false;
    setAddScoreControlsDisabled(false);
    state.addScoreTier = state.tiers[0]?.key || 'achieve';
    const defaultItems = state.standardItems[state.addScoreTier] || [];
    state.addScoreStandardItemId = defaultItems[0]?.id || null;
    els.addScoreDetail.value = '';
    setInlineError(els.addScoreItemError, '');
    renderTargetChips(els.addScoreTargets);
    renderAddScoreTiers();
    renderAddScoreStandardItems();
    els.modalAddScore.hidden = false;
  }

  function closeAddScoreModal() {
    state.addScoreSubmitting = false;
    setAddScoreControlsDisabled(false);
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

    const selectedIds = getSelectedSelectablePets().map((pet) => pet.id);
    if (selectedIds.length === 0) {
      closeAddScoreModal();
      return;
    }

    const tierItems = state.standardItems[state.addScoreTier] || [];
    const chosenItem = tierItems.find((item) => item.id === state.addScoreStandardItemId);
    if (!chosenItem) {
      setInlineError(els.addScoreItemError, '请先选择一项表现标准项');
      return;
    }

    setInlineError(els.addScoreItemError, '');
    state.addScoreSubmitting = true;
    setAddScoreControlsDisabled(true);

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
        setAddScoreControlsDisabled(false);
      }
    };

    frontendScoreQueue = frontendScoreQueue.then(run, run);
  });

  function renderDeductScoreDeltas() {
    els.deductScoreDeltas.innerHTML = '';
    const deltas = Array.isArray(state.deductDeltas) && state.deductDeltas.length > 0
      ? state.deductDeltas
      : [-1, -3, -5];

    for (const delta of deltas) {
      const isSelected = delta === state.deductScoreDelta;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `deduct-delta-btn${isSelected ? ' is-selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(isSelected));
      btn.dataset.delta = String(delta);

      const valueEl = document.createElement('span');
      valueEl.className = 'deduct-delta-value';
      valueEl.textContent = `${delta} 分`;

      const descEl = document.createElement('span');
      descEl.className = 'deduct-delta-desc';
      descEl.textContent = DEDUCT_DESC_BY_DELTA[String(delta)] || '温和调整';

      btn.append(valueEl, descEl);
      btn.addEventListener('click', () => {
        if (state.deductScoreSubmitting) return;
        state.deductScoreDelta = delta;
        renderDeductScoreDeltas();
      });
      els.deductScoreDeltas.appendChild(btn);
    }
  }

  function openDeductScoreModal() {
    if (getSelectedSelectablePets().length === 0) return;

    state.deductScoreSubmitting = false;
    els.btnDeductScoreSubmit.disabled = false;
    els.btnDeductScoreCancel.disabled = false;
    state.deductScoreDelta = state.deductDeltas[0] ?? -1;
    els.deductScoreNote.value = '';
    renderTargetChips(els.deductScoreTargets, 'target-chip-brown');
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

    const selectedIds = getSelectedSelectablePets().map((pet) => pet.id);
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

        for (const petId of selectedIds) {
          clearLevelUpAnimation(petId);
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
        setInlineError(els.manageStandardsError, '');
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
          setInlineError(els.manageStandardsError, '');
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
          setInlineError(els.manageStandardsError, '');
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
    if (state.addScoreSubmitting) return;
    state.manageStandardsTier = state.addScoreTier || state.tiers[0]?.key || 'achieve';
    state.editingStandardItemId = null;
    state.manageStandardsSubmitting = false;
    els.manageStandardInput.value = '';
    els.btnManageStandardAdd.disabled = false;
    els.btnManageStandardsClose.disabled = false;
    setInlineError(els.manageStandardsError, '');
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

  async function mutateStandardItems(
    url,
    fetchOptions,
    fallbackError,
    onSuccess = () => {},
  ) {
    state.manageStandardsSubmitting = true;
    els.btnManageStandardAdd.disabled = true;
    els.btnManageStandardsClose.disabled = true;
    const previousStandardItems = state.standardItems;
    try {
      const res = await fetch(url, fetchOptions);
      const body = await res.json();
      if (!res.ok) {
        state.standardItems = previousStandardItems;
        setInlineError(els.manageStandardsError, body.error || fallbackError);
        return;
      }
      syncPayloadState(body);
      onSuccess(body);
      setInlineError(els.manageStandardsError, '');
      renderAddScoreStandardItems();
    } catch {
      state.standardItems = previousStandardItems;
      setInlineError(els.manageStandardsError, `无法连接本地神兽服务，${fallbackError}`);
    } finally {
      state.manageStandardsSubmitting = false;
      els.btnManageStandardAdd.disabled = false;
      els.btnManageStandardsClose.disabled = false;
      renderManageStandardsList();
    }
  }

  async function submitRenameStandardItem(item, rawLabel) {
    if (state.manageStandardsSubmitting) return;
    const label = rawLabel.trim();
    if (!label) {
      setInlineError(els.manageStandardsError, '请填写表现标准项名称');
      return;
    }
    const sameTier = state.standardItems[item.tier] || [];
    if (sameTier.some((other) => other.id !== item.id && other.label === label)) {
      setInlineError(els.manageStandardsError, '当前档位已存在相同的表现标准项');
      return;
    }

    await mutateStandardItems(
      `/api/standard-items/${encodeURIComponent(item.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label }),
      },
      '重命名标准项失败，已恢复原名称。',
      () => {
        state.editingStandardItemId = null;
      },
    );
  }

  async function submitDeleteStandardItem(item) {
    if (state.manageStandardsSubmitting) return;
    const sameTier = state.standardItems[item.tier] || [];
    if (sameTier.length <= 1) {
      setInlineError(els.manageStandardsError, '每个档位至少保留 1 个表现标准项，不能删除最后一项');
      return;
    }

    await mutateStandardItems(
      `/api/standard-items/${encodeURIComponent(item.id)}`,
      { method: 'DELETE' },
      '删除标准项失败，已恢复原列表。',
      () => {
        if (state.addScoreStandardItemId === item.id) {
          const nextItems = state.standardItems[state.addScoreTier] || [];
          state.addScoreStandardItemId = nextItems[0]?.id || null;
        }
      },
    );
  }

  els.formAddStandard.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.manageStandardsSubmitting) return;

    const tier = state.manageStandardsTier;
    const label = els.manageStandardInput.value.trim();
    if (!label) {
      setInlineError(els.manageStandardsError, '请填写表现标准项名称');
      return;
    }
    const sameTier = state.standardItems[tier] || [];
    if (sameTier.some((item) => item.label === label)) {
      setInlineError(els.manageStandardsError, '当前档位已存在相同的表现标准项');
      return;
    }

    await mutateStandardItems(
      '/api/standard-items',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, label }),
      },
      '新增标准项失败，已恢复原列表。',
      (body) => {
        els.manageStandardInput.value = '';
        if (tier === state.addScoreTier && body.standardItem) {
          state.addScoreStandardItemId = body.standardItem.id;
        }
      },
    );
  });

  els.btnManageStandards.addEventListener('click', openManageStandardsModal);
  els.btnManageStandardsClose.addEventListener('click', () => {
    if (!state.manageStandardsSubmitting) {
      closeManageStandardsModal();
    }
  });

  function handleEscape() {
    // Check topmost stacked modal first; never fall through while submitting.
    if (!els.modalManageStandards.hidden) {
      if (!state.manageStandardsSubmitting) closeManageStandardsModal();
      return true;
    }
    if (!els.modalAddScore.hidden) {
      if (!state.addScoreSubmitting) closeAddScoreModal();
      return true;
    }
    if (!els.modalDeductScore.hidden) {
      if (!state.deductScoreSubmitting) closeDeductScoreModal();
      return true;
    }
    return false;
  }

  return {
    openAddScoreModal,
    openDeductScoreModal,
    handleEscape,
  };
}
