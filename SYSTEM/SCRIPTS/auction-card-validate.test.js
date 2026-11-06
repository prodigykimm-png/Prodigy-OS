import { expect, test } from "bun:test";
import { validateCard, courtKnown, courtLabel, caseKey, fixCourt, fixFormat } from "./auction-card-validate.js";

// 템플릿 본문 제목과 시장 분석 6개 소제목을 갖춘 정본 카드.
const MARKET = ["현재 매매 매물", "현재 전세 매물", "현재 월세 매물", "과거 매매 실거래", "과거 전세 실거래", "과거 월세 실거래"].map((s) => `### ${s}\n- 해당 조건 내 자료 없음`);
const BODY = ["# 요약", "# 경매 정보", "## 물건 개요", "## 입지 분석", "## 교통", "## 상권", "## 시장 분석", ...MARKET, "## 수요 분석", "## 위험 분석", "## 기회 요인", "## AI 근거 요약", "# 현장 방문", "# 판단 기록", "# 복기", "# 관찰", "# 첨부 자료"].join("\n\n");
const card = (over = {}) => {
  const base = { id: "부산-2025타경4991", type: "auction_case", status: "watching", created: "2026-11-06T10:00", case_number: "2025타경4991", court: "부산동부지원", auction_datetime: "2026-11-05", region_sido: "부산광역시", region_sigungu: "해운대구", minimum_bid: 86100000, minimum_bid_rate: 0.7, winning_bid_price: "", recommend: false, market_price_basis: '"네이버부동산 조사 전"', loan_ratio: 0.8, ...over };
  return "---\n" + Object.entries(base).map(([k, v]) => `${k}: ${v}`).join("\n") + "\nsource:\n  auction: 정보 없음 (테스트)\n  naver: 정보 없음 (테스트)\n  cafe: 정보 없음 (테스트)\n---\n" + BODY + "\n";
};

test("a canonical card has no errors or warnings", () => {
  expect(validateCard(card(), "부산-2025타경4991.md")).toEqual({ errors: [], warnings: [] });
});

test("an onbid card uses its item number instead of a court case number", () => {
  expect(validateCard(card({ case_number: "2024-04393-017", court: "온비드" }), "서울-2024-04393-017.md").errors).toEqual([]);
  expect(validateCard(card({ case_number: "2025타경4991", court: "온비드" }), "x.md").errors.length).toBe(1);
  expect(validateCard(card({ case_number: "2024-04393-017" }), "x.md").errors.length).toBe(1);
});

test("defects that break saving, the app, court checks or alerts are errors", () => {
  const broken = "---\ntype: auction_case\nrecommend_sources: \"- https://a, b\"\n  - https://a\n---\n";
  expect(validateCard(broken).errors[0]).toContain("YAML을 읽을 수 없음");
  expect(validateCard(card({ court: "서울중부지방법원" })).errors.join()).toContain("법원 목록에서 못 찾음");
  expect(validateCard(card({ court: "" })).errors.join()).toContain("court 비어 있음");
  expect(validateCard(card({ minimum_bid: "2억" })).errors.join()).toContain("금액으로 읽을 수 없음");
  expect(validateCard(card({ property_type: "오피스텔[계약8평형]" })).errors.join()).toContain("[ ] 금지");
  expect(validateCard(card({ status: "보류" })).errors.join()).toContain("status");
  expect(validateCard(card() .replace("\n---\n#", "\n---#")).errors.join()).toContain("단독 줄");
  expect(validateCard(card() + "").errors).toEqual([]);
  expect(validateCard("---\ntype: auction_case\nstatus: watching\nstatus: bidding\n---\n").errors.join()).toContain("같은 키가 두 번");
});

test("shape differences the app tolerates are warnings", () => {
  const w = validateCard(card({ case_number: "2025타경73510_1", auction_datetime: "2026.10.22", minimum_bid: "86,100,000" }), "경기-2025타경73510(1).md").warnings.join(" | ");
  expect(w).toContain("2025타경73510(1)");
  expect(w).toContain("YYYY-MM-DD");
  expect(w).toContain("쉼표 없는 숫자");
  expect(w).toContain("경기-2025타경73510_1.md".replace("경기-", "<지역>-"));
});

