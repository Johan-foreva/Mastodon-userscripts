// ==UserScript==
// @name         Mastodon - threaded replies 3.0 (Deck / glitch-soc)
// @namespace    http://tampermonkey.net/
// @version      3.0
// @description  Threaded replies for Mastodon Deck
// @match        https://matthewdeanmartin.github.io/*
// @grant        none
// ==/UserScript==

'use strict';

// ============================================================
// CONFIGURATION
// ============================================================

const instanceURL = 'https://infosec.space';//location.origin;

const maxIndent = 10;
const debounceDelay = 180;

let accessToken = null;

try {
    const state = document.getElementById('initial-state');
    if (state) {
        accessToken = JSON.parse(state.textContent)?.meta?.access_token || null;
    }
} catch (e) {
    console.warn('[Threaded] Cannot read access token:', e);
}

// ============================================================
// STATE
// ============================================================

let lastColumn = null;
let columnParent = null;

let parentObserver = null;
let columnObserver = null;

let activeStatusId = null;
let activeColumn = null;

let replyMap = new Map();
let contextCache = new Map();

let lastAppliedRoot = null;
let lastAppliedNodes = new Map();

let pendingId = null;
let requestSequence = 0;

let debounceTimer = null;
let applying = false;

// ============================================================
// COLUMN DETECTION
// ============================================================

function getLastColumn() {
    const columns = document.querySelectorAll(
        'div[role="region"].column'
    );

    return columns.length
        ? columns[columns.length - 1]
        : null;
}

function isThreadColumn(column) {
    return !!column?.querySelector(
        '.detailed-status__wrapper'
    );
}

// ============================================================
// STATUS ID
// ============================================================

