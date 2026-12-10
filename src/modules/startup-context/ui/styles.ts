export const TI_POKECUT_CSS = `
[data-ti-root] {
  --ti-well: var(--pk-well, color-mix(in oklab, var(--muted) 45%, var(--card)));
  --ti-card: var(--pk-card, var(--card));
  --ti-outline: var(--pk-outline, var(--input));
  --ti-hairline: var(--pk-hairline, var(--border));
  --ti-drop: var(--pk-drop, 0 1px 2px rgb(0 0 0 / 0.06));
  --ti-success: var(--success, #3fae4a);
  --ti-success-text: var(--diff-added, #2f8a45);
  --ti-info: var(--timeline-accent, #3e7be8);
  --ti-warning: var(--warning, #e8a33d);
  --ti-warning-text: var(--warning-text, #b4540f);
}

[data-ti-root] .ti-card {
  min-width: 0;
  border: 1px solid var(--ti-hairline);
  border-radius: 12px;
  background-color: var(--ti-card);
  box-shadow: var(--ti-drop);
}

[data-ti-root] .ti-tile {
  display: inline-flex;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--ti-outline);
  border-radius: 8px;
  background-color: var(--ti-card);
  box-shadow: var(--ti-drop);
}

[data-ti-root] .ti-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}

[data-ti-root] .ti-pill-success {
  background-color: color-mix(in oklab, var(--ti-success) 14%, transparent);
  color: var(--ti-success-text);
}

[data-ti-root] .ti-pill-info {
  background-color: color-mix(in oklab, var(--ti-info) 13%, transparent);
  color: var(--ti-info);
}

[data-ti-root] .ti-pill-warning {
  background-color: color-mix(in oklab, var(--ti-warning) 16%, transparent);
  color: var(--ti-warning-text);
}

[data-ti-root] .ti-pill-muted {
  background-color: color-mix(in oklab, var(--foreground) 7%, transparent);
  color: var(--muted-foreground);
}
`;
