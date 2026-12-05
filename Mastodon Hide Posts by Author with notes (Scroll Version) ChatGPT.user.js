// ==UserScript==
// @name         Mastodon Hide Posts by Author with notes (Scroll Version) ChatGPT
// @description  Hide posts by author using scroll scan (no observers)
// @namespace    http://tampermonkey.net/
// @version      8.1
// @match        https://matthewdeanmartin.github.io/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

// console.log('[HideAuthor] SCRIPT STARTED', location.href);

(function () {
'use strict';

if (window.__hideByAuthorScroll) return;
window.__hideByAuthorScroll = true;

// ===== STORAGE =====
const STORAGE_KEY = 'gm-hide-authors-css';
let authorsSet = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
const PLACEHOLDER_CLASS = 'gm-hidden-placeholder';

// ===== STYLE =====
const style = document.createElement('style');
style.textContent = `
.${PLACEHOLDER_CLASS} {
    font-style: italic;
    color: #999;
    padding: 6px;
    border: 1px dashed #ccc;
    margin-bottom: 6px;
    cursor: pointer;
}`;
document.head.appendChild(style);

// ===== HELPERS =====
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify([...authorsSet]));
const shouldHide = author => [...authorsSet].some(a => author.includes(a));

function getAuthorFromSelection() {
    const selection = window.getSelection();

    if (!selection || selection.isCollapsed || !selection.rangeCount) {
        return null;
    }

    const range = selection.getRangeAt(0);

    function getArticle(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            node = node.parentElement;
        }

        return node?.closest?.('article') || null;
    }

    const startArticle = getArticle(range.startContainer);
    const endArticle = getArticle(range.endContainer);

    // Не принимаем выделение, захватывающее несколько публикаций
    if (!startArticle || startArticle !== endArticle) {
        return null;
    }

    return startArticle.querySelector('.display-name__account')
        ?.textContent.trim() || null;
}

function getAuthorNote(author) {
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);

        if (!key.startsWith('mem_')) continue;

        const memKey = key.slice(4);

        if (author.includes(memKey)) {
            return localStorage.getItem(key)?.trim() || '';
        }
    }

    return '';
}

// ===== STATE =====
function initState(article) {
    const id = article.dataset.id || '';

    // Сбрасываем состояние, если DOM-элемент получил другую публикацию
    if (!article._state || article._state.id !== id) {
        article._state = {
            id,
            processed: false,
            hidden: false,
            manualOverride: false
        };
    }
}

// ===== PROCESS =====
function processArticle(article) {
    initState(article);
    const state = article._state;

    const wrapper = article.querySelector('.status__wrapper');
    if (!wrapper) return;

    // Автор теперь ищется непосредственно внутри article
    const author = article.querySelector('.display-name__account')
        ?.textContent.trim();

    if (!author) return;

    const should = shouldHide(author);

    // Если пользователь вручную раскрыл — не трогаем
    if (state.manualOverride && should) return;

    // Если состояние уже совпадает — выходим
    if (state.processed && state.hidden === should) return;

    // ===== СКРЫТИЕ =====
    if (should && !state.hidden && !state.manualOverride) {
        state.hidden = true;

        wrapper.dataset.gmHidden = '1';
        wrapper.style.display = 'none';

        const name = wrapper.querySelector('strong.display-name__html')
            ?.textContent.trim() || '';

        const postText = wrapper.querySelector(
            '.status__content, .status__content__text'
        )?.textContent.trim() || '';

        const len = postText.length;
        const preview = postText.slice(0, 200) + (len > 200 ? '…' : '');

        const note = getAuthorNote(author);

        const ph = document.createElement('div');
        ph.className = PLACEHOLDER_CLASS;

        ph.textContent =
            `Пост от ${name} (${author}), ${len} симв. скрыт` +
            (note ? `: ${note}` : '') +
            `\n${preview}`;

        ph.style.whiteSpace = 'pre-wrap';
        ph.dataset.gmPlaceholder = '1';

        ph.onclick = (e) => {
            e.stopPropagation();
            wrapper.style.display = '';
            wrapper.dataset.gmHidden = '';
            state.hidden = false;
            state.manualOverride = true;
            ph.remove();
        };

        wrapper.parentElement?.insertBefore(ph, wrapper);
    }

    // ===== РАСКРЫТИЕ (если автора убрали) =====
    if (!should && state.hidden) {
        state.hidden = false;
        state.manualOverride = false;

        wrapper.style.display = '';
        wrapper.dataset.gmHidden = '';

        const ph = wrapper.parentElement?.querySelector(
            `.${PLACEHOLDER_CLASS}`
        );

        if (ph) ph.remove();
    }

    state.processed = true;
}

// ===== SCAN COLUMN =====
function scanColumn(scrollable) {
    const articles = scrollable.querySelectorAll('article');

    for (let i = 0; i < articles.length; i++) {
        processArticle(articles[i]);
    }
}

// ===== SCAN ALL =====
function scanAllColumns() {
    document.querySelectorAll('.scrollable.scrollable--flex')
        .forEach(scanColumn);
}

