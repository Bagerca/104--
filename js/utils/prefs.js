/* FILE: js/utils/prefs.js */
import { Store } from '../store.js';
import { Toast } from '../components/Toast.js';

// Надежная асинхронная обертка для IndexedDB.
// set() дожидается oncomplete транзакции — только так ловится QuotaExceededError.
const idb = {
getDb() {
return new Promise((resolve, reject) => {
if (!('indexedDB' in window)) {
reject(new Error('IndexedDB не поддерживается этим браузером'));
return;
}
const request = indexedDB.open('StudentHubDB', 1);
request.onupgradeneeded = e => {
const db = e.target.result;
if (!db.objectStoreNames.contains('store')) db.createObjectStore('store');
};
request.onsuccess = e => resolve(e.target.result);
request.onerror = e => reject(e.target.error);
});
},
async set(key, value) {
const db = await this.getDb();
return new Promise((resolve, reject) => {
const tx = db.transaction('store', 'readwrite');
tx.objectStore('store').put(value, key);
tx.oncomplete = () => { db.close(); resolve(); };
tx.onerror = () => { db.close(); reject(tx.error || new Error('Ошибка транзакции IndexedDB')); };
tx.onabort = () => { db.close(); reject(tx.error || new Error('Транзакция IndexedDB прервана')); };
});
},
async get(key) {
try {
const db = await this.getDb();
return await new Promise(resolve => {
const tx = db.transaction('store');
const req = tx.objectStore('store').get(key);
req.onsuccess = () => resolve(req.result);
req.onerror = () => resolve(null);
tx.oncomplete = () => db.close();
tx.onerror = () => { db.close(); resolve(null); };
});
} catch (error) {
console.warn('[PrefsManager] IndexedDB недоступен (get):', error);
return null;
}
},
async del(key) {
try {
const db = await this.getDb();
return await new Promise(resolve => {
const tx = db.transaction('store', 'readwrite');
tx.objectStore('store').delete(key);
tx.oncomplete = () => { db.close(); resolve(); };
tx.onerror = () => { db.close(); resolve(); };
tx.onabort = () => { db.close(); resolve(); };
});
} catch (error) {
console.warn('[PrefsManager] IndexedDB недоступен (del):', error);
}
}
};

