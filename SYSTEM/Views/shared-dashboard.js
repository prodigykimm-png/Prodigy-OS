window.ensureProdigyModalForeground = function(containerEl) {
  if (!containerEl) return 0;
  const ownerDocument = containerEl.ownerDocument || window.document;
  const view = ownerDocument?.defaultView || window;
  const computedStyle = typeof view.getComputedStyle === "function"
    ? (element) => view.getComputedStyle(element)
    : () => ({ zIndex: "0" });
  const targetZ = Number.parseInt(computedStyle(containerEl).zIndex, 10) || 0;
  containerEl.classList?.add("prodigy-modal-foreground");
  containerEl.style?.setProperty("z-index", String(targetZ), "important");
  return targetZ;
};

window.obsidianPrompt = function(title, placeholder, value = "") {
  return new Promise((resolve) => {
    try {
      const obsidianModule = window.obsidian;
      const appInstance = window.app;
      
      if (!obsidianModule || !appInstance) {
        throw new Error("Obsidian global variables (window.obsidian / window.app) not initialized.");
      }
      
      const { Modal, Setting } = obsidianModule;
      
      class PromptModal extends Modal {
        constructor(app) {
          super(app);
        }
        onOpen() {
          window.ensureProdigyModalForeground(this.containerEl);
          const { contentEl } = this;
          contentEl.createEl("h3", { text: title, attr: { style: "margin-block-end:var(--ke-space-3);font-size:var(--ke-type-title);line-height:var(--ke-leading-body);" } });
          
         let inputVal = value;
         new Setting(contentEl)
           .setName(placeholder)
           .addText((text) => {
             text.setValue(value);
             text.onChange((val) => {
               inputVal = val;
             });
             // Auto-format numbers with commas (천 단위 콤마)
             text.inputEl.addEventListener('input', () => {
               const raw = text.inputEl.value.replace(/,/g, '');
               if (/^\d+$/.test(raw) && raw.length > 3) {
                 const formatted = Number(raw).toLocaleString('ko-KR');
                 const cursor = text.inputEl.selectionStart || 0;
                 const beforeCommas = text.inputEl.value.slice(0, cursor).replace(/,/g, '').length;
                 text.inputEl.value = formatted;
                 inputVal = formatted;
                 // Restore cursor position accounting for new commas
                 let newPos = 0;
                 let digitCount = 0;
                 for (let i = 0; i < formatted.length && digitCount < beforeCommas; i++) {
                   newPos = i + 1;
                   if (formatted[i] !== ',') digitCount++;
                 }
                 text.inputEl.setSelectionRange(newPos, newPos);
               }
             });
             setTimeout(() => {
               text.inputEl.focus();
               text.inputEl.select();
             }, 50);
           });
            
          new Setting(contentEl)
            .addButton((btn) => {
              btn.setButtonText("확인")
                 .setCta()
                 .onClick(() => {
                   this.close();
                   resolve(inputVal);
                 });
            })
            .addButton((btn) => {
              btn.setButtonText("취소")
                 .onClick(() => {
                   this.close();
                   resolve(null);
                 });
            });
        }
        onClose() {
          this.contentEl.empty();
        }
      }
      
      new PromptModal(appInstance).open();
    } catch (e) {
      console.error("obsidianPrompt error:", e);
      new Notice("obsidianPrompt 에러 발생: " + e.message + "\n" + e.stack, 10000);
      resolve(null);
    }
  });
};

