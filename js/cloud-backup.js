// 일정 v2.2.0 — Cloudflare Worker 이중 자동 백업 클라이언트 (Google Drive와 별도 보관)
// · Worker: https://schedule-oauth-proxy.eunsaved-schedule.workers.dev
//   POST /backup/save {session_id, payload, force?} · GET /backup/list?session_id=… · GET /backup/get?session_id=…&id=…
// · Worker가 아직 새 버전으로 재배포되지 않아 404/405/501을 돌려주거나 네트워크가 없어도 절대 throw 하지 않는다.
//   모든 함수는 결과 객체를 돌려주고, 미지원 응답은 { ok:false, unsupported:true } 로 조용히 표시된다.
(function () {
  "use strict";
  var WORKER_URL = "https://schedule-oauth-proxy.eunsaved-schedule.workers.dev";
  var SESSION_RE = /^[0-9a-f]{64}$/;
  var SNAPSHOT_ID_RE = /^[a-z0-9-]{6,48}$/;

  function jsonFetch(path, opts) {
    var o = opts || {};
    var init = { method: o.method || "GET", headers: { "Content-Type": "application/json" } };
    if (o.body !== undefined) init.body = JSON.stringify(o.body);
    return fetch(WORKER_URL + path, init).then(function (res) {
      var ct = (res.headers && res.headers.get && res.headers.get("content-type")) || "";
      var isJson = ct.indexOf("application/json") !== -1;
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        return { ok: false, unsupported: true, status: res.status };
      }
      if (!isJson) return { ok: false, status: res.status, error: "non_json_response" };
      return res.json().then(function (data) {
        if (!res.ok) {
          return { ok: false, status: res.status, error: (data && data.error) || ("http_" + res.status), data: data };
        }
        if (data && typeof data === "object") { data.ok = data.ok !== false; return data; }
        return { ok: false, status: res.status, error: "bad_response" };
      }, function () { return { ok: false, status: res.status, error: "bad_json" }; });
    }).catch(function () {
      return { ok: false, network: true, error: "network" };
    });
  }

  window.ScheduleCloudBackup = {
    WORKER_URL: WORKER_URL,
    available: function () { return typeof fetch === "function"; },

    // payload: getBackupPayload() 결과 그대로. opts.force === true 면 Worker의 급감 보호를 통과해 강제 저장.
    save: function (sessionId, payload, opts) {
      if (!SESSION_RE.test(String(sessionId || ""))) return Promise.resolve({ ok: false, skipped: true, error: "no_session" });
      var body = { session_id: sessionId, payload: payload };
      if (opts && opts.force === true) body.force = true;
      return jsonFetch("/backup/save", { method: "POST", body: body });
    },

    list: function (sessionId) {
      if (!SESSION_RE.test(String(sessionId || ""))) return Promise.resolve({ ok: false, skipped: true, error: "no_session" });
      return jsonFetch("/backup/list?session_id=" + encodeURIComponent(sessionId), { method: "GET" }).then(function (r) {
        if (r.ok && !Array.isArray(r.snapshots)) r.snapshots = [];
        return r;
      });
    },

    get: function (sessionId, id) {
      if (!SESSION_RE.test(String(sessionId || ""))) return Promise.resolve({ ok: false, skipped: true, error: "no_session" });
      if (!SNAPSHOT_ID_RE.test(String(id || ""))) return Promise.resolve({ ok: false, error: "bad_id" });
      return jsonFetch("/backup/get?session_id=" + encodeURIComponent(sessionId) + "&id=" + encodeURIComponent(id), { method: "GET" });
    }
  };
})();
