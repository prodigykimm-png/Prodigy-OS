// 옥션 카드 MD 검사. 카드를 만들거나 고치는 모든 길(경매 사건 Capture 스킬, 앱 스크립트)이 저장 전·후에 반드시 돌린다.
// 오류 = Obsidian 저장·폰 앱·법원 결과 조회·알림이 깨지거나 빠지는 것(반드시 고침), 경고 = 정본 형식과 다른 것. 새 카드는 오류·경고 모두 0이어야 한다.
// 이 파일이 카드 정본 형식의 기준이다. 스킬 문서의 '카드 정본 형식' 표는 이 검사를 사람 말로 옮긴 것이다.
// 사용: bun SYSTEM/SCRIPTS/auction-card-validate.js <카드.md ...>   전체 점검: --all   고치기: --fix(법원명 + 형식, 값은 그대로)  --fix-user(+ my_bid_price 쉼표)   (오류가 있으면 exit 1)
// 법원 이름 정본: 법원경매정보(courtauction.go.kr) 경매사건검색의 법원 선택 목록 표기. 여기 없는 표기를 그 사이트에 넣으면
// 오류 없이 서울중앙지방법원으로 조회돼 엉뚱한 사건을 읽는다(2026-11-02 확인). 목록이 바뀌면 같이 고친다.
const COURT_LABELS = ["서울중앙지방법원","서울동부지방법원","서울서부지방법원","서울남부지방법원","서울북부지방법원","의정부지방법원","고양지원","남양주지원","인천지방법원","부천지원","수원지방법원","성남지원","여주지원","평택지원","안산지원","안양지원","춘천지방법원","강릉지원","원주지원","속초지원","영월지원","청주지방법원","충주지원","제천지원","영동지원","대전지방법원","홍성지원","논산지원","천안지원","공주지원","서산지원","대구지방법원","안동지원","경주지원","김천지원","상주지원","의성지원","영덕지원","포항지원","대구서부지원","부산지방법원","부산동부지원","부산서부지원","울산지방법원","창원지방법원","마산지원","진주지원","통영지원","밀양지원","거창지원","광주지방법원","목포지원","장흥지원","순천지원","해남지원","전주지방법원","군산지원","정읍지원","남원지원","제주지방법원"];
const STATUS = ["watching", "bidding", "won", "lost", "skipped", "reviewing", "archived"];
const MONEY = ["appraisal_price", "minimum_bid", "bid_deposit", "expected_bid", "my_bid_price", "winning_bid_price", "market_sale_price", "market_jeonse_price", "expected_deposit", "expected_monthly_rent", "exit_price"];
const CASE_RE = /^(\d{4})타경(\d+)(?:\s*[(_](\d+)\)?)?$/;
const empty = (v) => v == null || v === "";
const COURT_STATUS = ["scheduled", "failed", "changed", "suspended", "withdrawn", "sold", "unknown"];
const LEVELS = ["관망", "보통", "추천", "강추"];
// 템플릿(SYSTEM/TEMPLATE/FORMAT/template_auction_case.md)의 본문 제목. 앱·Dataview가 이 제목으로 칸을 찾는다.
const HEADINGS = ["# 요약", "# 경매 정보", "## 물건 개요", "## 입지 분석", "## 교통", "## 상권", "## 시장 분석", "## 수요 분석", "## 위험 분석", "## 기회 요인", "## AI 근거 요약", "# 현장 방문", "# 판단 기록", "# 복기", "# 관찰", "# 첨부 자료"];
const MARKET_SUBS = ["현재 매매", "현재 전세", "현재 월세", "과거 매매", "과거 전세", "과거 월세"];
const DAY = /^\d{4}-\d{2}-\d{2}$/, STAMP = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
// YAML이 날짜를 Date로 바꾸기 전의 글자 그대로(따옴표만 벗김).
const rawOf = (raw, key) => (raw.match(new RegExp(`^${key}:[ \\t]*(.*)$`, "m"))?.[1] ?? "").trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");

// 카드에 적힌 법원 표기("부산지방법원 동부지원", "인천지방법원  본원", "의정부지법 고양지원", "동부지원")를 정본 표기로 바꾼다. 모르면 "".
export function courtLabel(name) {
  const w = String(name || "").replace(/본원/g, "").replace(/지법/g, "지방법원").trim().split(/\s+/).filter(Boolean);
  const last = w[w.length - 1] || "", region = (w[0] || "").replace(/지방법원$/, "");
  const hit = (n) => (COURT_LABELS.includes(n) ? n : "");
  if (/지원$/.test(last)) {
    const ends = COURT_LABELS.filter((l) => l.endsWith(last));
    return hit(last) || (w.length > 1 && hit(region + last)) || hit(last.replace(/^(서울|부산|대구|인천|광주|대전|울산|수원|창원|청주|전주|춘천|제주|의정부)/, "")) || (ends.length === 1 ? ends[0] : "");
  }
  return hit(w.join("")) || hit(last);
}
export const courtKnown = (name) => courtLabel(name) !== "";

