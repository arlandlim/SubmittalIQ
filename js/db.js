/* SubmittalIQ — local storage (IndexedDB). Everything stays on this device. */
(function () {
  const DB_NAME = 'submittaliq';
  const DB_VER = 2;
  const STORES = ['projects', 'docs', 'library', 'history', 'reviews'];
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((s) => {
          if (!db.objectStoreNames.contains(s)) {
            const os = db.createObjectStore(s, { keyPath: 'id' });
            if (s !== 'projects') os.createIndex('projectId', 'projectId', { unique: false });
          }
        });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }

  function tx(store, mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const os = t.objectStore(store);
      let result;
      Promise.resolve(fn(os)).then((r) => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }

  function reqP(r) {
    return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  }

  const DB = {
    uid(prefix) { return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
    put(store, obj) { return tx(store, 'readwrite', (os) => reqP(os.put(obj))); },
    get(store, id) { return tx(store, 'readonly', (os) => reqP(os.get(id))); },
    del(store, id) { return tx(store, 'readwrite', (os) => reqP(os.delete(id))); },
    all(store) { return tx(store, 'readonly', (os) => reqP(os.getAll())); },
    byProject(store, projectId) {
      return tx(store, 'readonly', (os) => reqP(os.index('projectId').getAll(projectId)));
    },
    async deleteProject(projectId) {
      for (const s of ['docs', 'library', 'history', 'reviews']) {
        const items = await DB.byProject(s, projectId);
        for (const it of items) await DB.del(s, it.id);
      }
      await DB.del('projects', projectId);
    },
    async exportAll() {
      const out = { app: 'SubmittalIQ', version: 1, exportedAt: new Date().toISOString() };
      for (const s of STORES) out[s] = await DB.all(s);
      return out;
    },
    async importAll(data, replace) {
      if (!data || data.app !== 'SubmittalIQ') throw new Error('This file is not a SubmittalIQ backup.');
      if (replace) {
        for (const s of STORES) { const items = await DB.all(s); for (const it of items) await DB.del(s, it.id); }
      }
      for (const s of STORES) for (const it of (data[s] || [])) await DB.put(s, it);
    }
  };

  /* Settings + API keys live in localStorage on this device only. */
  const SKEY = 'siq.settings.v1';
  const Settings = {
    defaults() {
      return {
        workspaceName: 'My Workspace',
        currentProjectId: null,
        theme: 'dark',
        tone: 'Informative / Objective (Neutral)',
        length: 'Standard',
        output: 'Direct answer',
        include: { clauses: true, pages: true, quotes: true, references: false, related: true, risks: false },
        model: 'search',
        reviewer: '',
        codes: { A: 'Approved', B: 'Approved as noted', C: 'Revise & resubmit', D: 'Rejected' },
        compareModels: [],
        maxExcerpts: 12,
        providers: {
          anthropic: { key: '', model: 'claude-sonnet-5-5' },
          openai: { key: '', model: 'gpt-6.1-terra' },
          gemini: { key: '', model: 'gemini-3.6-flash' },
          deepseek: { key: '', model: 'deepseek-flash' },
          perplexity: { key: '', model: 'sonar' },
          custom: { key: '', model: 'llama3.1', baseUrl: 'http://localhost:11434/v1', label: 'Local / custom' }
        }
      };
    },
    load() {
      const d = Settings.defaults();
      try {
        const s = JSON.parse(localStorage.getItem(SKEY) || '{}');
        const merged = Object.assign(d, s);
        merged.include = Object.assign(Settings.defaults().include, s.include || {});
        merged.providers = Settings.defaults().providers;
        Object.keys(merged.providers).forEach((k) => { merged.providers[k] = Object.assign(merged.providers[k], (s.providers || {})[k] || {}); });
        return merged;
      } catch (e) { return d; }
    },
    save(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ } }
  };

  window.DB = DB;
  window.Settings = Settings;
})();
