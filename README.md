# Mastodon-userscripts
A collection of useful Tampermonkey scripts for the multi-column interface of version 4.7

# Mastodon — возвращаем удобный Deck

## Зачем это нужно

С выходом Mastodon 5.x разработчики, на мой взгляд, умудрились испортить немало того, что раньше работало вполне нормально. Интерфейс изменился, привычные возможности исчезли или стали менее удобными, а многоколоночный Deck перестал быть таким комфортным инструментом для повседневной работы.

К счастью, существует [Mastodon v4.7 — реализация последней нормальной версии интерфейса как «стороннего клиента»](https://matthewdeanmartin.github.io/old_mastodon/v4.7/).

Этот репозиторий содержит пользовательские скрипты Tampermonkey, адаптированные для работы с этой версией интерфейса. Они добавляют функции, которых не хватает стандартному клиенту, и существенно повышают удобство работы с лентами.

**Все скрипты рассчитаны на многоколоночный интерфейс Deck**, а также на реализацию Mastodon / glitch-soc.

### Скрипты

#### 1. Mastodon Hide Read Posts Scroll vTest (Observer fix) with boosts

Скрытие уже прочитанных публикаций при прокрутке ленты.

Возможности:
- Автоматическое скрытие просмотренных постов — чтобы не заблудиться в ленте.
- Учитываются не только оригинальные публикации, но и бусты.
- Устранение повторного появления уже просмотренных публикаций и последующих бустов этих публикаций.

Помогает избавиться от повторов в ленте и не тратить время на публикации, которые уже встречались ранее.

#### 1. Mastodon Hide Posts by Author with notes (Scroll Version) ChatGPT

Скрытие публикаций выбранных авторов.

Возможности:
- Скрытие всех публикаций определённого аккаунта.
- Выбор автора непосредственно из публикации: достаточно выделить любой фрагмент её текста и нажать кнопку скрипта.
- Возможность добавить аккаунт вручную.
- Вместо скрытой публикации отображается компактная заглушка с именем автора, длиной текста и его первыми 200 символами.
- Если для автора существует заметка, она также отображается в заглушке.
- Нажатие на заглушку позволяет временно раскрыть публикацию.
- Список скрытых авторов сохраняется в localStorage.

Скрипт использует сканирование колонок при прокрутке, без постоянного наблюдения за всем DOM приложения.

#### 2. Mastodon Notes (Article DOM + API)

Система заметок и комментариев к аккаунтам авторов.

Позволяет сохранять собственные комментарии о пользователях и отображать их при просмотре соответствующих публикаций.

Возможности:
- Добавление и редактирование заметок об авторах.
- Привязка заметок к аккаунтам, а не к отдельным публикациям.
- Определение автора через DOM публикации.
- Использование API для получения дополнительной информации.
- Локальное хранение пользовательских заметок.

Полезно для ведения собственной базы контекста о людях, за которыми следишь в Fediverse.

#### 3. Mastodon - threaded replies 3.0 (Deck / glitch-soc)

Древовидное отображение ответов на публикации.

Преобразует обычный плоский список ответов в иерархическую структуру, позволяя видеть, кто кому отвечает.

Возможности:
- Построение дерева ответов.
- Визуальное разделение ветвей обсуждения.
- Более понятная навигация по длинным дискуссиям.
- Работа с многоколоночным Deck-интерфейсом glitch-soc.

Особенно полезно для обсуждений с большим количеством участников и вложенных ответов.

#### 4. Markdown Live Preview for Mastodon glitch-soc v6.1 (ChatGPT fixed)

Предварительный просмотр Markdown непосредственно в окне написания публикации.

Возможности:
- Отображение результата форматирования Markdown до отправки публикации.
- Обновление превью по мере набора текста.
- Возможность проверить оформление текста, не публикуя черновик.

Позволяет видеть, как будет выглядеть публикация с форматированием, ещё до отправки.

### Установка

1. Установить расширение [Tampermonkey](https://www.tampermonkey.net/).
2. Открыть нужный файл `.user.js` в репозитории.
3. Установить скрипт через Raw-ссылку GitHub.
4. Убедиться, что скрипт включён в Tampermonkey.
5. Открыть Deck-интерфейс и пользоваться.

Скрипты независимы друг от друга. Можно устанавливать только те, функции которых нужны.

### Важное замечание

Некоторые скрипты содержат жёстко заданный адрес сервера Mastodon (instance). Если ты используешь другой сервер, необходимо открыть исходный код соответствующего скрипта и заменить адрес на адрес своего инстанса.

Не все скрипты обязательно требуют такой настройки — проверяй комментарии и константы в начале исходного кода.

---

# Mastodon — Bringing Back a Usable Deck

## Why this repository exists

With the release of Mastodon 5.x, the developers managed, in my opinion, to break quite a few things that used to work perfectly well. The interface changed, familiar features disappeared or became less convenient, and the multi-column Deck stopped being the comfortable daily tool it used to be.

Fortunately, there is still [Mastodon v4.7 — the previous sane version of the interface](https://matthewdeanmartin.github.io/old_mastodon/v4.7/).

This repository contains Tampermonkey userscripts adapted for that interface. They restore and extend useful functionality, making everyday use of Mastodon considerably more convenient.

**All scripts are designed for the multi-column Deck interface**, particularly the Mastodon / glitch-soc implementation.

### Scripts

#### 1. Mastodon Hide Read Posts Scroll vTest (Observer fix) with boosts

Hide posts that have already been viewed while scrolling through the timeline.

Features:
- Automatically hide previously viewed posts.
- Track both original posts and boosts.
- Prevent previously viewed posts and their subsequent boosts from cluttering the timeline again.

Keeps timelines cleaner and avoids wasting time on posts that have already appeared.

#### 1. Mastodon Hide Posts by Author with notes (Scroll Version) ChatGPT

Hide posts from selected authors.

Features:
- Hide all posts from a specific account.
- Select an author directly from a post: highlight any part of its text and click the script button.
- Add accounts manually.
- Replace hidden posts with compact placeholders showing the author's name, post length, and the first 200 characters.
- Display a personal note about the author, if one exists.
- Click a placeholder to temporarily reveal the hidden post.
- Store the hidden-author list in localStorage.

The script scans columns on scroll instead of continuously observing the entire application DOM.

#### 2. Mastodon Notes (Article DOM + API)

A personal notes and comments system for author accounts.

Allows you to keep contextual information about users and display it while browsing their posts.

Features:
- Add and edit notes about authors.
- Associate notes with accounts rather than individual posts.
- Identify authors through the post's DOM structure.
- Use the API to retrieve additional information.
- Store personal notes locally.

Useful for maintaining your own contextual database of people you follow across the Fediverse.

#### 3. Mastodon - threaded replies 3.0 (Deck / glitch-soc)

Hierarchical, threaded display of post replies.

Transforms the usual flat list of replies into a tree structure, making it easier to see who is replying to whom.

Features:
- Build a reply tree.
- Visually distinguish discussion branches.
- Improve navigation through long conversations.
- Designed for the multi-column Deck interface in glitch-soc.

Particularly useful for discussions with many participants and nested replies.

#### 4. Markdown Live Preview for Mastodon glitch-soc v6.1 (ChatGPT fixed)

Live Markdown preview directly inside the post composer.

Features:
- Render Markdown formatting before publishing.
- Update the preview as you type.
- Check the final text layout without publishing a draft.

Lets you see how a formatted post will look before sending it.

### Installation

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Open the desired `.user.js` file in this repository.
3. Install the script using its GitHub Raw link.
4. Make sure the script is enabled in Tampermonkey.
5. Open the Deck interface and enjoy.

All scripts are independent. Install only the ones you need.

### Important note

Some scripts contain a hardcoded Mastodon instance address. If you use a different server, open the corresponding script's source code and replace that address with your own instance URL.

Not every script necessarily requires this change. Check the comments and configuration constants near the beginning of the source code.
