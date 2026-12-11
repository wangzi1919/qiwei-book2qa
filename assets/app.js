(() => {
  "use strict";

  // 集中配置：后续只需在此修改 GitHub 用户名或链接
  const SITE_CONFIG = {
    githubRepoUrl: "https://github.com/wangzi1919/qiwei-book2qa",
    githubIssuesUrl: "https://github.com/wangzi1919/qiwei-book2qa/issues",
  };

  const state = {
    meta: null,
    indexItems: [],
    filtered: [],
    itemCache: new Map(), // id -> 完整单题详情 JSON（按需加载缓存）
    search: "",
    subjectFilter: "全部",
    formFilter: "全部",
    bookFilter: "全部",
    schoolFilter: "全部",
    currentId: null,
    currentDetail: null,
    readMode: "cited", // 'cited' | 'clean'
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    listView: $("listView"),
    detailView: $("detailView"),
    brandSub: $("brandSub"),
    heroDesc: $("heroDesc"),
    booksSectionTitle: $("booksSectionTitle"),
    pageIndexHeading: $("pageIndexHeading"),
    requestScopeDesc: $("requestScopeDesc"),
    statQuestions: $("statQuestions"),
    statCitations: $("statCitations"),
    statCrossBook: $("statCrossBook"),
    statUpdated: $("statUpdated"),
    searchInput: $("searchInput"),
    clearSearchBtn: $("clearSearchBtn"),
    subjectFilterGroup: $("subjectFilterGroup"),
    subjectFilters: $("subjectFilters"),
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
    detailSchoolsDrawer: $("detailSchoolsDrawer"),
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

  function getSiteTitle() {
    const brand = state.meta?.brand || "启微书证";
    const sub = state.meta?.subtitle || "跨教材考研页码库";
    return `${brand} · ${sub}`;
  }

  function applySiteCopy() {
    const m = state.meta || {};
    if (els.brandSub && m.subtitle) els.brandSub.textContent = m.subtitle;
    if (els.heroDesc && m.hero_desc) els.heroDesc.textContent = m.hero_desc;
    if (els.booksSectionTitle && m.books_section_title) els.booksSectionTitle.textContent = m.books_section_title;
    if (els.pageIndexHeading && m.detail_books_heading) els.pageIndexHeading.textContent = m.detail_books_heading;
    if (els.requestScopeDesc && m.request_scope_desc) els.requestScopeDesc.textContent = m.request_scope_desc;
    document.title = getSiteTitle();
  }

  async function loadData() {
    let meta = null;
    let indexItems = null;

    if (location.protocol !== "file:") {
      try {
        const [mRes, idxRes] = await Promise.all([
          fetch("./data/site_meta.json", { cache: "no-cache" }),
          fetch("./data/index.json", { cache: "no-cache" }),
        ]);
        if (mRes.ok && idxRes.ok) {
          meta = await mRes.json();
          indexItems = await idxRes.json();
        }
      } catch (_) {
        // 回退至旧 questions.json 或 bundle.js
      }
      if (!indexItems) {
        try {
          const qRes = await fetch("./data/questions.json", { cache: "no-cache" });
          if (qRes.ok) {
            const legacy = await qRes.json();
            indexItems = legacy;
            for (const item of legacy) {
              if (item && item.id) state.itemCache.set(item.id, item);
            }
          }
        } catch (_) {
          // 忽略，走 bundle.js 兜底
        }
      }
    }

    if (!meta) meta = window.__QIWEI_META__ || null;
    if (!indexItems) {
      indexItems = window.__QIWEI_INDEX__ || window.__QIWEI_QUESTIONS__ || [];
    }
    if (window.__QIWEI_ITEMS__ && typeof window.__QIWEI_ITEMS__ === "object") {
      for (const [id, item] of Object.entries(window.__QIWEI_ITEMS__)) {
        state.itemCache.set(id, item);
      }
    }
    if (Array.isArray(window.__QIWEI_QUESTIONS__)) {
      for (const item of window.__QIWEI_QUESTIONS__) {
        if (item && item.id && !state.itemCache.has(item.id)) {
          state.itemCache.set(item.id, item);
        }
      }
    }

    state.meta = meta;
    state.indexItems = Array.isArray(indexItems) ? indexItems : [];
  }

  async function loadItemDetail(id) {
    if (state.itemCache.has(id)) {
      return state.itemCache.get(id);
    }
    // 若索引条目本身已包含 answer_paragraphs（兼容旧版全量数据），直接使用
    const idxItem = state.indexItems.find((x) => x.id === id);
    if (idxItem && Array.isArray(idxItem.answer_paragraphs)) {
      state.itemCache.set(id, idxItem);
      return idxItem;
    }

    const base = (state.meta?.items_base_path || "./data/items").replace(/\/+$/, "");
    const url = `${base}/${encodeURIComponent(id)}.json`;
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const detail = await res.json();
    state.itemCache.set(id, detail);
    return detail;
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

  function getVisibleBooks() {
    const books = state.meta?.books || [];
    if (state.subjectFilter === "全部") return books;
    const scoped = books.filter((b) => !b.subject || b.subject === state.subjectFilter);
    return scoped.length ? scoped : books;
  }

  function renderBooksCatalog() {
    const books = getVisibleBooks();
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

  function formatYearSpan(years, fallbackYear) {
    const nums = (Array.isArray(years) ? years : [])
      .map((y) => Number(y))
      .filter((y) => Number.isInteger(y) && y > 1900)
      .sort((a, b) => a - b);
    if (!nums.length) return fallbackYear ? String(fallbackYear) : "-";
    if (nums[0] === nums[nums.length - 1]) return String(nums[0]);
    return `${nums[0]}–${nums[nums.length - 1]}`;
  }

  function renderFilters() {
    // 1. 学科切换栏（仅在站点收录 >= 2 个学科时展示，单学科保持清爽）
    const subjects = state.meta?.subjects || [];
    if (subjects.length >= 2 && els.subjectFilterGroup && els.subjectFilters) {
      els.subjectFilterGroup.classList.remove("hidden");
      const chips = [
        `<button type="button" class="chip ${state.subjectFilter === "全部" ? "active" : ""}" data-subject="全部">全部学科 <span>${state.indexItems.length}</span></button>`,
        ...subjects.map((s) => {
          const active = state.subjectFilter === s.code ? "active" : "";
          return `<button type="button" class="chip ${active}" data-subject="${escapeHtml(s.code)}">${escapeHtml(s.short_label || s.label)} <span>${s.question_count}</span></button>`;
        }),
      ];
      els.subjectFilters.innerHTML = chips.join("");
    } else if (els.subjectFilterGroup) {
      els.subjectFilterGroup.classList.add("hidden");
    }

    // 2. 题型与院校统计（基于当前学科范围）
    const scopedItems =
      state.subjectFilter === "全部"
        ? state.indexItems
        : state.indexItems.filter((q) => (q.subjects || []).includes(state.subjectFilter));

    const formCounts = {};
    const schoolCounts = {};
    for (const q of scopedItems) {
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
        const countLabel = f === "全部" ? scopedItems.length : formCounts[f];
        const active = state.formFilter === f ? "active" : "";
        return `<button type="button" class="chip ${active}" data-form="${escapeHtml(f)}">${escapeHtml(f)} <span>${countLabel}</span></button>`;
      })
      .join("");

    // 3. 教材筛选（随当前学科联动）
    const books = getVisibleBooks();
    if (state.bookFilter !== "全部" && !books.some((b) => b.book_id === state.bookFilter)) {
      state.bookFilter = "全部";
    }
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

    // 4. 院校下拉框
    const sortedSchools = Object.entries(schoolCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));
    if (sortedSchools.length >= 2 && els.schoolFilterGroup && els.schoolFilterSelect) {
      els.schoolFilterGroup.classList.remove("hidden");
      const opts = [
        `<option value="全部">全部院校（${sortedSchools.length} 所 · ${scopedItems.length} 题）</option>`,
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
    state.filtered = state.indexItems.filter((q) => {
      if (state.subjectFilter !== "全部" && !(q.subjects || []).includes(state.subjectFilter)) {
        return false;
      }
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
          q.subject_label || "",
          q.form,
          df,
          String(q.year || ""),
          ...(q.years || []).map(String),
          ...(q.schools || []),
          q.excerpt || stripCitations((q.answer_paragraphs || [])[0] || ""),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const isFiltered =
      Boolean(kw) ||
      state.subjectFilter !== "全部" ||
      state.formFilter !== "全部" ||
      state.bookFilter !== "全部" ||
      state.schoolFilter !== "全部";
    els.resetFiltersBtn.classList.toggle("hidden", !isFiltered);
    els.clearSearchBtn.classList.toggle("hidden", !kw);
    els.resultCountText.textContent = isFiltered
      ? `匹配到 ${state.filtered.length} / ${state.indexItems.length} 道真题`
      : `共收录 ${state.indexItems.length} 道高频真题（按年份与考频排序，持续日更）`;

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
        const excerpt = q.excerpt || stripCitations((q.answer_paragraphs || [])[0] || "");
        const schoolLabel = formatSchoolsCard(q.schools);
        const displayForm = getDisplayForm(q);
        const subjectLabel = q.subject_label || "中国现当代文学";
        const bookTags = (q.book_groups || [])
          .map(
            (bg) =>
              `<span class="mini-book-tag tag-${escapeHtml(bg.color)}">${escapeHtml(bg.book_abbr)} ${bg.ref_count}处</span>`
          )
          .join("");
        const exact = q.stats?.exact_citations ?? 0;
        const total = q.stats?.total_citations ?? 0;
        return `
        <article class="q-card" data-qid="${escapeHtml(q.id)}" tabindex="0" role="button" aria-label="查看真题：${escapeHtml(q.question)}">
          <div class="q-card-top">
            <div class="q-badges">
              <span class="badge badge-form">${escapeHtml(displayForm)}</span>
              <span class="badge badge-year">${escapeHtml(q.year || "-")} · ${escapeHtml(schoolLabel)}</span>
              <span class="badge badge-universal">${escapeHtml(subjectLabel)}</span>
            </div>
            <span class="q-chars">约 ${q.answer_chars} 字</span>
          </div>
          <h3 class="q-card-title">${escapeHtml(q.question)}</h3>
          <p class="q-card-excerpt">${escapeHtml(excerpt)}</p>
          <div class="q-card-foot">
            <div class="mini-book-tags">${bookTags}</div>
            <span class="verify-ok">${exact}/${total} 页码核验 ✓</span>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderParagraphWithPills(paragraph, citations) {
    if (state.readMode === "clean") {
      return escapeHtml(stripCitations(paragraph));
    }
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
      return "<p>本题综合多部核心教材论述整理。</p>";
    }
    const lines = notesText
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  }

  function renderDetailMeta(q) {
    const schools = Array.isArray(q.schools) ? q.schools.filter(Boolean) : [];
    const displayForm = getDisplayForm(q);
    const subjectLabel = q.subject_label || "中国现当代文学";
    const yearSpan = formatYearSpan(q.years, q.year);

    let schoolBadgeHtml = "";
    if (schools.length >= 3) {
      schoolBadgeHtml = `<button type="button" class="badge badge-year school-freq-btn" id="toggleSchoolsBtn" aria-expanded="false">${schools.length} 所高校考过 · ${escapeHtml(yearSpan)} <span class="caret" aria-hidden="true">▾</span></button>`;
    } else {
      const schoolLabel = schools.join(" / ") || "公开真题";
      schoolBadgeHtml = `<span class="badge badge-year">${escapeHtml(yearSpan)} · ${escapeHtml(schoolLabel)}</span>`;
    }

    els.detailMetaRow.innerHTML = `
      <span class="badge badge-form">${escapeHtml(displayForm)}</span>
      <span class="badge badge-universal">${escapeHtml(subjectLabel)}</span>
      ${schoolBadgeHtml}
    `;

    if (els.detailSchoolsDrawer) {
      els.detailSchoolsDrawer.classList.add("hidden");
      if (schools.length >= 3) {
        const syList =
          Array.isArray(q.school_years) && q.school_years.length
            ? q.school_years
            : schools.map((sc) => ({ school: sc, year: q.year }));
        els.detailSchoolsDrawer.innerHTML = `
          <div class="school-years-title">历年共考高校明细（共 ${schools.length} 所）：</div>
          <div class="school-years-list">
            ${syList
              .map(
                (item) =>
                  `<span class="school-year-pill">${escapeHtml(item.school)}${item.year ? ` <em>${escapeHtml(item.year)}</em>` : ""}</span>`
              )
              .join("")}
          </div>`;
        const btn = $("toggleSchoolsBtn");
        if (btn) {
          btn.addEventListener("click", () => {
            const willOpen = els.detailSchoolsDrawer.classList.contains("hidden");
            els.detailSchoolsDrawer.classList.toggle("hidden", !willOpen);
            btn.setAttribute("aria-expanded", String(willOpen));
            btn.classList.toggle("open", willOpen);
          });
        }
      } else {
        els.detailSchoolsDrawer.innerHTML = "";
      }
    }
  }

  function renderDetailPager(id) {
    const navList = state.filtered.some((x) => x.id === id) ? state.filtered : state.indexItems;
    const idx = navList.findIndex((x) => x.id === id);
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
  }

  function renderFullDetail(q) {
    state.currentDetail = q;
    renderDetailMeta(q);
    els.detailTitle.textContent = q.question;
    els.detailVerifyStrip.innerHTML = `
      <span>正文约 ${q.answer_chars} 字</span>
      <span>更新于 ${escapeHtml(q.updated_date || "")}</span>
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

    els.detailNotesBody.innerHTML = renderNotes(q.notes);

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
  }

  async function openQuestion(id, pushHash = true) {
    const idxEntry = state.indexItems.find((item) => item.id === id);
    if (!idxEntry) {
      showList(false);
      return;
    }
    state.currentId = id;
    state.currentDetail = null;
    closeCitePopover();

    if (pushHash && location.hash !== `#${id}`) {
      location.hash = `#${id}`;
    }

    // 先用轻量索引秒开页头与导航，再按需加载正文分片
    renderDetailMeta(idxEntry);
    els.detailTitle.textContent = idxEntry.question;
    els.detailVerifyStrip.innerHTML = `
      <span>正文约 ${idxEntry.answer_chars} 字</span>
      <span>更新于 ${escapeHtml(idxEntry.updated_date || "")}</span>
    `;
    renderDetailPager(id);

    els.listView.classList.add("hidden");
    els.detailView.classList.remove("hidden");
    document.title = `${idxEntry.short_topic || idxEntry.question} · ${state.meta?.brand || "启微书证"}`;
    window.scrollTo({ top: 0, behavior: "instant" });

    if (!state.itemCache.has(id)) {
      els.detailAnswerBody.innerHTML = `<p class="detail-loading">正在加载本题书证正文与教材页码指针…</p>`;
      els.detailBookGroups.innerHTML = "";
      els.detailNotesBody.innerHTML = "";
      els.detailAllCitations.innerHTML = "";
      els.detailCiteCount.textContent = "";
    }

    try {
      const detail = await loadItemDetail(id);
      if (state.currentId !== id) return; // 防止快速连续切换竞态
      renderFullDetail(detail);
    } catch (err) {
      if (state.currentId !== id) return;
      els.detailAnswerBody.innerHTML = `<p class="detail-loading">正文分片加载失败（${escapeHtml(err?.message || "网络异常")}）。若在本地直接打开 HTML，请使用轻量 HTTP 服务预览。</p>`;
    }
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
    state.currentDetail = null;
    closeCitePopover();
    els.detailView.classList.add("hidden");
    els.listView.classList.remove("hidden");
    document.title = getSiteTitle();
    if (updateHash && location.hash && location.hash !== "#/") {
      history.pushState(null, "", "#/");
    }
  }

  function openCitePopover(ref, pillEl) {
    const q = state.currentDetail;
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
    const q = state.currentDetail;
    if (!q) {
      showToast("正文仍在加载中，请稍候");
      return;
    }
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
    if (hash && state.indexItems.some((q) => q.id === hash)) {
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

    if (els.subjectFilters) {
      els.subjectFilters.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-subject]");
        if (!btn) return;
        state.subjectFilter = btn.dataset.subject;
        state.bookFilter = "全部";
        renderBooksCatalog();
        renderFilters();
        applyFilters();
      });
    }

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
      state.subjectFilter = "全部";
      state.formFilter = "全部";
      state.bookFilter = "全部";
      state.schoolFilter = "全部";
      els.searchInput.value = "";
      if (els.schoolFilterSelect) els.schoolFilterSelect.value = "全部";
      renderBooksCatalog();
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
        if (state.currentDetail) renderDetailAnswer(state.currentDetail);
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
    applySiteCopy();
    renderStats();
    renderBooksCatalog();
    renderFilters();
    applyFilters();
    bindEvents();
    handleRoute();
  }

  bootstrap();
})();
