const RULE_ID = 1;

// Cross-browser compatibility API
const nativeAPI = typeof browser !== "undefined" ? browser : chrome;

const DEFAULT_SETTINGS = {
    focusedTabInterceptionEnabled: true
};

// Helper loop to handle both Promise (Firefox) and Callback (Chrome) behaviors if needed
// However, Chrome MV3 also supports promises for many APIs now.
// We'll stick to a clean async/await pattern where possible or a polyfill approach.

async function updateRules() {
    const rule = {
        id: RULE_ID,
        priority: 1,
        action: {
            type: "modifyHeaders",
            responseHeaders: [
                { header: "X-Frame-Options", operation: "remove" },
                { header: "Content-Security-Policy", operation: "remove" }
            ]
        },
        condition: {
            urlFilter: "*",
            resourceTypes: ["sub_frame"]
        }
    };

    console.log("Nozo: Header stripping rules active for sub_frames.");

    // Firefox 'browser' API returns a Promise. Chrome 'chrome' API usually requires a callback
    // but in MV3 many methods return a promise if callback is omitted.
    try {
        if (typeof browser !== "undefined") {
            await browser.declarativeNetRequest.updateDynamicRules({
                removeRuleIds: [RULE_ID],
                addRules: [rule]
            });
        } else {
            await chrome.declarativeNetRequest.updateDynamicRules({
                removeRuleIds: [RULE_ID],
                addRules: [rule]
            });
        }
    } catch (error) {
        console.error("Nozo: Failed to update rules", error);
    }
}

function isValidPreviewUrl(url) {
    if (!url) {
        return false;
    }

    try {
        const previewUrl = new URL(url);
        return previewUrl.protocol === "http:" || previewUrl.protocol === "https:";
    } catch {
        return false;
    }
}

// Resolves with the page a new tab loads, or null for form submissions, whose
// result can't be requested again, and for tabs that never load a page (downloads).
function waitForPageUrl(tabId, timeoutMs = 15000) {
    return new Promise((resolve) => {
        const finish = (url) => {
            clearTimeout(timeoutId);
            nativeAPI.webNavigation.onCommitted.removeListener(listener);
            resolve(url);
        };

        const listener = (details) => {
            if (details.tabId === tabId && details.frameId === 0 && isValidPreviewUrl(details.url)) {
                finish(details.transitionType === "form_submit" ? null : details.url);
            }
        };

        const timeoutId = setTimeout(() => finish(null), timeoutMs);
        nativeAPI.webNavigation.onCommitted.addListener(listener);
    });
}

async function handleCreatedNavigationTarget({ sourceTabId, tabId }) {
    // Do both right away: the page may load quickly, and a background tab must
    // stay a tab even if the user switches to it while it loads.
    const pageUrl = waitForPageUrl(tabId);
    const openedTab = await nativeAPI.tabs.get(tabId);
    if (!openedTab.active) {
        return false;
    }

    const settings = await nativeAPI.storage.sync.get(DEFAULT_SETTINGS);
    if (!settings.focusedTabInterceptionEnabled) {
        return false;
    }

    const url = await pageUrl;
    if (!url) {
        return false;
    }

    const targetTab = await nativeAPI.tabs.get(tabId);
    const sourceTab = await nativeAPI.tabs.get(sourceTabId);
    // Popup windows, such as sign-in dialogs, need to stay open.
    if (!targetTab.active || sourceTab.windowId !== targetTab.windowId) {
        return false;
    }

    const response = await nativeAPI.tabs.sendMessage(sourceTabId, { action: "openNozo", url });
    if (!response || !response.ok) {
        return false;
    }

    await nativeAPI.tabs.remove(tabId);
    await nativeAPI.tabs.update(sourceTabId, { active: true });
    return true;
}

nativeAPI.webNavigation.onCreatedNavigationTarget.addListener((details) => {
    handleCreatedNavigationTarget(details).catch((error) => {
        console.warn("Nozo: Failed to preview new tab", error);
    });
});

nativeAPI.runtime.onInstalled.addListener(() => {
    updateRules();
});

nativeAPI.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request || request.action !== "openTab" || !sender.tab || !isValidPreviewUrl(request.url)) {
        return false;
    }

    nativeAPI.tabs.create({
        url: request.url,
        windowId: sender.tab.windowId,
        index: sender.tab.index + 1,
        openerTabId: sender.tab.id
    }).then(() => sendResponse({ ok: true }), (error) => {
        console.warn("Nozo: Failed to open tab", error);
        sendResponse({ ok: false });
    });
    return true;
});

if (typeof module !== "undefined" && module.exports) {
    module.exports = { handleCreatedNavigationTarget };
}