export const PrefsManager = {
storageKey: 'sh_preferences',
adminKey: 'sh_admin_mode',
wallpaperKey: 'sh_wallpaper',

defaults: {
haptic: true,
particles: true,
subgroup: 'all',
navOrder: ['schedule', 'homework', 'group', 'events'], // 4 раздела (Игры удалены)
powerSave: false,
notifications: false
},

getPrefs() {
let saved = {};
try {
saved = JSON.parse(localStorage.getItem(this.storageKey) || '{}') || {};
} catch (error) {
console.warn('[PrefsManager] Поврежденные настройки в localStorage, используем значения по умолчанию:', error);
saved = {};
}

const merged = { ...this.defaults, ...saved };

// Санитизация порядка панелей: убираем удаленные разделы (games),
// неизвестные id и дубликаты; добавляем недостающие из defaults.
const allowed = this.defaults.navOrder;
const rawOrder = Array.isArray(saved.navOrder) ? saved.navOrder : [];
const cleaned = [...new Set(rawOrder.filter(id => allowed.includes(id)))];
const missing = allowed.filter(id => !cleaned.includes(id));
const finalOrder = [...cleaned, ...missing];

merged.navOrder = finalOrder;
if (JSON.stringify(finalOrder) !== JSON.stringify(rawOrder)) {
this.savePrefs(merged);
}
return merged;
},

savePrefs(newPrefs) {
try {
localStorage.setItem(this.storageKey, JSON.stringify(newPrefs));
} catch (error) {
console.warn('[PrefsManager] Не удалось сохранить настройки (localStorage):', error);
}
},

updatePref(key, value) {
const prefs = this.getPrefs();
prefs[key] = value;
this.savePrefs(prefs);
Store.updatePref(key, value); // Синхронизируем со Store
},

enableTempAdmin() {
sessionStorage.setItem('sh_temp_admin', 'true');
},

isAdmin() {
const isPerm = localStorage.getItem(this.adminKey) === 'true';
const isTemp = sessionStorage.getItem('sh_temp_admin') === 'true';
return isPerm || isTemp;
},

toggleAdmin() {
const isPerm = localStorage.getItem(this.adminKey) === 'true';
localStorage.setItem(this.adminKey, !isPerm ? 'true' : 'false');
return !isPerm;
},

vibrate(ms = 20) {
const prefs = this.getPrefs();
if (prefs.haptic && navigator.vibrate) navigator.vibrate(ms);
},

async hasWallpaper() {
const val = await idb.get(this.wallpaperKey);
return !!val;
},

async saveWallpaper(file, callback) {
const done = (ok) => { if (typeof callback === 'function') callback(ok); };

if (!file) { done(false); return; }

if (!file.type || !file.type.startsWith('image/')) {
console.warn('[PrefsManager] Отклонен файл неподдерживаемого типа:', file.type);
Toast.show('Выберите файл изображения.', 'warning', 3500);
done(false);
return;
}

const reader = new FileReader();

reader.onerror = () => {
console.error('[PrefsManager] Ошибка чтения файла обоев.');
Toast.show('Не удалось прочитать файл.', 'warning', 3500);
done(false);
};

reader.onload = (e) => {
const img = new Image();

img.onerror = () => {
console.error('[PrefsManager] Не удалось декодировать изображение обоев.');
Toast.show('Файл поврежден или не является изображением.', 'warning', 3500);
done(false);
};

img.onload = async () => {
try {
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d');
const MAX_WIDTH = 1080;
let width = img.width, height = img.height;
if (width > MAX_WIDTH) {
height *= MAX_WIDTH / width;
width = MAX_WIDTH;
}
canvas.width = width; canvas.height = height;
ctx.drawImage(img, 0, 0, width, height);
const base64 = canvas.toDataURL('image/webp', 0.6);

await idb.set(this.wallpaperKey, base64);
this.applySettingsToDOM();
done(true);
} catch (err) {
console.error('[PrefsManager] Ошибка сохранения обоев:', err);
await this.clearWallpaper();
const isQuota = !!err && (err.name === 'QuotaExceededError' || err.code === 22);
Toast.show(
isQuota
? 'Недостаточно памяти на устройстве. Освободите место и попробуйте снова.'
: 'Не удалось сохранить обои.',
'warning',
4500
);
done(false);
}
};

img.src = e.target.result;
};

reader.readAsDataURL(file);
},

async clearWallpaper() {
try {
await idb.del(this.wallpaperKey);
} catch (error) {
console.warn('[PrefsManager] Ошибка удаления обоев:', error);
}
this.applySettingsToDOM();
},

async requestNotificationPermission() {
if (!('Notification' in window)) return false;
const permission = await Notification.requestPermission();
return permission === 'granted';
},

sendLocalNotification(title, body) {
if (!('Notification' in window)) return;
const prefs = this.getPrefs();
if (!prefs.notifications || Notification.permission !== 'granted') return;

if ('serviceWorker' in navigator) {
navigator.serviceWorker.ready.then(reg => {
reg.showNotification(title, {
body: body,
icon: 'icons/icon.svg',
badge: 'icons/icon-mobile.svg',
vibrate: [200, 100, 200]
});
}).catch(error => console.warn('[PrefsManager] Ошибка показа уведомления:', error));
}
},

async applySettingsToDOM() {
const prefs = this.getPrefs();
const body = document.body;

if (prefs.powerSave) body.classList.add('power-save-mode');
else body.classList.remove('power-save-mode');

let wpImg = document.getElementById('app-wallpaper');
if (!wpImg) {
wpImg = document.createElement('img');
wpImg.id = 'app-wallpaper';
wpImg.alt = '';
wpImg.setAttribute('aria-hidden', 'true');
wpImg.decoding = 'async';
document.body.appendChild(wpImg);
}

const savedWp = await idb.get(this.wallpaperKey);
if (savedWp && !prefs.powerSave) {
wpImg.src = savedWp;
wpImg.style.opacity = '1';
body.classList.add('has-wallpaper');
} else {
wpImg.style.opacity = '0';
body.classList.remove('has-wallpaper');
}
}
};