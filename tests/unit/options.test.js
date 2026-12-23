/**
 * @jest-environment jsdom
 */

const fs = require('fs');
const path = require('path');

const optionsHtml = fs.readFileSync(path.join(__dirname, '../../options.html'), 'utf8');

describe('Nozo Options Page', () => {
    let options;
    let onReady;

    beforeEach(() => {
        jest.resetModules();
        document.documentElement.innerHTML = optionsHtml;
        global.chrome = {
            storage: {
                sync: {
                    get: jest.fn(),
                    set: jest.fn().mockResolvedValue(),
                },
            },
        };
        const addListener = jest.spyOn(document, 'addEventListener');
        options = require('../../options');
        onReady = addListener.mock.calls.find(([type]) => type === 'DOMContentLoaded')[1];
        addListener.mockRestore();
        chrome.storage.sync.get.mockResolvedValue({ ...options.DEFAULT_SETTINGS });
    });

    afterEach(() => {
        document.removeEventListener('DOMContentLoaded', onReady);
        jest.clearAllMocks();
        document.documentElement.innerHTML = '';
    });

    test('loads saved link preview modifier', async () => {
        chrome.storage.sync.get.mockResolvedValue({
            ...options.DEFAULT_SETTINGS,
            linkPreviewModifier: 'ctrl'
        });

        await options.loadSettings();

        expect(document.querySelector('input[name="linkPreviewModifier"][value="ctrl"]').checked).toBe(true);
    });

    test('loads disabled focused tab interception setting', async () => {
        chrome.storage.sync.get.mockResolvedValue({
            ...options.DEFAULT_SETTINGS,
            focusedTabInterceptionEnabled: false
        });

        await options.loadSettings();

        expect(document.getElementById('focusedTabInterceptionEnabled').checked).toBe(false);
    });

    test('loads saved drop zone position', async () => {
        chrome.storage.sync.get.mockResolvedValue({
            ...options.DEFAULT_SETTINGS,
            dropZonePosition: 'top-center'
        });

        await options.loadSettings();

        expect(document.querySelector('input[name="dropZonePosition"][value="top-center"]').checked).toBe(true);
    });

    test('saves changed link preview modifier', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await Promise.resolve();

        const radio = document.querySelector('input[name="linkPreviewModifier"][value="meta"]');
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));

        expect(chrome.storage.sync.set).toHaveBeenCalledWith({ linkPreviewModifier: 'meta' });
    });

    test('saves changed focused tab interception setting', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await Promise.resolve();

        const checkbox = document.getElementById('focusedTabInterceptionEnabled');
        checkbox.checked = false;
        checkbox.dispatchEvent(new Event('change', { bubbles: true }));

        expect(chrome.storage.sync.set).toHaveBeenCalledWith({ focusedTabInterceptionEnabled: false });
    });

    test('saves changed drop zone position', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await Promise.resolve();

        const radio = document.querySelector('input[name="dropZonePosition"][value="bottom-left"]');
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));

        expect(chrome.storage.sync.set).toHaveBeenCalledWith({ dropZonePosition: 'bottom-left' });
    });

    test('renders default shortcut labels', async () => {
        await options.loadSettings();

        expect(document.querySelector('[data-setting-key="openPreviewShortcut"]').textContent).toBe('Option / Alt');
        expect(document.querySelector('[data-setting-key="copyPreviewShortcut"]').textContent).toBe('C');
        expect(document.querySelector('[data-setting-key="closePreviewShortcut"]').textContent).toBe('Escape');
    });

    test('records and saves copy preview shortcut', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await options.loadSettings();

        document.querySelector('[data-setting-key="copyPreviewShortcut"]').click();
        document.dispatchEvent(new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'x',
            ctrlKey: true
        }));
        await Promise.resolve();

        expect(chrome.storage.sync.set).toHaveBeenCalledWith({
            copyPreviewShortcut: {
                key: 'x',
                altKey: false,
                metaKey: false,
                ctrlKey: true,
                shiftKey: false
            }
        });
        expect(document.querySelector('[data-setting-key="copyPreviewShortcut"]').textContent).toBe('Control+X');
    });

    test('resets shortcut to default', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await options.loadSettings();

        document.querySelector('[data-reset-key="copyPreviewShortcut"]').click();
        await Promise.resolve();

        expect(chrome.storage.sync.set).toHaveBeenCalledWith({
            copyPreviewShortcut: options.DEFAULT_SETTINGS.copyPreviewShortcut
        });
        expect(document.querySelector('[data-setting-key="copyPreviewShortcut"]').textContent).toBe('C');
    });

    function press(type, init) {
        document.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
    }

    test('records a modifier combination for the open shortcut', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await options.loadSettings();

        document.querySelector('[data-setting-key="openPreviewShortcut"]').click();
        press('keydown', { key: 'Control', ctrlKey: true });
        expect(chrome.storage.sync.set).not.toHaveBeenCalled();
        press('keydown', { key: 'Enter', ctrlKey: true });
        press('keyup', { key: 'Control' });

        expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
        expect(chrome.storage.sync.set).toHaveBeenCalledWith({
            openPreviewShortcut: { key: 'Enter', altKey: false, metaKey: false, ctrlKey: true, shiftKey: false }
        });
    });

    test('records a modifier on its own when it is released', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await options.loadSettings();

        document.querySelector('[data-setting-key="openPreviewShortcut"]').click();
        press('keydown', { key: 'Shift', shiftKey: true });
        press('keyup', { key: 'Shift' });

        expect(chrome.storage.sync.set).toHaveBeenCalledWith({
            openPreviewShortcut: { key: 'Shift', altKey: false, metaKey: false, ctrlKey: false, shiftKey: true }
        });
    });

    test('reset stops a running recording', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await options.loadSettings();

        document.querySelector('[data-setting-key="copyPreviewShortcut"]').click();
        document.querySelector('[data-reset-key="copyPreviewShortcut"]').click();
        press('keydown', { key: 'Tab' });

        expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
        expect(chrome.storage.sync.set).toHaveBeenCalledWith({
            copyPreviewShortcut: options.DEFAULT_SETTINGS.copyPreviewShortcut
        });
    });

    test('starting a second recording cancels the first', async () => {
        document.dispatchEvent(new Event('DOMContentLoaded'));
        await options.loadSettings();
        const copyButton = document.querySelector('[data-setting-key="copyPreviewShortcut"]');

        copyButton.click();
        document.querySelector('[data-setting-key="closePreviewShortcut"]').click();
        press('keydown', { key: 'q' });

        expect(copyButton.textContent).toBe('C');
        expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
        expect(Object.keys(chrome.storage.sync.set.mock.calls[0][0])).toEqual(['closePreviewShortcut']);
    });
});