function extractStatusId(detailed) {
    const link = detailed.querySelector(
        'a.detailed-status__datetime'
    );

    if (!link) return null;

    const href = link.getAttribute('href');

    if (!href) return null;

    const match = href.match(/(\d+)(?:\/)?(?:[?#].*)?$/);

    return match ? match[1] : null;
}

// ============================================================
// OBSERVERS
// ============================================================

function scheduleColumnCheck(force = false) {
    clearTimeout(debounceTimer);

    debounceTimer = setTimeout(() => {
        checkThreadColumn(force);
    }, debounceDelay);
}

function bindColumn(column) {
    if (columnObserver) {
        columnObserver.disconnect();
        columnObserver = null;
    }

    activeColumn = column;
    lastAppliedRoot = null;
    lastAppliedNodes.clear();

    if (!column) {
        activeStatusId = null;
        replyMap.clear();
        return;
    }

    columnObserver = new MutationObserver(() => {
        if (!applying) {
            scheduleColumnCheck();
        }
    });

    columnObserver.observe(column, {
        childList: true,
        subtree: true
    });

    scheduleColumnCheck();
}

function refreshLastColumn() {
    const column = getLastColumn();

//    console.log('[Threaded DEBUG] refresh called');
//    console.log('[Threaded DEBUG] column found:', !!column);

    if (column === lastColumn) return;

//    console.log('[Threaded] Last column changed:', column);

    lastColumn = column;

    bindColumn(column);

    if (column?.parentElement !== columnParent) {
        columnParent = column?.parentElement || null;

        if (parentObserver) {
            parentObserver.disconnect();
            parentObserver = null;
        }

        if (columnParent) {
            parentObserver = new MutationObserver(() => {
                refreshLastColumn();
            });

            parentObserver.observe(columnParent, {
                childList: true,
                subtree: false
            });
        }
    }
}

// ============================================================
// API
// ============================================================

async function fetchContext(statusId, force = false) {
    if (!force && pendingId === statusId) return;

    if (!force && contextCache.has(statusId)) {
        applyContext(contextCache.get(statusId));
        return;
    }

    const sequence = ++requestSequence;
    pendingId = statusId;

//    console.log('[Threaded] Fetching context:', statusId);

    const headers = {
        Accept: 'application/json'
    };

    if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
    }

    try {
        const response = await fetch(
            `${instanceURL}/api/v1/statuses/${statusId}/context`,
            {
                method: 'GET',
                headers,
                credentials: 'same-origin'
            }
        );

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const json = await response.json();

        if (!Array.isArray(json.ancestors) ||
            !Array.isArray(json.descendants)) {
            throw new Error('Invalid context response');
        }

        if (sequence !== requestSequence) return;

        pendingId = null;

        contextCache.set(statusId, json);

        if (activeStatusId === statusId) {
            applyContext(json);
        }

    } catch (error) {
        if (sequence !== requestSequence) return;

        pendingId = null;

        console.error('[Threaded] API error:', error);
    }
}

// ============================================================
// TREE MODEL
// ============================================================

function buildTree(json, rootId) {
    replyMap.clear();

    const byId = new Map();
    const dates = new Map();

    for (const reply of json.descendants) {
        byId.set(reply.id, reply);
        dates.set(reply.id, Date.parse(reply.created_at) || 0);

        const parentId = reply.in_reply_to_id;

        if (!replyMap.has(parentId)) {
            replyMap.set(parentId, []);
        }

        replyMap.get(parentId).push(reply.id);
    }

    // Calculate depth independently of API array order.

    const depthMap = new Map();
    const visiting = new Set();

    function getDepth(id) {
        if (depthMap.has(id)) {
            return depthMap.get(id);
        }

        if (visiting.has(id)) {
            return null;
        }

        const reply = byId.get(id);

        if (!reply) return null;

        visiting.add(id);

        const parentId = reply.in_reply_to_id;

        let depth = null;

        if (parentId === rootId) {
            depth = 0;
        } else if (byId.has(parentId)) {
            const parentDepth = getDepth(parentId);

            if (parentDepth !== null) {
                depth = parentDepth + 1;
            }
        }

        visiting.delete(id);

        depthMap.set(id, depth);

        return depth;
    }

    let maxDepth = 0;

    for (const reply of json.descendants) {
        const depth = getDepth(reply.id);

        if (depth !== null) {
            maxDepth = Math.max(maxDepth, depth);
        }
    }

    // Sort siblings chronologically.

    for (const [parentId, children] of replyMap) {
        children.sort((a, b) => dates.get(a) - dates.get(b));
    }

    return {
        byId,
        depthMap,
        maxDepth
    };
}

// ============================================================
// COLOR GENERATION (OKLAB)
// ============================================================

function colorConvert(lab) {
    const L = Math.pow(
        lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2],
        3
    );

    const M = Math.pow(
        lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2],
        3
    );

    const S = Math.pow(
        lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2],
        3
    );

    const rgb = [
        4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
        -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
        -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S
    ];

    const toSrgb = c =>
        c > 0.0031308
            ? 1.055 * Math.pow(c, 1 / 2.4) - 0.055
            : 12.92 * c;

    return rgb.map(c =>
        Math.round(
            Math.max(0, Math.min(1, toSrgb(c))) * 255
        )
    );
}

function getRotatedColor(index, maxIndex) {
    const L = 0.68;
    const C = 0.12;

    const angle = 2 * Math.PI * index / (maxIndex + 1);

    const a = C * Math.cos(angle);
    const b = C * Math.sin(angle);

    const rgb = colorConvert([L, a, b]);

    return `rgb(${rgb.join(',')})`;
}

// ============================================================
// DOM HELPERS
// ============================================================

function getStatusMap(column) {
    const map = new Map();

    for (const status of column.querySelectorAll('.status[data-id]')) {
        map.set(status.dataset.id, status);
    }

    return map;
}

function captureDOM(root, descendants, statusMap) {
    const snapshot = new Map();

    for (const reply of descendants) {
        snapshot.set(reply.id, statusMap.get(reply.id) || null);
    }

    return {
        root,
        nodes: snapshot
    };
}