// 같은 사건·같은 물건 카드인지 가르는 열쇠: 정본 법원 + 연도 + 사건번호 + 물건번호(없으면 빈칸).
export function caseKey(fm) {
  const m = String(fm?.case_number ?? "").trim().match(CASE_RE);
  const court = courtLabel(fm?.court);
  return m && court ? `${court}|${m[1]}타경${m[2]}|${m[3] ?? ""}` : "";
}

// court 줄 하나만 정본 표기로 바꾼다(다른 줄·본문은 그대로). 바꿀 것이 없거나 모르는 법원이면 null.
export function fixCourt(text) {
  const end = text.startsWith("---\n") ? text.indexOf("\n---", 4) : -1;
  if (end < 0) return null;
  const lines = text.slice(0, end).split("\n");
  const at = lines.flatMap((l, i) => (/^court\s*:/.test(l) ? [i] : []));
  if (at.length !== 1) return null;
  const cur = lines[at[0]].replace(/^court\s*:/, "").trim().replace(/^["'](.*)["']$/, "$1");
  const label = courtLabel(cur);
  if (!label || label === cur) return null;
  lines[at[0]] = `court: ${label}`;
  return lines.join("\n") + text.slice(end);
}

// 값은 그대로 두고 형식만 정본으로 바꾼다(frontmatter 한 줄씩, 본문은 그대로). 바꿀 것이 없으면 null.
// user: true면 사용자 칸 my_bid_price의 쉼표도 걷는다(소유자 확인 후에만).
export function fixFormat(text, { user = false } = {}) {
  const end = text.startsWith("---\n") ? text.indexOf("\n---", 4) : -1;
  if (end < 0) return null;
  const q = (v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const unq = (v) => v.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
  // "2026.09.28" · "2026-10-07 10:00" · "2026-10-30T22:04:00+09:00" → "2026-09-28" · "2026-10-07T10:00" · "2026-10-30T22:04"
  const stamp = (v) => { const m = unq(v).match(/^(\d{4})[.-](\d{2})[.-](\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2})?(?:\+09:00)?)?$/); return m ? `${m[1]}-${m[2]}-${m[3]}${m[4] ? `T${m[4]}:${m[5]}` : ""}` : null; };
  const lines = text.slice(0, end).split("\n");
  let changed = false;
  const set = (i, line) => { if (lines[i] !== line) { lines[i] = line; changed = true; } };
  const money = new Set(MONEY.filter((k) => user || k !== "my_bid_price"));
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z_]+):[ \t]*(.*)$/);
    if (!m) continue;
    const [, k, v] = m, s = unq(v);
    if (!s) continue;
    if (k === "exclusive_area" || k === "land_rights_area_sqm") { const n = s.match(/^([\d,]+(?:\.\d+)?)\s*(㎡|m2)?(\s*\(.*\))?$/); if (n && (n[2] || s.includes(",") || v.trim().startsWith('"'))) set(i, `${k}: ${n[1].replace(/,/g, "")}`); }
    else if (k === "recommend_sources") {
      // 한 줄 글자 → YAML 목록. "[]"는 빈 칸. 다음 줄이 이미 목록이면 건드리지 않는다(YAML 오류는 사람이 본다).
      if (/^\s+-/.test(lines[i + 1] ?? "")) continue;
      const items = s === "[]" ? [] : s.split(/,\s+/).map((x) => x.trim()).filter(Boolean);
      lines.splice(i, 1, "recommend_sources:", ...items.map((x) => `  - ${q(x)}`)); i += items.length; changed = true;
    }
    else if (k === "case_number") { const c = s.match(/^(\d{4}타경\d+)(?:\s*\((\d+)\)|_(\d+))$/); if (c && (c[3] || /\s\(/.test(s))) set(i, `case_number: ${q(`${c[1]}(${c[2] ?? c[3]})`)}`); }
    else if (k === "auction_datetime" || k === "created" || k === "updated") { const t = stamp(v); if (t && t !== s) set(i, `${k}: ${t}`); }
    else if (money.has(k) && /^\d{1,3}(,\d{3})+$/.test(s)) set(i, `${k}: ${s.replace(/,/g, "")}`);
    else if (k === "minimum_bid_rate") { const r = s.match(/^(\d+(?:\.\d+)?)\s*%?$/); if (r && (s.endsWith("%") || Number(r[1]) > 1) && Number(r[1]) <= 100) set(i, `${k}: ${Number((Number(r[1]) / 100).toFixed(4))}`); }
    else if (k === "building_year") {
      const y4 = s.match(/^(\d{4})(?:[.-]\d{1,2}[.-]\d{1,2})?$/), y2 = s.match(/^(\d{2})\.\d{2}\.\d{2}$/);
      // 두 자리 연도(옥션원 사용승인 '22.06.07')는 올해 뒷자리 이하이면 20xx, 크면 19xx.
      const year = y4 ? y4[1] : y2 ? `${Number(y2[1]) <= new Date().getFullYear() % 100 ? 20 : 19}${y2[1]}` : null;
      if (year && v.trim() !== year) set(i, `${k}: ${year}`);
    }
  }
  return changed ? lines.join("\n") + text.slice(end) : null;
}

