// 일정 v2.2.0 — 한국 법정 공휴일 · 대체공휴일 · 임시공휴일/선거일 데이터 (2025~2028)
// · 출처: 「관공서의 공휴일에 관한 규정」 및 각 연도 월력요항(우주항공청·한국천문연구원)
// · 2026년부터 노동절(5/1)·제헌절(7/17)이 공휴일로 지정되었고, 2028년은 한국천문연구원 잠정 달력자료 기준
// · 달력 칸에는 짧은 표시(label), 접근성·툴팁에는 정식 이름(name)을 쓴다.
(function () {
  "use strict";
  var DATA = {
    // ───────────── 2025 ─────────────
    "2025-01-01": { name: "신정", label: "신정", type: "national" },
    "2025-01-27": { name: "임시공휴일 (설 연휴)", label: "임시공휴일", type: "temporary" },
    "2025-01-28": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2025-01-29": { name: "설날", label: "설날", type: "national" },
    "2025-01-30": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2025-03-01": { name: "삼일절", label: "삼일절", type: "national" },
    "2025-03-03": { name: "대체공휴일 (삼일절)", label: "대체공휴일", type: "substitute" },
    "2025-05-05": { name: "어린이날·부처님오신날", label: "어린이날", type: "national" },
    "2025-05-06": { name: "대체공휴일 (어린이날·부처님오신날)", label: "대체공휴일", type: "substitute" },
    "2025-06-03": { name: "임시공휴일 (제21대 대통령선거)", label: "선거일", type: "election" },
    "2025-06-06": { name: "현충일", label: "현충일", type: "national" },
    "2025-08-15": { name: "광복절", label: "광복절", type: "national" },
    "2025-10-03": { name: "개천절", label: "개천절", type: "national" },
    "2025-10-05": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2025-10-06": { name: "추석", label: "추석", type: "national" },
    "2025-10-07": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2025-10-08": { name: "대체공휴일 (추석)", label: "대체공휴일", type: "substitute" },
    "2025-10-09": { name: "한글날", label: "한글날", type: "national" },
    "2025-12-25": { name: "성탄절", label: "성탄절", type: "national" },

    // ───────────── 2026 ─────────────
    "2026-01-01": { name: "신정", label: "신정", type: "national" },
    "2026-02-16": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2026-02-17": { name: "설날", label: "설날", type: "national" },
    "2026-02-18": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2026-03-01": { name: "삼일절", label: "삼일절", type: "national" },
    "2026-03-02": { name: "대체공휴일 (삼일절)", label: "대체공휴일", type: "substitute" },
    "2026-05-01": { name: "노동절", label: "노동절", type: "national" },
    "2026-05-05": { name: "어린이날", label: "어린이날", type: "national" },
    "2026-05-24": { name: "부처님오신날", label: "부처님오신날", type: "national" },
    "2026-05-25": { name: "대체공휴일 (부처님오신날)", label: "대체공휴일", type: "substitute" },
    "2026-06-03": { name: "전국동시지방선거일", label: "선거일", type: "election" },
    "2026-06-06": { name: "현충일", label: "현충일", type: "national" },
    "2026-07-17": { name: "제헌절", label: "제헌절", type: "national" },
    "2026-08-15": { name: "광복절", label: "광복절", type: "national" },
    "2026-08-17": { name: "대체공휴일 (광복절)", label: "대체공휴일", type: "substitute" },
    "2026-09-24": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2026-09-25": { name: "추석", label: "추석", type: "national" },
    "2026-09-26": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2026-10-03": { name: "개천절", label: "개천절", type: "national" },
    "2026-10-05": { name: "대체공휴일 (개천절)", label: "대체공휴일", type: "substitute" },
    "2026-10-09": { name: "한글날", label: "한글날", type: "national" },
    "2026-12-25": { name: "성탄절", label: "성탄절", type: "national" },

    // ───────────── 2027 ─────────────
    "2027-01-01": { name: "신정", label: "신정", type: "national" },
    "2027-02-06": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2027-02-07": { name: "설날", label: "설날", type: "national" },
    "2027-02-08": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2027-02-09": { name: "대체공휴일 (설날)", label: "대체공휴일", type: "substitute" },
    "2027-03-01": { name: "삼일절", label: "삼일절", type: "national" },
    "2027-05-01": { name: "노동절", label: "노동절", type: "national" },
    "2027-05-03": { name: "대체공휴일 (노동절)", label: "대체공휴일", type: "substitute" },
    "2027-05-05": { name: "어린이날", label: "어린이날", type: "national" },
    "2027-05-13": { name: "부처님오신날", label: "부처님오신날", type: "national" },
    "2027-06-06": { name: "현충일", label: "현충일", type: "national" },
    "2027-07-17": { name: "제헌절", label: "제헌절", type: "national" },
    "2027-07-19": { name: "대체공휴일 (제헌절)", label: "대체공휴일", type: "substitute" },
    "2027-08-15": { name: "광복절", label: "광복절", type: "national" },
    "2027-08-16": { name: "대체공휴일 (광복절)", label: "대체공휴일", type: "substitute" },
    "2027-09-14": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2027-09-15": { name: "추석", label: "추석", type: "national" },
    "2027-09-16": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2027-10-03": { name: "개천절", label: "개천절", type: "national" },
    "2027-10-04": { name: "대체공휴일 (개천절)", label: "대체공휴일", type: "substitute" },
    "2027-10-09": { name: "한글날", label: "한글날", type: "national" },
    "2027-10-11": { name: "대체공휴일 (한글날)", label: "대체공휴일", type: "substitute" },
    "2027-12-25": { name: "성탄절", label: "성탄절", type: "national" },
    "2027-12-27": { name: "대체공휴일 (성탄절)", label: "대체공휴일", type: "substitute" },

    // ───────────── 2028 (한국천문연구원 잠정 자료) ─────────────
    "2028-01-01": { name: "신정", label: "신정", type: "national" },
    "2028-01-26": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2028-01-27": { name: "설날", label: "설날", type: "national" },
    "2028-01-28": { name: "설날 연휴", label: "설 연휴", type: "national" },
    "2028-03-01": { name: "삼일절", label: "삼일절", type: "national" },
    "2028-04-12": { name: "제23대 국회의원선거일", label: "선거일", type: "election" },
    "2028-05-01": { name: "노동절", label: "노동절", type: "national" },
    "2028-05-02": { name: "부처님오신날", label: "부처님오신날", type: "national" },
    "2028-05-05": { name: "어린이날", label: "어린이날", type: "national" },
    "2028-06-06": { name: "현충일", label: "현충일", type: "national" },
    "2028-07-17": { name: "제헌절", label: "제헌절", type: "national" },
    "2028-08-15": { name: "광복절", label: "광복절", type: "national" },
    "2028-10-02": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2028-10-03": { name: "추석·개천절", label: "추석·개천절", type: "national" },
    "2028-10-04": { name: "추석 연휴", label: "추석 연휴", type: "national" },
    "2028-10-05": { name: "대체공휴일 (추석·개천절)", label: "대체공휴일", type: "substitute" },
    "2028-10-09": { name: "한글날", label: "한글날", type: "national" },
    "2028-12-25": { name: "성탄절", label: "성탄절", type: "national" }
  };

  window.ScheduleHolidays = {
    get: function (key) {
      if (typeof key !== "string") return null;
      return Object.prototype.hasOwnProperty.call(DATA, key) ? DATA[key] : null;
    },
    has: function (key) { return !!this.get(key); },
    name: function (key) { var h = this.get(key); return h ? h.name : ""; },
    label: function (key) { var h = this.get(key); return h ? h.label : ""; },
    all: function () { return DATA; }
  };
})();
