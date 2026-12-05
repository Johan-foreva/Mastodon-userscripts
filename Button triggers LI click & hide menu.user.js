// ==UserScript==
// @name         Button triggers LI click & hide menu
// @description  Button triggers LI click & hide menu
// @version      0.1
// @match        https://cr8r.gg/*
// @match        https://tilde.zone/*
// @match        *://*.s.cafe/deck/*
// @match        https://matthewdeanmartin.github.io/*
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // Интервал для поиска кнопки
    const buttonInterval = setInterval(() => {
        const button = document.querySelector('.compose-form__upload-button button');
        if (button) {
            clearInterval(buttonInterval);
            // console.log('Button found!');

            // Навешиваем обработчик на кнопку
            button.addEventListener('click', () => {
                // console.log('Button clicked, waiting for LI...');

                // Создаём MutationObserver на body
                const observer = new MutationObserver(mutations => {
                    for (const mutation of mutations) {
                        for (const node of mutation.addedNodes) {
                            if (node.nodeType === 1) { // только элементы
                                const li = node.querySelector('li[data-index="upload"]');
                                if (li) {
                                    // Скрываем родительский div
                                    const container = li.closest('div');
                                    if (container) container.style.display = 'none';
                                    // console.log('Upload menu hidden immediately!');

                                    // Вызываем клик на li
                                    li.click();
                                    // console.log('LI clicked automatically!');

                                    // Отключаем observer
                                    observer.disconnect();
                                    return;
                                }
                            }
                        }
                    }
                });

                // Наблюдаем только за вставкой новых узлов
                observer.observe(document.body, { childList: true, subtree: true });
            });
        }
    }, 250); // ищем кнопку каждые 250 мс

})();