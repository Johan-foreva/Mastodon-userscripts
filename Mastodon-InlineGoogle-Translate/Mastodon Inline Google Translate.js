// ==UserScript==
// @name         Mastodon Inline Google Translate
// @namespace    mastodon-inline-translate
// @version      0.1.2
// @description  Inline translation of Mastodon posts using Google Translate
// @match        https://matthewdeanmartin.github.io/*
// @grant        GM_xmlhttpRequest
// @connect      translate.googleapis.com
// @connect      translate-pa.googleapis.com
// ==/UserScript==

(() => {
    'use strict';

    const TARGET_LANG = 'ru';

    const GOOGLE_AUTH_URL =
        'https://translate.googleapis.com/_/translate_http/_/js/k=translate_http.tr.en_US.YusFYy3P_ro.O/am=AAg/d=1/exm=el_conf/ed=1/rs=AN8SPfq1Hb8iJRleQqQc8zhdzXmF9E56eQ/m=el_main';

    const GOOGLE_TRANSLATE_URL =
        'https://translate-pa.googleapis.com/v1/translateHtml';

    // Публичный резервный ключ из открытого кода TWP.
    const FALLBACK_KEY =
        'AIzaSyATBXajvzQLTDHEQbcpq0Ihe0vWDHmO520';

    let googleKey = null;
    let keyPromise = null;

    // Состояние хранится только в памяти.
    const postStates = new WeakMap();

    function gmRequest(options) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                ...options,
                onload: resolve,
                onerror: reject,
                ontimeout: reject
            });
        });
    }


    async function getGoogleKey() {
        if (googleKey) {
            return googleKey;
        }

        if (keyPromise) {
            return keyPromise;
        }

        keyPromise = (async () => {
            try {
                const response = await gmRequest({
                    method: 'GET',
                    url: GOOGLE_AUTH_URL,
                    responseType: 'text',
                    timeout: 30000
                });

                const match = response.responseText.match(
                    /"x-goog-api-key"\s*:\s*"([^"]+)"/
                );

                if (match) {
                    return match[1];
                }
            } catch (error) {
                console.warn(
                    '[Mastodon Translate] Не удалось получить ключ Google:',
                    error
                );
            }

            return FALLBACK_KEY;
        })();

        try {
            googleKey = await keyPromise;
            return googleKey;
        } finally {
            keyPromise = null;
        }
    }

    function escapeHTML(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Извлекаем текст из HTML, сохраняя переносы строк.
    function htmlToText(node) {
        let result = '';

        function walk(current) {
            if (current.nodeType === Node.TEXT_NODE) {
                result += current.nodeValue;
                return;
            }

            if (current.nodeType !== Node.ELEMENT_NODE) return;

            if (current.tagName === 'BR') {
                result += '\n';
                return;
            }

            for (const child of current.childNodes) {
                walk(child);
            }
        }

        walk(node);
        return result;
    }

    // Из ответа Google извлекаем именно переведённые фрагменты.
    function extractTranslation(html) {
        const doc = new DOMParser().parseFromString(
            html,
            'text/html'
        );

        const translatedParts = [];

        for (const bold of doc.querySelectorAll('b')) {
            const copy = bold.cloneNode(true);

            // Google помещает оригинальный текст внутрь <i>.
            copy.querySelectorAll('i').forEach(el => el.remove());

            const value = htmlToText(copy);

            if (value) translatedParts.push(value);
        }

        if (translatedParts.length) {
            return translatedParts.join(' ');
        }

        const pre = doc.querySelector('pre');
        return htmlToText(pre || doc.body);
    }

    async function translateTexts(texts) {
        const key = await getGoogleKey();

        const response = await gmRequest({
            method: 'POST',
            url: GOOGLE_TRANSLATE_URL,
            headers: {
                'Content-Type': 'application/json+protobuf',
                'X-Goog-API-Key': key
            },
            data: JSON.stringify([
                [
                    texts.map(text =>
                        `<pre>${escapeHTML(text)}</pre>`
                    ),
                    'auto',
                    TARGET_LANG
                ],
                'te'
            ]),
            responseType: 'text',
            timeout: 30000
        });

        let data;

        try {
            data = JSON.parse(response.responseText);
        } catch {
            throw new Error('Google вернул некорректный ответ');
        }

        if (!Array.isArray(data?.[0])) {
            throw new Error('Неожиданный формат ответа Google');
        }

        return data[0].map(extractTranslation);
    }

    // Переводим абзац, временно заменяя ссылки маркерами.

    function prepareParagraph(paragraph) {
        const copy = paragraph.cloneNode(true);
        const protectedElements = [];

        copy.querySelectorAll('a, img.emojione').forEach((element, index) => {
            const marker = `KNIL_${index}`;

            protectedElements.push({
                marker,
                node: element.cloneNode(true)
            });

            element.replaceWith(document.createTextNode(marker));
        });

        return {
            text: htmlToText(copy),
            links: protectedElements
        };
    }

    // Собираем HTML из переведённого текста и исходных ссылок.

    function rebuildParagraph(text, links) {
        const fragment = document.createDocumentFragment();

        const markers = new Map(
            links.map(item => [item.marker, item.node])
        );

        const markerRegex = /KNIL_\d+/g;

        let position = 0;
        let match;

        function appendText(value) {
            const lines = value.split('\n');

            lines.forEach((line, index) => {
                if (index > 0) {
                    fragment.appendChild(
                        document.createElement('br')
                    );
                }

                if (line) {
                    fragment.appendChild(
                        document.createTextNode(line)
                    );
                }
            });
        }

        while ((match = markerRegex.exec(text)) !== null) {
            appendText(text.slice(position, match.index));

            const element = markers.get(match[0]);

            if (element) {
                fragment.appendChild(element);
                markers.delete(match[0]);
            } else {
                appendText(match[0]);
            }

            position = match.index + match[0].length;
        }

        appendText(text.slice(position));

        // Если Google потерял маркер, элементы не выбрасываем.
        for (const element of markers.values()) {
            fragment.appendChild(document.createTextNode(' '));
            fragment.appendChild(element);
        }

        return fragment;
    }

    async function translatePost(element, button) {
        const state = postStates.get(element);

        if (state?.translated) {
            element.innerHTML = state.originalHTML;
            postStates.delete(element);

            button.textContent = 'Перевод';
            button.title = 'Перевести пост';

            return;
        }

        if (state?.pending) return;

        const originalHTML = element.innerHTML;

        const paragraphs = [...element.querySelectorAll('p')];

        if (!paragraphs.length) {
            button.title = 'В посте не найдены абзацы';
            return;
        }

        const prepared = paragraphs.map(prepareParagraph);

        const nonEmpty = prepared
            .map((item, index) => ({
                ...item,
                index
            }))
            .filter(item => item.text.trim());

        if (!nonEmpty.length) return;

        postStates.set(element, {
            originalHTML,
            pending: true
        });

        button.textContent = 'Перевод…';
        button.disabled = true;

        try {
            const translated = await translateTexts(
                nonEmpty.map(item => item.text)
            );

            // Пока шёл запрос, пост мог быть обновлён.
            if (element.innerHTML !== originalHTML) {
                postStates.delete(element);
                return;
            }

            nonEmpty.forEach((item, index) => {
                const paragraph = paragraphs[item.index];

                paragraph.replaceChildren(
                    rebuildParagraph(
                        translated[index],
                        item.links
                    )
                );
            });

            postStates.set(element, {
                originalHTML,
                translated: true
            });

            button.textContent = 'Оригинал';
            button.title = 'Показать оригинальный текст';

        } catch (error) {
            console.error(
                '[Mastodon Translate]',
                error
            );

            postStates.delete(element);

            button.textContent = 'Перевод';
            button.title = `Ошибка перевода: ${error.message}`;

        } finally {
            button.disabled = false;
        }
    }

    // Перехватываем штатную кнопку Mastodon.
    document.addEventListener('click', event => {
        const button = event.target.closest(
            'button.status__content__translate-button'
        );

        if (!button) return;

        event.preventDefault();
        event.stopImmediatePropagation();

        const wrapper = button.closest('.status__content');

        const textElement = wrapper?.querySelector(
            '.status__content__text'
        );

        if (!textElement) return;

        translatePost(textElement, button);
    }, true);

    console.log('[Mastodon Translate] Loaded');
})();
