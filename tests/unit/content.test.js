/**
 * @jest-environment jsdom
 */

// Mock Chrome API
global.chrome = {
    storage: {
        sync: {
            get: jest.fn().mockResolvedValue({ dropZonePosition: 'bottom-center' }),
        },
    },
    runtime: {
        sendMessage: jest.fn().mockResolvedValue({ ok: true }),
        onMessage: {
            addListener: jest.fn(),
        },
    },
};

const { DEFAULT_SETTINGS, initNozo } = require('../../content');

describe('Nozo Content Script', () => {
    beforeEach(async () => {
        // Reset DOM
        document.body.innerHTML = '';
        jest.clearAllMocks();
        chrome.storage.sync.get.mockResolvedValue({ ...DEFAULT_SETTINGS });

        // Initialize
        await initNozo();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        // Clean up body
        document.body.innerHTML = '';
    });

    function sendRuntimeMessage(message, sendResponse) {
        const listenerCalls = chrome.runtime.onMessage.addListener.mock.calls;
        const listener = listenerCalls[listenerCalls.length - 1][0];
        return listener(message, undefined, sendResponse);
    }

    async function reinitializeWithSettings(settings) {
        document.body.innerHTML = '';
        chrome.runtime.onMessage.addListener.mockClear();
        chrome.storage.sync.get.mockResolvedValue({ ...DEFAULT_SETTINGS, ...settings });
        await initNozo();
    }

    function dispatchClick(target, options = {}) {
        const event = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            button: 0,
            ...options,
        });

        target.dispatchEvent(event);
        return event;
    }

    function dispatchKey(type, options = {}) {
        const event = new KeyboardEvent(type, {
            bubbles: true,
            cancelable: true,
            key: '',
            ...options,
        });

        document.dispatchEvent(event);
        return event;
    }

    const dispatchKeydown = (options) => dispatchKey('keydown', options);
    const dispatchKeyup = (options) => dispatchKey('keyup', options);

    test('injects overlay and drop zone into DOM', () => {
        expect(document.getElementById('nozo-overlay-container')).not.toBeNull();
        expect(document.getElementById('nozo-drop-zone')).not.toBeNull();
    });

    describe('Drag and Drop Mechanics', () => {
        test('activates drop zone on dragstart of a link', () => {
            jest.useFakeTimers();
            const dropZone = document.getElementById('nozo-drop-zone');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            const dragStartEvent = new Event('dragstart', { bubbles: true });
            // Mock dataTransfer prop
            Object.defineProperty(dragStartEvent, 'dataTransfer', {
                value: {
                    setData: jest.fn(),
                    effectAllowed: 'none'
                }
            });

            link.dispatchEvent(dragStartEvent);
            jest.runOnlyPendingTimers();

            expect(dropZone.classList.contains('active')).toBe(true);
            expect(dragStartEvent.dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'https://example.com/');
        });

        test('ignores dragstart of non-link elements', () => {
            const dropZone = document.getElementById('nozo-drop-zone');
            const div = document.createElement('div');
            document.body.appendChild(div);

            const dragStartEvent = new Event('dragstart', { bubbles: true });
            div.dispatchEvent(dragStartEvent);

            expect(dropZone.classList.contains('active')).toBe(false);
        });

        test('opens iframe on drop with valid URL', () => {
            const dropZone = document.getElementById('nozo-drop-zone');
            const overlay = document.getElementById('nozo-overlay-container');
            const iframe = document.getElementById('nozo-iframe');

            const dropEvent = new Event('drop', { bubbles: true });
            Object.defineProperty(dropEvent, 'dataTransfer', {
                value: {
                    getData: jest.fn((format) => {
                        if (format === 'text/plain') return 'https://example.com';
                        return '';
                    })
                }
            });

            // Simulate that we dragged something
            dropZone.classList.add('active');

            dropZone.dispatchEvent(dropEvent);

            expect(iframe.src).toBe('https://example.com/');
            expect(overlay.classList.contains('visible')).toBe(true);
            expect(dropZone.classList.contains('active')).toBe(false);
        });
    });

    describe('Alt+Click Quick Preview', () => {
        test('opens nozo on alt+click of a valid link', () => {
            const overlay = document.getElementById('nozo-overlay-container');
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            link.textContent = 'Example';
            document.body.appendChild(link);

            const clickEvent = new MouseEvent('click', {
                bubbles: true,
                altKey: true,
            });

            link.dispatchEvent(clickEvent);

            expect(iframe.src).toBe('https://example.com/');
            expect(overlay.classList.contains('visible')).toBe(true);
        });

        test('does not open on plain click (no alt)', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            link.textContent = 'Example';
            document.body.appendChild(link);

            const clickEvent = new MouseEvent('click', {
                bubbles: true,
                altKey: false,
            });

            link.dispatchEvent(clickEvent);

            expect(iframe.src).toBe('about:blank');
        });

        test('blocks unsafe URLs on alt+click', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'javascript:alert(1)';
            link.textContent = 'bad';
            document.body.appendChild(link);

            const clickEvent = new MouseEvent('click', {
                bubbles: true,
                altKey: true,
            });

            link.dispatchEvent(clickEvent);

            expect(iframe.src).toBe('about:blank');
        });
    });

    describe('Security Edge Cases', () => {
        test('handles javascript: URLs', () => {
            const dropZone = document.getElementById('nozo-drop-zone');
            const iframe = document.getElementById('nozo-iframe');

            const dropEvent = new Event('drop', { bubbles: true });
            Object.defineProperty(dropEvent, 'dataTransfer', {
                value: {
                    getData: jest.fn(() => 'javascript:alert(1)')
                }
            });

            dropZone.dispatchEvent(dropEvent);

            expect(iframe.src).toBe('about:blank');
        });
    });

    describe('Option-click Link Preview', () => {
        test('alt-click valid link opens Nozo', () => {
            const overlay = document.getElementById('nozo-overlay-container');
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            const clickEvent = dispatchClick(link, { altKey: true });

            expect(iframe.src).toBe('https://example.com/');
            expect(overlay.classList.contains('visible')).toBe(true);
            expect(clickEvent.defaultPrevented).toBe(true);
        });

        test('alt+meta click does not open Nozo', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            dispatchClick(link, { altKey: true, metaKey: true });

            expect(iframe.src).toBe('about:blank');
        });

        test('meta-click opens Nozo when configured', async () => {
            await reinitializeWithSettings({ linkPreviewModifier: 'meta' });

            const overlay = document.getElementById('nozo-overlay-container');
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            const clickEvent = dispatchClick(link, { metaKey: true });

            expect(iframe.src).toBe('https://example.com/');
            expect(overlay.classList.contains('visible')).toBe(true);
            expect(clickEvent.defaultPrevented).toBe(true);
        });

        test('alt-click does not open Nozo when meta modifier is configured', async () => {
            await reinitializeWithSettings({ linkPreviewModifier: 'meta' });

            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            const clickEvent = dispatchClick(link, { altKey: true });

            expect(iframe.src).toBe('about:blank');
            expect(clickEvent.defaultPrevented).toBe(false);
        });

        test('ctrl-click does not open Nozo', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            dispatchClick(link, { altKey: true, ctrlKey: true });

            expect(iframe.src).toBe('about:blank');
        });

        test('shift-click does not open Nozo', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            dispatchClick(link, { altKey: true, shiftKey: true });

            expect(iframe.src).toBe('about:blank');
        });

        test('middle click does not open Nozo', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            dispatchClick(link, { altKey: true, button: 1 });

            expect(iframe.src).toBe('about:blank');
        });

        test('nested element inside a link works', () => {
            const iframe = document.getElementById('nozo-iframe');
            const link = document.createElement('a');
            const span = document.createElement('span');
            link.href = 'https://example.com';
            span.textContent = 'Preview';
            link.appendChild(span);
            document.body.appendChild(link);

            dispatchClick(span, { altKey: true });

            expect(iframe.src).toBe('https://example.com/');
        });
    });

    describe('Overlay Keyboard Shortcuts', () => {
        test('pressing and releasing alt opens the visible preview in a new tab', () => {
            const overlay = document.getElementById('nozo-overlay-container');

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            const event = dispatchKeydown({ key: 'Alt', altKey: true });
            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
            dispatchKeyup({ key: 'Alt' });

            expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ action: 'openTab', url: 'https://example.com/' });
            expect(overlay.classList.contains('visible')).toBe(false);
            expect(event.defaultPrevented).toBe(true);
        });

        test('releasing alt after an alt-click does not expand the preview', () => {
            const link = document.createElement('a');
            link.href = 'https://example.com';
            document.body.appendChild(link);

            dispatchKeydown({ key: 'Alt', altKey: true });
            dispatchClick(link, { altKey: true });
            dispatchKeydown({ key: 'Alt', altKey: true, repeat: true });
            dispatchKeyup({ key: 'Alt' });

            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
            expect(document.getElementById('nozo-overlay-container').classList.contains('visible')).toBe(true);
        });

        test.each([
            ['another key', () => dispatchKeydown({ key: 'Tab', altKey: true })],
            ['a mouse press', () => document.dispatchEvent(new MouseEvent('mousedown'))],
            ['leaving the window', () => window.dispatchEvent(new Event('blur'))],
        ])('alt followed by %s does not expand the preview', (_name, interrupt) => {
            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            dispatchKeydown({ key: 'Alt', altKey: true });
            interrupt();
            dispatchKeyup({ key: 'Alt' });

            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
        });

        test('falls back to window.open when the background script does not answer', async () => {
            const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
            jest.spyOn(console, 'warn').mockImplementation(() => {});
            chrome.runtime.sendMessage.mockRejectedValueOnce(new Error('No receiver'));

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            sendRuntimeMessage({ action: 'expandNozo' });
            await Promise.resolve();
            await Promise.resolve();

            expect(openSpy).toHaveBeenCalledWith('https://example.com/', '_blank');
        });

        test('reopening right after closing keeps the new preview', () => {
            jest.useFakeTimers();

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            dispatchKeydown({ key: 'Escape' });
            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.org' });
            jest.advanceTimersByTime(1000);

            expect(document.getElementById('nozo-iframe').src).toBe('https://example.org/');
        });

        test('pressing alt with Nozo closed does not prevent default or open a tab', () => {
            const event = dispatchKeydown({ key: 'Alt', altKey: true });
            dispatchKeyup({ key: 'Alt' });

            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
            expect(event.defaultPrevented).toBe(false);
        });

        test('c copies the visible preview URL', async () => {
            const writeText = jest.fn().mockResolvedValue();
            const copyToast = document.getElementById('nozo-copy-toast');
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText },
            });

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            const event = dispatchKeydown({ key: 'c' });
            await Promise.resolve();
            await Promise.resolve();

            expect(writeText).toHaveBeenCalledWith('https://example.com/');
            expect(event.defaultPrevented).toBe(true);
            expect(copyToast.textContent).toBe('Link copied');
            expect(copyToast.classList.contains('visible')).toBe(true);
        });

        test('c with Nozo closed does not prevent default or copy', async () => {
            const writeText = jest.fn().mockResolvedValue();
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText },
            });

            const event = dispatchKeydown({ key: 'c' });
            await Promise.resolve();

            expect(writeText).not.toHaveBeenCalled();
            expect(event.defaultPrevented).toBe(false);
        });

        test('escape closes visible Nozo', () => {
            const overlay = document.getElementById('nozo-overlay-container');

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            const event = dispatchKeydown({ key: 'Escape' });

            expect(overlay.classList.contains('visible')).toBe(false);
            expect(event.defaultPrevented).toBe(true);
        });

        test('custom copy shortcut from storage is honored', async () => {
            await reinitializeWithSettings({
                copyPreviewShortcut: {
                    key: 'x',
                    altKey: false,
                    metaKey: false,
                    ctrlKey: true,
                    shiftKey: false
                }
            });
            const writeText = jest.fn().mockResolvedValue();
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText },
            });

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            const event = dispatchKeydown({ key: 'x', ctrlKey: true });
            await Promise.resolve();
            await Promise.resolve();

            expect(writeText).toHaveBeenCalledWith('https://example.com/');
            expect(event.defaultPrevented).toBe(true);
        });

        test('invalid preview URL is not opened, copied, or expanded', async () => {
            const writeText = jest.fn().mockResolvedValue();
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText },
            });

            sendRuntimeMessage({ action: 'openNozo', url: 'javascript:alert(1)' });
            dispatchKeydown({ key: 'Alt', altKey: true });
            dispatchKeyup({ key: 'Alt' });
            dispatchKeydown({ key: 'c' });
            await Promise.resolve();
            await Promise.resolve();

            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
            expect(writeText).not.toHaveBeenCalled();
            expect(document.getElementById('nozo-iframe').src).toBe('about:blank');
        });
    });

    describe('Runtime Message API', () => {
        test('openNozo message opens a valid URL', () => {
            const overlay = document.getElementById('nozo-overlay-container');
            const iframe = document.getElementById('nozo-iframe');

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });

            expect(iframe.src).toBe('https://example.com/');
            expect(overlay.classList.contains('visible')).toBe(true);
        });

        test('openNozo message rejects invalid URLs', () => {
            const iframe = document.getElementById('nozo-iframe');

            sendRuntimeMessage({ action: 'openNozo', url: 'javascript:alert(1)' });

            expect(iframe.src).toBe('about:blank');
        });

        test('openNozo message reports whether the preview opened', () => {
            const sendResponse = jest.fn();

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com/' }, sendResponse);
            expect(sendResponse).toHaveBeenLastCalledWith({ ok: true });

            sendRuntimeMessage({ action: 'openNozo', url: 'javascript:alert(1)' }, sendResponse);
            expect(sendResponse).toHaveBeenLastCalledWith({ ok: false });
        });

        test.each([
            ['_blank', false],
            ['_self', true],
            ['', true],
        ])('after a form with target "%s", openNozo answers %s', (target, ok) => {
            const sendResponse = jest.fn();
            const form = document.createElement('form');
            form.setAttribute('target', target);
            document.body.appendChild(form);

            form.dispatchEvent(new Event('submit', { bubbles: true }));
            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com/' }, sendResponse);

            expect(sendResponse).toHaveBeenCalledWith({ ok });
        });

        test('closeNozo message hides the overlay', () => {
            const overlay = document.getElementById('nozo-overlay-container');

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            sendRuntimeMessage({ action: 'closeNozo' });

            expect(overlay.classList.contains('visible')).toBe(false);
        });

        test('expandNozo message opens the current URL in a new tab', () => {
            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            sendRuntimeMessage({ action: 'expandNozo' });

            expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ action: 'openTab', url: 'https://example.com/' });
        });

        test('copyNozoUrl message copies the current URL', async () => {
            const writeText = jest.fn().mockResolvedValue();
            const sendResponse = jest.fn();
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText },
            });

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            const handledAsync = sendRuntimeMessage({ action: 'copyNozoUrl' }, sendResponse);
            await Promise.resolve();
            await Promise.resolve();

            expect(handledAsync).toBe(true);
            expect(writeText).toHaveBeenCalledWith('https://example.com/');
            expect(sendResponse).toHaveBeenCalledWith({ ok: true });
        });

        test('malformed messages are ignored', () => {
            expect(() => {
                sendRuntimeMessage(null);
                sendRuntimeMessage({});
            }).not.toThrow();
        });
    });
});
