// Nozo Content Script

// Cross-browser storage API
const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

const DEFAULT_SETTINGS = {
    dropZonePosition: 'bottom-center',
    linkPreviewModifier: 'alt',
    openPreviewShortcut: {
        key: 'Alt',
        altKey: true,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false
    },
    copyPreviewShortcut: {
        key: 'c',
        altKey: false,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false
    },
    closePreviewShortcut: {
        key: 'Escape',
        altKey: false,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false
    }
};

const MODIFIER_KEYS = ['Alt', 'Control', 'Meta', 'Shift'];

let activeNozoInstanceId = 0;

async function loadSettings() {
    try {
        const result = await storage.sync.get(DEFAULT_SETTINGS);
        return {
            ...DEFAULT_SETTINGS,
            ...result,
            openPreviewShortcut: normalizeShortcut(result.openPreviewShortcut, DEFAULT_SETTINGS.openPreviewShortcut),
            copyPreviewShortcut: normalizeShortcut(result.copyPreviewShortcut, DEFAULT_SETTINGS.copyPreviewShortcut),
            closePreviewShortcut: normalizeShortcut(result.closePreviewShortcut, DEFAULT_SETTINGS.closePreviewShortcut)
        };
    } catch (err) {
        console.warn('Nozo: Could not load settings, using defaults', err);
        return DEFAULT_SETTINGS;
    }
}

function normalizeShortcut(shortcut, fallback) {
    if (!shortcut || typeof shortcut.key !== 'string') {
        return { ...fallback };
    }

    return {
        key: shortcut.key,
        altKey: Boolean(shortcut.altKey),
        metaKey: Boolean(shortcut.metaKey),
        ctrlKey: Boolean(shortcut.ctrlKey),
        shiftKey: Boolean(shortcut.shiftKey)
    };
}

function normalizeKey(key) {
    return key.length === 1 ? key.toLowerCase() : key;
}

function matchesShortcut(event, shortcut) {
    const normalizedShortcut = normalizeShortcut(shortcut, {});

    if (typeof normalizedShortcut.key !== 'string') {
        return false;
    }

    const keyMatches = MODIFIER_KEYS.includes(normalizedShortcut.key) ?
        MODIFIER_KEYS.includes(event.key) :
        normalizeKey(event.key) === normalizeKey(normalizedShortcut.key);

    return keyMatches &&
        event.altKey === normalizedShortcut.altKey &&
        event.metaKey === normalizedShortcut.metaKey &&
        event.ctrlKey === normalizedShortcut.ctrlKey &&
        event.shiftKey === normalizedShortcut.shiftKey;
}

function matchesModifier(event, modifier) {
    switch (modifier) {
        case 'alt':
            return event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey;
        case 'meta':
            return event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey;
        case 'ctrl':
            return event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
        case 'shift':
            return event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey;
        default:
            return false;
    }
}

