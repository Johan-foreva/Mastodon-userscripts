// ==UserScript==
// @name         Mastodon Notes (Article DOM + API)
// @namespace    http://tampermonkey.net/
// @version      3.4
// @description  Per-account notes with article-based DOM detection
// @match        https://matthewdeanmartin.github.io/*
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';

    if (window.__gmNotesInit) return;
    window.__gmNotesInit = true;

    const LOG = '[GM Notes]';
    const STORAGE_PREFIX = 'mem_';
    const BUTTON_ID = 'gm-note-btn';
    const MENU_SELECTOR = 'nav.drawer__header';

    const memoryMap = {};

    // =====================
    // STORAGE
    // =====================

    function loadFromStorage() {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);

            if (key?.startsWith(STORAGE_PREFIX)) {
                memoryMap[key.slice(STORAGE_PREFIX.length)] =
                    localStorage.getItem(key) || '';
            }
        }
    }

    function save(acct, value) {
        if (!value) {
            delete memoryMap[acct];
            localStorage.removeItem(STORAGE_PREFIX + acct);
            return;
        }

        memoryMap[acct] = value;
        localStorage.setItem(STORAGE_PREFIX + acct, value);
    }

    // =====================
    // ACCOUNT DETECTION
    // ARTICLE → HANDLE → HREF
    // =====================

    function findProfileLink(article) {
        if (!article) return null;

        const direct = article.querySelector(
            'a.status__display-name'
        );

        if (direct) return direct;

        const displayName = article.querySelector(
            '.status__display-name'
        );

        if (displayName) {
            const link = displayName.closest('a') ||
                displayName.querySelector('a');

            if (link) return link;
        }

        return article.querySelector(
            '.status a[href*="/@"]'
        );
    }

    function getAccountFromHref(href) {
        if (!href) return null;

        try {
            const url = new URL(href, location.origin);

            const match = decodeURIComponent(
                url.pathname
            ).match(/\/@([^/]+)(?:\/|$)/);

            if (!match) return null;

            const username = match[1];

            if (username.includes('@')) {
                return '@' + username.replace(/^@/, '');
            }

            return '@' + username + '@' + url.hostname;

        } catch (e) {
            return null;
        }
    }

    function getAccountFromArticle(article) {
        if (!article) return null;

        const handleEl = article.querySelector(
            '.display-name__account'
        );

        const handle = handleEl?.textContent?.trim();

        // Основной источник — полный handle
        if (handle && /^@[^@\s]+@[^@\s]+$/.test(handle)) {
            return handle;
        }

        // Резервный источник — ссылка профиля
        const profileLink = findProfileLink(article);

        if (profileLink) {
            return getAccountFromHref(
                profileLink.getAttribute('href')
            );
        }

        return null;
    }

    // =====================
    // SELECTION CONTEXT
    // =====================

    function getContextFromSelection() {
        const sel = window.getSelection();

        if (!sel || sel.rangeCount === 0) {
            return null;
        }

        const selectedText = sel.toString().trim();

        let node = sel.getRangeAt(0).startContainer;

        if (node.nodeType === Node.TEXT_NODE) {
            node = node.parentElement;
        }

        const article = node?.closest?.('article');

        let acct = article
            ? getAccountFromArticle(article)
            : null;

        // Fallback: handle из выделенного текста
        if (!acct) {
            const match = selectedText.match(
                /@[^\s@]+@[^\s@]+/
            );

            if (match) {
                acct = match[0];
            }
        }

        if (!acct) return null;

        return { article, acct };
    }

    // =====================
    // API REQUEST
    // =====================

    function gmRequest({ method, url }) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method,
                url,
                timeout: 20000,

                onload: res => {
                    if (res.status < 200 || res.status >= 300) {
                        reject('HTTP ' + res.status);
                        return;
                    }

                    resolve(res.responseText);
                },

                onerror: reject,
                ontimeout: () => reject('timeout')
            });
        });
    }

    // =====================
    // HTML → TEXT
    // =====================

    function stripHtml(html) {
        const doc = new DOMParser().parseFromString(
            html || '',
            'text/html'
        );

        return (doc.body.textContent || '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // =====================
    // MASTODON API → BIO
    // =====================


    async function fetchBio(acct) {
        try {
            const match = acct.match(/^@?([^@]+)@(.+)$/);

            if (!match) return '';

            const [, user, domain] = match;

            const lookupUrl =
                `https://${domain}/api/v1/accounts/lookup?acct=${encodeURIComponent(user)}`;

            const raw = await gmRequest({
                method: 'GET',
                url: lookupUrl
            });

            const account = JSON.parse(raw);

            return stripHtml(account.note || '');

        } catch (e) {
            console.error(LOG, 'bio fetch error:', acct, e);
            return '';
        }
    }

    // =====================
    // NOTE EDITOR
    // =====================

    function editNote(acct) {
        const current = memoryMap[acct] || '';

        const result = prompt(
            `Note for ${acct}:`,
            current
        );

        if (result === null) return;

        save(acct, result.trim());

        updateRenderedNotes(acct);
    }

    // =====================
    // NOTE ELEMENT
    // =====================

    function setupNoteElement(noteEl, acct) {
        noteEl.className = 'gm-note';
        noteEl.dataset.acct = acct;

        noteEl.title = 'Click to edit note';

        noteEl.onclick = e => {
            e.preventDefault();
            e.stopPropagation();

            editNote(acct);
        };
    }

    // =====================
    // NOTE TARGET
    // =====================

    function getNoteTarget(article) {
        if (!article) return null;

        const handleEl = article.querySelector(
            '.display-name__account'
        );

        if (handleEl) {
            const parent = handleEl.closest('a');

            if (parent) return parent;
        }

        return findProfileLink(article);
    }

    // =====================
    // SINGLE ARTICLE RENDER
    // =====================

    function renderArticle(article) {
        if (!article?.isConnected) return;

        const acct = getAccountFromArticle(article);
        if (!acct) return;

        const target = getNoteTarget(article);
        if (!target) return;

        let noteEl = target.querySelector('.gm-note');

        // Удаляем устаревшую заметку,
        // если React переиспользовал article для другого автора
        if (noteEl && noteEl.dataset.acct !== acct) {
            noteEl.remove();
            noteEl = null;
        }

        const value = memoryMap[acct] || '';

        if (!value) {
            if (noteEl) noteEl.remove();
            return;
        }

        if (!noteEl) {
            noteEl = document.createElement('span');

            setupNoteElement(noteEl, acct);

            target.appendChild(noteEl);
        }

        // Не создаём лишние DOM-мутации
        if (noteEl.textContent !== value) {
            noteEl.textContent = value;
        }

        noteEl.title = value;
    }

    // =====================
    // ACCOUNT UPDATE
    // =====================

    function updateRenderedNotes(acct) {
        document.querySelectorAll('article').forEach(article => {
            if (getAccountFromArticle(article) === acct) {
                renderArticle(article);
            }
        });
    }

    // =====================
    // INITIAL RENDER
    // =====================

    function renderAllArticles(root = document) {
        if (root.matches?.('article')) {
            renderArticle(root);
        }

        root.querySelectorAll?.('article').forEach(
            renderArticle
        );
    }

    // =====================
    // UI BUTTON
    // =====================


    function addButton() {
        if (document.querySelector('#' + BUTTON_ID)) {
            return true;
        }

        const menu = document.querySelector(MENU_SELECTOR);

        if (!menu) return false;

        const btn = document.createElement('a');

        btn.id = BUTTON_ID;
        btn.className = 'drawer__tab';
        btn.href = '#';
        btn.textContent = '💬';
        btn.title = 'Create or edit account note';
        btn.setAttribute('aria-label', 'Account note');

        btn.onclick = async e => {
            e.preventDefault();
            e.stopPropagation();

            const ctx = getContextFromSelection();

            if (!ctx?.acct) {
                alert('Выдели текст внутри поста');
                return;
            }

            const key = ctx.acct;

            let existing = memoryMap[key];

            // Bio используется только при отсутствии заметки
            if (!existing) {
                console.log(LOG, 'fetching bio:', key);
                existing = await fetchBio(key);
            }

            const result = prompt(
                `Note for ${key}:`,
                existing || ''
            );

            if (result === null) return;

            save(key, result.trim());
            updateRenderedNotes(key);

            alert(result.trim() ? 'Сохранено' : 'Удалено');
        };

        menu.appendChild(btn);

        console.log(LOG, 'button inserted');

        return true;
    }

    // =====================
    // CSS
    // =====================

    function injectStyles() {
        if (document.querySelector('#gm-notes-style')) return;

        const style = document.createElement('style');

        style.id = 'gm-notes-style';

        style.textContent = `
            .display-name {
                white-space: normal;
                overflow: visible !important;
                text-overflow: unset;
            }

            .display-name__account,
            .display-name__html {
                overflow: visible;
                text-overflow: unset;
                white-space: nowrap;
            }

            .gm-note {
                display: -webkit-inline-box !important;
                -webkit-box-orient: vertical;
                -webkit-line-clamp: 3;

                overflow: hidden;
                white-space: normal;
                word-break: break-word;

                margin-left: 6px;
                font-size: 0.9em;
                opacity: 0.5;

                cursor: pointer;
                vertical-align: top;
                max-width: 28em;
            }

            .gm-note:hover {
                opacity: 1;
            }
        `;

        document.head.appendChild(style);
    }

    // =====================
    // MUTATION OBSERVER
    // =====================

    function processAddedNode(node, articles) {
        // Поддерживаем и элементы, и текстовые узлы
        const element = node.nodeType === Node.ELEMENT_NODE
            ? node
            : node.parentElement;

        if (!element) return;

        const parentArticle = element.closest('article');

        if (parentArticle) {
            articles.add(parentArticle);
        }

        if (element.matches('article')) {
            articles.add(element);
        }

        element.querySelectorAll('article').forEach(article => {
            articles.add(article);
        });
    }

    function startObserver() {
        const observer = new MutationObserver(records => {
            const changedArticles = new Set();

            for (const record of records) {
                record.addedNodes.forEach(node => {
                    processAddedNode(node, changedArticles);
                });
            }

            changedArticles.forEach(renderArticle);

            // Если React пересоздал меню или удалил кнопку
            if (!document.querySelector('#' + BUTTON_ID)) {
                addButton();
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        return observer;
    }

    // =====================
    // INIT
    // =====================

    loadFromStorage();

    injectStyles();

    renderAllArticles();

    startObserver();

    // Ожидаем асинхронную загрузку меню
    if (!addButton()) {
        const buttonTimer = setInterval(() => {
            if (addButton()) {
                clearInterval(buttonTimer);
            }
        }, 500);
    }

    console.log(LOG, '3.2 started');

})();