window.renderDashboardSection = function(options) {
  const {
    status,
    type,
    container,
    renderer,
    emptyMessage,
    isCollapsed = false,
    summaryText = "",
    summaryColor = "",
    sortField = "due_date",
    sortOrder = "asc"
  } = options;

  if (!renderer) {
    container.empty();
    container.createEl("span", {
      text: "⌛ 대시보드 리소스를 불러오는 중...",
      attr: { class: "prodigy-status-line", style: "color:var(--ke-color-muted,var(--text-muted));font-size:var(--ke-type-label);font-style:italic;margin:var(--ke-space-2) 0;display:block;" }
    });
    return false;
  }
  // Dataview API is passed from the DataviewJS block or retrieved globally
  const dataviewInstance = options.dv || (typeof window !== "undefined" && window.dv) || (typeof dv !== 'undefined' ? dv : null);
  if (!dataviewInstance) {
    container.createEl("span", { text: "Error: Dataview API not found." });
    return false;
  }

  const getCurrentPage = () => {
    if (dataviewInstance && typeof dataviewInstance.current === "function") {
      return dataviewInstance.current() || {};
    }
    const appInst = typeof app !== "undefined" ? app : (typeof window !== "undefined" ? window.app : null);
    const activePath = appInst?.workspace?.getActiveFile?.()?.path || "";
    if (dataviewInstance && typeof dataviewInstance.page === "function") {
      return dataviewInstance.page(activePath) || {};
    }
    return {};
  };

  // Setup cards container
  let targetContainer = container;
  let collapsedDetails = null;
  if (isCollapsed) {
    const details = container.createEl("details", {
      attr: { class: "prodigy-utility-card", style: "margin-block-end:var(--ke-space-3);background:var(--ke-color-surface-secondary,var(--background-secondary));border:1px solid var(--ke-color-border,var(--background-modifier-border));border-radius:var(--ke-radius-configurator);padding:var(--ke-space-3);inline-size:100%;" }
    });
    collapsedDetails = details;
    details.createEl("summary", {
      text: summaryText,
      attr: { style: `font-weight:700;cursor:pointer;color:${summaryColor};font-size:var(--ke-type-heading);line-height:var(--ke-leading-control);min-block-size:var(--ke-touch-target);` }
    });
    targetContainer = details.createEl("div", {
      attr: { style: "margin-block-start:var(--ke-space-3);" }
    });
  }

  let reconnectObserver = null;
  const containerConnected = () => {
    if (typeof container.isConnected !== "boolean") return true;
    if (container.isConnected) return true;
    return typeof document !== "undefined"
      && typeof document.contains === "function"
      && document.contains(container);
  };
  const renderWhenConnected = () => {
    if (reconnectObserver) return;
    const documentRef = container.ownerDocument || (typeof document !== "undefined" ? document : null);
    const observationRoot = documentRef && (documentRef.documentElement || documentRef.body);
    if (!observationRoot) return;
    const clearReconnectWatchers = () => {
      if (reconnectObserver && typeof reconnectObserver.disconnect === "function") reconnectObserver.disconnect();
      reconnectObserver = null;
    };
    const onConnected = () => {
      if (!containerConnected()) return;
      clearReconnectWatchers();
      renderCards();
    };
    const Observer = documentRef.defaultView?.MutationObserver
      || (typeof MutationObserver === "function" ? MutationObserver : null);
    if (typeof Observer !== "function") return;
    reconnectObserver = new Observer(onConnected);
    reconnectObserver.observe(observationRoot, { childList: true, subtree: true });
  };

  const renderCards = (renderOptions) => {
    const initialRender = renderOptions && renderOptions.initial === true;
    if (!initialRender && !containerConnected()) {
      renderWhenConnected();
      return false;
    }
    if (reconnectObserver) {
      reconnectObserver.disconnect();
      reconnectObserver = null;
    }
    if (collapsedDetails && !collapsedDetails.open) {
      targetContainer.empty();
      return true;
    }

    const fm = getCurrentPage();
    const filterCategory = fm.card_category || "전체";
    const filterStatus = fm.card_status || "전체";

    // Status filtering check
    if (filterStatus !== "전체" && filterStatus !== status) {
      targetContainer.empty();
      return true;
    }

    // Query pages based on type
    let folderPath = "";
    if (type === "reading") {
      folderPath = "PARA/PROJECTS/Reading";
    } else {
      folderPath = "PARA/PROJECTS";
    }

    let pages = dataviewInstance.pages(`"${folderPath}"`).where(p => p.type === type && p.status === status);

    // Project type filter: all | business | work | personal | uncategorized
    if (type === "project") {
      const projectTypeFilter = options.projectTypeFilter
        || (typeof window !== "undefined" && window.prodigyProjectTypeFilter)
        || fm.card_project_type
        || "all";
      if (projectTypeFilter && projectTypeFilter !== "all" && projectTypeFilter !== "전체") {
        pages = pages.where((p) => {
          const raw = String(p.project_type || "").trim().toLowerCase();
          const normalized = (raw === "business" || raw === "work" || raw === "personal") ? raw : "uncategorized";
          return normalized === projectTypeFilter;
        });
      }
    }

    // Filters
    if (type === "project" && filterCategory !== "전체") {
      pages = pages.where(p => p.category === filterCategory);
    }

    // Sort
    const activeSortField = sortField;
    const activeSortOrder = sortOrder;

    const getSortKey = (p, field) => {
      if (field === "file.ctime") return p.file.ctime;
      if (field === "file.mtime") return p.file.mtime;
      return p[field] || "";
    };

    pages = pages.sort(p => getSortKey(p, activeSortField), activeSortOrder);
    const pageList = typeof pages.array === "function" ? pages.array() : Array.from(pages || []);

    targetContainer.empty();

    // Render
    if (pageList.length === 0) {
      if (isCollapsed) {
        targetContainer.createEl("span", {
          text: emptyMessage,
          attr: { class: "prodigy-status-line", style: "color:var(--ke-color-muted,var(--text-muted));font-style:italic;font-size:var(--ke-type-label);display:block;margin:var(--ke-space-2) 0;" }
        });
      } else {
        const emptyDiv = targetContainer.createEl("div", {
          attr: { style: "margin:var(--ke-space-2) 0;" }
        });
        emptyDiv.createEl("span", {
          text: emptyMessage,
          attr: { style: "color:var(--ke-color-muted,var(--text-muted));font-style:italic;font-size:var(--ke-type-label);" }
        });
      }
    } else {
      pageList.forEach(p => renderer(p, targetContainer));
    }
    return true;
  };

  if (collapsedDetails) collapsedDetails.ontoggle = () => renderCards();

  // Initial render — tolerate a not-yet-attached container: the host divs were
  // created moments ago and can only be discarded, never stale, so render now
  // and let the tree display when Obsidian attaches it.
  return renderCards({ initial: true });
};
