/* =========================================================================
   FINN TOEIC — BỘ NHỚ ĐỆM TỐC ĐỘ CAO (INDEXEDDB + FALLBACK AN TOÀN)
   Hỗ trợ lưu trữ hàng chục nghìn từ vựng & câu hỏi không giới hạn 5MB như localStorage
   ========================================================================= */
const FINN_IDB_NAME = "finn_toeic_instant_cache_v1";
const FINN_IDB_STORE = "bundles";
const FINN_IDB_VOCAB_KEY = "vocab_bundle_v1";
const FINN_IDB_PRACTICE_KEY = "practice_bundle_v1";

let _finnDbPromise = null;

function openFinnCacheDB() {
  if (_finnDbPromise) return _finnDbPromise;
  _finnDbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(FINN_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FINN_IDB_STORE)) {
          db.createObjectStore(FINN_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return _finnDbPromise;
}

async function finnCacheGet(key) {
  const db = await openFinnCacheDB();
  if (db) {
    try {
      return await new Promise((resolve) => {
        const tx = db.transaction(FINN_IDB_STORE, "readonly");
        const store = tx.objectStore(FINN_IDB_STORE);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      // Fallback bên dưới
    }
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

async function finnCacheSet(key, value) {
  const db = await openFinnCacheDB();
  if (db) {
    try {
      const ok = await new Promise((resolve) => {
        const tx = db.transaction(FINN_IDB_STORE, "readwrite");
        const store = tx.objectStore(FINN_IDB_STORE);
        const req = store.put(value, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      });
      if (ok) return true;
    } catch (e) {
      // Fallback bên dưới
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

async function finnCacheDelete(key) {
  const db = await openFinnCacheDB();
  if (db) {
    try {
      await new Promise((resolve) => {
        const tx = db.transaction(FINN_IDB_STORE, "readwrite");
        tx.objectStore(FINN_IDB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {}
  }
  try {
    localStorage.removeItem(key);
  } catch (e) {}
}

/**
 * Chuyển đổi cache localStorage cũ (nếu có) sang IndexedDB và giải phóng bộ nhớ 5MB cho trình duyệt
 */
async function migrateLegacyLocalStorageCaches() {
  try {
    const legacyVocabRaw = localStorage.getItem(CACHE_KEY_DATA);
    if (legacyVocabRaw) {
      const parsedVocab = JSON.parse(legacyVocabRaw);
      const parsedFolders = JSON.parse(localStorage.getItem(CACHE_KEY_FOLDERS) || "[]");
      const savedAt = Number(localStorage.getItem(CACHE_KEY_TIME) || Date.now());
      if (Array.isArray(parsedVocab) && parsedVocab.length > 0) {
        const existing = await finnCacheGet(FINN_IDB_VOCAB_KEY);
        if (!existing) {
          await finnCacheSet(FINN_IDB_VOCAB_KEY, {
            vocab: parsedVocab,
            folders: Array.isArray(parsedFolders) ? parsedFolders : [],
            savedAt
          });
        }
      }
      localStorage.removeItem(CACHE_KEY_DATA);
      localStorage.removeItem(CACHE_KEY_FOLDERS);
      localStorage.removeItem(CACHE_KEY_TIME);
    }
    localStorage.removeItem("finn_toeic_vocab_cache_v4");
    localStorage.removeItem("finn_toeic_vocab_cache_time_v4");
  } catch (e) {}

  try {
    const legacyPracticeRaw = localStorage.getItem("finn_toeic_practice_cache_v1");
    if (legacyPracticeRaw) {
      const parsedQ = JSON.parse(legacyPracticeRaw);
      const savedAt = Number(localStorage.getItem("finn_toeic_practice_time_v1") || Date.now());
      if (Array.isArray(parsedQ) && parsedQ.length > 0) {
        const existingP = await finnCacheGet(FINN_IDB_PRACTICE_KEY);
        if (!existingP) {
          await finnCacheSet(FINN_IDB_PRACTICE_KEY, {
            questions: parsedQ,
            savedAt
          });
        }
      }
      localStorage.removeItem("finn_toeic_practice_cache_v1");
      localStorage.removeItem("finn_toeic_practice_time_v1");
    }
  } catch (e) {}
}