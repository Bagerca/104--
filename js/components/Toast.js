/* FILE: js/components/Toast.js */
/* =====================================================================
Глобальный компонент всплывающих уведомлений (Toast)
a11y: role="status" + aria-live="polite" — скринридеры озвучивают тосты.
===================================================================== */
import { getIcon } from '../utils/icons.js';

export const Toast = {
timeout: null,

show(message, type = 'info', duration = 3000) {
let toast = document.getElementById('system-toast');
if (!toast) {
toast = document.createElement('div');
toast.id = 'system-toast';
toast.setAttribute('role', 'status');
toast.setAttribute('aria-live', 'polite');
toast.setAttribute('aria-atomic', 'true');
document.body.appendChild(toast);
}

const iconMap = { offline: 'offline', warning: 'warning', success: 'success', info: 'success' };
const iconName = iconMap[type] || 'success';

// Формируем чистую разметку с использованием getIcon
toast.innerHTML = `
<div class="toast-content">
<div class="toast-icon" aria-hidden="true">
${getIcon(iconName, { size: 22 })}
</div>
<span class="toast-text"></span>
</div>
<button class="toast-close-btn" type="button" aria-label="Закрыть уведомление">
${getIcon('close', { size: 20 })}
</button>
`;

// Текст вставляем через textContent — защита от HTML-инъекций в сообщении
const textEl = toast.querySelector('.toast-text');
if (textEl) textEl.textContent = String(message ?? '');

toast.className = `toast-notification toast-${type} show`;

// Событие на крестик
const closeBtn = toast.querySelector('.toast-close-btn');
if (closeBtn) closeBtn.addEventListener('click', () => this.hide());

if (this.timeout) { clearTimeout(this.timeout); this.timeout = null; }

// Если duration = 0, уведомление висит бесконечно, пока не закроют
if (duration > 0) {
this.timeout = setTimeout(() => this.hide(), duration);
}
},

hide() {
if (this.timeout) { clearTimeout(this.timeout); this.timeout = null; }
const toast = document.getElementById('system-toast');
if (toast) toast.classList.remove('show');
}
};