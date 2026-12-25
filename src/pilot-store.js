// Незаконченная разметка пилота в этом браузере (IndexedDB), чтобы закрытая вкладка не стёрла работу.
// Снимков здесь нет. Записи только добавляются: изменить готовую разметку нельзя, удалить можно только всю работу исполнителя сразу.

const DB = 'hemavision-pilot', STORE = 'marks';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally { db.close(); }
}

/** add, а не put: вторая запись с тем же ключом — ошибка, а не замена. */
export const addMark = (rec) => tx('readwrite', (s) => s.add(rec));
export const listMarks = () => tx('readonly', (s) => s.getAll());
export const deleteMarks = (keys) => tx('readwrite', (s) => { let r; for (const k of keys) r = s.delete(k); return r; });
