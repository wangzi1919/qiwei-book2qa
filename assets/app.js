(() => {
  "use strict";

  // 集中配置：后续只需在此修改 GitHub 用户名或链接
  const SITE_CONFIG = {
    githubRepoUrl: "https://github.com/wangzi1919/qiwei-book2qa",
    githubIssuesUrl: "https://github.com/wangzi1919/qiwei-book2qa/issues",
  };

  const state = {
    meta: null,
    questions: [],
    filtered: [],
    search: "",
    formFilter: "全部",
    bookFilter: "全部",
    schoolFilter: "全部",
    currentId: null,
    readMode: "cited", // 'cited' | 'clean'
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    listView: $("listView"),
    detailView: $("detailView"),
    statQuestions: $("statQuestions"),
    statCitations: $("statCitations"),
    statCrossBook: $("statCrossBook"),
    statUpdated: $("statUpdated"),
    searchInput: $("searchInput"),
    clearSearchBtn: $("clearSearchBtn"),
    formFilters: $("formFilters"),
    bookFilters: $("bookFilters"),
    schoolFilterGroup: $("schoolFilterGroup"),
    schoolFilterSelect: $("schoolFilterSelect"),
    resultCountText: $("resultCountText"),
    resetFiltersBtn: $("resetFiltersBtn"),
    questionGrid: $("questionGrid"),
    emptyState: $("emptyState"),
    booksCatalogGrid: $("booksCatalogGrid"),
    backToListBtn: $("backToListBtn"),
    copyCleanBtn: $("copyCleanBtn"),
    detailMetaRow: $("detailMetaRow"),
    detailTitle: $("detailTitle"),
    detailVerifyStrip: $("detailVerifyStrip"),
    modeTip: $("modeTip"),
    detailAnswerBody: $("detailAnswerBody"),
    detailBookGroups: $("detailBookGroups"),
    detailNotesBody: $("detailNotesBody"),
    detailCiteCount: $("detailCiteCount"),
    detailAllCitations: $("detailAllCitations"),
    citeDetailsEl: $("citeDetailsEl"),
    prevQuestionBtn: $("prevQuestionBtn"),
    nextQuestionBtn: $("nextQuestionBtn"),
    citePopover: $("citePopover"),
    citePopoverBackdrop: $("citePopoverBackdrop"),
    popoverBadge: $("popoverBadge"),
    popoverTitle: $("popoverTitle"),
    popoverMeta: $("popoverMeta"),
    popoverPage: $("popoverPage"),
    popoverChapter: $("popoverChapter"),
    closePopoverBtn: $("closePopoverBtn"),
    toast: $("toast"),
    githubHeaderLink: $("githubHeaderLink"),
    modalGithubIssueLink: $("modalGithubIssueLink"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function stripCitations(text) {
    return String(text ?? "")
      .replace(/\s*\[S\d+\]/g, "")
      .replace(/\s+([，。；：、！？》」』）])/g, "$1")
      .trim();
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add("hidden");
    }, 2200);
  }

  async function loadData() {
    let meta = null;
    let questions = null;

    if (location.protocol !== "file:") {
      try {
        const [mRes, qRes] = await Promise.all([
          fetch("./data/site_meta.json", { cache: "no-cache" }),
          fetch("./data/questions.json", { cache: "no-cache" }),
        ]);
        if (mRes.ok && qRes.ok) {
          meta = await mRes.json();
          questions = await qRes.json();
        }
      } catch (_) {
        // 回退至 bundle.js
      }
    }

    if (!meta || !questions) {
      meta = window.__QIWEI_META__ || null;
      questions = window.__QIWEI_QUESTIONS__ || [];
    }

    state.meta = meta;
    state.questions = Array.isArray(questions) ? questions : [];
  }

  function initHeaderLinks() {
    els.githubHeaderLink.href = SITE_CONFIG.githubRepoUrl;
    els.modalGithubIssueLink.href = SITE_CONFIG.githubIssuesUrl;
  }

  function renderStats() {
    const st = state.meta?.stats;
    if (!st) return;
    els.statQuestions.textContent = `${st.total_questions} 题`;
    els.statCitations.textContent = `${st.total_exact_citations} 处`;
    els.statCrossBook.textContent = `${Math.round((st.cross_book_ratio || 0) * 100)}%`;
    els.statUpdated.textContent = (state.meta.updated_at || "").slice(5, 10) || "今日";
  }

  function renderBooksCatalog() {
    const books = state.meta?.books || [];
    els.booksCatalogGrid.innerHTML = books
      .map(
        (b) => `
      <div class="catalog-card">
        <span class="catalog-abbr tag-${escapeHtml(b.color)}">${escapeHtml(b.abbr)}</span>
        <div class="catalog-info">
          <h3>《${escapeHtml(b.title)}》</h3>
          <p>${escapeHtml(b.authors)} · ${escapeHtml(b.edition)}</p>
        </div>
      </div>`
      )
      .join("");
  }

  function getDisplayForm(q) {
    return q.display_form || q.effective_form || q.form || "论述";
  }

  function formatSchoolsCard(schools) {
    const arr = Array.isArray(schools) ? schools.filter(Boolean) : [];
    if (!arr.length) return "公开真题";
    if (arr.length <= 2) return arr.join(" / ");
    return `${arr.slice(0, 2).join(" / ")} 等${arr.length}校`;
  }

  function renderFilters() {
    const formCounts = {};
    const schoolCounts = {};
    for (const q of state.questions) {
      const df = getDisplayForm(q);
      formCounts[df] = (formCounts[df] || 0) + 1;
      for (const sc of q.schools || []) {
        if (sc) schoolCounts[sc] = (schoolCounts[sc] || 0) + 1;
      }
    }

    const preferredOrder = ["论述", "比较", "简答", "名词解释", "主观题"];
    const extraForms = Object.keys(formCounts).filter((f) => !preferredOrder.includes(f));
    const availableForms = [
      "全部",
      ...preferredOrder.filter((f) => formCounts[f] > 0),
      ...extraForms,
    ];

    els.formFilters.innerHTML = availableForms
      .map((f) => {
        const countLabel = f === "全部" ? state.questions.length : formCounts[f];
        const active = state.formFilter === f ? "active" : "";
        return `<button type="button" class="chip ${active}" data-form="${escapeHtml(f)}">${escapeHtml(f)} <span>${countLabel}</span></button>`;
      })
      .join("");

    const books = state.meta?.books || [];
    const bookChips = [
      `<button type="button" class="chip ${state.bookFilter === "全部" ? "active" : ""}" data-book="全部">全部教材</button>`,
      ...books.map((b) => {
        const active = state.bookFilter === b.book_id ? "active" : "";
        return `<button type="button" class="chip ${active}" data-book="${escapeHtml(b.book_id)}">
          <span class="book-dot dot-${escapeHtml(b.color)}"></span>
          ${escapeHtml(b.short.replace(/《.*》/, ""))} · ${escapeHtml(b.title.slice(0, 6))}
        </button>`;
      }),
    ];
    els.bookFilters.innerHTML = bookChips.join("");

    const sortedSchools = Object.entries(schoolCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));
    if (sortedSchools.length >= 2 && els.schoolFilterGroup && els.schoolFilterSelect) {
      els.schoolFilterGroup.classList.remove("hidden");
      const opts = [
        `<option value="全部">全部院校（${sortedSchools.length} 所 · ${state.questions.length} 题）</option>`,
        ...sortedSchools.map(
          ([sc, cnt]) => `<option value="${escapeHtml(sc)}">${escapeHtml(sc)}（${cnt} 题）</option>`
        ),
      ];
      els.schoolFilterSelect.innerHTML = opts.join("");
      els.schoolFilterSelect.value = schoolCounts[state.schoolFilter] ? state.schoolFilter : "全部";
    } else if (els.schoolFilterGroup) {
      els.schoolFilterGroup.classList.add("hidden");
    }
  }

  function applyFilters() {
    const kw = state.search.trim().toLowerCase();
    state.filtered = state.questions.filter((q) => {
      const df = getDisplayForm(q);
      if (state.formFilter !== "全部" && df !== state.formFilter) return false;
      if (state.bookFilter !== "全部") {
        const hasBook = (q.book_groups || []).some((bg) => bg.book_id === state.bookFilter);
        if (!hasBook) return false;
      }
      if (state.schoolFilter !== "全部") {
        const hasSchool = (q.schools || []).includes(state.schoolFilter);
        if (!hasSchool) return false;
      }
      if (kw) {
        const hay = [
          q.question,
          q.short_topic,
          q.form,
          df,
          String(q.year || ""),
          ...(q.schools || []),
          stripCitations((q.answer_paragraphs || []).join(" ")),
          q.notes || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const isFiltered =
      Boolean(kw) ||
      state.formFilter !== "全部" ||
      state.bookFilter !== "全部" ||
      state.schoolFilter !== "全部";
    els.resetFiltersBtn.classList.toggle("hidden", !isFiltered);
    els.clearSearchBtn.classList.toggle("hidden", !kw);
    els.resultCountText.textContent = isFiltered
      ? `匹配到 ${state.filtered.length} / ${state.questions.length} 道真题`
      : `共收录 ${state.questions.length} 道高频真题（按年份倒序，持续日更）`;

    renderQuestionGrid();
  }

  function renderQuestionGrid() {
    if (!state.filtered.length) {
      els.questionGrid.innerHTML = "";
      els.emptyState.classList.remove("hidden");
      return;
    }
    els.emptyState.classList.add("hidden");

    els.questionGrid.innerHTML = state.filtered
      .map((q) => {
        const excerpt = stripCitations((q.answer_paragraphs || [])[0] || "");
        const schoolLabel = formatSchoolsCard(q.schools);
        const displayForm = getDisplayForm(q);
        const bookTags = (q.book_groups || [])
          .map(
            (bg) =>
              `<span class="mini-book-tag tag-${escapeHtml(bg.color)}">${escapeHtml(bg.book_abbr)} ${bg.ref_count}处</span>`
          )
          .join("");
        return `
        <article class="q-card" data-qid="${escapeHtml(q.id)}" tabindex="0" role="button" aria-label="查看真题：${escapeHtml(q.question)}">
          <div class="q-card-top">
            <div class="q-badges">
              <span class="badge badge-form">${escapeHtml(displayForm)}</span>
              <span class="badge badge-year">${escapeHtml(q.year || "-")} · ${escapeHtml(schoolLabel)}</span>
              <span class="badge badge-universal">全国现当代通用</span>
            </div>
            <span class="q-chars">约 ${q.answer_chars} 字</span>
          </div>
          <h3 class="q-card-title">${escapeHtml(q.question)}</h3>
          <p class="q-card-excerpt">${escapeHtml(excerpt)}</p>
          <div class="q-card-foot">
            <div class="mini-book-tags">${bookTags}</div>
            <span class="verify-ok">${q.stats.exact_citations}/${q.stats.total_citations} 页码核验 ✓</span>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderParagraphWithPills(paragraph, citations) {
    if (state.readMode === "clean") {
      return escapeHtml(stripCitations(paragraph));
    }
    // 将 [Sxx] 替换为直白可读的教材页码胶囊，如 钱 P511
    const parts = paragraph.split(/(\[S\d+\])/g);
    return parts
      .map((part) => {
        const m = part.match(/^\[(S\d+)\]$/);
        if (!m) return escapeHtml(part);
        const ref = m[1];
        const info = citations[ref];
        if (!info) return "";
        const pageStr = info.page != null ? `P${info.page}` : "序/附";
        const pageTitle = info.page != null ? `第${info.page}页` : "前言/附录";
        return `<button type="button" class="cite-pill tag-${escapeHtml(info.color)}" data-ref="${escapeHtml(ref)}" title="《${escapeHtml(info.title)}》${escapeHtml(pageTitle)} · 点击查看详情">${escapeHtml(info.book_abbr)} ${escapeHtml(pageStr)}</button>`;
      })
      .join("");
  }

  function renderNotes(notesText) {
    if (!notesText) {
      return "<p>本题综合多部核心文学史教材论述整理。</p>";
    }
    const lines = notesText
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  }

  function openQuestion(id, pushHash = true) {
    const q = state.questions.find((item) => item.id === id);
    if (!q) {
      showList(false);
      return;
    }
    state.currentId = q.id;
    closeCitePopover();

    if (pushHash && location.hash !== `#${q.id}`) {
      location.hash = `#${q.id}`;
    }

    const schoolLabel = (q.schools || []).join(" / ") || "公开真题";
    const displayForm = getDisplayForm(q);
    els.detailMetaRow.innerHTML = `
      <span class="badge badge-form">${escapeHtml(displayForm)}</span>
      <span class="badge badge-year">${escapeHtml(q.year || "-")} · ${escapeHtml(schoolLabel)}</span>
      <span class="badge badge-universal">钱 / 程 / 洪 / 陈 教材体系全通用</span>
      <span class="badge badge-year">编号 ${escapeHtml(q.id)}</span>
    `;
    els.detailTitle.textContent = q.question;
    els.detailVerifyStrip.innerHTML = `
      <span class="verify-ok">✓ 页码核验 ${q.stats.exact_citations}/${q.stats.total_citations} 精确匹配</span>
      <span>跨 ${q.stats.books_count} 部核心教材</span>
      <span>正文约 ${q.answer_chars} 字</span>
      <span>更新于 ${escapeHtml(q.updated_date)}</span>
    `;

    renderDetailAnswer(q);

    // 渲染按教材聚合的页码速查表
    els.detailBookGroups.innerHTML = (q.book_groups || [])
      .map((bg) => {
        const pageChips = (bg.page_ranges || []).length
          ? bg.page_ranges
              .map((pr) => `<span class="page-chip tag-${escapeHtml(bg.color)}">P${escapeHtml(pr)}</span>`)
              .join("")
          : `<span class="page-chip tag-${escapeHtml(bg.color)}">前言 / 绪论</span>`;
        const chapters = (bg.chapters || []).join("；") || "见教材对应章节";
        return `
        <div class="bg-card">
          <div class="bg-head">
            <span class="bg-title">
              <span class="book-dot dot-${escapeHtml(bg.color)}"></span>
              《${escapeHtml(bg.title)}》
            </span>
            <span class="bg-count">引用 ${bg.ref_count} 处</span>
          </div>
          <div class="bg-pages">${pageChips}</div>
          <p class="bg-chapters">涉及章节：${escapeHtml(chapters)}</p>
          <p class="bg-edition">${escapeHtml(bg.authors)} · ${escapeHtml(bg.edition)}</p>
        </div>`;
      })
      .join("");

    // 取舍说明
    els.detailNotesBody.innerHTML = renderNotes(q.notes);

    // 逐条核验清单
    const order = q.citation_order || Object.keys(q.citations || {});
    els.detailCiteCount.textContent = `共 ${order.length} 条独立书证指针`;
    els.detailAllCitations.innerHTML = order
      .map((ref) => {
        const c = q.citations[ref];
        if (!c) return "";
        const pageLabel = c.page != null ? `第 ${c.page} 页` : "前言 / 附录";
        return `<li><code>${escapeHtml(ref)}</code> 《${escapeHtml(c.title)}》（${escapeHtml(c.edition)}）<strong>${escapeHtml(pageLabel)}</strong> · ${escapeHtml(c.chapter || "卷首/正文")}</li>`;
      })
      .join("");
    els.citeDetailsEl.open = false;

    // 上一题 / 下一题（按当前筛选队列优先，否则全量）
    const navList = state.filtered.some((x) => x.id === q.id) ? state.filtered : state.questions;
    const idx = navList.findIndex((x) => x.id === q.id);
    const prev = idx > 0 ? navList[idx - 1] : null;
    const next = idx >= 0 && idx < navList.length - 1 ? navList[idx + 1] : null;

    if (prev) {
      els.prevQuestionBtn.disabled = false;
      els.prevQuestionBtn.dataset.targetId = prev.id;
      els.prevQuestionBtn.innerHTML = `<span class="pager-dir">← 上一题</span><span class="pager-title">${escapeHtml(prev.question)}</span>`;
    } else {
      els.prevQuestionBtn.disabled = true;
      els.prevQuestionBtn.dataset.targetId = "";
      els.prevQuestionBtn.innerHTML = `<span class="pager-dir">← 上一题</span><span class="pager-title">已是第一题</span>`;
    }

    if (next) {
      els.nextQuestionBtn.disabled = false;
      els.nextQuestionBtn.dataset.targetId = next.id;
      els.nextQuestionBtn.innerHTML = `<span class="pager-dir">下一题 →</span><span class="pager-title">${escapeHtml(next.question)}</span>`;
    } else {
      els.nextQuestionBtn.disabled = true;
      els.nextQuestionBtn.dataset.targetId = "";
      els.nextQuestionBtn.innerHTML = `<span class="pager-dir">下一题 →</span><span class="pager-title">已是最后一题</span>`;
    }

    els.listView.classList.add("hidden");
    els.detailView.classList.remove("hidden");
    document.title = `${q.short_topic} · 启微书证`;
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderDetailAnswer(q) {
    const isClean = state.readMode === "clean";
    els.modeTip.classList.toggle("hidden", isClean);
    els.detailAnswerBody.innerHTML = (q.answer_paragraphs || [])
      .map((p) => `<p>${renderParagraphWithPills(p, q.citations || {})}</p>`)
      .join("");
  }

  function showList(updateHash = true) {
    state.currentId = null;
    closeCitePopover();
    els.detailView.classList.add("hidden");
    els.listView.classList.remove("hidden");
    document.title = "启微书证 · 现当代文学跨教材页码库";
    if (updateHash && location.hash && location.hash !== "#/") {
      history.pushState(null, "", "#/");
    }
  }

  function openCitePopover(ref, pillEl) {
    const q = state.questions.find((x) => x.id === state.currentId);
    if (!q || !q.citations || !q.citations[ref]) return;
    const c = q.citations[ref];

    document.querySelectorAll(".cite-pill.active-pill").forEach((el) => el.classList.remove("active-pill"));
    if (pillEl) pillEl.classList.add("active-pill");

    els.popoverBadge.className = `popover-badge tag-${c.color}`;
    els.popoverBadge.textContent = `${c.book_short} · 编号 ${c.ref}`;
    els.popoverTitle.textContent = `《${c.title}》`;
    els.popoverMeta.textContent = `${c.authors} · ${c.edition}`;
    els.popoverPage.textContent = c.page != null ? `第 ${c.page} 页` : "前言 / 附录";
    els.popoverChapter.textContent = c.chapter || "卷首前言或对应正文";

    els.citePopoverBackdrop.classList.remove("hidden");
    els.citePopover.classList.remove("hidden");
  }

  function closeCitePopover() {
    document.querySelectorAll(".cite-pill.active-pill").forEach((el) => el.classList.remove("active-pill"));
    els.citePopoverBackdrop.classList.add("hidden");
    els.citePopover.classList.add("hidden");
  }

  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove("hidden");
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add("hidden");
  }

  async function copyCleanAnswer() {
    const q = state.questions.find((x) => x.id === state.currentId);
    if (!q) return;
    const cleanBody = (q.answer_paragraphs || []).map(stripCitations).join("\n\n");
    const bookSummary = (q.book_groups || [])
      .map((bg) => `· 《${bg.title}》P${(bg.page_ranges || []).join("、")}`)
      .join("\n");
    const fullText = `${q.question}\n\n${cleanBody}\n\n【教材页码速查（来源：启微书证 qiweibook.cn）】\n${bookSummary}`;

    try {
      await navigator.clipboard.writeText(fullText);
      showToast("已复制纯背诵稿（附教材页码速查）");
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = fullText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast("已复制纯背诵稿");
    }
  }

  function handleRoute() {
    const hash = decodeURIComponent(location.hash || "").replace(/^#\/?/, "").trim();
    if (hash && state.questions.some((q) => q.id === hash)) {
      openQuestion(hash, false);
    } else {
      showList(false);
    }
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      applyFilters();
    });

    els.clearSearchBtn.addEventListener("click", () => {
      state.search = "";
      els.searchInput.value = "";
      applyFilters();
      els.searchInput.focus();
    });

    els.formFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-form]");
      if (!btn) return;
      state.formFilter = btn.dataset.form;
      renderFilters();
      applyFilters();
    });

    els.bookFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-book]");
      if (!btn) return;
      state.bookFilter = btn.dataset.book;
      renderFilters();
      applyFilters();
    });

    if (els.schoolFilterSelect) {
      els.schoolFilterSelect.addEventListener("change", (e) => {
        state.schoolFilter = e.target.value || "全部";
        applyFilters();
      });
    }

    els.resetFiltersBtn.addEventListener("click", () => {
      state.search = "";
      state.formFilter = "全部";
      state.bookFilter = "全部";
      state.schoolFilter = "全部";
      els.searchInput.value = "";
      if (els.schoolFilterSelect) els.schoolFilterSelect.value = "全部";
      renderFilters();
      applyFilters();
    });

    els.questionGrid.addEventListener("click", (e) => {
      const card = e.target.closest(".q-card");
      if (!card) return;
      openQuestion(card.dataset.qid, true);
    });

    els.questionGrid.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const card = e.target.closest(".q-card");
        if (card) {
          e.preventDefault();
          openQuestion(card.dataset.qid, true);
        }
      }
    });

    els.backToListBtn.addEventListener("click", () => showList(true));
    $("brandHomeLink").addEventListener("click", (e) => {
      e.preventDefault();
      showList(true);
    });

    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.mode;
        if (mode === state.readMode) return;
        state.readMode = mode;
        document.querySelectorAll(".mode-btn").forEach((b) => {
          const isAct = b.dataset.mode === mode;
          b.classList.toggle("active", isAct);
          b.setAttribute("aria-selected", String(isAct));
        });
        closeCitePopover();
        const q = state.questions.find((x) => x.id === state.currentId);
        if (q) renderDetailAnswer(q);
      });
    });

    els.detailAnswerBody.addEventListener("click", (e) => {
      const pill = e.target.closest(".cite-pill");
      if (!pill) return;
      openCitePopover(pill.dataset.ref, pill);
    });

    els.closePopoverBtn.addEventListener("click", closeCitePopover);
    els.citePopoverBackdrop.addEventListener("click", closeCitePopover);

    els.copyCleanBtn.addEventListener("click", copyCleanAnswer);

    els.prevQuestionBtn.addEventListener("click", () => {
      const id = els.prevQuestionBtn.dataset.targetId;
      if (id) openQuestion(id, true);
    });

    els.nextQuestionBtn.addEventListener("click", () => {
      const id = els.nextQuestionBtn.dataset.targetId;
      if (id) openQuestion(id, true);
    });

    $("openRequestBtn").addEventListener("click", () => openModal("requestModal"));
    $("emptyRequestBtn").addEventListener("click", () => openModal("requestModal"));
    $("detailRequestBtn").addEventListener("click", () => openModal("requestModal"));
    $("openAboutBtn").addEventListener("click", () => openModal("aboutModal"));

    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => closeModal(el.dataset.closeModal));
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCitePopover();
        closeModal("requestModal");
        closeModal("aboutModal");
      }
    });

    window.addEventListener("hashchange", handleRoute);
  }

  async function bootstrap() {
    initHeaderLinks();
    await loadData();
    renderStats();
    renderBooksCatalog();
    renderFilters();
    applyFilters();
    bindEvents();
    handleRoute();
  }

  bootstrap();
})();