export function validateCard(text, fileName = "") {
  const errors = [], warnings = [];
  if (!text.startsWith("---\n")) return { errors: ["frontmatter 없음(첫 줄이 ---가 아님)"], warnings };
  const end = text.indexOf("\n---", 4);
  const tail = end < 0 ? "x" : text.slice(end + 4);
  if (end < 0 || !(tail === "" || tail.startsWith("\n") || tail.startsWith("\r\n"))) return { errors: ["frontmatter 닫는 ---가 단독 줄이 아님"], warnings };
  const raw = text.slice(4, end);
  const keys = raw.split("\n").map((l) => (l.match(/^([A-Za-z_][\w.]*)\s*:/) || [])[1]).filter(Boolean);
  const dup = [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];
  if (dup.length) errors.push(`같은 키가 두 번: ${dup.join(", ")}`);
  let fm;
  try { fm = Bun.YAML.parse(raw) ?? {}; } catch (e) { errors.push(`YAML을 읽을 수 없음(Obsidian 저장 실패): ${String(e.message).slice(0, 80)}`); return { errors, warnings }; }
  if (fm.type !== "auction_case") errors.push(`type이 auction_case가 아님: ${fm.type ?? "(없음)"}`);
  if (!STATUS.includes(fm.status)) errors.push(`status가 ${STATUS.join("·")} 중 하나가 아님: ${fm.status ?? "(없음)"}`);
  // 공매 카드: 법원이 아니라 온비드 물건관리번호(예: 2024-04393-017)를 쓴다. 법원 결과 조회 대상이 아니다.
  const onbid = String(fm.court ?? "").trim() === "온비드";
  const cn = String(fm.case_number ?? "").trim(), m = cn.match(CASE_RE);
  if (onbid) { if (!/^\d{4}-\d{3,6}-\d{3,6}$/.test(cn)) errors.push(`공매 case_number 형식 아님(예: 2024-04393-017): ${cn || "(없음)"}`); }
  else if (!m) errors.push(`case_number 형식 아님(예: 2025타경12345, 여러 물건 2025타경12345(2)): ${cn || "(없음)"}`);
  else if (m[3] && !new RegExp("^\\d{4}타경\\d+\\(\\d+\\)$").test(cn)) warnings.push(`case_number 물건번호는 괄호로: ${m[1]}타경${m[2]}(${m[3]})`);
  if (onbid) { /* 법원 목록 검사 대상이 아님 */ }
  else if (empty(fm.court)) errors.push("court 비어 있음(법원 결과 조회에서 빠짐)");
  else if (!courtKnown(fm.court)) errors.push(`court를 법원경매정보 법원 목록에서 못 찾음: ${fm.court} (예: 부산지방법원, 부산동부지원, 성남지원)`);
  else if (courtLabel(fm.court) !== String(fm.court).trim()) warnings.push(`court는 법원경매정보 표기로: ${fm.court} → ${courtLabel(fm.court)} (--fix)`);
  const dt = fm.auction_datetime instanceof Date ? fm.auction_datetime.toISOString() : String(fm.auction_datetime ?? "");
  if (!dt) errors.push("auction_datetime 비어 있음");
  else if (!/^\d{4}-\d{2}-\d{2}/.test(dt) && !/^\d{4}\.\d{2}\.\d{2}/.test(dt)) errors.push(`auction_datetime 형식 아님: ${dt}`);
  else if (!STAMP.test(rawOf(raw, "auction_datetime"))) warnings.push(`auction_datetime은 YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm로: ${rawOf(raw, "auction_datetime")} (--fix)`);
  for (const k of MONEY) {
    const v = fm[k];
    if (empty(v) || (typeof v === "number" && Number.isInteger(v))) continue;
    if (typeof v === "number") warnings.push(`${k}는 원 단위 정수로: ${v}`);
    else if (/^[\d,]+$/.test(String(v).trim())) warnings.push(`${k}는 쉼표 없는 숫자로: ${v}`);
    else errors.push(`${k}를 금액으로 읽을 수 없음(원 단위 정수만): ${v}`);
  }
  if (/[\[\]]/.test(String(fm.property_type ?? ""))) errors.push(`property_type에 [ ] 금지(계약평형은 supply_area로): ${fm.property_type}`);
  if (empty(fm.region_sido) || empty(fm.region_sigungu)) errors.push("region_sido·region_sigungu 비어 있음(지역 연결 안 됨)");
  if (typeof fm.recommend_sources === "string" && fm.recommend_sources.trim()) warnings.push("recommend_sources는 YAML 목록(- URL)으로");
  if (!empty(fm.recommend) && typeof fm.recommend !== "boolean") warnings.push(`recommend는 true/false로: ${fm.recommend}`);
  for (const k of ["loan_ratio", "interest_rate"]) if (!empty(fm[k]) && !(typeof fm[k] === "number" && fm[k] > 0 && fm[k] <= 1)) warnings.push(`${k}는 0~1 숫자로(예: 0.8): ${fm[k]}`);
  if (!empty(fm.exclusive_area) && !/^\d+(\.\d+)?$/.test(String(fm.exclusive_area).trim())) warnings.push(`exclusive_area는 ㎡ 숫자만: ${fm.exclusive_area}`);
  // 아래는 정본 형식(경고). 새 카드는 하나도 없어야 한다.
  if (fileName && rawOf(raw, "id") !== fileName.replace(/\.md$/, "")) warnings.push(`id는 파일 이름(.md 뺀 것)과 같게: ${rawOf(raw, "id") || "(없음)"}`);
  for (const k of ["created", "updated"]) { const v = rawOf(raw, k); if (v && !STAMP.test(v)) warnings.push(`${k}는 YYYY-MM-DDTHH:mm(한국 시각)로: ${v} (--fix)`); }
  if (!empty(fm.court_status) && !COURT_STATUS.includes(fm.court_status)) warnings.push(`court_status는 ${COURT_STATUS.join("·")} 중 하나로: ${fm.court_status}`);
  if (!empty(fm.recommend_level) && !LEVELS.includes(String(fm.recommend_level))) warnings.push(`recommend_level은 ${LEVELS.join("·")} 중 하나로(기본 보통): ${fm.recommend_level}`);
  { const v = rawOf(raw, "court_status_as_of"); if (v && !DAY.test(v)) warnings.push(`court_status_as_of는 YYYY-MM-DD로: ${v}`); }
  if (!empty(fm.minimum_bid_rate) && !(typeof fm.minimum_bid_rate === "number" && fm.minimum_bid_rate > 0 && fm.minimum_bid_rate <= 1)) warnings.push(`minimum_bid_rate는 0~1 숫자로(예: 0.7): ${fm.minimum_bid_rate} (--fix)`);
  { const v = rawOf(raw, "building_year"); if (v && !/^\d{4}$/.test(v) && !v.startsWith("정보 없음")) warnings.push(`building_year는 네 자리 연도로: ${v} (--fix)`); }
  if (!empty(fm.land_rights_area_sqm) && typeof fm.land_rights_area_sqm !== "number" && !String(fm.land_rights_area_sqm).startsWith("정보 없음")) warnings.push(`land_rights_area_sqm는 ㎡ 숫자만: ${fm.land_rights_area_sqm}`);
  if (/^(제)?\d+동$|^[A-Za-z]동$/.test(String(fm.region_dong ?? "").trim())) warnings.push(`region_dong에 건물 동(101동 등) 금지, 법정동으로: ${fm.region_dong}`);
  for (const k of ["auction", "naver", "cafe"]) if (empty(fm.source?.[k])) warnings.push(`source.${k} 비어 있음(URL 또는 '정보 없음 (사유)')`);
  if (empty(fm.market_price_basis)) warnings.push("market_price_basis 비어 있음(시세 근거·조사 상태·확인 시각)");
  const body = text.slice(end + 4), lines = new Set(body.split("\n").map((l) => l.trim()));
  const missing = HEADINGS.filter((h) => !lines.has(h));
  if (missing.length) warnings.push(`템플릿 본문 제목 없음: ${missing.join(", ")}`);
  const ms = body.indexOf("\n## 시장 분석"), me = ms < 0 ? -1 : body.indexOf("\n## ", ms + 5);
  const market = ms < 0 ? "" : body.slice(ms, me < 0 ? undefined : me);
  const subs = MARKET_SUBS.filter((s) => !new RegExp(`^###\\s*${s}`, "m").test(market));
  if (ms >= 0 && subs.length) warnings.push(`시장 분석 소제목 없음(### 현재/과거 매매·전세·월세): ${subs.join(", ")}`);
  if (fileName && m) {
    const want = new RegExp(`^[^-]+-${m[1]}타경${m[2]}${m[3] ? "_" + m[3] : ""}\\.md$`);
    if (!want.test(fileName)) warnings.push(`파일 이름은 <지역>-${m[1]}타경${m[2]}${m[3] ? "_" + m[3] : ""}.md: ${fileName}`);
  }
  return { errors, warnings };
}

