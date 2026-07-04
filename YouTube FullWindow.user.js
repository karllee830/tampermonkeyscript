// ==UserScript==
// @name              YouTube FullWindow
// @name:zh-CN        YouTube网页全屏
// @name:ja           YouTubeフルウィンドウ
// @namespace         http://tampermonkey.net/
// @version           1.5
// @description       Changes YouTube theater mode appearance to fullwindow, press T to enter, T or ESC to exit
// @description:zh-CN 将YouTube影院模式的外观改为网页全屏，按T进入，按T或ESC退出
// @description:ja    YouTubeシアターモードの外観をフルウィンドウに変更、Tで入り、TまたはESCで退出
// @author            jo
// @match             https://www.youtube.com/*
// @icon              https://www.youtube.com/favicon.ico
// @grant             none
// @license           MIT
// ==/UserScript==
(function () {
    'use strict';
    let isHandlingFullscreenFromTheater = false;
    let doubleClickHandler = null;
    let fullscreenClickHandler = null;
    function addFullscreenStyles() {
        if (document.getElementById('yt-web-fullscreen-style')) {
            return;
        }
        const style = document.createElement('style');
        style.id = 'yt-web-fullscreen-style';
        style.textContent = `
            html.ytfw-watch-active ytd-watch-flexy[theater] #full-bleed-container.ytd-watch-flexy,
            html.ytfw-watch-active ytd-watch-flexy[full-bleed-player] #full-bleed-container.ytd-watch-flexy,
            html.ytfw-watch-active ytd-watch-flexy[fullscreen] #full-bleed-container.ytd-watch-flexy {
                position: fixed !important;
                top: 0 !important;
                left: 0 !important;
                z-index: 3000 !important;
                width: 100vw !important;
                height: 100vh !important;
                max-height: 100vh !important;
                background: #000 !important;
            }
            html.ytfw-scroll-lock,
            html.ytfw-scroll-lock body {
                overflow: hidden !important;
                height: 100% !important;
            }
            ytd-watch-flexy:not([full-bleed-player]):not([fullscreen]) {
                overflow: visible !important;
            }
            .ytp-fullscreen .ytp-size-button {
                display: inline-block !important;
                opacity: 1 !important;
                visibility: visible !important;
            }
            .ytp-fullscreen .ytp-size-button:hover {
                opacity: 1 !important;
            }
        `;
        document.head.appendChild(style);
    }
    function getWatchFlexy() {
        return document.querySelector('ytd-watch-flexy');
    }
    function isWatchPage() {
        return location.pathname === '/watch';
    }
    function syncPageState() {
        const mode = getCurrentMode();
        const isActiveWatchPage = isWatchPage() && Boolean(getWatchFlexy());
        const shouldLockScroll = isActiveWatchPage && (mode === 'theater' || mode === 'fullscreen');
        document.documentElement.classList.toggle('ytfw-watch-active', isActiveWatchPage);
        document.documentElement.classList.toggle('ytfw-scroll-lock', shouldLockScroll);
    }
    function scheduleSyncPageState(delay = 0) {
        setTimeout(syncPageState, delay);
    }
    // 使用 ytd-watch-flexy 属性检测当前模式
    function getCurrentMode() {
        const watchFlexy = getWatchFlexy();
        if (!watchFlexy) return 'default';
        if (watchFlexy.hasAttribute('fullscreen')) return 'fullscreen';
        if (watchFlexy.hasAttribute('theater') || watchFlexy.hasAttribute('full-bleed-player')) {
            return 'theater';
        }
        return 'default';
    }
    function toggleTheaterMode() {
        const theaterButton = document.querySelector('.ytp-size-button.ytp-button');
        if (theaterButton) {
            theaterButton.click();
            scheduleSyncPageState(100);
            return true;
        }
        return false;
    }
    function toggleFullscreen() {
        const fullscreenButton = document.querySelector('.ytp-fullscreen-button.ytp-button');
        if (fullscreenButton) {
            fullscreenButton.click();
            scheduleSyncPageState(100);
            return true;
        }
        return false;
    }
    function exitTheaterMode() {
        const currentMode = getCurrentMode();
        if (currentMode === 'theater') {
            return toggleTheaterMode();
        }
        return false;
    }
    function handleKeyDown(event) {
        const activeElement = document.activeElement;
        const isTextInput = activeElement.tagName === 'INPUT' ||
            activeElement.tagName === 'TEXTAREA' ||
            activeElement.isContentEditable;
        if (isTextInput) {
            return;
        }
        const currentMode = getCurrentMode();
        if (event.keyCode === 84) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            if (currentMode === 'default') {
                toggleTheaterMode();
            } else if (currentMode === 'theater') {
                toggleTheaterMode();
            } else if (currentMode === 'fullscreen') {
                toggleFullscreen();
                setTimeout(() => {
                    if (getCurrentMode() === 'default') {
                        toggleTheaterMode();
                    }
                }, 100);
            }
        }
        if (event.keyCode === 70) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            if (currentMode === 'default') {
                toggleFullscreen();
            } else if (currentMode === 'theater') {
                isHandlingFullscreenFromTheater = true;
                exitTheaterMode();
                setTimeout(() => {
                    toggleFullscreen();
                    isHandlingFullscreenFromTheater = false;
                }, 100);
            } else if (currentMode === 'fullscreen') {
                toggleFullscreen();
            }
        }
        if (event.keyCode === 27) {
            const currentMode = getCurrentMode();
            if (currentMode === 'fullscreen' || currentMode === 'theater') {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                if (currentMode === 'fullscreen') {
                    toggleFullscreen();
                } else if (currentMode === 'theater') {
                    toggleTheaterMode();
                }
            }
        }
    }
    function forceShowButtons() {
        const sizeButtons = document.querySelectorAll('.ytp-size-button');
        sizeButtons.forEach(button => {
            button.style.display = 'inline-block';
            button.style.opacity = '1';
            button.style.visibility = 'visible';
        });
    }
    function setupFullscreenButtonListener() {
        if (fullscreenClickHandler) {
            document.removeEventListener('click', fullscreenClickHandler, true);
        }
        fullscreenClickHandler = function (event) {
            const target = event.target;
            const fullscreenButton = target.closest('.ytp-fullscreen-button.ytp-button');
            const modeBeforeClick = getCurrentMode();
            if (fullscreenButton && modeBeforeClick === 'theater' && !isHandlingFullscreenFromTheater) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                isHandlingFullscreenFromTheater = true;
                exitTheaterMode();
                setTimeout(() => {
                    toggleFullscreen();
                    isHandlingFullscreenFromTheater = false;
                }, 100);
            } else if (fullscreenButton) {
                setTimeout(forceShowButtons, 200);
                scheduleSyncPageState(200);
            }
        };
        document.addEventListener('click', fullscreenClickHandler, true);
    }
    function setupDoubleClickListener() {
        if (doubleClickHandler) {
            document.removeEventListener('dblclick', doubleClickHandler);
        }
        doubleClickHandler = function (event) {
            const currentMode = getCurrentMode();
            if (currentMode === 'theater' && !isHandlingFullscreenFromTheater) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                isHandlingFullscreenFromTheater = true;
                exitTheaterMode();
                setTimeout(() => {
                    toggleFullscreen();
                    isHandlingFullscreenFromTheater = false;
                }, 100);
            }
        };
        document.addEventListener('dblclick', doubleClickHandler, true);
    }
    function handlePageChange() {
        isHandlingFullscreenFromTheater = false;
        addFullscreenStyles();
        syncPageState();
        setTimeout(setupFullscreenButtonListener, 1000);
        setTimeout(setupDoubleClickListener, 1000);
    }
    function init() {
        addFullscreenStyles();
        syncPageState();
        document.addEventListener('keydown', handleKeyDown, true);
        setupFullscreenButtonListener();
        setupDoubleClickListener();
        const domObserver = new MutationObserver(function (mutations) {
            let shouldReinit = false;
            mutations.forEach(function (mutation) {
                if (mutation.type === 'attributes' && mutation.target.tagName === 'YTD-WATCH-FLEXY') {
                    shouldReinit = true;
                } else if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach(function (node) {
                        if (node.nodeType === 1 &&
                            node.tagName === 'YTD-WATCH-FLEXY') {
                            shouldReinit = true;
                        }
                    });
                }
            });
            if (shouldReinit) setTimeout(handlePageChange, 100);
        });
        domObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['theater', 'full-bleed-player', 'fullscreen']
        });
    }
    let lastUrl = location.href;
    const urlObserver = new MutationObserver(() => {
        const url = location.href;
        if (url !== lastUrl) {
            lastUrl = url;
            handlePageChange();
        }
    });
    urlObserver.observe(document, { subtree: true, childList: true });
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
