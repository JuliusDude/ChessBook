import { examples, type Repertoire } from './model.js';

export function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('chessbook', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('repertoires', { keyPath: 'id' });
      for (const repertoire of examples()) store.add(repertoire);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other ChessBook tabs and reload.'));
  });
}

export function readLibrary(db: IDBDatabase): Promise<Repertoire[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction('repertoires').objectStore('repertoires').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function writeRepertoire(db: IDBDatabase, fallback: Repertoire, edit: (rep: Repertoire) => void, create = false): Promise<Repertoire> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('repertoires', 'readwrite');
    const store = tx.objectStore('repertoires');
    const request = store.get(fallback.id);
    let updated: Repertoire;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        if (!request.result && !create) throw new Error('This repertoire was removed in another tab.');
        updated = request.result ?? structuredClone(fallback);
        edit(updated);
        updated.revision++;
        store.put(updated);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(updated);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Save was interrupted.'));
  });
}

export function deleteRepertoire(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('repertoires', 'readwrite');
    tx.objectStore('repertoires').delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Deletion was interrupted.'));
  });
}
