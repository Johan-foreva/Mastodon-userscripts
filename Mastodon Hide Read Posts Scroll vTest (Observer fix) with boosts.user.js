// ==UserScript==
// @name         Mastodon Hide Read Posts Scroll vTest (Observer fix) with boosts
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  Hide read posts using column scroll, with debug + shared inner status ids
// @match        https://matthewdeanmartin.github.io/*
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
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_READ) || '[]');
        readSet = new Set(saved);
    } catch(e) {
        console.error(e);
    }

    const style = document.createElement('style');
    style.textContent = `.${HIDDEN_CLASS}{display:none!important;}`;
    document.head.appendChild(style);

    // -------------------------
    // 1️⃣ Кнопка toggle
    // -------------------------
    function addToggleButtonOnce() {
        const header = document.querySelector('nav.drawer__header');
        if (!header) return;

        const signOut = header.querySelector('.drawer__tab[href="/auth/sign_out"]');
        if (!signOut || document.getElementById('gm-hide-btn')) return false;

        const btn = document.createElement('a');
        btn.id = 'gm-hide-btn';
        btn.className = 'drawer__tab';
        btn.href = '#';

        function render() {
            btn.textContent = hidingEnabled ? '🙈' : '👀';
        }

        btn.onclick = e => {
            e.preventDefault();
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
        signOut.after(btn);

        return true;
    }

    const observer = new MutationObserver(() => {
        if (addToggleButtonOnce()) {
            observer.disconnect();
        }
    });

    const target = document.querySelector('nav.drawer__header') || document.body;

    observer.observe(target, {
        childList: true,
        subtree: true
    });

    // -------------------------
    // 2️⃣ Состояние постов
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

    function getInnerStatusId(article) {
        const innerStatus = article.querySelector('div.status.status-public[data-id]');
        return innerStatus ? innerStatus.getAttribute('data-id') : null;
    }

    // -------------------------
    // 3️⃣ Проверка видимости
    // -------------------------
    function checkPostsInColumn(scrollable) {
        const articles = scrollable.querySelectorAll('article[data-id]');
        const rectScroll = scrollable.getBoundingClientRect();

        articles.forEach(article => {
            initPostState(article);
            const state = article._state;

            if (article.classList.contains(HIDDEN_CLASS)) return;

            const rect = article.getBoundingClientRect();
            const id = article.getAttribute('data-id');
            const innerId = getInnerStatusId(article);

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

            // 1️⃣ Уже прочитанные — скрываем сразу
            if (hidingEnabled) {
                if (
                    (id && readSet.has(id)) ||
                    (innerId && readSet.has(innerId))
                ) {
                    hideArticle(article, id, innerId);
                    return;
                }
            }

            // 2️⃣ Новые — скрываем после полного просмотра
            if (hidingEnabled && state._wasFullyVisible) {
                if (
                    rect.bottom < rectScroll.top ||
                    rect.top > rectScroll.bottom
                ) {
                    hideArticle(article, id, innerId);
                }
            }
        });
    }

    function hideArticle(article, id, innerId = null) {
        article.classList.add(HIDDEN_CLASS);
        article.style.display = 'none';

        if (id) readSet.add(id);
        if (innerId) readSet.add(innerId);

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
                article.style.removeProperty('display');

                if (article._state) {
                    article._state._topSeen = false;
                    article._state._bottomSeen = false;
                    article._state._wasFullyVisible = false;
                }
            });
    }

    function hideAllReadPostsNow() {
        document.querySelectorAll('article[data-id]')
            .forEach(article => {
                const id = article.getAttribute('data-id');
                const innerId = getInnerStatusId(article);

                if (
                    (id && readSet.has(id)) ||
                    (innerId && readSet.has(innerId))
                ) {
                    hideArticle(article, id, innerId);
                }
            });
    }

    // -------------------------
    // 4️⃣ Scroll listeners
    // -------------------------
    function attachScrollDebug() {
        const scrollables = document.querySelectorAll(
            '.scrollable.scrollable--flex'
        );

        if (!scrollables.length) {
            setTimeout(attachScrollDebug, 1000);
            return;
        }

        scrollables.forEach(scrollable => {
            if (!scrollable._debugAttached) {
                scrollable._debugAttached = true;

                scrollable.addEventListener(
                    'scroll',
                    () => checkPostsInColumn(scrollable),
                    { passive: true }
                );

                setTimeout(() => {
                    document.querySelectorAll(
                        '.scrollable.scrollable--flex'
                    ).forEach(checkPostsInColumn);
                }, 1000);
            }
        });
    }

    function attachLoadMoreHook() {
        const buttons = document.querySelectorAll(
            'button.load-more'
        );

        buttons.forEach(btn => {
            if (!btn._hookAttached) {
                btn._hookAttached = true;

                btn.addEventListener('click', () => {
                    setTimeout(() => {
                        document.querySelectorAll(
                            '.scrollable.scrollable--flex'
                        ).forEach(checkPostsInColumn);
                    }, 1000);
                });
            }
        });
    }

    attachScrollDebug();
    attachLoadMoreHook();

    setInterval(attachScrollDebug, 3000);
    setInterval(attachLoadMoreHook, 10000);

})();