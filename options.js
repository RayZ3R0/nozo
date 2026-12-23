// Cross-browser API
const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

const DEFAULT_SETTINGS = {
    dropZonePosition: 'bottom-center',
    linkPreviewModifier: 'alt',
    focusedTabInterceptionEnabled: true,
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

let cancelRecording = null;

function getDefaultShortcut(settingKey) {
    switch (settingKey) {
        case 'openPreviewShortcut':
            return DEFAULT_SETTINGS.openPreviewShortcut;
        case 'copyPreviewShortcut':
            return DEFAULT_SETTINGS.copyPreviewShortcut;
        case 'closePreviewShortcut':
            return DEFAULT_SETTINGS.closePreviewShortcut;
        default:
            return null;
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

// Load saved settings
async function loadSettings() {
    try {
        const result = await storage.sync.get(DEFAULT_SETTINGS);
        const settings = {
            ...DEFAULT_SETTINGS,
            ...result,
            openPreviewShortcut: normalizeShortcut(result.openPreviewShortcut, DEFAULT_SETTINGS.openPreviewShortcut),
            copyPreviewShortcut: normalizeShortcut(result.copyPreviewShortcut, DEFAULT_SETTINGS.copyPreviewShortcut),
            closePreviewShortcut: normalizeShortcut(result.closePreviewShortcut, DEFAULT_SETTINGS.closePreviewShortcut)
        };

        const positionRadio = document.querySelector(`input[name="dropZonePosition"][value="${settings.dropZonePosition}"]`);
        if (positionRadio) {
            positionRadio.checked = true;
        }

        const modifierRadio = document.querySelector(`input[name="linkPreviewModifier"][value="${settings.linkPreviewModifier}"]`);
        if (modifierRadio) {
            modifierRadio.checked = true;
        }

        const focusedTabInterceptionCheckbox = document.getElementById('focusedTabInterceptionEnabled');
        if (focusedTabInterceptionCheckbox) {
            focusedTabInterceptionCheckbox.checked = settings.focusedTabInterceptionEnabled;
        }

        renderShortcut('openPreviewShortcut', settings.openPreviewShortcut);
        renderShortcut('copyPreviewShortcut', settings.copyPreviewShortcut);
        renderShortcut('closePreviewShortcut', settings.closePreviewShortcut);
    } catch (err) {
        console.error('Nozo: Failed to load settings', err);
    }
}

// Save settings
async function saveSettings(position) {
    return saveSetting('dropZonePosition', position);
}

async function saveSetting(key, value) {
    try {
        let payload;

        switch (key) {
            case 'dropZonePosition':
                payload = { dropZonePosition: value };
                break;
            case 'linkPreviewModifier':
                payload = { linkPreviewModifier: value };
                break;
            case 'focusedTabInterceptionEnabled':
                payload = { focusedTabInterceptionEnabled: value };
                break;
            case 'openPreviewShortcut':
                payload = { openPreviewShortcut: value };
                break;
            case 'copyPreviewShortcut':
                payload = { copyPreviewShortcut: value };
                break;
            case 'closePreviewShortcut':
                payload = { closePreviewShortcut: value };
                break;
            default:
                return;
        }

        await storage.sync.set(payload);
        showStatus('Settings saved!');
    } catch (err) {
        console.error('Nozo: Failed to save settings', err);
    }
}

function formatShortcut(shortcut) {
    const normalized = normalizeShortcut(shortcut, {});
    const parts = [];

    if (typeof normalized.key !== 'string') {
        return '';
    }

    if (normalized.metaKey) {
        parts.push('Command');
    }

    if (normalized.ctrlKey) {
        parts.push('Control');
    }

    if (normalized.altKey) {
        parts.push('Option / Alt');
    }

    if (normalized.shiftKey) {
        parts.push('Shift');
    }

    if (!MODIFIER_KEYS.includes(normalized.key)) {
        parts.push(normalized.key.length === 1 ? normalized.key.toUpperCase() : normalized.key);
    }

    return parts.join('+');
}

function renderShortcut(settingKey, shortcut) {
    const fallback = getDefaultShortcut(settingKey);
    if (!fallback) {
        return;
    }

    const normalizedShortcut = normalizeShortcut(shortcut, fallback);

    const button = document.querySelector(`[data-setting-key="${settingKey}"]`);
    if (button) {
        button.textContent = formatShortcut(normalizedShortcut);
        button.classList.remove('recording');
    }
}

function recordShortcut(settingKey, allowModifierOnly) {
    const button = document.querySelector(`[data-setting-key="${settingKey}"]`);
    if (!button) {
        return;
    }

    if (cancelRecording) {
        cancelRecording();
    }

    const previousLabel = button.textContent;
    let modifierShortcut = null;

    button.textContent = 'Press shortcut';
    button.classList.add('recording');

    const stop = () => {
        document.removeEventListener('keydown', onKeyDown, true);
        document.removeEventListener('keyup', onKeyUp, true);
        cancelRecording = null;
    };

    const save = async (shortcut) => {
        stop();
        renderShortcut(settingKey, shortcut);
        await saveSetting(settingKey, shortcut);
    };

    const onKeyDown = async (event) => {
        event.preventDefault();
        event.stopPropagation();

        const shortcut = {
            key: event.key,
            altKey: event.altKey,
            metaKey: event.metaKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey
        };

        if (!MODIFIER_KEYS.includes(event.key)) {
            await save(shortcut);
        } else if (allowModifierOnly) {
            // Wait for release, in case another key follows.
            modifierShortcut = shortcut;
        } else {
            button.textContent = 'Press a key';
        }
    };

    const onKeyUp = async (event) => {
        if (modifierShortcut && MODIFIER_KEYS.includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            await save(modifierShortcut);
        }
    };

    cancelRecording = () => {
        stop();
        button.textContent = previousLabel;
        button.classList.remove('recording');
    };

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);
}

async function resetShortcut(settingKey) {
    const fallback = getDefaultShortcut(settingKey);
    if (!fallback) {
        return;
    }

    if (cancelRecording) {
        cancelRecording();
    }

    const shortcut = { ...fallback };
    renderShortcut(settingKey, shortcut);
    await saveSetting(settingKey, shortcut);
}

// Show status message
function showStatus(message) {
    const status = document.getElementById('status');
    status.textContent = message;
    status.className = 'status show success';

    setTimeout(() => {
        status.className = 'status';
    }, 2000);
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();

    // Listen for radio changes
    const radios = document.querySelectorAll('input[name="dropZonePosition"]');
    radios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            saveSettings(e.target.value);
        });
    });

    const modifierRadios = document.querySelectorAll('input[name="linkPreviewModifier"]');
    modifierRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            saveSetting('linkPreviewModifier', e.target.value);
        });
    });

    const focusedTabInterceptionCheckbox = document.getElementById('focusedTabInterceptionEnabled');
    if (focusedTabInterceptionCheckbox) {
        focusedTabInterceptionCheckbox.addEventListener('change', (event) => {
            saveSetting('focusedTabInterceptionEnabled', event.target.checked);
        });
    }

    const shortcutButtons = document.querySelectorAll('[data-setting-key]');
    shortcutButtons.forEach(button => {
        button.addEventListener('click', () => {
            recordShortcut(button.dataset.settingKey, button.dataset.allowModifierOnly === 'true');
        });
    });

    const resetButtons = document.querySelectorAll('[data-reset-key]');
    resetButtons.forEach(button => {
        button.addEventListener('click', () => {
            resetShortcut(button.dataset.resetKey);
        });
    });
});

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        DEFAULT_SETTINGS,
        formatShortcut,
        loadSettings,
        recordShortcut,
        resetShortcut,
        saveSetting
    };
}
