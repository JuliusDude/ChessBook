import { examples } from './model.js';
export function openLibrary() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('chessbook', 1);
        let expired = false;
        const timeout = setTimeout(() => {
            expired = true;
            reject(new Error('Timed out opening the repertoire database.'));
        }, 5000);
        function fail(error) {
            clearTimeout(timeout);
            expired = true;
            reject(error);
        }
        request.onupgradeneeded = () => {
            if (expired) {
                request.transaction?.abort();
                return;
            }
            const store = request.result.createObjectStore('repertoires', { keyPath: 'id' });
            for (const repertoire of examples())
                store.add(repertoire);
        };
        request.onsuccess = () => {
            clearTimeout(timeout);
            if (expired)
                request.result.close();
            else
                resolve(request.result);
        };
        request.onerror = () => fail(request.error ?? new Error('Could not open the repertoire database.'));
        request.onblocked = () => fail(new Error('Another ChessBook window is using the repertoire database.'));
    });
}
export function readLibrary(db) {
    return new Promise((resolve, reject) => {
        const request = db.transaction('repertoires').objectStore('repertoires').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}
export function writeRepertoire(db, fallback, edit, create = false) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('repertoires', 'readwrite');
        const store = tx.objectStore('repertoires');
        const request = store.get(fallback.id);
        let updated;
        let failure;
        request.onsuccess = () => {
            try {
                if (!request.result && !create)
                    throw new Error('This repertoire was removed in another tab.');
                updated = request.result ?? structuredClone(fallback);
                edit(updated);
                updated.revision++;
                store.put(updated);
            }
            catch (error) {
                failure = error;
                tx.abort();
            }
        };
        tx.oncomplete = () => resolve(updated);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Save was interrupted.'));
    });
}
export function deleteRepertoire(db, id) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('repertoires', 'readwrite');
        tx.objectStore('repertoires').delete(id);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Deletion was interrupted.'));
    });
}