function isSameSnapshot(snapshot) {
    if (lastAppliedRoot !== snapshot.root) return false;

    if (lastAppliedNodes.size !== snapshot.nodes.size) {
        return false;
    }

    for (const [id, node] of snapshot.nodes) {
        if (lastAppliedNodes.get(id) !== node) {
            return false;
        }
    }

    return true;
}

// ============================================================
// TREE VISIBILITY
// ============================================================

function recursiveSetVisibility(id, displayProp) {
    if (!replyMap.has(id) || !activeColumn) return;

    for (const replyId of replyMap.get(id)) {
        const replyElement = activeColumn.querySelector(
            `.status[data-id="${replyId}"]`
        );

        if (!replyElement) continue;

        const wrapper = replyElement.parentElement;

        if (wrapper) {
            wrapper.style.display = displayProp;
        }

        if (!replyElement.classList.contains('tree-hidden')) {
            recursiveSetVisibility(replyId, displayProp);
        }
    }
}

// ============================================================
// COLLAPSE BUTTONS
// ============================================================

function buttonHover(ev) {
    ev.currentTarget.style.backgroundColor = 'rgb(128,128,128,0.15)';
    ev.currentTarget.style.fontSize = '12px';
}

function buttonExit(ev) {
    if (!ev.currentTarget.classList.contains('tree-hidden')) {
        ev.currentTarget.style.backgroundColor = '';
        ev.currentTarget.style.fontSize = '0px';
    }
}

function buttonClick(ev) {
    ev.stopPropagation();

    const button = ev.currentTarget;
    const status = button.previousElementSibling;

    if (!status) return;

    button.classList.toggle('tree-hidden');
    status.classList.toggle('tree-hidden');

    const hide = status.classList.contains('tree-hidden');
    const displayProp = hide ? 'none' : '';

    button.textContent = hide ? '▼' : '▲';

    recursiveSetVisibility(status.dataset.id, displayProp);

    for (const child of status.children) {
        if (
            !child.classList.contains('status__info') &&
            !child.classList.contains('status__line')
        ) {
            child.style.display = displayProp;
        }
    }
}

function addToggleButton(status) {
    const wrapper = status.parentElement;

    if (!wrapper) return;

    if (wrapper.querySelector(':scope > .thread-toggle')) {
        return;
    }

    const button = document.createElement('div');

    button.className = 'thread-toggle';
    button.textContent = '▲';

    Object.assign(button.style, {
        position: 'absolute',
        cursor: 'pointer',
        fontSize: '0px',
        right: '0',
        bottom: '0',
        width: '100%',
        textAlign: 'center',
        padding: '6px 0',
        lineHeight: '0px'
    });

    if (!wrapper.style.position) {
        wrapper.style.position = 'relative';
    }

    button.addEventListener('pointerenter', buttonHover);
    button.addEventListener('pointerout', buttonExit);
    button.addEventListener('click', buttonClick);

    wrapper.appendChild(button);
}

// ============================================================
// APPLY TREE TO DOM
// ============================================================

