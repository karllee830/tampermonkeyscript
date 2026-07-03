// ==UserScript==
// @name         黄金右键【改】-灵活控制视频倍速-Golden Right-Flexibly control the playback rate of videos
// @description  Press and hold arrow keys to control video speed: right key (→) for 3x speed, left key (←) for 0.5x speed
// @namespace    http://tampermonkey.net/
// @homepage     https://github.com/SkyJinXX/Golden-Right
// @version      3.0
// @author       SkyJin & edr1412
// @include     http://*
// @include     https://*
// @grant        none
// ==/UserScript==
(function () {
    "use strict";
    const ARROW_LEFT = "ArrowLeft";
    const ARROW_RIGHT = "ArrowRight";
    const POPUP_ID = "golden-right-popover";
    const SPEED_UP_FACTOR = 3;
    const SLOW_DOWN_FACTOR = 0.5;
    const LONG_PRESS_DELAY_MS = 220;
    const AUDIO_GUARD_MS = 80;
    const EDITABLE_SELECTOR = "input,textarea,select,[contenteditable],[role='textbox']," +
        ".CodeMirror,.cm-editor,.cm-content,.monaco-editor,.ace_editor,.ace_text-input," +
        ".xterm,.terminal,.webshell,.webssh";
    let cachedVideoController = null;
    let activeDirection = null;
    let normalRate = 1;
    let popoverElement = null;
    let popoverHideTimer = null;
    const audioGuard = { timer: null, restoreMuted: null, controller: null };
    const keyState = {
        [ARROW_LEFT]: { count: 0, longPress: false, target: null, timer: null },
        [ARROW_RIGHT]: { count: 0, longPress: false, target: null, timer: null },
    };
    const videoEventGuard = {
        active: false,
        shouldPrevent: isHostMatched("qq.com") || isHostMatched("wetv.vip"),
        stopper(event) {
            event.stopPropagation();
        },
        prevent() {
            if (!this.shouldPrevent || this.active) return;
            document.addEventListener("ratechange", this.stopper, true);
            document.addEventListener("timeupdate", this.stopper, true);
            this.active = true;
        },
        allow() {
            if (!this.active) return;
            document.removeEventListener("ratechange", this.stopper, true);
            document.removeEventListener("timeupdate", this.stopper, true);
            this.active = false;
        },
    };
    function isHostMatched(host) {
        const currentHost = location.hostname || location.host || "";
        return currentHost === host || currentHost.endsWith("." + host);
    }
    function getArrowKey(event) {
        if (event.key === ARROW_RIGHT || event.keyCode === 39 || event.which === 39) return ARROW_RIGHT;
        if (event.key === ARROW_LEFT || event.keyCode === 37 || event.which === 37) return ARROW_LEFT;
        return "";
    }
    function shouldIgnoreKeyboardEvent(event) {
        return event.simulated || event.defaultPrevented || event.isComposing ||
            event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || isEditableTarget(event.target);
    }
    function isEditableTarget(target) {
        const element = normalizeElement(target);
        if (!element) return false;
        const tagName = String(element.tagName || "").toLowerCase();
        if (tagName === "input" || tagName === "textarea" || tagName === "select") return true;
        if (element.isContentEditable) return true;
        if (typeof element.closest !== "function") return false;
        return Boolean(element.closest(EDITABLE_SELECTOR));
    }
    function normalizeElement(target) {
        if (!target) return null;
        if (target.nodeType === 3) return target.parentElement;
        return target.nodeType === 1 || target.tagName ? target : target.parentElement || null;
    }
    function consumeKeyboardEvent(event) {
        if (typeof event.preventDefault === "function") event.preventDefault();
        if (typeof event.stopPropagation === "function") event.stopPropagation();
    }
    function resetKey(direction) {
        const state = keyState[direction];
        clearTimeout(state.timer);
        Object.assign(state, { count: 0, longPress: false, target: null, timer: null });
    }
    function onKeyDown(event) {
        const direction = getArrowKey(event);
        if (!direction || shouldIgnoreKeyboardEvent(event)) return;
        const state = keyState[direction];
        state.count += 1;
        const controller = getVideoController(true);
        if (state.count === 1) {
            state.target = normalizeElement(event.target) || document.activeElement || document;
        }
        if (activeDirection && activeDirection !== direction) {
            consumeKeyboardEvent(event);
            return;
        }
        if (controller) {
            consumeKeyboardEvent(event);
            scheduleLongPress(direction, controller);
        }
        if (state.count < 2 && !event.repeat) return;
        if (state.longPress) {
            consumeKeyboardEvent(event);
            return;
        }
        if (!controller) return;
        beginLongPress(direction, controller);
        consumeKeyboardEvent(event);
    }
    function onKeyUp(event) {
        const direction = getArrowKey(event);
        if (!direction || shouldIgnoreKeyboardEvent(event)) return;
        const state = keyState[direction];
        const wasLongPress = state.longPress || activeDirection === direction;
        if (wasLongPress) {
            consumeKeyboardEvent(event);
            stopSpeedControl();
        } else if (state.count === 1 && cachedVideoController && cachedVideoController.isAvailable()) {
            consumeKeyboardEvent(event);
            replayArrowKey(direction, state.target);
        }
        resetKey(direction);
    }
    function scheduleLongPress(direction, controller) {
        const state = keyState[direction];
        if (state.count !== 1 || state.timer) return;
        state.timer = setTimeout(() => beginLongPress(direction, controller), LONG_PRESS_DELAY_MS);
    }
    function beginLongPress(direction, controller) {
        const state = keyState[direction];
        if (state.longPress || state.count === 0 || activeDirection) return;
        clearTimeout(state.timer);
        state.timer = null;
        startSpeedControl(direction, controller);
        state.longPress = true;
    }
    function startSpeedControl(direction, controller) {
        const factor = direction === ARROW_RIGHT ? SPEED_UP_FACTOR : SLOW_DOWN_FACTOR;
        const nextRateLabel = direction === ARROW_RIGHT ? "加速" : "慢放";
        normalRate = controller.getRate();
        setRateQuietly(controller, normalRate * factor);
        cachedVideoController = controller;
        activeDirection = direction;
        videoEventGuard.prevent();
        showPopover(nextRateLabel + " " + formatRate(normalRate * factor), false);
    }
    function stopSpeedControl() {
        if (!activeDirection || !cachedVideoController) return;
        setRateQuietly(cachedVideoController, normalRate);
        activeDirection = null;
        videoEventGuard.allow();
        hidePopover();
    }
    function setRateQuietly(controller, rate) {
        if (typeof controller.getMuted !== "function" || typeof controller.setMuted !== "function") {
            controller.setRate(rate);
            return;
        }
        if (audioGuard.controller && audioGuard.controller !== controller) restoreAudio();
        if (audioGuard.restoreMuted === null) audioGuard.restoreMuted = Boolean(controller.getMuted());
        audioGuard.controller = controller;
        clearTimeout(audioGuard.timer);
        if (!audioGuard.restoreMuted) controller.setMuted(true);
        controller.setRate(rate);
        audioGuard.timer = setTimeout(restoreAudio, AUDIO_GUARD_MS);
    }
    function restoreAudio() {
        if (audioGuard.controller && audioGuard.restoreMuted !== null) {
            audioGuard.controller.setMuted(audioGuard.restoreMuted);
        }
        clearTimeout(audioGuard.timer);
        audioGuard.timer = null;
        audioGuard.restoreMuted = null;
        audioGuard.controller = null;
    }
    function replayArrowKey(direction, target) {
        dispatchSimulatedArrow("keydown", direction, target); dispatchSimulatedArrow("keyup", direction, target);
    }
    function dispatchSimulatedArrow(type, direction, target) {
        const keyCode = direction === ARROW_RIGHT ? 39 : 37;
        const event = new KeyboardEvent(type, { key: direction, code: direction, bubbles: true, cancelable: true, composed: true });
        defineEventValue(event, "keyCode", keyCode);
        defineEventValue(event, "which", keyCode);
        defineEventValue(event, "simulated", true);
        const dispatchTarget = target && typeof target.dispatchEvent === "function" ? target : document;
        dispatchTarget.dispatchEvent(event);
    }
    function defineEventValue(event, name, value) {
        try { Object.defineProperty(event, name, { get: () => value }); } catch (error) { event[name] = value; }
    }
    function getVideoController(silent) {
        if (cachedVideoController && cachedVideoController.isAvailable()) {
            return cachedVideoController;
        }
        cachedVideoController = createYouTubeController() || createHtmlVideoController();
        if (!cachedVideoController && !silent) {
            console.log("找不到正在播放的 Video Element");
        }
        return cachedVideoController;
    }
    function createHtmlVideoController() {
        const video = findHtmlVideo();
        if (!video) return null;
        return {
            isAvailable() { return isUsableHtmlVideo(video); },
            getRate() { return Number(video.playbackRate) || 1; },
            setRate(rate) { video.playbackRate = rate; },
            getMuted() { return video.muted; },
            setMuted(muted) { video.muted = muted; },
        };
    }
    function findHtmlVideo() {
        const videos = getElements("video").concat(getElements("bwp-video"));
        return videos.find(isPlayingHtmlVideo) || videos.find(isUsableHtmlVideo) || null;
    }
    function getElements(tagName) { return Array.prototype.slice.call(document.getElementsByTagName(tagName)); }
    function isPlayingHtmlVideo(video) { return isUsableHtmlVideo(video) && video.paused === false; }
    function isUsableHtmlVideo(video) { return Boolean(video && video.offsetWidth > 9); }
    function createYouTubeController() {
        if (!isHostMatched("youtube.com")) return null;
        const playerHost = document.getElementById("ytd-player");
        const player = playerHost && playerHost.player_;
        if (!isUsableYouTubePlayer(player)) return null;
        return {
            isAvailable() { return isUsableYouTubePlayer(player); },
            getRate() { return Number(player.getPlaybackRate()) || 1; },
            setRate(rate) { player.setPlaybackRate(rate); },
            getMuted: typeof player.isMuted === "function" ? () => player.isMuted() : null,
            setMuted: typeof player.mute === "function" && typeof player.unMute === "function" ?
                (muted) => muted ? player.mute() : player.unMute() : null,
        };
    }
    function isUsableYouTubePlayer(player) {
        if (!player || typeof player.getPlayerState !== "function") return false;
        const state = player.getPlayerState();
        return state === 1 || state === 2 || state === 3;
    }
    function formatRate(rate) { return Number(rate).toFixed(2).replace(/\.?0+$/, "") + "x"; }
    function showPopover(text, autoHide) {
        const element = ensurePopover();
        if (!element) return;
        clearTimeout(popoverHideTimer);
        element.textContent = text;
        element.style.display = "block";
        if (autoHide) {
            popoverHideTimer = setTimeout(hidePopover, 800);
        }
    }
    function hidePopover() {
        if (!popoverElement) return;
        clearTimeout(popoverHideTimer);
        popoverElement.style.display = "none";
    }
    function ensurePopover() {
        const root = getPopoverRoot();
        if (!root) return null;
        if (!popoverElement) {
            popoverElement = document.getElementById(POPUP_ID) || document.createElement("div");
            popoverElement.id = POPUP_ID;
            popoverElement.setAttribute("role", "status");
            popoverElement.setAttribute("aria-live", "polite");
            applyPopoverStyle(popoverElement);
        }
        if (popoverElement.parentElement !== root) {
            root.appendChild(popoverElement);
        }
        return popoverElement;
    }
    function getPopoverRoot() {
        return document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement ||
            document.msFullscreenElement || document.documentElement || document.body;
    }
    function applyPopoverStyle(element) {
        element.style.cssText = "all: initial; position: fixed; left: 50%; top: 18%; transform: translate(-50%, 0); min-width: 96px; padding: 8px 14px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(0, 0, 0, 0.72); color: #fff; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18); font: 600 14px/1.35 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; letter-spacing: 0; text-align: center; pointer-events: none; user-select: none; display: none;";
        element.style.setProperty("z-index", "2147483647", "important");
    }
    function init() {
        document.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("keyup", onKeyUp, true);
    }
    init();
})();
