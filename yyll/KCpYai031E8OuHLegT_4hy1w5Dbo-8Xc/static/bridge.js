(function () {
  "use strict";
  var origFetch = window.fetch.bind(window);
  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = ((init && init.method) || (typeof input === "object" && input.method) || "GET").toUpperCase();
    if (/(?:^|\/)api\/letter(?:\?|$)/.test(url) && (method === "PUT" || method === "PATCH")) {
      try {
        var body = JSON.parse((init && init.body) || "{}");
        var letter = body.letter || body;
        return Promise.resolve(jsonResponse({
          ok: true,
          letter: letter,
          updatedAt: new Date().toISOString(),
          localPreview: true
        }));
      } catch (e) {
        return Promise.resolve(jsonResponse({ ok: false, error: "本机预览保存失败" }, 400));
      }
    }
    if (/(?:^|\/)api\/uploads(?:\?|$)/.test(url) && method === "POST") {
      return Promise.resolve(jsonResponse({
        ok: false,
        error: "长期固定网页不支持直接传图；请在本机编辑器上传保存后，双击 publish.bat 一键更新"
      }, 400));
    }
    return origFetch(input, init);
  };
  window.addEventListener("DOMContentLoaded", function () {
    var t = document.getElementById("toast");
    if (!t) return;
    new MutationObserver(function () {
      if (t.textContent.indexOf("已经保存并同步到专属链接") === 0) {
        t.textContent = "已在当前页面预览修改（刷新恢复原信，永久更新请运行本机 publish.bat）";
      }
    }).observe(t, { childList: true, characterData: true, subtree: true });
  });
})();