if (import.meta.main) {
  const args = process.argv.slice(2), all = args.includes("--all"), user = args.includes("--fix-user"), fix = user || args.includes("--fix");
  const vault = import.meta.dir.replace(/\/SYSTEM\/SCRIPTS$/, "") + "/";
  const cardFiles = [...new Bun.Glob("PARA/PROJECTS/Auction/*.md").scanSync({ cwd: vault })].map((f) => vault + f);
  const files = all ? cardFiles : args.filter((a) => !a.startsWith("--"));
  if (!files.length) { console.error("사용: bun SYSTEM/SCRIPTS/auction-card-validate.js <카드.md ...> | --all  [--fix: 법원명·형식을 정본으로(값은 그대로)] [--fix-user: + my_bid_price 쉼표]"); process.exit(2); }
  // 같은 사건·같은 물건 카드 찾기: 폴더의 모든 카드 열쇠를 모은다. 새 카드 검사(파일 지정)에서는 오류, 전체 점검에서는 경고.
  const byKey = new Map();
  for (const f of cardFiles) {
    const text = await Bun.file(f).text();
    const end = text.startsWith("---\n") ? text.indexOf("\n---", 4) : -1;
    let fm = null;
    try { fm = end > 0 ? Bun.YAML.parse(text.slice(4, end)) : null; } catch { fm = null; }
    const key = fm?.type === "auction_case" ? caseKey(fm) : "";
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), f.split("/").pop()]);
  }
  const backup = `${vault}SYSTEM/CACHE/auction-card-fix-${new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10).replace(/-/g, "")}/`;
  let bad = 0, fixed = 0; const tally = {};
  for (const f of files) {
    let text = await Bun.file(f).text();
    if (all && !/\ntype:\s*["']?auction_case/.test(text.slice(0, 2000))) continue;
    const courtFixed = fix ? fixCourt(text) : null;
    const next = fix ? fixFormat(courtFixed ?? text, { user }) ?? courtFixed : null;
    // 고친 결과가 새 오류를 만들면(YAML이 깨지는 등) 쓰지 않는다. 원본은 백업 폴더에 남긴다.
    if (next && validateCard(next, f.split("/").pop()).errors.length <= validateCard(text, f.split("/").pop()).errors.length) {
      await Bun.write(backup + f.split("/").pop(), text);
      await Bun.write(f, next);
      text = next; fixed++;
    }
    const name = f.split("/").pop(), r = validateCard(text, name);
    const end = text.indexOf("\n---", 4);
    let fm = null;
    try { fm = Bun.YAML.parse(text.slice(4, end)); } catch { fm = null; }
    const others = (byKey.get(caseKey(fm)) ?? []).filter((x) => x !== name);
    if (others.length) (all ? r.warnings : r.errors).push(`같은 사건·물건 카드가 이미 있음: ${others.join(", ")}${all ? "" : " (새 카드를 지우고 기존 카드를 고칠 것)"}`);
    if (r.errors.length) bad++;
    for (const x of [...r.errors.map((e) => "오류 " + e), ...r.warnings.map((w) => "경고 " + w)]) { const k = x.split(/[:(]/)[0].trim(); tally[k] = (tally[k] || 0) + 1; }
    if (!all || r.errors.length) console.log(JSON.stringify({ file: name, ...r }));
  }
  if (all) console.log(JSON.stringify({ checked: files.length, cards_with_errors: bad, fixed, by_rule: tally }));
  process.exit(bad ? 1 : 0);
}
