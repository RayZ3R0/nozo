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
        onMessage: {
            addListener: jest.fn(),
        },
    },
};

const { initNozo } = require('../../content');

describe('Nozo Content Script', () => {
    beforeEach(async () => {
        // Reset DOM
        document.body.innerHTML = '';
        jest.clearAllMocks();
        chrome.storage.sync.get.mockResolvedValue({ dropZonePosition: 'bottom-center' });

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

        test('closeNozo message hides the overlay', () => {
            const overlay = document.getElementById('nozo-overlay-container');

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            sendRuntimeMessage({ action: 'closeNozo' });

            expect(overlay.classList.contains('visible')).toBe(false);
        });

        test('expandNozo message opens the current URL in a new tab', () => {
            const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);

            sendRuntimeMessage({ action: 'openNozo', url: 'https://example.com' });
            sendRuntimeMessage({ action: 'expandNozo' });

            expect(openSpy).toHaveBeenCalledWith('https://example.com/', '_blank');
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