test("court names map to the court site's own labels", () => {
  const cases = { "부산지방법원 서부지원": "부산서부지원", "부산지방법원 동부지원": "부산동부지원", "동부지원": "부산동부지원", "의정부지법 본원": "의정부지방법원", "인천지방법원  본원": "인천지방법원", "수원지방법원 성남지원": "성남지원", "의정부지법 고양지원": "고양지원", "광주지방법원 목포지원": "목포지원", "서울중앙지방법원": "서울중앙지방법원" };
  for (const [given, label] of Object.entries(cases)) expect(courtLabel(given)).toBe(label);
  expect(courtKnown("서울중부지방법원")).toBe(false);
  expect(validateCard(card({ court: "수원지방법원 성남지원" })).warnings.join()).toContain("→ 성남지원");
});

test("fixing a court rewrites only that line; same case and item from different spellings is one key", () => {
  const before = card({ court: "부산지방법원 동부지원" });
  expect(fixCourt(before)).toBe(before.replace("court: 부산지방법원 동부지원", "court: 부산동부지원"));
  expect(fixCourt(card())).toBeNull();
  expect(fixCourt(card({ court: "서울중부지방법원" }))).toBeNull();
  expect(caseKey({ case_number: "2025타경734_2", court: "서울남부지방법원 본원" })).toBe(caseKey({ case_number: "2025타경734(2)", court: "서울남부지방법원" }));
  expect(caseKey({ case_number: "2025타경734", court: "서울남부지방법원" })).not.toBe(caseKey({ case_number: "2025타경734(2)", court: "서울남부지방법원" }));
});

test("every field has one canonical shape: rates, years, stamps, statuses, sources, headings", () => {
  const w = validateCard(card({ minimum_bid_rate: "70%", building_year: '"2004.09.24"', created: "2026-10-30T22:04:00+09:00", court_status: "매각", auction_datetime: '"2026-10-07 10:00"', market_price_basis: "" }).replace("## 교통\n\n", "").replace("### 과거 월세 실거래", "### 월세 실거래"), "부산-2025타경999.md").warnings.join(" | ");
  for (const s of ["minimum_bid_rate는 0~1", "building_year는 네 자리", "created는 YYYY-MM-DDTHH:mm", "court_status는", "auction_datetime은 YYYY-MM-DD 또는", "market_price_basis 비어 있음", "본문 제목 없음: ## 교통", "소제목 없음(### 현재/과거 매매·전세·월세): 과거 월세", "id는 파일 이름"]) expect(w).toContain(s);
  expect(validateCard(card().replace("  naver: 정보 없음 (테스트)", "  naver:"), "부산-2025타경4991.md").warnings).toEqual(["source.naver 비어 있음(URL 또는 '정보 없음 (사유)')"]);
  expect(validateCard(card({ region_dong: "101동" }), "부산-2025타경4991.md").warnings.join()).toContain("건물 동");
  expect(validateCard(card({ recommend_level: "강강추" }), "부산-2025타경4991.md").warnings.join()).toContain("recommend_level은 관망·보통·추천·강추");
  expect(validateCard(card({ recommend_level: "추천" }), "부산-2025타경4991.md").warnings).toEqual([]);
});

test("fixing format keeps every value and leaves the owner's bid alone unless asked", () => {
  const messy = card({ id: "부산-2023타경4256_26", case_number: "2023타경4256 (26)", exclusive_area: "51.031㎡(15.44평)", recommend_sources: '"옥션원 메모, Gmail thread-a:r1"', auction_datetime: "2026.09.28", created: "2026-10-30T22:04:00+09:00", minimum_bid: "86,100,000", my_bid_price: "105,000,000", minimum_bid_rate: "70%", building_year: "22.06.07" });
  const fixed = fixFormat(messy);
  for (const line of ['case_number: "2023타경4256(26)"', "exclusive_area: 51.031", 'recommend_sources:\n  - "옥션원 메모"\n  - "Gmail thread-a:r1"', "auction_datetime: 2026-09-28", "created: 2026-10-30T22:04", "minimum_bid: 86100000", "my_bid_price: 105,000,000", "minimum_bid_rate: 0.7", "building_year: 2022"]) expect(fixed).toContain(line);
  expect(fixed.slice(fixed.indexOf("\n---\n"))).toBe(messy.slice(messy.indexOf("\n---\n")));
  expect(validateCard(fixed, "부산-2023타경4256_26.md")).toEqual({ errors: [], warnings: ["my_bid_price는 쉼표 없는 숫자로: 105,000,000"] });
  expect(fixFormat(messy, { user: true })).toContain("my_bid_price: 105000000");
  expect(fixFormat(fixed)).toBeNull();
  expect(fixFormat(card({ recommend_sources: '"[]"' }))).toContain("recommend_sources:\nsource:");
});
