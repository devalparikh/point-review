export const reviewStyles: string = /* css */ `
[data-point-review] {
  position: fixed;
  z-index: 10000;
  right: 1rem;
  bottom: max(1rem, env(safe-area-inset-bottom));
  color: var(--color-base-content, #222);
  background: var(--color-base-200, #faf8f5);
  border: 1px solid var(--color-base-300, #ddd);
  border-radius: 0.875rem;
  box-shadow: 0 6px 24px #0002;
  padding: 0.25rem 0.5rem;
  font:
    0.875rem/1.4 var(--font-dm-sans, system-ui),
    sans-serif;
  overflow-wrap: anywhere;

  &, & * {
    box-sizing: border-box;
  }
  & button, & select, & input {
    font: inherit;
    color: inherit;
    border: 0;
    background: transparent;
  }
  & form {
    width: min(20rem, 100vw - 3.25rem);
    max-height: min(70dvh, 30rem);
    overflow: auto;
    padding: 0.25rem;
  }
  & form[data-picking="true"] > :is(fieldset, div, small) {
    display: none;
  }
  & fieldset {
    min-width: 0;
    margin: 0;
    padding: 0.375rem 0;
    border: 0;
    border-top: 1px solid var(--color-base-300, #ddd);
  }
  & div {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.375rem;
  }
  & strong {
    margin-right: auto;
    font-weight: 600;
  }
  & small,
  & code {
    display: block;
    color: var(--color-neutral-content, #666);
    font-size: 0.75rem;
    margin-bottom: 0.25rem;
  }
  & button {
    cursor: pointer;
    min-height: 2rem;
    padding: 0 0.375rem;
    color: var(--color-primary, #8b532f);
    white-space: nowrap;
    font-weight: 600;
  }
  & button[data-primary="true"] {
    background: var(--color-base-content, #222);
    color: var(--color-base-100, white);
    border-radius: 0.5rem;
    padding: 0 0.625rem;
  }
  & button:hover {
    text-decoration: underline;
  }
  & button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  & input {
    flex: 1;
    min-width: 0;
    padding: 0.5rem;
    border: 1px solid var(--color-base-300, #ddd);
    border-radius: 0.5rem;
    background: var(--color-base-100, white);
    font-size: 1rem;
  }
}
[data-point-review] select {
  max-width: 100%;
  width: 100%;
  min-height: 2.5rem;
  padding: 0.375rem;
  color: inherit;
  background: var(--color-base-100, white);
  border-radius: 0.5rem;
}
[data-point-review] button[aria-pressed="true"] {
  color: var(--color-error, #b05555);
}

[data-point-review] [data-review-highlight] {
  position: fixed;
  pointer-events: none;
  border-radius: 0.25rem;
  outline: 2px solid var(--color-primary, #8b532f);
  outline-offset: 3px;
}
@media (min-height: 580px) {
  [data-point-review] section {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-base-200, #faf8f5);
  }
}
@media (max-width: 420px) {
  [data-point-review]:has(form) {
    bottom: max(3.5rem, env(safe-area-inset-bottom));
  }
}
`;
