// ==UserScript==
// @name         Columnly Hide Read Posts Scroll
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Hide read posts in Columnly feed
// @match        https://columnly.social/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    const STORAGE_KEY_READ = 'gm-read-posts';
    const STORAGE_KEY_ENABLED = 'gm-hide-enabled';
    const HIDDEN_CLASS = 'gm-post-hidden';
    const MAX_IDS = 2000;

    let hidingEnabled = localStorage.getItem(STORAGE_KEY_ENABLED) === 'true';
    let readSet = new Set();

    try {
        readSet = new Set(
            JSON.parse(localStorage.getItem(STORAGE_KEY_READ) || '[]')
        );
    } catch(e) {
        console.error(e);
    }

    const style = document.createElement('style');
    style.textContent = `.${HIDDEN_CLASS}{display:none!important;}`;
    document.head.appendChild(style);

    // -------------------------
    // 1. Кнопка toggle
    // -------------------------

    function addToggleButtonOnce() {
        const nav = document.querySelector(
            'nav[aria-label="Accounts and actions"]'
        );
        if (!nav) return false;

        const rail = nav.querySelector(
            '.scroll-quiet.flex.overflow-y-auto'
        );
        if (!rail) return false;

        // Если кнопка уже создана в старом месте — переносим её
        let btn = document.getElementById('gm-hide-btn');

        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'gm-hide-btn';
            btn.type = 'button';

            const template = rail.querySelector('button');

            btn.className = template
                ? template.className
                : 'relative flex h-9 w-10 shrink-0 items-center justify-center rounded-lg text-ink-2 hover:bg-chip';
        }

        function render() {
            btn.textContent = hidingEnabled ? '🙈' : '👀';
            btn.title = hidingEnabled
                ? 'Disable hiding read posts'
                : 'Enable hiding read posts';
            btn.setAttribute('aria-label', btn.title);
        }

        btn.onclick = () => {
            hidingEnabled = !hidingEnabled;
            localStorage.setItem(STORAGE_KEY_ENABLED, hidingEnabled);
            render();

            if (!hidingEnabled) {
                showAllArticles();
            } else {
                hideAllReadPostsNow();
            }
        };

        render();

        // Всегда последней в контейнере
        rail.appendChild(btn);

        return true;
    }
    const navObserver = new MutationObserver(() => {
        if (addToggleButtonOnce()) {
            navObserver.disconnect();
        }
    });

    navObserver.observe(document.body, {
        childList: true,
        subtree: true
    });

    addToggleButtonOnce();

    // -------------------------
    // 2. Состояние постов
    // -------------------------
    function initPostState(article) {
        if (!article._state) {
            article._state = {
                _topSeen: false,
                _bottomSeen: false,
                _wasFullyVisible: false
            };
        }
    }

    // -------------------------
    // 3. Проверка видимости
    // -------------------------
    function checkPostsInColumn(scrollable) {
        const articles = scrollable.querySelectorAll(
            '[role="feed"] article[data-post][data-status-id]'
        );

        const rectScroll = scrollable.getBoundingClientRect();

        articles.forEach(article => {
            initPostState(article);
            const state = article._state;

            if (article.classList.contains(HIDDEN_CLASS)) return;

            const rect = article.getBoundingClientRect();
            const id = article.dataset.statusId;

            const topVisible =
                rect.top >= rectScroll.top &&
                rect.top <= rectScroll.bottom;

            const bottomVisible =
                rect.bottom >= rectScroll.top &&
                rect.bottom <= rectScroll.bottom;

            if (topVisible) state._topSeen = true;
            if (bottomVisible) state._bottomSeen = true;

            if (state._topSeen && state._bottomSeen) {
                state._wasFullyVisible = true;
            }

            // Уже прочитанные — скрываем сразу
            if (hidingEnabled && id && readSet.has(id)) {
                hideArticle(article, id);
                return;
            }

            // Новые — скрываем после полного просмотра
            if (hidingEnabled && state._wasFullyVisible) {
                if (
                    rect.bottom < rectScroll.top ||
                    rect.top > rectScroll.bottom
                ) {
                    hideArticle(article, id);
                }
            }
        });
    }

    function hideArticle(article, id) {
        article.classList.add(HIDDEN_CLASS);

        if (id) readSet.add(id);

        saveReadSet();
    }

    function saveReadSet() {
        const arr = [...readSet];

        while (arr.length > MAX_IDS) {
            arr.shift();
        }

        readSet = new Set(arr);

        localStorage.setItem(
            STORAGE_KEY_READ,
            JSON.stringify(arr)
        );
    }

    function showAllArticles() {
        document.querySelectorAll('article.' + HIDDEN_CLASS)
            .forEach(article => {
                article.classList.remove(HIDDEN_CLASS);

                if (article._state) {
                    article._state._topSeen = false;
                    article._state._bottomSeen = false;
                    article._state._wasFullyVisible = false;
                }
            });
    }

    function hideAllReadPostsNow() {
        document.querySelectorAll(
            '[role="feed"] article[data-post][data-status-id]'
        ).forEach(article => {
            const id = article.dataset.statusId;

            if (id && readSet.has(id)) {
                hideArticle(article, id);
            }
        });
    }

    // -------------------------
    // 4. Scroll listener
    // -------------------------
    function attachScroll() {
        const scrollables = document.querySelectorAll(
            '.scroll-quiet.overflow-y-auto'
        );

        scrollables.forEach(scrollable => {
            if (scrollable._hideReadAttached) return;

            scrollable._hideReadAttached = true;

            scrollable.addEventListener(
                'scroll',
                () => checkPostsInColumn(scrollable),
                { passive: true }
            );

            setTimeout(() => {
                checkPostsInColumn(scrollable);
            }, 1000);
        });
    }

    attachScroll();
    setInterval(attachScroll, 3000);

})();
