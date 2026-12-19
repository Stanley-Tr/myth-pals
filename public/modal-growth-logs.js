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

export function createGrowthLogsController({ state, els }) {
  let requestToken = 0;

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
        const reachedMax = log.leveledUpSteps.includes(state.maxLevel);
        lvlBadge.textContent = reachedMax
          ? `升至 ${state.maxLevel} 级 · 已满级`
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
    requestToken += 1;
    const currentToken = requestToken;

    els.modalGrowthLogsTitle.textContent = `「${pet.studentName}」的「${pet.petName}」· 成长记录`;
    els.growthLogsError.hidden = true;
    els.growthLogsError.textContent = '';
    els.growthLogsSummary.innerHTML = '';
    els.growthLogsList.innerHTML = '<li class="growth-logs-empty">正在读取成长记录...</li>';
    els.modalGrowthLogs.hidden = false;

    try {
      const res = await fetch(`/api/pets/${encodeURIComponent(pet.id)}/logs`);
      const body = await res.json();
      if (currentToken !== requestToken || els.modalGrowthLogs.hidden) return;
      if (!res.ok) {
        els.growthLogsList.innerHTML = '';
        els.growthLogsError.textContent = body.error || '读取成长记录失败，请稍后重试。';
        els.growthLogsError.hidden = false;
        return;
      }
      renderGrowthLogsSummary(body.summary);
      renderGrowthLogsList(body.logs || []);
    } catch {
      if (currentToken !== requestToken || els.modalGrowthLogs.hidden) return;
      els.growthLogsList.innerHTML = '';
      els.growthLogsError.textContent = '无法连接本地神兽服务，读取成长记录失败。';
      els.growthLogsError.hidden = false;
    }
  }

  function closeGrowthLogsModal() {
    requestToken += 1;
    els.modalGrowthLogs.hidden = true;
  }

  els.btnGrowthLogsClose.addEventListener('click', closeGrowthLogsModal);

  function handleEscape() {
    if (!els.modalGrowthLogs.hidden) {
      closeGrowthLogsModal();
      return true;
    }
    return false;
  }

  return {
    openGrowthLogsModal,
    handleEscape,
  };
}