function applyContext(json) {
    if (!activeColumn || !isThreadColumn(activeColumn)) return;

    const detailed = activeColumn.querySelector(
        '.detailed-status__wrapper'
    );

    if (!detailed) return;

    const rootId = extractStatusId(detailed);

    if (!rootId) {
        console.warn('[Threaded] Cannot determine root status ID');
        return;
    }

    const itemList = activeColumn.querySelector('.item-list');

    if (!itemList) return;

    if (!json.descendants.length) {
//        console.log('[Threaded] No replies:', rootId);
        return;
    }

    const tree = buildTree(json, rootId);
    const statusMap = getStatusMap(activeColumn);

    const snapshot = captureDOM(
        detailed,
        json.descendants,
        statusMap
    );

    if (isSameSnapshot(snapshot)) {
        return;
    }

    if (applying) return;

    applying = true;

    try {
        const colorMap = new Map();

        for (let i = 0; i <= tree.maxDepth; i++) {
            colorMap.set(
                i,
                getRotatedColor(i, tree.maxDepth)
            );
        }

        // Reset original Mastodon indentation.

        for (const status of statusMap.values()) {
            status.style.marginInlineStart = '0';
            status.style.width = 'auto';
        }

        // Remove original status lines.

        for (const line of activeColumn.querySelectorAll('.status__line')) {
            line.style.display = 'none';
        }

        // Reorder replies in depth-first order.

        let lastPostElement = detailed.parentElement;

        function rearrangeReplies(postIds) {
            for (const postId of postIds || []) {
                const status = statusMap.get(postId);

                if (status) {
                    const wrapper = status.parentElement;
                    const item = wrapper?.parentElement;

                    if (wrapper && item && item.parentElement === itemList) {
                        if (lastPostElement.nextElementSibling !== item) {
                            lastPostElement.insertAdjacentElement(
                                'afterend',
                                item
                            );
                        }

                        lastPostElement = item;

                        const depth = tree.depthMap.get(postId);

                        if (depth !== null && depth !== undefined) {
                            wrapper.style.marginLeft =
                                `${maxIndent * Math.min(15, depth)}px`;

                            wrapper.style.borderLeft =
                                `5px solid ${colorMap.get(depth)}`;

                            addToggleButton(status);
                        }
                    }
                }

                if (replyMap.has(postId)) {
                    rearrangeReplies(replyMap.get(postId));
                }
            }
        }

        rearrangeReplies(replyMap.get(rootId));

        lastAppliedRoot = detailed;
        lastAppliedNodes = snapshot.nodes;

/*        console.log(
            '[Threaded] Applied:',
            rootId,
            'replies:',
            json.descendants.length,
            'DOM:',
            statusMap.size,
            'max depth:',
            tree.maxDepth
        ); */

    } catch (error) {
        console.error('[Threaded] DOM processing error:', error);
    } finally {
        applying = false;
    }
}

// ============================================================
// CHECK CURRENT COLUMN
// ============================================================

function checkThreadColumn(force = false) {
    if (!activeColumn || activeColumn !== lastColumn) return;

    if (!isThreadColumn(activeColumn)) {
        if (activeStatusId !== null) {
//            console.log('[Threaded] Column is not a thread');

            activeStatusId = null;
            replyMap.clear();

            lastAppliedRoot = null;
            lastAppliedNodes.clear();
        }

        return;
    }

    const detailed = activeColumn.querySelector(
        '.detailed-status__wrapper'
    );

    if (!detailed) return;

    const statusId = extractStatusId(detailed);

    if (!statusId) return;

    if (statusId !== activeStatusId) {
//        console.log('[Threaded] New thread:', statusId);

        activeStatusId = statusId;

        lastAppliedRoot = null;
        lastAppliedNodes.clear();
    }

    if (force) {
        fetchContext(statusId, true);
        return;
    }

    if (contextCache.has(statusId)) {
        applyContext(contextCache.get(statusId));
    } else {
        fetchContext(statusId);
    }
}

// ============================================================
// INITIALIZATION
// ============================================================
function init() {
    console.log('[Threaded] 3.0 started');

    let attempts = 0;
    const maxAttempts = 20;

    const timer = setInterval(() => {
        attempts++;

//        console.log(`[Threaded] Initial scan ${attempts}/${maxAttempts}`);

        refreshLastColumn();

        if (lastColumn) {
            clearInterval(timer);
//            console.log('[Threaded] Initial column found');
            return;
        }

        if (attempts >= maxAttempts) {
            clearInterval(timer);
            console.warn('[Threaded] Initial scan timed out');
        }
    }, 500);
}

document.addEventListener('keydown', ev => {
    if (ev.altKey && ev.code === 'KeyR') {
        ev.preventDefault();

//        console.log('[Threaded] Manual refresh');

        scheduleColumnCheck(true);
    }
});

init();