async function initNozo() {
    if (document.getElementById('nozo-overlay-container')) {
        return;
    }

    const instanceId = activeNozoInstanceId + 1;
    activeNozoInstanceId = instanceId;
    const isCurrentInstance = () => instanceId === activeNozoInstanceId;

    const positionEntireWindow = 'entire-window';
    const settings = await loadSettings();

    // Build overlay container
    const overlayContainer = document.createElement('div');
    overlayContainer.id = 'nozo-overlay-container';

    const wrapper = document.createElement('div');
    wrapper.id = 'nozo-wrapper';
    wrapper.tabIndex = -1;

    const controls = document.createElement('div');
    controls.id = 'nozo-controls';

    const maxBtn = document.createElement('button');
    maxBtn.className = 'nozo-btn nozo-maximize-btn';
    maxBtn.title = 'Open in New Tab';
    maxBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'nozo-btn nozo-close-btn';
    closeBtn.title = 'Close';
    closeBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'nozo-btn nozo-copy-btn';
    copyBtn.title = 'Copy URL';
    const copyIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
    const checkIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    copyBtn.innerHTML = copyIcon;

    const copyToast = document.createElement('div');
    copyToast.id = 'nozo-copy-toast';
    copyToast.setAttribute('role', 'status');
    copyToast.setAttribute('aria-live', 'polite');
    copyToast.textContent = 'Link copied';

    controls.appendChild(maxBtn);
    controls.appendChild(closeBtn);
    controls.appendChild(copyBtn);
    controls.appendChild(copyToast);

    const modal = document.createElement('div');
    modal.id = 'nozo-modal';

    const iframe = document.createElement('iframe');
    iframe.id = 'nozo-iframe';
    iframe.src = 'about:blank';

    modal.appendChild(iframe);
    wrapper.appendChild(controls);
    wrapper.appendChild(modal);
    overlayContainer.appendChild(wrapper);

    const dropZone = document.createElement('div');
    dropZone.id = 'nozo-drop-zone';
    dropZone.className = `nozo-position-${settings.dropZonePosition}`;
    dropZone.textContent = 'Drop here to Nozo';

    document.body.appendChild(overlayContainer);
    document.body.appendChild(dropZone);

    const overlay = overlayContainer;
    let copyToastTimer = null;
    let closeTimer = null;
    let modifierShortcutArmed = false;

    function isValidPreviewUrl(url) {
        if (!url) {
            return false;
        }

        try {
            const previewUrl = new URL(url);
            return previewUrl.protocol === 'http:' || previewUrl.protocol === 'https:';
        } catch {
            return false;
        }
    }

    function openNozo(url) {
        if (!isValidPreviewUrl(url)) {
            return false;
        }

        clearTimeout(closeTimer);
        iframe.src = url;
        overlay.classList.add('visible');
        // Parent-page shortcuts can be missed from cross-origin iframes, so focus
        // the overlay when opening without adding a full focus trap in this step.
        wrapper.focus({ preventScroll: true });
        return true;
    }

    function getPreviewableAnchor(target) {
        if (!target || typeof target.closest !== 'function') {
            return null;
        }

        const anchor = target.closest('a[href]');
        if (!anchor || !isValidPreviewUrl(anchor.href)) {
            return null;
        }

        return anchor;
    }

    function closeNozo() {
        overlay.classList.remove('visible');
        clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
            iframe.src = 'about:blank';
        }, 350);
    }

    function expandNozo() {
        if (!isValidPreviewUrl(iframe.src)) {
            return false;
        }

        openTab(iframe.src);
        closeNozo();
        return true;
    }

    async function openTab(url) {
        // Popup blockers can stop window.open, so ask the background script first.
        try {
            const response = await runtime.sendMessage({ action: 'openTab', url });
            if (response && response.ok) {
                return;
            }
        } catch (err) {
            console.warn('Nozo: Could not open a tab from the background script', err);
        }

        window.open(url, '_blank');
    }

    function showCopyToast() {
        copyToast.classList.add('visible');

        if (copyToastTimer) {
            clearTimeout(copyToastTimer);
        }

        copyToastTimer = setTimeout(() => {
            copyToast.classList.remove('visible');
            copyToastTimer = null;
        }, 1500);
    }

    async function copyNozoUrl() {
        if (!isValidPreviewUrl(iframe.src)) {
            return false;
        }

        try {
            await navigator.clipboard.writeText(iframe.src);
            copyBtn.innerHTML = checkIcon;
            copyBtn.classList.add('copied');
            showCopyToast();
            setTimeout(() => {
                copyBtn.innerHTML = copyIcon;
                copyBtn.classList.remove('copied');
            }, 1500);
            return true;
        } catch (err) {
            console.error('Nozo: Failed to copy URL', err);
            return false;
        }
    }

    function toggleNozo(url) {
        if (overlay.classList.contains('visible')) {
            closeNozo();
            return true;
        }

        return openNozo(url);
    }

    overlay.addEventListener('click', (e) => {
        if (!isCurrentInstance()) {
            return;
        }

        if (e.target === overlay) closeNozo();
    });

    closeBtn.addEventListener('click', closeNozo);

    maxBtn.addEventListener('click', expandNozo);

    copyBtn.addEventListener('click', copyNozoUrl);

    document.addEventListener('click', (event) => {
        if (!isCurrentInstance()) {
            return;
        }

        if (
            !matchesModifier(event, settings.linkPreviewModifier) ||
            event.defaultPrevented ||
            event.button !== 0 ||
            !document.body.contains(overlay)
        ) {
            return;
        }

        const anchor = getPreviewableAnchor(event.target);
        if (!anchor) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        openNozo(anchor.href);
    }, true);

    document.addEventListener('keydown', (event) => {
        if (!isCurrentInstance()) {
            return;
        }

        if (!overlay.classList.contains('visible')) {
            return;
        }

        // Holding Alt after an Alt-click auto-repeats on Windows and Linux.
        if (event.repeat && MODIFIER_KEYS.includes(event.key)) {
            return;
        }

        modifierShortcutArmed = false;

        if (matchesShortcut(event, settings.openPreviewShortcut)) {
            event.preventDefault();
            event.stopPropagation();
            // A modifier on its own runs on release, so Alt+Tab and similar don't trigger it.
            if (MODIFIER_KEYS.includes(event.key)) {
                modifierShortcutArmed = true;
            } else {
                expandNozo();
            }
            return;
        }

        if (matchesShortcut(event, settings.copyPreviewShortcut)) {
            event.preventDefault();
            event.stopPropagation();
            copyNozoUrl();
            return;
        }

        if (matchesShortcut(event, settings.closePreviewShortcut)) {
            event.preventDefault();
            event.stopPropagation();
            closeNozo();
        }
    }, true);

    document.addEventListener('keyup', (event) => {
        if (!isCurrentInstance() || !modifierShortcutArmed || !MODIFIER_KEYS.includes(event.key)) {
            return;
        }

        modifierShortcutArmed = false;
        if (overlay.classList.contains('visible')) {
            event.preventDefault();
            event.stopPropagation();
            expandNozo();
        }
    }, true);

    const disarmModifierShortcut = () => {
        modifierShortcutArmed = false;
    };
    document.addEventListener('mousedown', disarmModifierShortcut, true);
    window.addEventListener('blur', disarmModifierShortcut);

    // Chromium reports GET and redirected form submissions as plain links, so
    // remember forms that open a new tab and keep their result there.
    let newTabFormTimer = null;

    document.addEventListener('submit', (event) => {
        const target = (event.submitter && event.submitter.getAttribute('formtarget')) || event.target.getAttribute('target');
        if (!target || ['_self', '_parent', '_top'].includes(target.toLowerCase())) {
            return;
        }

        clearTimeout(newTabFormTimer);
        newTabFormTimer = setTimeout(() => {
            newTabFormTimer = null;
        }, 15000);
    }, true);

    let draggedLink = null;

    document.addEventListener('dragstart', (e) => {
        if (!isCurrentInstance()) {
            return;
        }

        let target = e.target;
        if (target.nodeType === 3) target = target.parentNode;

        const anchor = target.closest('a');

        if (anchor && anchor.href) {
            setTimeout(() => {
                draggedLink = anchor.href;
                dropZone.classList.add('active');

                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData('text/plain', anchor.href);
                e.dataTransfer.setData('text/uri-list', anchor.href);
            }, settings.dropZonePosition === positionEntireWindow ? 100 : 0);
        }
    });

    document.addEventListener('dragend', () => {
        if (!isCurrentInstance()) {
            return;
        }

        setTimeout(() => {
            draggedLink = null;
            if (dropZone) {
                dropZone.classList.remove('active');
                dropZone.classList.remove('hovered');
            }
        }, 100);
    });

    dropZone.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dropZone.classList.add('hovered');
    });

    dropZone.addEventListener('dragleave', (e) => {
        if (e.relatedTarget && !dropZone.contains(e.relatedTarget)) {
            dropZone.classList.remove('hovered');
        }
    });

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('active');
        dropZone.classList.remove('hovered');

        const url = draggedLink || e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('URL') || e.dataTransfer.getData('text/plain');

        if (!openNozo(url)) {
            console.warn('Nozo: Blocked potentially unsafe URL:', url);
        }

        draggedLink = null;
    });

    // Provide global for E2E testing if needed
    window.openNozo = openNozo;

    const runtime = typeof browser !== 'undefined' ? browser.runtime : typeof chrome !== 'undefined' ? chrome.runtime : null;
    if (runtime && runtime.onMessage) {
        runtime.onMessage.addListener((request, _sender, sendResponse) => {
            try {
                switch (request && request.action) {
                    case 'openNozo': {
                        // Browsers block http: frames on https: pages.
                        const blocked = location.protocol === 'https:' && String(request.url).startsWith('http:');
                        const ok = !blocked && !newTabFormTimer && openNozo(request.url);
                        if (sendResponse) {
                            sendResponse({ ok });
                        }
                        break;
                    }
                    case 'closeNozo':
                        closeNozo();
                        break;
                    case 'expandNozo':
                        expandNozo();
                        break;
                    case 'copyNozoUrl':
                        copyNozoUrl().then((ok) => {
                            if (sendResponse) {
                                sendResponse({ ok });
                            }
                        });
                        return true;
                    case 'toggleNozo':
                        toggleNozo(request.url);
                        break;
                    default:
                        break;
                }
            } catch (err) {
                console.error('Nozo: Failed to handle runtime message', err);
            }
        });
    }
}

// Export for testing or auto-run
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { initNozo, DEFAULT_SETTINGS, matchesModifier, matchesShortcut, normalizeShortcut };
} else {
    initNozo();
}
