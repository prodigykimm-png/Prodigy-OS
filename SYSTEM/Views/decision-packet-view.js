(function (root) {
  "use strict";

  /*
   * Pure presentation for a Reading decision packet: a header, verified knowledge
   * rows, an empty or error state, and the knowledge-use record bar. It never
   * queries the vault, ranks records, or calls AI; callers pass a ready packet.
   */
  const KNOWLEDGE_CAP = 3;

  function errorPacket() {
    return Object.freeze({
      knowledge: Object.freeze([]),
      empty_state: Object.freeze({ knowledge: Object.freeze({ copy: "참조할 검증 지식이 없습니다." }) }),
      error: true
    });
  }

  function openRecord(app, record) {
    if (!record || !record.path || !app || !app.workspace || !app.workspace.openLinkText) return;
    app.workspace.openLinkText(record.path, record.path, false);
  }

  function addRecord(parent, app, record, label) {
    if (!record) return;
    const reason = record.reason ? String(record.reason) : "";
    const row = parent.createEl("button", {
      text: `${label}: ${record.title || "제목 없음"}${reason ? ` · ${reason}` : ""}`,
      attr: {
        type: "button",
        class: "prodigy-decision-packet-record",
        style: "border:0;background:transparent;color:var(--ke-color-accent, var(--text-accent));padding:0;text-align:left;cursor:pointer;font:inherit;"
      }
    });
    row.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      openRecord(app, record);
    };
  }

  function addEmpty(parent, state, label) {
    const detail = state || {};
    parent.createEl("div", {
      text: `${label}: ${detail.copy || "참고 기록이 없습니다."}`,
      attr: { style: "color:var(--text-muted);" }
    });
  }

  /** Render a compact, deterministic, Korean decision packet inline. */
  function renderInline(parent, options) {
    if (!parent || typeof parent.createEl !== "function") return null;
    const opts = options || {};
    const packet = opts.packet || errorPacket();
    const box = parent.createEl("div", {
      attr: {
        class: "prodigy-decision-packet",
        style: "margin-top:4px;padding:6px 8px;border-left:2px solid var(--ke-color-accent, var(--text-accent));background:var(--background-primary-alt, var(--background-primary));font-size:0.76em;line-height:1.45;display:flex;flex-direction:column;gap:2px;"
      }
    });
    box.createEl("div", { text: "결정 패킷", attr: { style: "font-weight:700;color:var(--text-normal);" } });

    if (packet.error) {
      box.createEl("div", { text: "결정 패킷을 표시하지 못했습니다. 나중에 다시 확인해주세요.", attr: { style: "color:var(--text-error);" } });
      return box;
    }

    const knowledge = Array.isArray(packet.knowledge) ? packet.knowledge.slice(0, KNOWLEDGE_CAP) : [];
    if (knowledge.length) knowledge.forEach((record) => addRecord(box, opts.app, record, "검증 지식"));
    else addEmpty(box, packet.empty_state && packet.empty_state.knowledge, "검증 지식");

    const recordUI = root.KnowledgeUseRecordUI;
    if (recordUI && typeof recordUI.renderRecordBar === "function" && opts.objectPath && opts.objectType) {
      recordUI.renderRecordBar(box, {
        app: opts.app,
        objectPath: opts.objectPath,
        objectType: opts.objectType,
        knowledgeRecords: knowledge
      });
    }

    return box;
  }

  const api = Object.freeze({ KNOWLEDGE_CAP, renderInline });
  root.DecisionPacketView = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
