describe('Nozo Background Script', () => {
    let onMessage;
    let background;
    let commit;

    beforeEach(() => {
        jest.resetModules();
        global.chrome = {
            runtime: {
                onInstalled: { addListener: jest.fn() },
                onMessage: { addListener: jest.fn() }
            },
            storage: { sync: { get: jest.fn().mockResolvedValue({ focusedTabInterceptionEnabled: true }) } },
            tabs: {
                create: jest.fn().mockResolvedValue({}),
                get: jest.fn(async (id) => ({ id, active: id === 2, windowId: 1 })),
                remove: jest.fn().mockResolvedValue(),
                sendMessage: jest.fn().mockResolvedValue({ ok: true }),
                update: jest.fn().mockResolvedValue()
            },
            webNavigation: {
                onCommitted: { addListener: jest.fn(), removeListener: jest.fn() },
                onCreatedNavigationTarget: { addListener: jest.fn() }
            }
        };
        background = require('../../background');
        commit = (details) => chrome.webNavigation.onCommitted.addListener.mock.calls[0][0]({
            tabId: 2,
            frameId: 0,
            url: 'https://example.com/',
            transitionType: 'link',
            ...details
        });
        onMessage = chrome.runtime.onMessage.addListener.mock.calls[0][0];
    });

    afterEach(() => {
        jest.useRealTimers();
        delete global.chrome;
    });

    const sender = { tab: { id: 7, index: 2, windowId: 3 } };

    test('openTab opens the preview next to its source tab', async () => {
        const sendResponse = jest.fn();

        expect(onMessage({ action: 'openTab', url: 'https://example.com/' }, sender, sendResponse)).toBe(true);
        await Promise.resolve();

        expect(chrome.tabs.create).toHaveBeenCalledWith({
            url: 'https://example.com/',
            windowId: 3,
            index: 3,
            openerTabId: 7
        });
        expect(sendResponse).toHaveBeenCalledWith({ ok: true });
    });

    test('openTab ignores unsafe URLs', () => {
        expect(onMessage({ action: 'openTab', url: 'javascript:alert(1)' }, sender, jest.fn())).toBe(false);
        expect(chrome.tabs.create).not.toHaveBeenCalled();
    });

    describe('focused new tabs', () => {
        const openTarget = () => background.handleCreatedNavigationTarget({ sourceTabId: 1, tabId: 2 });

        test('previews the page, closes the tab and returns to the source tab', async () => {
            const result = openTarget();
            commit();

            await expect(result).resolves.toBe(true);
            expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, { action: 'openNozo', url: 'https://example.com/' });
            expect(chrome.tabs.remove).toHaveBeenCalledWith(2);
            expect(chrome.tabs.update).toHaveBeenCalledWith(1, { active: true });
            expect(chrome.webNavigation.onCommitted.removeListener).toHaveBeenCalled();
        });

        test('ignores other tabs, subframes and blank pages while waiting', async () => {
            const result = openTarget();
            commit({ tabId: 9, url: 'https://other.example/' });
            commit({ frameId: 4, url: 'https://frame.example/' });
            commit({ url: 'about:blank' });
            commit();

            await result;
            expect(chrome.tabs.sendMessage.mock.calls).toEqual([[1, { action: 'openNozo', url: 'https://example.com/' }]]);
        });

        test.each([
            ['the setting is off', () => chrome.storage.sync.get.mockResolvedValue({ focusedTabInterceptionEnabled: false })],
            ['the tab is in the background', () => chrome.tabs.get.mockImplementation(async (id) => ({ id, active: false, windowId: 1 }))],
            ['the tab is a popup window', () => chrome.tabs.get.mockImplementation(async (id) => ({ id, active: true, windowId: id }))],
            ['the preview could not open', () => chrome.tabs.sendMessage.mockResolvedValue({ ok: false })],
            ['the page did not answer', () => chrome.tabs.sendMessage.mockResolvedValue(undefined)],
        ])('keeps the tab when %s', async (_name, arrange) => {
            arrange();
            const result = openTarget();
            commit();

            await expect(result).resolves.toBe(false);
            expect(chrome.tabs.remove).not.toHaveBeenCalled();
        });

        test('keeps a background tab that becomes active while loading', async () => {
            chrome.tabs.get.mockResolvedValueOnce({ id: 2, active: false, windowId: 1 });
            const result = openTarget();
            commit();

            await expect(result).resolves.toBe(false);
            expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
            expect(chrome.tabs.remove).not.toHaveBeenCalled();
        });

        test('keeps the tab for form submissions', async () => {
            const result = openTarget();
            commit({ transitionType: 'form_submit' });

            await expect(result).resolves.toBe(false);
            expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
            expect(chrome.tabs.remove).not.toHaveBeenCalled();
        });

        test('gives up on tabs that never load a page', async () => {
            jest.useFakeTimers();
            const result = openTarget();
            await jest.advanceTimersByTimeAsync(15000);

            await expect(result).resolves.toBe(false);
            expect(chrome.tabs.remove).not.toHaveBeenCalled();
        });
    });
});
