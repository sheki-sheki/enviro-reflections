(function (root) {
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  // Only allow http(s) URLs (blocks javascript: and data: links)
  function safeUrl(u) {
    try {
      const x = new URL(u);
      return ['http:', 'https:'].includes(x.protocol) ? x.href : null;
    } catch { return null; }
  }
  function parseTags(s) {
    return String(s || '').split(',').map((t) => t.trim()).filter(Boolean)
      .filter((t, i, a) => a.indexOf(t) === i).slice(0, 10);
  }
  function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || ''); }
  function safeFileName(n) { return String(n || 'file').replace(/[^\w.-]+/g, '_').slice(-80); }
  const api = { escapeHtml, safeUrl, parseTags, isValidEmail, safeFileName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Utils = api;
})(typeof window !== 'undefined' ? window : globalThis);
