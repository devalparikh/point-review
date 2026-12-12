export const reviewStyles: string = /* css */ `
[data-point-review] {
  --pr-ink:#21211f; --pr-sub:#686965; --pr-line:#e8e8e5; --pr-hover:#f2f2ef;
  --pr-accent:#df491a; --pr-paper:#fff; --pr-soft:#fff0e8;
  --pr-font:Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color-scheme: light;
  & *, & *::before, & *::after {box-sizing:border-box}
  & :is(button, input, textarea, select) {
    margin:0; border:0; font:inherit; color:inherit; background:transparent;
    letter-spacing:inherit; text-transform:none; box-shadow:none; min-width:0;
  }
  & :is(button,select,summary) {cursor:pointer}
  & button {
    display:inline-flex; align-items:center; justify-content:center; flex:none; gap:6px;
    padding:0 7px; min-height:30px; border-radius:8px; line-height:1; font-weight:540;
    white-space:nowrap; color:var(--pr-sub); touch-action:manipulation;
  }
  & button:enabled:hover {color:var(--pr-ink);background:var(--pr-hover)}
  & :is(button,textarea,select,input,summary):focus-visible {outline:2px solid #ff6a34;outline-offset:-1px}
  & button:disabled {cursor:default;opacity:.48}
  & svg {width:17px;height:17px;flex:none;display:block}
  & :is(.pr-panel,.pr-launch) {
    position:fixed;z-index:2147483646;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));
    font: 500 13px/1.4 var(--pr-font);letter-spacing:-.02em;text-align:left;
    color:var(--pr-ink); background:var(--pr-paper); max-width:calc(100vw - 28px);
    box-shadow:0 0 0 1px #1b1b1414,0 3px 6px #15140d0a,0 14px 44px -8px #15140d33;
    border:1px solid #ffffffb3; border-radius:17px;
  }
  /* The icons keep their layout boxes while the keycaps are visible. */
  & button[data-shortcut] {position:relative}
  & [data-shortcuts] button[data-shortcut]:is(:enabled,:disabled),
  & [data-shortcuts] button[data-shortcut]:enabled:hover {background:transparent}
  & [data-shortcuts] button[data-shortcut]:enabled:hover::after {filter:brightness(.94)}
  & [data-shortcuts] button[data-shortcut] > :is(svg,.pr-wave) {visibility:hidden}
  & [data-shortcuts] button[data-shortcut]::after {
    content:attr(data-shortcut);position:absolute;inset:0 -1px;margin:auto;height:22px;
    display:grid;place-items:center;pointer-events:none;white-space:nowrap;
    font:600 10.5px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    letter-spacing:-.04em;color:var(--pr-ink);background:#fafaf9;
    border-radius:6px;box-shadow:inset 0 0 0 1px #22221724,0 1px 0 #22221733;
    animation:pr-keys-in 100ms ease-out;
  }
  & [data-shortcuts=pc] button[data-shortcut]::after {font-size:10px}
  & [data-shortcuts] button.pr-send::after {
    color:white;background:#282825;box-shadow:inset 0 -1px 0 #0006,0 1px 0 #0003;
  }
  & [data-shortcuts] .pr-mic[data-active=true]::after {
    color:#ae350e;background:#fff5ef;box-shadow:inset 0 0 0 1px #e54c1a40,0 1px 0 #e54c1a42;
  }
  & .pr-launch {
    height:40px; padding:0 16px 0 13px; gap:8px; font-weight:600; border-radius:23px;
    background:var(--pr-ink); color:white;border-color:#171715;
  }
  & .pr-launch:enabled:hover {background:#373733;color:white}
  & .pr-launch svg {color:#ff9263}
  & .pr-panel {display:flex; flex-direction:column; width:328px; max-height:min(70dvh,500px);overflow:auto;overscroll-behavior:contain}
  & .pr-row {display:flex; align-items:center; gap:2px; flex:none; min-width:0}
  & .pr-top {padding:6px 6px 6px 2px;border-bottom:1px solid var(--pr-line)}
  & .pr-grip {touch-action:none;cursor:grab; color:#abada8;padding:0 3px}
  & .pr-grip:active {cursor:grabbing}
  & .pr-row strong, & .pr-hint, & .pr-label b {
    margin:0; min-width:0; flex:1; white-space:nowrap; text-overflow:ellipsis;
    overflow:hidden; font-size:13px; font-weight:610; line-height:1.5;
  }
  & .pr-mode {font-size:12px; min-height:26px;gap:4px; border-radius:20px;background:var(--pr-hover);margin:0 3px}
  & .pr-mode svg {width:15px;height:15px}
  & .pr-mode[data-live=true] {color:#b63a0c;background:var(--pr-soft)}
  & .pr-bottom {padding:8px;gap:3px}
  & .pr-queue + .pr-bottom {box-shadow:0 -1px var(--pr-line),0 -6px 16px -12px #17181544;position:relative}
  & .pr-hint {padding:0 4px; font-weight:490; color:var(--pr-sub)}
  & .pr-hint[data-placeholder=true] {color:#92938d;font-weight:400}
  & .pr-hint[data-target=true] {color:var(--pr-ink);font-weight:540}
  & .pr-mic {width:34px; height:32px; border-radius:10px; background:var(--pr-hover)}
  & .pr-mic[data-paused=true] svg {fill:currentColor;width:15px;height:15px}
  & .pr-mic[data-active=true] {background:var(--pr-soft);color:var(--pr-accent)}
  & .pr-mic[data-active=true]:not(:hover):not(:focus-visible) svg, & .pr-mic:is(:hover,:focus-visible) .pr-wave {display:none}
  & .pr-wave {display:flex; gap:2px;justify-content:center;align-items:center}
  & .pr-wave i {width:2px;border-radius:4px;background:var(--pr-accent);animation:pr-input 850ms ease-in-out infinite alternate}
  & .pr-wave[data-meter=true] i {animation:none;transition:height 80ms ease-out}
  & .pr-wave i:nth-child(2n) {animation-delay:-460ms}
  & .pr-wave i:nth-child(3n) {animation-delay:-680ms}
  & .pr-count {min-width:20px;text-align:center;display:inline-flex;align-items:center;justify-content:center;min-height:20px;padding:0 6px;border-radius:6px;background:var(--pr-hover);font-size:11px;font-weight:620}
  & :is(.pr-send,.pr-primary) {color:white; background:var(--pr-ink);border-radius:10px}
  & :is(.pr-send,.pr-primary):enabled:hover {background:#45453e;color:white}
  & .pr-bottom .pr-count {margin-right:2px}
  & .pr-panel[data-mini=true]{width:max-content;border-radius:14px}
  & .pr-mini {padding:4px 5px 4px 0}
  & .pr-mini .pr-count {background:none; font-size:12px; min-height:30px}
  & .pr-queue {min-height:0; margin:0; padding:0; overflow-y:auto; overscroll-behavior:contain;list-style:none;scrollbar-width:thin}
  & .pr-note {padding:5px 8px 9px 13px; border-bottom:1px solid var(--pr-line);margin:0;list-style:none}
  & .pr-note:has(button:focus-visible) {position:relative}
  & .pr-note:has(button:focus-visible)::after {
    content:"";position:absolute;inset:3px 4px;border:2px solid #f26a36;
    border-radius:10px;pointer-events:none;
  }
  & .pr-note > .pr-text:focus-visible {outline:none}
  & .pr-note .pr-row {justify-content:space-between}
  & .pr-note .pr-row button {padding:0 5px;min-height:26px;color:#767770}
  & .pr-note .pr-row button:focus-visible {outline:none;background:var(--pr-soft);color:#a53810}
  & .pr-note .pr-row .pr-label {
    padding:4px 7px; margin-left:-7px; min-height:28px; gap:7px;
    justify-content:flex-start; overflow:hidden; flex:1;
  }
  & .pr-label b {font-size:12px;flex:0 1 auto;color:var(--pr-sub);font-weight:550}
  & .pr-label svg {width:14px;height:14px}
  & .pr-label svg:first-child {fill:var(--pr-accent);color:var(--pr-accent)}
  & .pr-label svg:last-child {opacity:.6}
  & .pr-soon {flex:none;margin-right:4px;font-size:11px; color:#ac401b}
  & .pr-buffer {
    width:36px;height:3px;flex:none;overflow:hidden;
    border-radius:3px;background:#f5dfd4;margin:0 1px;
  }
  & .pr-buffer > span {
    display:block;width:100%;height:100%;border-radius:inherit;background:var(--pr-accent);
    animation:pr-send-progress linear both;
  }
  & .pr-note .pr-remove {gap:4px}
  /* Reserve the Esc keycap slot so focus changes never move a running timer. */
  & .pr-buffer + .pr-remove {width:53px;justify-content:flex-end}
  & .pr-remove kbd {
    font:550 9.5px/14px var(--pr-font);width:22px;flex:none;padding:0;text-align:center;color:var(--pr-sub);
    background:#fafaf9;border:1px solid #deded9;border-radius:4px;box-shadow:0 1px 0 #deded9;
  }
  & .pr-remove:enabled:hover kbd {color:var(--pr-ink);border-color:#ccccc7}
  & .pr-text {
    display:-webkit-box; -webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
    width:100%;text-align:left; min-height:22px; padding:2px 3px; margin-left:-3px;
    font-size:14px;font-weight:460;line-height:1.4;white-space:pre-wrap; overflow-wrap:anywhere;
    color:var(--pr-ink);border-radius:5px;
  }
  & .pr-detail {font-size:12px;padding:8px;background:var(--pr-hover);border-radius:9px; margin:4px 0 6px;overflow-wrap:anywhere}
  & .pr-detail code {display:block;font:11px/1.5 ui-monospace,monospace;padding:3px 0;color:var(--pr-sub);white-space:pre-wrap}
  & .pr-detail button {padding-left:0}
  & .pr-pick-again {margin-top:3px; background:var(--pr-soft);color:#a1411c;font-size:12px}
  & textarea {display:block;font-size:14px;font-weight:420;resize:vertical;width:100%;padding:8px;min-height:50px;max-height:140px;background:#fafaf8;border-radius:8px;line-height:1.4}
  & .pr-search {display:flex;align-items:center;gap:6px;padding:0 12px;flex:none;min-height:37px;border-bottom:1px solid var(--pr-line);color:var(--pr-sub)}
  & .pr-search input {flex:1; padding:5px 2px;outline:none}
  & .pr-search:focus-within {box-shadow:inset 0 -2px var(--pr-accent)}
  & .pr-wide {width:100%;min-height:37px}
  & .pr-partial, & .pr-status, & .pr-empty {
    padding:10px 14px; overflow-wrap:anywhere;border-bottom:1px solid var(--pr-line);
    color:var(--pr-sub); max-height:86px; overflow:auto;
  }
  & .pr-partial {font-size:14px; color:var(--pr-ink);font-weight:460}
  & .pr-status {font-size:12px;color:#287252}
  & .pr-status[data-error=true] {color:#a44212;background:#fff6ed}
  & .pr-more[aria-expanded=true], & .pr-more[aria-expanded=true]:enabled:hover {background:#eaeae6;color:var(--pr-ink)}
  & .pr-popover {
    position:fixed; z-index:1; width:min(306px,calc(100vw - 16px)); overflow:auto; overscroll-behavior:contain;
    background:var(--pr-paper); border-radius:14px; padding:5px;
    box-shadow:0 0 0 1px #1b1b1414,0 3px 7px #15140d0a,0 12px 34px -6px #15140d30;
  }
  & .pr-popover[data-page=options] {width:min(224px,calc(100vw - 16px))}
  & .pr-shortcuts {padding:3px 0 4px}
  & .pr-menu button svg:nth-child(2) {margin-left:auto;color:#8a8b86;width:14px;height:14px}
  & .pr-menu hr {border:0;height:1px;background:var(--pr-line);margin:5px 7px}
  & .pr-menu button {width:100%;justify-content:flex-start; gap:10px;padding-left:10px;min-height:34px;color:var(--pr-ink)}
  & .pr-settings {padding:3px 2px 7px}
  & .pr-setting-title {display:flex;align-items:center;gap:3px;padding:1px 0 5px;border-bottom:1px solid var(--pr-line);margin-bottom:3px}
  & .pr-setting-title strong {font-size:13px;flex:1}
  & .pr-setting-title svg {color:var(--pr-sub);width:16px}
  & .pr-engines {display:grid;gap:2px}
  & .pr-engine {display:flex;align-items:center;gap:2px}
  & .pr-engine [aria-pressed] {flex:1;min-height:35px;padding:0 10px;text-align:left;justify-content:space-between;color:var(--pr-ink);white-space:normal;line-height:1.25}
  & .pr-engine [aria-pressed=true] {background:var(--pr-hover)}
  & .pr-engine [aria-pressed] svg {color:var(--pr-accent)}
  & .pr-engine small {font:inherit;font-size:11px}
  & .pr-helper {margin-top:4px;padding-top:6px;border-top:1px solid var(--pr-line)}
  & .pr-mic-help {height:32px;width:32px;padding:0;color:#777872}
  & .pr-mic-help svg {width:15px;height:15px}
  & .pr-mic-tip {position:fixed;z-index:3;pointer-events:none;width:min(220px,calc(100vw - 16px));padding:9px 11px;border-radius:10px;background:var(--pr-ink);color:#fff;font:450 12px/1.45 var(--pr-font);letter-spacing:0;box-shadow:0 3px 14px #15140d22;white-space:normal}
  & .pr-settings label {display:block;font-size:12px;color:var(--pr-sub);margin:11px 4px 0}
  & .pr-settings select {display:block;margin-top:5px;padding:0 8px;color:var(--pr-ink);width:100%;height:34px;border:1px solid var(--pr-line);border-radius:8px}
  & .pr-mic-state {display:grid;gap:3px;margin:12px 4px 0;font-size:12px;color:var(--pr-sub);line-height:1.45}
  & .pr-shortcuts div {display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 8px}
  & .pr-shortcuts span {display:flex;flex:none;gap:4px}
  & .pr-shortcuts kbd {white-space:nowrap}
  & kbd {font:11px/1.5 var(--pr-font);padding:2px 6px;border-radius:5px;background:var(--pr-hover)}
  & .pr-dialog {padding:12px}
  & .pr-dialog .pr-row {margin-top:8px;justify-content:flex-end}
  & .pr-danger {color:#b52e10}
  & .pr-picker {gap:9px;padding:12px 14px; margin:0}
  & .pr-picker select {border:1px solid #d8d8d3; background:#fafaf8; padding:0 8px;flex:none; width:100%; height:38px;border-radius:9px}
  & .pr-picker small {display:block;color:var(--pr-sub);font-size:12px;overflow-wrap:anywhere}
  & .pr-options {gap:7px;margin:3px 0}
  & .pr-options button {height:36px;flex:1}
  & .pr-options button:first-child {background:var(--pr-hover)}
  & .pr-choices {justify-content:space-between;border-top:1px solid var(--pr-line);padding-top:7px;font-size:12px}
  & [data-review-highlight] {
    position:fixed;pointer-events:none;z-index:2147483645;
    border-radius:6px;outline:2px solid #ff5a21;outline-offset:4px;
    background:rgba(255,102,39,.05);box-shadow:0 0 0 4px #ffffff6e;
  }
  & [data-review-highlight=point] {
    width:12px;height:12px;transform:translate(-50%,-50%);border-radius:50%;
    border:2px solid white;outline:1px solid #db491e;outline-offset:0;
    background:#f25420;box-shadow:0 0 0 6px #ff5a2126,0 1px 5px #3f200d52;
  }
  & [data-review-highlight=point][data-listening=true] {
    display:grid;place-items:center;width:27px;height:27px;outline:none;
    background:#e74b17;box-shadow:0 0 0 5px #ff5a2126,0 2px 7px #72220745;
    animation:pr-listen-in 160ms cubic-bezier(.2,.8,.25,1) both;
  }
  & [data-review-highlight=point] .pr-wave {transform:scale(.82)}
  & [data-review-highlight=point] .pr-wave i {background:#fff;min-height:4px}
  & [data-review-highlight=point] .pr-wave i:nth-child(2n) {min-height:8px}
  & [data-review-highlight=point] .pr-wave i:nth-child(3) {min-height:12px}
}
@keyframes pr-keys-in {from{opacity:.55;transform:scale(.96)}to{opacity:1;transform:scale(1)}}
@keyframes pr-send-progress {from{transform:translateX(0)}to{transform:translateX(-100%)}}
@keyframes pr-listen-in {from{transform:translate(-50%,-50%) scale(.5)}to{transform:translate(-50%,-50%) scale(1)}}
@keyframes pr-input {from{transform:scaleY(.42)}to{transform:scaleY(1)}}
@media (prefers-reduced-motion:reduce){
  [data-point-review] [data-shortcuts] button[data-shortcut]::after {animation:none}
  [data-point-review] .pr-wave i, [data-point-review] [data-review-highlight=point][data-listening=true] {animation:none;transition:none}
  [data-point-review] .pr-buffer > span {animation-timing-function:steps(6,end)}
}
@media (pointer:coarse){[data-point-review] button{min-height:36px} [data-point-review] :is(input,textarea,select){font-size:16px}}
`;