// ===== SCROLL ATTACH =====
function attachScroll() {
    const scrollables = document.querySelectorAll(
        '.scrollable.scrollable--flex'
    );

    if (!scrollables.length) {
        setTimeout(attachScroll, 1000);
        return;
    }

    scrollables.forEach((scrollable) => {
        if (scrollable._gmAttached) return;
        scrollable._gmAttached = true;

        scrollable.addEventListener('scroll', () => {
            scanColumn(scrollable);
        }, { passive: true });
    });

    setTimeout(scanAllColumns, 1000);
}

// console.log('[HideAuthor] A: before attachScroll');

attachScroll();
setInterval(attachScroll, 3000);

// ===== LOAD MORE =====
function attachLoadMoreHook() {
    const buttons = document.querySelectorAll('button.load-more');

    buttons.forEach(btn => {
        if (btn._gmHooked) return;
        btn._gmHooked = true;

        btn.addEventListener('click', () => {
            setTimeout(scanAllColumns, 1000);
        });
    });
}

// console.log('[HideAuthor] B: before Load More');

attachLoadMoreHook();
setInterval(attachLoadMoreHook, 10000);

// ===== UI BUTTON =====
let buttonAdded = false;

// console.log('[HideAuthor] C: before UI BUTTON');

/* function initButton() {
    console.log('[HideAuthor] initButton called');
    if (buttonAdded) return;

    const tabs = document.querySelectorAll('.drawer__tab');
    if (!tabs.length) return;

    const logout = [...tabs].find(a => {
        try {
            return new URL(a.href, location.href).pathname.endsWith('/auth/sign_out');
        } catch {
            return false;
        }
    });

    if (!logout) return;
    console.log('[HideAuthor] logout found', logout);

    const btn = document.createElement('a');
    btn.className = 'drawer__tab';
    btn.href = '#';
    btn.textContent = '🚽';
    btn.style.cursor = 'pointer';

    btn.onclick = (e) => {
        e.preventDefault();

        let author = window.getSelection().toString().trim()
            || prompt('Введите @аккаунт:');

        if (!author) return;

        if (authorsSet.has(author)) {
            authorsSet.delete(author);
            alert(`Показываем ${author}`);
        } else {
            authorsSet.add(author);
            alert(`Скрываем ${author}`);
        }

        save();
        scanAllColumns();
    };

    logout.parentElement.insertBefore(btn, logout.nextSibling);
    buttonAdded = true;
} */

function initButton(){
//    console.log('[HideAuthor] buttonAdded:', buttonAdded);

    if(buttonAdded) {
//        console.log('[HideAuthor] EXIT: button already added');
        return;
    }

    const tabs = document.querySelectorAll('.drawer__tab');
//    console.log('[HideAuthor] tabs:', tabs.length);

    if(!tabs.length) {
//        console.log('[HideAuthor] EXIT: no tabs');
        return;
    }

    const logout = [...tabs].find(a => {
        try {
            return new URL(a.href, location.href).pathname.endsWith('/auth/sign_out');
        } catch {
            return false;
        }
    });

//    console.log('[HideAuthor] logout found:', !!logout, logout?.href);

    if(!logout) {
//    console.log('[HideAuthor] EXIT: logout not found');
        return;
    }

    const btn = document.createElement('a');
    btn.className='drawer__tab';
    btn.href='#';
    btn.textContent='🚽';
    btn.style.cursor = 'pointer';

    let selectedAuthor = null;

    // Сохраняем автора до того, как клик может сбросить выделение
    btn.addEventListener('mousedown', () => {
        selectedAuthor = getAuthorFromSelection();
    });

    btn.onclick = (e) => {
        e.preventDefault();

        const selection = window.getSelection();
        let author = null;

        if (selection && !selection.isCollapsed) {
            const range = selection.getRangeAt(0);
            let node = range.commonAncestorContainer;

            if (node.nodeType === Node.TEXT_NODE) {
                node = node.parentElement;
            }

            const article = node.closest('article');

            if (!article) {
                alert('Не найден article выделенного текста');
                return;
            }

            author = article.querySelector('.display-name__account')
                ?.textContent.trim();

            if (!author) {
                alert('Не найден автор публикации');
                return;
            }
        } else {
            author = prompt('Введите @аккаунт:');
        }

        if (!author) return;

        if (authorsSet.has(author)) {
            authorsSet.delete(author);
            alert(`Показываем ${author}`);
        } else {
            authorsSet.add(author);
            alert(`Скрываем ${author}`);
        }

        save();
        scanAllColumns();
    };

    logout.parentElement.insertBefore(btn, logout.nextSibling);
    buttonAdded=true;

//  console.log('[HideAuthor] BUTTON INSERTED');
}

const btnInterval = setInterval(() => {
    initButton();
    if (buttonAdded) clearInterval(btnInterval);
}, 500);

// console.log('[HideAuthor] before initButton');

initButton();

// console.log('[HideAuthor] after initButton');

})();