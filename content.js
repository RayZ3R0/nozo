// Nozo Content Script

// Cross-browser storage API
const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

const DEFAULT_POSITION = 'bottom-center';

async function loadDropZonePosition() {
    try {
        const result = await storage.sync.get({ dropZonePosition: DEFAULT_POSITION });
        return result.dropZonePosition || DEFAULT_POSITION;
    } catch (err) {
        console.warn('Nozo: Could not load settings, using defaults', err);
        return DEFAULT_POSITION;
    }
}

async function initNozo() {
    if (document.getElementById('nozo-overlay-container')) {
        return;
    }

    const positionEntireWindow = 'entire-window';
    // Load user settings
    const dropZonePosition = await loadDropZonePosition();

    // Build overlay container
    const overlayContainer = document.createElement('div');
    overlayContainer.id = 'nozo-overlay-container';

    const wrapper = document.createElement('div');
    wrapper.id = 'nozo-wrapper';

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

    controls.appendChild(maxBtn);
    controls.appendChild(closeBtn);
    controls.appendChild(copyBtn);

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
    dropZone.className = `nozo-position-${dropZonePosition}`;
    dropZone.textContent = 'Drop here to Nozo';

    document.body.appendChild(overlayContainer);
    document.body.appendChild(dropZone);

    const overlay = overlayContainer;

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

        iframe.src = url;
        overlay.classList.add('visible');
        return true;
    }

    function closeNozo() {
        overlay.classList.remove('visible');
        setTimeout(() => {
            iframe.src = 'about:blank';
        }, 350);
    }

    function expandNozo() {
        if (!isValidPreviewUrl(iframe.src)) {
            return false;
        }

        window.open(iframe.src, '_blank');
        closeNozo();
        return true;
    }

    async function copyNozoUrl() {
        if (!isValidPreviewUrl(iframe.src)) {
            return false;
        }

        try {
            await navigator.clipboard.writeText(iframe.src);
            copyBtn.innerHTML = checkIcon;
            copyBtn.classList.add('copied');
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
        if (e.target === overlay) closeNozo();
    });

    closeBtn.addEventListener('click', closeNozo);

    maxBtn.addEventListener('click', expandNozo);

    copyBtn.addEventListener('click', copyNozoUrl);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay.classList.contains('visible')) {
            closeNozo();
        }
    });

    let draggedLink = null;

    document.addEventListener('dragstart', (e) => {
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
            }, dropZonePosition === positionEntireWindow ? 100 : 0);
        }
    });

    document.addEventListener('dragend', () => {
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

    document.addEventListener('click', (e) => {
        if (!e.altKey) return;

        let target = e.target;
        if (target.nodeType === 3) target = target.parentNode;

        const anchor = target.closest('a');

        if (anchor && anchor.href && (anchor.href.startsWith('http://') || anchor.href.startsWith('https://'))) {
            e.preventDefault();
            openNozo(anchor.href);
        }
    });

    // Provide global for E2E testing if needed
    window.openNozo = openNozo;

    const runtime = typeof browser !== 'undefined' ? browser.runtime : typeof chrome !== 'undefined' ? chrome.runtime : null;
    if (runtime && runtime.onMessage) {
        runtime.onMessage.addListener((request, _sender, sendResponse) => {
            try {
                switch (request && request.action) {
                    case 'openNozo':
                        openNozo(request.url);
                        break;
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
    module.exports = { initNozo };
} else {
    initNozo();
}
