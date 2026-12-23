describe('Nozo Background Script', () => {
    let onMessage;

    beforeEach(() => {
        jest.resetModules();
        global.chrome = {
            runtime: {
                onInstalled: { addListener: jest.fn() },
                onMessage: { addListener: jest.fn() }
            },
            tabs: { create: jest.fn().mockResolvedValue({}) }
        };
        require('../../background');
        onMessage = chrome.runtime.onMessage.addListener.mock.calls[0][0];
    });

    afterEach(() => {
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
});
